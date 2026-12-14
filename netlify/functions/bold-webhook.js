/**
 * Netlify Function: bold-webhook
 * Verifica obligatoriamente: x-bold-signature = hex( HMAC_SHA256( secretKey, base64(rawBody) ) )
 * Actualiza el estado de pago en Supabase holistic_payments y registra auditoría local.
 */

const fs = require('node:fs');
const path = require('node:path');
const { createHmac, timingSafeEqual } = require('node:crypto');
const { loadLocalEnv } = require('./_security');
const supabase = require('./_supabase');
const mailer = require('./_mailer');

loadLocalEnv();

function recordPaymentAudit(entry) {
  try {
    const auditFile = path.resolve(__dirname, '..', '..', 'data', 'payments-audit.jsonl');
    const dir = path.dirname(auditFile);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.appendFileSync(auditFile, JSON.stringify(entry) + '\n', 'utf8');
  } catch (err) {
    console.warn('No se pudo registrar auditoría de pago:', err.message);
  }
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  const secretKey = (process.env.BOLD_SECRET_KEY || '').trim();
  if (!secretKey) {
    return {
      statusCode: 503,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Webhook no configurado en el servidor.' })
    };
  }

  const headers = event.headers || {};
  const signature = String(headers['x-bold-signature'] || headers['X-Bold-Signature'] || '').trim();
  if (!signature) {
    return {
      statusCode: 401,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Firma x-bold-signature requerida.' })
    };
  }

  const rawBody = event.isBase64Encoded
    ? Buffer.from(event.body || '', 'base64')
    : Buffer.from(event.body || '', 'utf8');

  const encoded = rawBody.toString('base64');
  const expected = Buffer.from(createHmac('sha256', secretKey).update(encoded).digest('hex'), 'utf8');
  const received = Buffer.from(signature, 'utf8');

  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    console.warn('Firma de webhook Bold inválida');
    return {
      statusCode: 401,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Firma inválida.' })
    };
  }

  try {
    const data = JSON.parse(rawBody.toString('utf8'));
    const eventType = String(data.type || 'UNKNOWN');
    const reference = String(data.data?.metadata?.reference || data.subject || 'Sin Referencia');
    const amount = Number(data.data?.amount?.total || 0);

    console.log(`[Bold Webhook] Evento verificado: ${eventType} | ref: ${reference} | monto: ${amount}`);
    recordPaymentAudit({
      timestamp: new Date().toISOString(),
      eventType,
      reference,
      amount
    });

    if (eventType === 'SALE_APPROVED') {
      const payment = await supabase.getPaymentByOrderId(reference);
      await supabase.updatePaymentOrderStatus(reference, 'APPROVED');
      if (payment && payment.user_email && payment.service_id) {
        const enrollment = await supabase.upsertEnrollment({
          userEmail: payment.user_email,
          serviceId: payment.service_id,
          serviceName: payment.service_name || '',
          status: 'active',
          source: 'bold',
          notes: `Activado automáticamente vía Bold (${reference})`
        });
        await supabase.createNotification({
          userEmail: payment.user_email,
          type: 'subscription_activated',
          title: `Acceso activado · ${payment.service_name || payment.service_id}`,
          message: 'Tu pago fue confirmado y tus accesos ya están activos en Mi Espacio Holístico.',
          linkUrl: '/mi-espacio'
        }).catch(() => {});
        const userObj = await supabase.findUserByEmail(payment.user_email).catch(() => null);
        await mailer.sendSubscriptionNoticeEmail({
          to: payment.user_email,
          userName: userObj ? userObj.full_name : '',
          serviceName: payment.service_name || payment.service_id,
          type: 'activated',
          expiresAt: enrollment ? enrollment.expires_at : null
        }).catch(() => {});
      }
    } else if (eventType === 'SALE_REJECTED') {
      await supabase.updatePaymentOrderStatus(reference, 'REJECTED');
    }

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ received: true, event: eventType, reference })
    };
  } catch (err) {
    console.error('Error parseando webhook Bold verificado:', err.message);
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ received: true })
    };
  }
};
