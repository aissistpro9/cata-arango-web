/**
 * Netlify Function: bold-checkout
 * Genera firma de integridad Bold: SHA256(orderId + amount + currency + secretKey)
 * - Lee precios autoritativos desde Supabase cms_state / data/cms.json (ignora amount del cliente).
 * - Valida cuenta holística (correo + contraseña o userToken) y la registra si es nueva.
 * - Aplica la regla de uso único para $33 USD (escritura-terapeutica-scanner).
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { loadLocalEnv, getCorsHeaders, sanitizeHeaderText, isValidEmail } = require('./_security');
const supabase = require('./_supabase');

loadLocalEnv();

const OFFICIAL_CATALOG = {
  'regreso-a-ti': {
    name: 'Regreso a Ti — Mentoría Individual (90 min)',
    priceUSD: 88,
    priceCOP: 360000,
    cmsUsdKey: 'mentorias_regreso_usd',
    cmsCopKey: 'mentorias_regreso_cop'
  },
  'proceso-despertar': {
    name: 'Proceso Despertar — 3 Sesiones / 3 Semanas',
    priceUSD: 222,
    priceCOP: 900000,
    cmsUsdKey: 'mentorias_despertar_usd',
    cmsCopKey: 'mentorias_despertar_cop'
  },
  'renacer-interno': {
    name: 'Renacer Interno VIP — 12 Sesiones / 3 Meses',
    priceUSD: 999,
    priceCOP: 4100000,
    cmsUsdKey: 'mentorias_renacer_usd',
    cmsCopKey: 'mentorias_renacer_cop'
  },
  'escritura-terapeutica': {
    name: 'Escritura Terapéutica & Sanación Consciente',
    priceUSD: 55,
    priceCOP: 225000,
    cmsUsdKey: 'escritura_terapeutica_usd',
    cmsUsdFallbackKey: 'mentorias_escritura_usd',
    cmsCopKey: 'escritura_terapeutica_cop',
    cmsCopFallbackKey: 'mentorias_escritura_cop'
  },
  'escritura-terapeutica-scanner': {
    name: 'Escritura Terapéutica — Oferta Especial Post-Escáner (Primer Mes)',
    priceUSD: 33,
    priceCOP: 135000,
    cmsUsdKey: 'escaner_oferta_usd',
    cmsUsdFallbackKey: 'escaner_oferta_precio',
    cmsCopKey: 'escaner_oferta_cop'
  },
  'membresia-memoria': {
    name: 'Membresía Memoria Sagrada (Nivel I)',
    priceUSD: 17,
    priceCOP: 70000,
    cmsUsdKey: 'comunidad_memoria_usd',
    cmsUsdFallbackKey: 'comunidad_nivel2_price',
    cmsCopKey: 'comunidad_memoria_cop'
  },
  'membresia-refugio': {
    name: 'Membresía El Refugio (Nivel II)',
    priceUSD: 45,
    priceCOP: 185000,
    cmsUsdKey: 'comunidad_refugio_usd',
    cmsUsdFallbackKey: 'comunidad_nivel3_price',
    cmsCopKey: 'comunidad_refugio_cop'
  },
  'membresia-santuario': {
    name: 'Membresía El Santuario (Nivel III VIP)',
    priceUSD: 297,
    priceCOP: 1200000,
    cmsUsdKey: 'comunidad_santuario_usd',
    cmsUsdFallbackKey: 'comunidad_nivel4_price',
    cmsCopKey: 'comunidad_santuario_cop'
  }
};

const USD_TO_COP_RATE = Number(process.env.USD_TO_COP_RATE) || 4100;

function parseServerPrice(rawValue) {
  if (rawValue === undefined || rawValue === null) return 0;
  const digits = String(rawValue).replace(/[^\d]/g, '');
  const parsed = parseInt(digits, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

async function resolveAuthoritativePrice(serviceId, currency) {
  const baseProduct = OFFICIAL_CATALOG[serviceId];
  if (!baseProduct) return null;

  let priceUSD = baseProduct.priceUSD;
  let priceCOP = baseProduct.priceCOP;

  try {
    let cmsData = await supabase.getCmsFromSupabase();
    if (!cmsData) {
      const cmsPath = path.resolve(__dirname, '..', '..', 'data', 'cms.json');
      if (fs.existsSync(cmsPath)) {
        cmsData = JSON.parse(fs.readFileSync(cmsPath, 'utf8'));
      }
    }
    const cms = (cmsData && cmsData.cms) || {};
    const overrideUsd =
      parseServerPrice(baseProduct.cmsUsdKey ? cms[baseProduct.cmsUsdKey] : 0) ||
      parseServerPrice(baseProduct.cmsUsdFallbackKey ? cms[baseProduct.cmsUsdFallbackKey] : 0);
    const overrideCop =
      parseServerPrice(baseProduct.cmsCopKey ? cms[baseProduct.cmsCopKey] : 0) ||
      parseServerPrice(baseProduct.cmsCopFallbackKey ? cms[baseProduct.cmsCopFallbackKey] : 0);

    if (overrideUsd > 0) {
      priceUSD = overrideUsd;
    }

    if (overrideCop > 0 && (overrideUsd === 0 || overrideUsd === baseProduct.priceUSD || overrideCop !== baseProduct.priceCOP)) {
      priceCOP = overrideCop;
    } else if (overrideUsd > 0 && overrideUsd !== baseProduct.priceUSD) {
      // Si se actualizó el precio USD desde /panel sin cambiar COP manualmente, sincronizar COP automáticamente
      priceCOP = Math.round((priceUSD * USD_TO_COP_RATE) / 1000) * 1000;
    }
  } catch (err) {
    console.warn('No se pudo leer override de precios:', err.message);
  }

  return {
    name: baseProduct.name,
    amount: currency === 'USD' ? priceUSD : priceCOP
  };
}

function getSigningSecret() {
  return (process.env.ADMIN_SESSION_SECRET || '').trim();
}

function signUserToken(email) {
  const secret = getSigningSecret();
  if (!secret) return '';
  const payload = Buffer.from(JSON.stringify({
    role: 'user',
    email: String(email).trim().toLowerCase(),
    iat: Date.now(),
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000
  })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyUserToken(token) {
  const secret = getSigningSecret();
  if (!secret || !token || typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const bufA = Buffer.from(sig, 'utf8');
  const bufB = Buffer.from(expected, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed || parsed.role !== 'user' || !parsed.email || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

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
    const identityKey = (process.env.BOLD_IDENTITY_KEY || '').trim();
    const secretKey = (process.env.BOLD_SECRET_KEY || '').trim();
    if (!identityKey || !secretKey) {
      return {
        statusCode: 503,
        headers,
        body: JSON.stringify({ error: 'Pasarela de pagos temporalmente no disponible por configuración.' })
      };
    }

    const payload = JSON.parse(event.body || '{}');
    const serviceId = typeof payload.serviceId === 'string' ? payload.serviceId.trim() : '';
    const currency = typeof payload.currency === 'string' ? payload.currency.trim().toUpperCase() : 'COP';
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

    if (currency !== 'COP' && currency !== 'USD') {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'Moneda no soportada. Usa COP o USD.' })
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

    const resolved = await resolveAuthoritativePrice(serviceId, currency);
    if (!resolved || !resolved.amount || resolved.amount <= 0) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'No se pudo determinar una tarifa válida para el servicio.' })
      };
    }

    const normalizedAmount = Math.round(resolved.amount);
    const timestamp = Date.now();
    const randomHex = crypto.randomBytes(4).toString('hex').toUpperCase();
    const orderId = `CATA-${serviceId.toUpperCase().slice(0, 8)}-${timestamp}-${randomHex}`;

    // Firma de integridad oficial Bold: SHA256(orderId + amount + currency + secretKey)
    const stringToSign = `${orderId}${normalizedAmount}${currency}${secretKey}`;
    const integritySignature = crypto.createHash('sha256').update(stringToSign).digest('hex');

    const description = resolved.name.slice(0, 100);

    await supabase.recordPaymentOrder({
      userEmail: effectiveEmail,
      orderId,
      serviceId,
      serviceName: resolved.name,
      amount: normalizedAmount,
      currency,
      status: 'PENDING'
    });

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        ok: true,
        orderId,
        amount: normalizedAmount,
        currency,
        apiKey: identityKey,
        integritySignature,
        description,
        userToken,
        customer: {
          name: customerName,
          email: effectiveEmail,
          phone: customerPhone
        }
      })
    };
  } catch (err) {
    console.error('Error generando orden Bold:', err);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'Error interno generando la orden de pago.' })
    };
  }
};
