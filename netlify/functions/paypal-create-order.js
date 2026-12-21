/**
 * Netlify Function: paypal-create-order
 * Crea una orden PayPal Orders API v2 con precio autoritativo del servidor (USD).
 * - Valida o crea la cuenta holística del consultante (correo + clave o Bearer token).
 * - Aplica la regla de uso único para $33 USD (escritura-terapeutica-scanner).
 * - Guarda la orden PENDING en Supabase holistic_payments con order_id = paypalOrderId.
 */

const crypto = require('node:crypto');
const { getCorsHeaders } = require('./_security');
const supabase = require('./_supabase');
const {
  OFFICIAL_CATALOG,
  getPayPalConfig,
  paypalRequest,
  resolveAuthoritativeUsdPrice,
  signUserToken,
  verifyUserToken,
  sanitizeHeaderText,
  isValidEmail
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
        body: JSON.stringify({ error: 'PayPal no está habilitado temporalmente por configuración.' })
      };
    }

    const payload = JSON.parse(event.body || '{}');
    const serviceId = typeof payload.serviceId === 'string' ? payload.serviceId.trim() : '';
    const customerName = sanitizeHeaderText(payload.customerName || '', 120);
    const customerEmail = sanitizeHeaderText(payload.customerEmail || '', 254).toLowerCase();
    const customerPhone = sanitizeHeaderText(payload.customerPhone || '', 40);
    const customerPassword = typeof payload.customerPassword === 'string' ? payload.customerPassword : '';

    const authHeader = (event.headers && (event.headers.authorization || event.headers.Authorization)) || '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const decodedUser = verifyUserToken(bearerToken);

    if (!serviceId || !OFFICIAL_CATALOG[serviceId]) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'Servicio inválido o no reconocido.' })
      };
    }

    const effectiveEmail = decodedUser ? decodedUser.email : customerEmail;
    if (!effectiveEmail || !isValidEmail(effectiveEmail)) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'Ingresa un correo electrónico válido para tu historial holístico.' })
      };
    }

    let userToken = bearerToken;
    if (supabase.isSupabaseConfigured()) {
      const existingUser = await supabase.findUserByEmail(effectiveEmail);
      if (!decodedUser) {
        if (!customerPassword || customerPassword.length < 6) {
          return {
            statusCode: 400,
            headers,
            body: JSON.stringify({
              error: existingUser
                ? 'Ingresa tu contraseña (mínimo 6 caracteres) para continuar con tu cuenta holística.'
                : 'Crea una contraseña (mínimo 6 caracteres) para guardar tu Hoja de Vida Holística y continuar.'
            })
          };
        }
        if (existingUser) {
          if (!existingUser.password_hash) {
            await supabase.updateUserAccount(effectiveEmail, { newPassword: customerPassword });
          } else if (!supabase.verifyPassword(customerPassword, existingUser.password_hash)) {
            return {
              statusCode: 401,
              headers,
              body: JSON.stringify({
                error: 'La contraseña ingresada no coincide con la cuenta registrada para este correo.'
              })
            };
          }
        } else {
          await supabase.createHolisticUser({
            email: effectiveEmail,
            fullName: customerName,
            phone: customerPhone,
            password: customerPassword
          });
        }
        userToken = signUserToken(effectiveEmail);
      }

      if (serviceId === 'escritura-terapeutica-scanner') {
        const alreadyUsed = await supabase.hasUsedScannerOffer(effectiveEmail);
        if (alreadyUsed) {
          return {
            statusCode: 409,
            headers,
            body: JSON.stringify({
              error: 'La oferta especial de $33 USD aplica una sola vez por cuenta. Para continuar tu proceso sin empezar de cero, continúa con el plan mensual de $55 USD.',
              requiresUpgrade: true,
              upgradeProductId: 'escritura-terapeutica'
            })
          };
        }
      }
    }

    const resolved = await resolveAuthoritativeUsdPrice(serviceId);
    if (!resolved || !resolved.amountUSD || resolved.amountUSD <= 0) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'No se pudo determinar una tarifa USD válida para el servicio.' })
      };
    }

    const amountStr = Number(resolved.amountUSD).toFixed(2);
    const description = resolved.name.slice(0, 120);
    const internalRef = `CATA-PP-${serviceId.toUpperCase().slice(0, 8)}-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const orderPayload = {
      intent: 'CAPTURE',
      purchase_units: [
        {
          reference_id: serviceId.slice(0, 64),
          custom_id: internalRef.slice(0, 127),
          description,
          amount: {
            currency_code: 'USD',
            value: amountStr
          }
        }
      ],
      application_context: {
        brand_name: 'Catalina Arango · Trascendamos Juntos',
        shipping_preference: 'NO_SHIPPING',
        user_action: 'PAY_NOW'
      }
    };

    const ppRes = await paypalRequest('/v2/checkout/orders', {
      method: 'POST',
      body: orderPayload,
      requestId: internalRef
    });

    if (!ppRes.ok || !ppRes.data || !ppRes.data.id) {
      console.error('[PayPal Create Order] Error:', ppRes.status, JSON.stringify(ppRes.data).slice(0, 400));
      return {
        statusCode: 502,
        headers,
        body: JSON.stringify({ error: 'No fue posible iniciar la orden en PayPal. Intenta nuevamente.' })
      };
    }

    const paypalOrderId = String(ppRes.data.id);

    await supabase.recordPaymentOrder({
      userEmail: effectiveEmail,
      orderId: paypalOrderId,
      serviceId,
      serviceName: resolved.name,
      amount: Math.round(resolved.amountUSD),
      currency: 'USD',
      status: 'PENDING'
    });

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        ok: true,
        paypalOrderId,
        internalRef,
        amount: resolved.amountUSD,
        currency: 'USD',
        description,
        env: cfg.env,
        userToken,
        customer: {
          name: customerName,
          email: effectiveEmail,
          phone: customerPhone
        }
      })
    };
  } catch (err) {
    console.error('[PayPal Create Order] Excepción:', err.message);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'Error interno al crear la orden de PayPal.' })
    };
  }
};
