/**
 * Módulo interno de integración PayPal REST API v2 (Orders + Webhooks)
 * - Soporta cambio limpio entre Sandbox y Live mediante PAYPAL_ENV=sandbox|live
 * - Nunca expone secretos al frontend
 * - Precios 100% autoritativos desde Supabase CMS / data/cms.json (en USD)
 * - Activación idempotente de pagos, membresías, notificaciones y correos SMTP
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { loadLocalEnv, sanitizeHeaderText, isValidEmail } = require('./_security');
const supabase = require('./_supabase');
const mailer = require('./_mailer');

loadLocalEnv();

const OFFICIAL_CATALOG = {
  'regreso-a-ti': {
    name: 'Regreso a Ti — Mentoría Individual (90 min)',
    priceUSD: 88,
    cmsUsdKey: 'mentorias_regreso_usd'
  },
  'proceso-despertar': {
    name: 'Proceso Despertar — 3 Sesiones / 3 Semanas',
    priceUSD: 222,
    cmsUsdKey: 'mentorias_despertar_usd'
  },
  'renacer-interno': {
    name: 'Renacer Interno VIP — 12 Sesiones / 3 Meses',
    priceUSD: 999,
    cmsUsdKey: 'mentorias_renacer_usd'
  },
  'escritura-terapeutica': {
    name: 'Escritura Terapéutica & Sanación Consciente',
    priceUSD: 55,
    cmsUsdKey: 'escritura_terapeutica_usd',
    cmsUsdFallbackKey: 'mentorias_escritura_usd'
  },
  'escritura-terapeutica-scanner': {
    name: 'Escritura Terapéutica — Oferta Especial Post-Escáner (Primer Mes)',
    priceUSD: 33,
    cmsUsdKey: 'escaner_oferta_usd',
    cmsUsdFallbackKey: 'escaner_oferta_precio'
  },
  'membresia-memoria': {
    name: 'Membresía Memoria Sagrada (Nivel I)',
    priceUSD: 17,
    cmsUsdKey: 'comunidad_memoria_usd',
    cmsUsdFallbackKey: 'comunidad_nivel2_price'
  },
  'membresia-refugio': {
    name: 'Membresía El Refugio (Nivel II)',
    priceUSD: 45,
    cmsUsdKey: 'comunidad_refugio_usd',
    cmsUsdFallbackKey: 'comunidad_nivel3_price'
  },
  'membresia-santuario': {
    name: 'Membresía El Santuario (Nivel III VIP)',
    priceUSD: 297,
    cmsUsdKey: 'comunidad_santuario_usd',
    cmsUsdFallbackKey: 'comunidad_nivel4_price'
  }
};

let cachedToken = {
  accessToken: '',
  expiresAt: 0,
  env: ''
};

function getPayPalConfig() {
  const rawEnv = String(process.env.PAYPAL_ENV || 'sandbox').trim().toLowerCase();
  const env = rawEnv === 'live' || rawEnv === 'production' ? 'live' : 'sandbox';

  const clientId = (
    env === 'live'
      ? (process.env.PAYPAL_LIVE_CLIENT_ID || process.env.PAYPAL_CLIENT_ID || '')
      : (process.env.PAYPAL_SANDBOX_CLIENT_ID || process.env.PAYPAL_CLIENT_ID || '')
  ).trim();

  const clientSecret = (
    env === 'live'
      ? (process.env.PAYPAL_LIVE_CLIENT_SECRET || process.env.PAYPAL_CLIENT_SECRET || '')
      : (process.env.PAYPAL_SANDBOX_CLIENT_SECRET || process.env.PAYPAL_CLIENT_SECRET || '')
  ).trim();

  const webhookId = (
    env === 'live'
      ? (process.env.PAYPAL_LIVE_WEBHOOK_ID || process.env.PAYPAL_WEBHOOK_ID || '')
      : (process.env.PAYPAL_SANDBOX_WEBHOOK_ID || process.env.PAYPAL_WEBHOOK_ID || '')
  ).trim();

  const apiBase = env === 'live'
    ? 'https://api-m.paypal.com'
    : 'https://api-m.sandbox.paypal.com';

  return {
    env,
    apiBase,
    clientId,
    clientSecret,
    webhookId,
    configured: Boolean(clientId && clientSecret)
  };
}

async function getPayPalAccessToken() {
  const cfg = getPayPalConfig();
  if (!cfg.configured) {
    throw new Error('PayPal no está configurado en el servidor.');
  }

  const now = Date.now();
  if (cachedToken.accessToken && cachedToken.env === cfg.env && now < cachedToken.expiresAt - 60000) {
    return cachedToken.accessToken;
  }

  const basicAuth = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64');
  const res = await fetch(`${cfg.apiBase}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json'
    },
    body: 'grant_type=client_credentials'
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'No se pudo autenticar con PayPal.');
  }

  const expiresInMs = (Number(data.expires_in) || 300) * 1000;
  cachedToken = {
    accessToken: data.access_token,
    expiresAt: now + expiresInMs,
    env: cfg.env
  };

  return cachedToken.accessToken;
}

async function paypalRequest(endpoint, { method = 'GET', body = null, requestId = '' } = {}) {
  const cfg = getPayPalConfig();
  const token = await getPayPalAccessToken();
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    Accept: 'application/json'
  };
  if (requestId) {
    headers['PayPal-Request-Id'] = requestId;
  }

  const res = await fetch(`${cfg.apiBase}${endpoint}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });

  const text = await res.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }

  return { ok: res.ok, status: res.status, data: json };
}

function parseServerPrice(rawValue) {
  if (rawValue === undefined || rawValue === null) return 0;
  const digits = String(rawValue).replace(/[^\d]/g, '');
  const parsed = parseInt(digits, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

async function resolveAuthoritativeUsdPrice(serviceId) {
  const baseProduct = OFFICIAL_CATALOG[serviceId];
  if (!baseProduct) return null;

  let priceUSD = baseProduct.priceUSD;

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

    if (overrideUsd > 0) {
      priceUSD = overrideUsd;
    }
  } catch (err) {
    console.warn('[PayPal] No se pudo leer override de precios:', err.message);
  }

  return {
    name: baseProduct.name,
    amountUSD: Number(priceUSD)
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

function recordPaymentAudit(entry) {
  try {
    const auditFile = path.resolve(__dirname, '..', '..', 'data', 'payments-audit.jsonl');
    const dir = path.dirname(auditFile);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.appendFileSync(auditFile, JSON.stringify({
      timestamp: new Date().toISOString(),
      ...entry
    }) + '\n', 'utf8');
  } catch (err) {
    console.warn('[PayPal] No se pudo registrar auditoría de pago:', err.message);
  }
}

/**
 * Activa de forma idempotente un pago PayPal aprobado en Supabase,
 * crea la notificación in-app y envía el correo SMTP de confirmación.
 */
