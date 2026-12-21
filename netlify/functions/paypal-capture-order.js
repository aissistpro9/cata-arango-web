/**
 * Netlify Function: paypal-capture-order
 * Captura una orden PayPal aprobada por el comprador en el servidor:
 * - Verifica que la orden exista previamente en Supabase holistic_payments (evita capturas arbitrarias).
 * - Verifica estado COMPLETED y coincidencia exacta de monto/moneda USD.
 * - Activa idempotentemente el servicio, notificación y correo SMTP.
 */

const { getCorsHeaders } = require('./_security');
const supabase = require('./_supabase');
const {
  getPayPalConfig,
  paypalRequest,
  activateApprovedPayPalOrder,
  recordPaymentAudit
} = require('./_paypal');

exports.handler = async (event) => {
  const headers = getCorsHeaders(event, 'POST, OPTIONS');

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: JSON.stringify({ message: 'OK' }) };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: 'Método no permitido. Utilice POST.' })
    };
  }

  try {
    const cfg = getPayPalConfig();
    if (!cfg.configured) {
      return {
        statusCode: 503,
        headers,
        body: JSON.stringify({ error: 'PayPal no está configurado en el servidor.' })
      };
    }

    const payload = JSON.parse(event.body || '{}');
    const paypalOrderId = typeof payload.paypalOrderId === 'string'
      ? payload.paypalOrderId.trim()
      : (typeof payload.orderId === 'string' ? payload.orderId.trim() : '');

    if (!paypalOrderId || !/^[A-Z0-9_-]{8,64}$/i.test(paypalOrderId)) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'ID de orden de PayPal inválido.' })
      };
    }

    const existingPayment = await supabase.getPaymentByOrderId(paypalOrderId);
    if (!existingPayment) {
      return {
        statusCode: 404,
        headers,
        body: JSON.stringify({ error: 'Orden no registrada en el servidor.' })
      };
    }

    if (String(existingPayment.status || '').toUpperCase() === 'APPROVED') {
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          ok: true,
          alreadyProcessed: true,
          status: 'APPROVED',
          orderId: paypalOrderId,
          serviceId: existingPayment.service_id,
          serviceName: existingPayment.service_name,
          amount: existingPayment.amount,
          currency: existingPayment.currency || 'USD'
        })
      };
    }

    const captureRes = await paypalRequest(`/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`, {
      method: 'POST',
      body: {},
      requestId: `CAPTURE-${paypalOrderId}`
    });

    if (!captureRes.ok || !captureRes.data) {
      console.error('[PayPal Capture] Fallo:', captureRes.status, JSON.stringify(captureRes.data).slice(0, 400));
      recordPaymentAudit({
        gateway: 'paypal',
        eventType: 'CAPTURE_FAILED',
        reference: paypalOrderId,
        httpStatus: captureRes.status
      });
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          error: 'PayPal no pudo completar el cobro. Verifica tu medio de pago e intenta de nuevo.'
        })
      };
    }

    const orderStatus = String(captureRes.data.status || '').toUpperCase();
    const captureObj = captureRes.data.purchase_units?.[0]?.payments?.captures?.[0] || null;
    const captureStatus = String(captureObj?.status || '').toUpperCase();
    const captureId = String(captureObj?.id || '');
    const capturedAmount = Number(captureObj?.amount?.value || 0);
    const capturedCurrency = String(captureObj?.amount?.currency_code || '').toUpperCase();
    const payerEmail = String(captureRes.data.payer?.email_address || '');

    if (orderStatus !== 'COMPLETED' || (captureObj && captureStatus !== 'COMPLETED')) {
      recordPaymentAudit({
        gateway: 'paypal',
        eventType: 'CAPTURE_NOT_COMPLETED',
        reference: paypalOrderId,
        orderStatus,
        captureStatus
      });
      return {
        statusCode: 409,
        headers,
        body: JSON.stringify({
          error: 'El pago quedó en estado pendiente o fue rechazado por PayPal.',
          paypalStatus: captureStatus || orderStatus
        })
      };
    }

    const expectedAmount = Number(existingPayment.amount || 0);
    if (capturedCurrency !== 'USD' || Math.abs(capturedAmount - expectedAmount) > 0.01) {
      console.error(`[PayPal Capture] Discrepancia de monto: esperado=${expectedAmount} USD, recibido=${capturedAmount} ${capturedCurrency}`);
      recordPaymentAudit({
        gateway: 'paypal',
        eventType: 'AMOUNT_MISMATCH',
        reference: paypalOrderId,
        expectedAmount,
        capturedAmount,
        capturedCurrency
      });
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'Discrepancia de monto detectada en la transacción.' })
      };
    }

    await activateApprovedPayPalOrder({
      orderId: paypalOrderId,
      captureId,
      payerEmail
    });

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        ok: true,
        status: 'APPROVED',
        orderId: paypalOrderId,
        captureId,
        serviceId: existingPayment.service_id,
        serviceName: existingPayment.service_name,
        amount: existingPayment.amount,
        currency: 'USD'
      })
    };
  } catch (err) {
    console.error('[PayPal Capture] Excepción:', err.message);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'Error interno verificando la captura de PayPal.' })
    };
  }
};
