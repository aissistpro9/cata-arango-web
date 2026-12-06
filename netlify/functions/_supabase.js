/**
 * Cliente HTTP ligero para Supabase (PostgreSQL REST + Storage)
 * Usa fetch nativo de Node 20 y crypto.scryptSync sin dependencias externas.
 */

const crypto = require('node:crypto');
const path = require('node:path');
const { loadLocalEnv } = require('./_security');

loadLocalEnv();

function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return { url, serviceKey, enabled: Boolean(url && serviceKey) };
}

function isSupabaseConfigured() {
  return getSupabaseConfig().enabled;
}

async function sbFetch(apiPath, options = {}) {
  const { url, serviceKey, enabled } = getSupabaseConfig();
  if (!enabled) throw new Error('Supabase no configurado');
  const headers = Object.assign(
    {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json'
    },
    options.headers || {}
  );
  const res = await fetch(`${url}${apiPath}`, Object.assign({}, options, { headers }));
  return res;
}

// ============================================================================
// CMS STATE
// ============================================================================
async function getCmsFromSupabase() {
  if (!isSupabaseConfigured()) return null;
  try {
    const res = await sbFetch('/rest/v1/cms_state?id=eq.main&select=data,updated_at', {
      method: 'GET'
    });
    if (!res.ok) return null;
    const rows = await res.json();
    if (Array.isArray(rows) && rows.length > 0 && rows[0].data) {
      return rows[0].data;
    }
    return null;
  } catch (err) {
    console.warn('Error leyendo cms_state en Supabase:', err.message);
    return null;
  }
}

async function saveCmsToSupabase(data) {
  if (!isSupabaseConfigured()) return false;
  try {
    const res = await sbFetch('/rest/v1/cms_state?on_conflict=id', {
      method: 'POST',
      headers: {
        Prefer: 'resolution=merge-duplicates,return=minimal'
      },
      body: JSON.stringify({
        id: 'main',
        data,
        updated_at: new Date().toISOString()
      })
    });
    return res.ok;
  } catch (err) {
    console.warn('Error guardando cms_state en Supabase:', err.message);
    return false;
  }
}

// ============================================================================
// SUPABASE STORAGE (IMÁGENES DEL PANEL DE AUTOGESTIÓN)
// ============================================================================
async function uploadImageToSupabase({ filename, contentType, base64 }) {
  const { url, serviceKey, enabled } = getSupabaseConfig();
  if (!enabled) throw new Error('Supabase Storage no configurado');

  const allowedTypes = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif'
  };
  const normType = String(contentType || '').toLowerCase().trim();
  const ext = allowedTypes[normType];
  if (!ext) {
    throw new Error('Formato de imagen no permitido. Usa JPG, PNG, WebP o GIF.');
  }

  const cleanBase64 = String(base64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (!buffer.length || buffer.length > 4 * 1024 * 1024) {
    throw new Error('La imagen supera el límite de 4 MB o está vacía.');
  }

  const baseName = path.basename(String(filename || 'imagen'), path.extname(String(filename || 'imagen')))
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 48) || 'imagen';

  const objectName = `uploads/${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${baseName}${ext}`;
  const res = await fetch(`${url}/storage/v1/object/cms-images/${objectName}`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': normType,
      'x-upsert': 'true'
    },
    body: buffer
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Error subiendo imagen a Supabase (${res.status}): ${errText.slice(0, 150)}`);
  }

  return `${url}/storage/v1/object/public/cms-images/${objectName}`;
}

// ============================================================================
// USUARIOS HOLÍSTICOS (CORREO + CONTRASEÑA PARA HOJA DE VIDA Y PAGOS)
// ============================================================================
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!password || !storedHash || !storedHash.includes(':')) return false;
  const [salt, hexHash] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(hexHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

async function findUserByEmail(email) {
  if (!isSupabaseConfigured() || !email) return null;
  const cleanEmail = String(email).trim().toLowerCase();
  const res = await sbFetch(
    `/rest/v1/holistic_users?email=eq.${encodeURIComponent(cleanEmail)}&select=id,email,full_name,phone,password_hash,created_at&limit=1`,
    { method: 'GET' }
  );
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function createHolisticUser({ email, fullName = '', phone = '', password }) {
  const cleanEmail = String(email).trim().toLowerCase();
  const passwordHash = hashPassword(password);
  const res = await sbFetch('/rest/v1/holistic_users', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      email: cleanEmail,
      full_name: String(fullName || '').trim(),
      phone: String(phone || '').trim(),
      password_hash: passwordHash
    })
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`No se pudo crear la cuenta holística (${res.status}): ${errText.slice(0, 150)}`);
  }
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

// ============================================================================
// PAGOS Y REGLA ÚNICA DE $33 USD (OFERTA POST-ESCÁNER)
// ============================================================================
async function hasUsedScannerOffer(email) {
  if (!isSupabaseConfigured() || !email) return false;
  const cleanEmail = String(email).trim().toLowerCase();
  const res = await sbFetch(
    `/rest/v1/holistic_payments?user_email=eq.${encodeURIComponent(cleanEmail)}&service_id=eq.escritura-terapeutica-scanner&status=eq.APPROVED&select=id&limit=1`,
    { method: 'GET' }
  );
  if (!res.ok) return false;
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0;
}

async function recordPaymentOrder({ userEmail, orderId, serviceId, serviceName, amount, currency, status = 'PENDING' }) {
  if (!isSupabaseConfigured()) return null;
  const res = await sbFetch('/rest/v1/holistic_payments', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      user_email: String(userEmail || '').trim().toLowerCase(),
      order_id: String(orderId),
      service_id: String(serviceId),
      service_name: String(serviceName || ''),
      amount: Number(amount),
      currency: String(currency || 'COP'),
      status: String(status)
    })
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    console.warn('Warn registrando pago en Supabase:', res.status, t.slice(0, 120));
    return null;
  }
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function updatePaymentOrderStatus(orderId, status) {
  if (!isSupabaseConfigured() || !orderId) return false;
  const res = await sbFetch(
    `/rest/v1/holistic_payments?order_id=eq.${encodeURIComponent(String(orderId))}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ status: String(status) })
    }
  );
  return res.ok;
}

