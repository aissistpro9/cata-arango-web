/**
 * Netlify Function: bold-checkout
 * Genera la firma de integridad obligatoria de Bold: SHA256(orderId + amount + currency + secretKey)
 * Seguridad: el catálogo y las tarifas se validan autoritativamente en el servidor.
 */

const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomBytes } = require('node:crypto');
const { loadLocalEnv, getCorsHeaders, sanitizeHeaderText, isValidEmail } = require('./_security');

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
    cmsCopKey: 'escritura_terapeutica_cop'
  },
  'escritura-terapeutica-scanner': {
    name: 'Escritura Terapéutica — Oferta Especial Post-Escáner',
    priceUSD: 20,
    priceCOP: 82000
  },
  'membresia-memoria': {
    name: 'Membresía Memoria Sagrada (Nivel II)',
    priceUSD: 17,
    priceCOP: 70000
  },
  'membresia-refugio': {
    name: 'Membresía El Refugio (Nivel III)',
    priceUSD: 45,
    priceCOP: 185000
  },
  'membresia-santuario': {
    name: 'Membresía El Santuario (Nivel IV VIP)',
    priceUSD: 99,
    priceCOP: 400000
  }
};

function parseServerPrice(rawValue) {
  if (rawValue === undefined || rawValue === null) return 0;
  const digits = String(rawValue).replace(/[^\d]/g, '');
  const parsed = parseInt(digits, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function resolveAuthoritativePrice(serviceId, currency) {
  const baseProduct = OFFICIAL_CATALOG[serviceId];
  if (!baseProduct) return null;

  let priceUSD = baseProduct.priceUSD;
  let priceCOP = baseProduct.priceCOP;

  try {
    const cmsPath = path.resolve(__dirname, '..', '..', 'data', 'cms.json');
    if (fs.existsSync(cmsPath)) {
      const cmsData = JSON.parse(fs.readFileSync(cmsPath, 'utf8'));
      const cms = (cmsData && cmsData.cms) || {};
      if (baseProduct.cmsUsdKey) {
        const overrideUsd = parseServerPrice(cms[baseProduct.cmsUsdKey]);
        if (overrideUsd > 0) priceUSD = overrideUsd;
      }
      if (baseProduct.cmsCopKey) {
        const overrideCop = parseServerPrice(cms[baseProduct.cmsCopKey]);
        if (overrideCop > 0) priceCOP = overrideCop;
      }
    }
  } catch (err) {
    console.warn('No se pudo leer override de precios en cms.json:', err.message);
  }

  return {
    name: baseProduct.name,
    amount: currency === 'USD' ? priceUSD : priceCOP
  };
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

    if (customerEmail && !isValidEmail(customerEmail)) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'El correo electrónico ingresado no es válido.' })
      };
    }

    const resolved = resolveAuthoritativePrice(serviceId, currency);
    if (!resolved || !resolved.amount || resolved.amount <= 0) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'No se pudo determinar una tarifa válida para el servicio.' })
      };
    }

    const normalizedAmount = Math.round(resolved.amount);
    const timestamp = Date.now();
    const randomHex = randomBytes(4).toString('hex').toUpperCase();
    const orderId = `CATA-${serviceId.toUpperCase().slice(0, 8)}-${timestamp}-${randomHex}`;

    // Firma de integridad oficial Bold: SHA256(orderId + amount + currency + secretKey)
    const stringToSign = `${orderId}${normalizedAmount}${currency}${secretKey}`;
    const integritySignature = createHash('sha256').update(stringToSign).digest('hex');

    const description = resolved.name.slice(0, 100);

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
        customer: {
          name: customerName,
          email: customerEmail,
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
