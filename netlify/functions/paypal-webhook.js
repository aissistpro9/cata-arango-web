/**
 * Netlify Function: paypal-webhook
 * Verificación criptográfica oficial obligatoria vía PayPal API:
 *   POST /v1/notifications/verify-webhook-signature
 * - Valida que cert_url pertenezca a *.paypal.com sobre HTTPS.
 * - Rechaza con 401 si la firma no es válida o falta PAYPAL_WEBHOOK_ID.
 * - Procesa PAYMENT.CAPTURE.COMPLETED (idempotente), DENIED y REFUNDED/REVERSED.
 */

const supabase = require('./_supabase');
const {
  getPayPalConfig,
  paypalRequest,
  activateApprovedPayPalOrder,
  recordPaymentAudit,
  isSafePayPalCertUrl
} = require('./_paypal');

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  const cfg = getPayPalConfig();
  if (!cfg.configured || !cfg.webhookId) {
    return {
      statusCode: 503,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Webhook PayPal no configurado en el servidor.' })
    };
  }

  const rawHeaders = event.headers || {};
  const getHeader = (name) => {
    const lower = name.toLowerCase();
    for (const [k, v] of Object.entries(rawHeaders)) {
      if (k.toLowerCase() === lower) return String(v || '').trim();
    }
    return '';
  };

  const transmissionId = getHeader('paypal-transmission-id');
  const transmissionTime = getHeader('paypal-transmission-time');
  const transmissionSig = getHeader('paypal-transmission-sig');
  const certUrl = getHeader('paypal-cert-url');
  const authAlgo = getHeader('paypal-auth-algo');

  if (!transmissionId || !transmissionTime || !transmissionSig || !certUrl || !authAlgo) {
    return {
      statusCode: 401,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Cabeceras de firma PayPal requeridas.' })
    };
  }

  if (!isSafePayPalCertUrl(certUrl)) {
    console.warn('[PayPal Webhook] cert_url sospechoso rechazado:', certUrl);
    return {
      statusCode: 401,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'URL de certificado PayPal inválida.' })
    };
  }

  let webhookEvent;
  try {
    const rawBody = event.isBase64Encoded
      ? Buffer.from(event.body || '', 'base64').toString('utf8')
      : String(event.body || '');
    webhookEvent = JSON.parse(rawBody);
  } catch {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'JSON de webhook inválido.' })
    };
  }

  try {
    const verifyRes = await paypalRequest('/v1/notifications/verify-webhook-signature', {
      method: 'POST',
      body: {
        auth_algo: authAlgo,
        cert_url: certUrl,
        transmission_id: transmissionId,
        transmission_sig: transmissionSig,
        transmission_time: transmissionTime,
        webhook_id: cfg.webhookId,
        webhook_event: webhookEvent
      }
    });

    const verified = verifyRes.ok && verifyRes.data && verifyRes.data.verification_status === 'SUCCESS';
    if (!verified) {
      console.warn('[PayPal Webhook] Verificación de firma fallida:', verifyRes.data?.verification_status || verifyRes.status);
      return {
        statusCode: 401,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'Firma de webhook PayPal inválida.' })
      };
    }

    const eventType = String(webhookEvent.event_type || 'UNKNOWN').toUpperCase();
    const resource = webhookEvent.resource || {};
    const orderId = String(
      resource.supplementary_data?.related_ids?.order_id ||
      resource.id ||
      ''
    ).trim();
    const captureId = String(resource.id || '');
    const amount = Number(resource.amount?.value || 0);

    console.log(`[PayPal Webhook] Evento verificado: ${eventType} | orderId: ${orderId} | monto: ${amount} USD`);

    if (eventType === 'PAYMENT.CAPTURE.COMPLETED' && orderId) {
      await activateApprovedPayPalOrder({
        orderId,
        captureId
      });
    } else if ((eventType === 'PAYMENT.CAPTURE.DENIED' || eventType === 'PAYMENT.CAPTURE.DECLINED') && orderId) {
      await supabase.updatePaymentOrderStatus(orderId, 'REJECTED');
      recordPaymentAudit({
        gateway: 'paypal',
        eventType,
        reference: orderId,
        captureId,
        amount
      });
    } else if ((eventType === 'PAYMENT.CAPTURE.REFUNDED' || eventType === 'PAYMENT.CAPTURE.REVERSED') && orderId) {
      const payment = await supabase.getPaymentByOrderId(orderId);
      await supabase.updatePaymentOrderStatus(orderId, 'REFUNDED');
      if (payment && payment.user_email && payment.service_id) {
        await supabase.upsertEnrollment({
          userEmail: payment.user_email,
          serviceId: payment.service_id,
          serviceName: payment.service_name || '',
          status: 'cancelled',
          source: 'paypal',
          notes: `Acceso revocado automáticamente por reembolso/reversión PayPal (${orderId})`
        }).catch(() => {});
      }
      recordPaymentAudit({
        gateway: 'paypal',
        eventType,
        reference: orderId,
        captureId,
        amount
      });
    } else {
      recordPaymentAudit({
        gateway: 'paypal',
        eventType,
        reference: orderId || captureId,
        amount
      });
    }

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ received: true, event: eventType, reference: orderId })
    };
  } catch (err) {
    console.error('[PayPal Webhook] Error procesando evento:', err.message);
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Error procesando webhook PayPal.' })
    };
  }
};