// ============================================================================
// QUIZ DE ARQUETIPOS Y HOJA DE VIDA HOLÍSTICA
// ============================================================================
async function saveArchetypeQuizResult({ userEmail = '', userName = '', predominantArchetype, scores, answers = null }) {
  if (!isSupabaseConfigured()) return null;
  const res = await sbFetch('/rest/v1/archetype_quiz_results', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      user_email: userEmail ? String(userEmail).trim().toLowerCase() : null,
      user_name: userName ? String(userName).trim() : null,
      predominant_archetype: String(predominantArchetype),
      scores: scores || {},
      answers: answers || null
    })
  });
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function saveScannerResult({ userEmail = '', userName = '', detectedPattern }) {
  if (!isSupabaseConfigured()) return null;
  const res = await sbFetch('/rest/v1/scanner_results', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      user_email: userEmail ? String(userEmail).trim().toLowerCase() : null,
      user_name: userName ? String(userName).trim() : null,
      detected_pattern: String(detectedPattern)
    })
  });
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function getHolisticProfile(email) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const user = await findUserByEmail(cleanEmail);
  if (!user) return null;

  const [payRes, quizRes, scanRes] = await Promise.all([
    sbFetch(`/rest/v1/holistic_payments?user_email=eq.${encodeURIComponent(cleanEmail)}&order=created_at.desc&select=order_id,service_id,service_name,amount,currency,status,created_at`, { method: 'GET' }),
    sbFetch(`/rest/v1/archetype_quiz_results?user_email=eq.${encodeURIComponent(cleanEmail)}&order=created_at.desc&select=id,predominant_archetype,scores,created_at`, { method: 'GET' }),
    sbFetch(`/rest/v1/scanner_results?user_email=eq.${encodeURIComponent(cleanEmail)}&order=created_at.desc&select=id,detected_pattern,created_at`, { method: 'GET' })
  ]);

  const payments = payRes.ok ? await payRes.json() : [];
  const archetypes = quizRes.ok ? await quizRes.json() : [];
  const scanners = scanRes.ok ? await scanRes.json() : [];
  const usedScannerOffer = Array.isArray(payments) && payments.some(
    p => p.service_id === 'escritura-terapeutica-scanner' && p.status === 'APPROVED'
  );

  return {
    user: {
      id: user.id,
      email: user.email,
      fullName: user.full_name || '',
      phone: user.phone || '',
      createdAt: user.created_at
    },
    usedScannerOffer,
    payments: Array.isArray(payments) ? payments : [],
    archetypes: Array.isArray(archetypes) ? archetypes : [],
    scanners: Array.isArray(scanners) ? scanners : []
  };
}

module.exports = {
  isSupabaseConfigured,
  getCmsFromSupabase,
  saveCmsToSupabase,
  uploadImageToSupabase,
  hashPassword,
  verifyPassword,
  findUserByEmail,
  createHolisticUser,
  hasUsedScannerOffer,
  recordPaymentOrder,
  updatePaymentOrderStatus,
  saveArchetypeQuizResult,
  saveScannerResult,
  getHolisticProfile
};