async function activateApprovedPayPalOrder({ orderId, captureId = '', payerEmail = '' }) {
  const payment = await supabase.getPaymentByOrderId(orderId);
  if (!payment) {
    return { found: false, alreadyProcessed: false, payment: null };
  }

  if (String(payment.status || '').toUpperCase() === 'APPROVED') {
    return { found: true, alreadyProcessed: true, payment };
  }

  await supabase.updatePaymentOrderStatus(orderId, 'APPROVED');

  recordPaymentAudit({
    gateway: 'paypal',
    eventType: 'PAYMENT.CAPTURE.COMPLETED',
    reference: orderId,
    captureId,
    amount: payment.amount,
    currency: payment.currency || 'USD',
    userEmail: payment.user_email,
    payerEmail
  });

  if (payment.user_email && payment.service_id) {
    const enrollment = await supabase.upsertEnrollment({
      userEmail: payment.user_email,
      serviceId: payment.service_id,
      serviceName: payment.service_name || '',
      status: 'active',
      source: 'paypal',
      notes: `Activado automáticamente vía PayPal (Orden: ${orderId}${captureId ? ` · Captura: ${captureId}` : ''})`
    });

    await supabase.createNotification({
      userEmail: payment.user_email,
      type: 'subscription_activated',
      title: `Acceso activado · ${payment.service_name || payment.service_id}`,
      message: 'Tu pago vía PayPal fue confirmado y tus accesos ya están activos en Mi Espacio Holístico.',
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

  return { found: true, alreadyProcessed: false, payment };
}

function isSafePayPalCertUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'api.paypal.com' ||
      host === 'api.sandbox.paypal.com' ||
      host.endsWith('.paypal.com');
  } catch {
    return false;
  }
}

module.exports = {
  OFFICIAL_CATALOG,
  getPayPalConfig,
  getPayPalAccessToken,
  paypalRequest,
  resolveAuthoritativeUsdPrice,
  signUserToken,
  verifyUserToken,
  recordPaymentAudit,
  activateApprovedPayPalOrder,
  isSafePayPalCertUrl,
  sanitizeHeaderText,
  isValidEmail
};
