/**
 * Cliente HTTP ligero para Supabase (PostgreSQL REST + Storage)
 * Usa fetch nativo de Node 20 y crypto.scryptSync sin dependencias externas.
 */

const crypto = require('node:crypto');
const path = require('node:path');
const { loadLocalEnv } = require('./_security');

loadLocalEnv();

const COMMUNITY_CHANNELS = [
  {
    slug: 'anuncios',
    name: 'Anuncios & Rituales Oficiales',
    description: 'Novedades, lanzamientos, horarios en vivo y rituales mensuales publicados por Catalina Arango.',
    requiredService: 'free',
    adminOnlyPost: true,
    icon: 'campaign'
  },
  {
    slug: 'despertar-gratuito',
    name: 'El Despertar · Comunidad Abierta',
    description: 'Nivel 0 Gratuito: presenta tu arquetipo del mes, comparte reflexiones y acompaña a otras almas.',
    requiredService: 'free',
    adminOnlyPost: false,
    icon: 'wb_sunny'
  },
  {
    slug: 'escritura-arquetipos',
    name: 'Escritura Terapéutica & Arquetipos',
    description: 'Círculo de quienes trabajan la guía mensual de escritura terapéutica según arquetipo.',
    requiredService: 'escritura-terapeutica',
    adminOnlyPost: false,
    icon: 'edit_note'
  },
  {
    slug: 'memoria-sagrada',
    name: 'Nivel I · Memoria Sagrada',
    description: 'Espacio de integración para audios semanales y trabajo de diálogo interno.',
    requiredService: 'membresia-memoria',
    adminOnlyPost: false,
    icon: 'auto_awesome'
  },
  {
    slug: 'el-refugio',
    name: 'Nivel II · El Refugio',
    description: 'Círculos quincenales, integración de sombra y acompañamiento continuo en tribu.',
    requiredService: 'membresia-refugio',
    adminOnlyPost: false,
    icon: 'diversity_3'
  },
  {
    slug: 'santuario-vip',
    name: 'Nivel III · El Santuario VIP',
    description: 'Contenedor VIP con acceso total al ecosistema, sesiones en vivo y seguimiento cercano.',
    requiredService: 'membresia-santuario',
    adminOnlyPost: false,
    icon: 'workspace_premium'
  }
];

const MONTHLY_SERVICES = new Set([
  'membresia-memoria',
  'membresia-refugio',
  'membresia-santuario',
  'sanacion-consciente',
  'escritura-terapeutica',
  'escritura-terapeutica-scanner'
]);

const PAID_SERVICES = new Set([
  'membresia-memoria',
  'membresia-refugio',
  'membresia-santuario',
  'sanacion-consciente',
  'escritura-terapeutica',
  'escritura-terapeutica-scanner',
  'regreso-a-ti',
  'proceso-despertar',
  'renacer-interno'
]);

const SERVICE_LABELS = {
  free: 'Nivel 0 · El Despertar (Gratuito)',
  'escritura-terapeutica': 'Escritura Terapéutica & Sanación Consciente',
  'escritura-terapeutica-scanner': 'Escritura Terapéutica (Oferta Escáner)',
  'membresia-memoria': 'Nivel I · Memoria Sagrada',
  'membresia-refugio': 'Nivel II · El Refugio',
  'membresia-santuario': 'Nivel III · El Santuario VIP',
  'regreso-a-ti': 'Mentoría · Regreso a Ti (1 a 1)',
  'proceso-despertar': 'Mentoría · Proceso Despertar (3 Semanas)',
  'renacer-interno': 'VIP · Renacer Interno (3 Meses)'
};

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
  return fetch(`${url}${apiPath}`, Object.assign({}, options, { headers }));
}

// ============================================================================
// CMS STATE
// ============================================================================
async function getCmsFromSupabase() {
  if (!isSupabaseConfigured()) return null;
  try {
    const res = await sbFetch('/rest/v1/cms_state?id=eq.main&select=data,updated_at', { method: 'GET' });
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) && rows.length > 0 && rows[0].data ? rows[0].data : null;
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
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ id: 'main', data, updated_at: new Date().toISOString() })
    });
    return res.ok;
  } catch (err) {
    console.warn('Error guardando cms_state en Supabase:', err.message);
    return false;
  }
}

// ============================================================================
// SUPABASE STORAGE (IMÁGENES CMS Y RECURSOS HOLÍSTICOS)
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

async function uploadResourceToSupabase({ filename, contentType, base64 }) {
  const { url, serviceKey, enabled } = getSupabaseConfig();
  if (!enabled) throw new Error('Supabase Storage no configurado');

  const allowedTypes = {
    'application/pdf': '.pdf',
    'audio/mpeg': '.mp3',
    'audio/mp3': '.mp3',
    'audio/mp4': '.m4a',
    'audio/x-m4a': '.m4a',
    'audio/wav': '.wav',
    'audio/ogg': '.ogg',
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'video/mp4': '.mp4',
    'video/webm': '.webm',
    'video/quicktime': '.mov',
    'audio/webm': '.webm',
    'audio/aac': '.aac'
  };
  const normType = String(contentType || '').toLowerCase().trim().split(';')[0];
  const ext = allowedTypes[normType];
  if (!ext) {
    throw new Error('Formato no permitido. Sube PDF, Audio (MP3/M4A/WAV/OGG/WEBM), Video (MP4/WEBM) o Imagen.');
  }

  const cleanBase64 = String(base64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (!buffer.length || buffer.length > 50 * 1024 * 1024) {
    throw new Error('El archivo supera el límite de 50 MB o está vacío.');
  }

  const baseName = path.basename(String(filename || 'recurso'), path.extname(String(filename || 'recurso')))
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 56) || 'recurso';

  const objectName = `library/${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${baseName}${ext}`;
  const res = await fetch(`${url}/storage/v1/object/holistic-resources/${objectName}`, {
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
    throw new Error(`Error subiendo recurso (${res.status}): ${errText.slice(0, 150)}`);
  }

  return `${url}/storage/v1/object/public/holistic-resources/${objectName}`;
}

// ============================================================================
// USUARIOS HOLÍSTICOS (CORREO, USUARIO Y GOOGLE OAUTH)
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

function normalizeUsername(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, '')
    .slice(0, 36);
}

async function findUserByEmail(email) {
  if (!isSupabaseConfigured() || !email) return null;
  const cleanEmail = String(email).trim().toLowerCase();
  const res = await sbFetch(
    `/rest/v1/holistic_users?email=eq.${encodeURIComponent(cleanEmail)}&select=id,email,username,full_name,phone,password_hash,google_sub,avatar_url,bio,created_at&limit=1`,
    { method: 'GET' }
  );
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function findUserByUsername(username) {
  const clean = normalizeUsername(username);
  if (!isSupabaseConfigured() || !clean) return null;
  const res = await sbFetch(
    `/rest/v1/holistic_users?username=ilike.${encodeURIComponent(clean)}&select=id,email,username,full_name,phone,password_hash,google_sub,avatar_url,bio,created_at&limit=1`,
    { method: 'GET' }
  );
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function findUserByIdentifier(identifier) {
  const clean = String(identifier || '').trim().toLowerCase();
  if (!clean) return null;
  if (clean.includes('@')) return findUserByEmail(clean);
  return findUserByUsername(clean);
}

async function generateUniqueUsername(seedText, email) {
  const seedBase = normalizeUsername(seedText || String(email || '').split('@')[0] || 'alma') || 'alma';
  let candidate = seedBase.slice(0, 24);
  const existing = await findUserByUsername(candidate);
  if (!existing) return candidate;
  candidate = `${seedBase.slice(0, 18)}_${crypto.randomBytes(2).toString('hex')}`;
  return candidate;
}

async function createHolisticUser({ email, fullName = '', phone = '', password = '', username = '', googleSub = '', avatarUrl = '' }) {
  const cleanEmail = String(email).trim().toLowerCase();
  const finalUsername = username ? normalizeUsername(username) : await generateUniqueUsername(fullName, cleanEmail);
  const passwordHash = password ? hashPassword(password) : null;
  const payload = {
    email: cleanEmail,
    username: finalUsername || null,
    full_name: String(fullName || '').trim(),
    phone: String(phone || '').trim(),
    password_hash: passwordHash,
    google_sub: googleSub ? String(googleSub).trim() : null,
    avatar_url: avatarUrl ? String(avatarUrl).trim() : null
  };

  const res = await sbFetch('/rest/v1/holistic_users', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`No se pudo crear la cuenta holística (${res.status}): ${errText.slice(0, 150)}`);
  }
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function upsertGoogleUser({ email, fullName = '', googleSub = '', avatarUrl = '' }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const existing = await findUserByEmail(cleanEmail);
  if (existing) {
    const patch = {
      google_sub: googleSub || existing.google_sub || null,
      avatar_url: avatarUrl || existing.avatar_url || null
    };
    if (!existing.full_name && fullName) patch.full_name = String(fullName).trim();
    if (!existing.username) patch.username = await generateUniqueUsername(fullName, cleanEmail);
    const res = await sbFetch(
      `/rest/v1/holistic_users?email=eq.${encodeURIComponent(cleanEmail)}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(patch)
      }
    );
    if (res.ok) {
      const rows = await res.json();
      if (Array.isArray(rows) && rows[0]) return rows[0];
    }
    return Object.assign({}, existing, patch);
  }
  return createHolisticUser({ email: cleanEmail, fullName, googleSub, avatarUrl });
}

async function updateUserAccount(email, { fullName, phone, username, bio, newPassword }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const patch = {};
  if (fullName !== undefined) patch.full_name = String(fullName).trim().slice(0, 120);
  if (phone !== undefined) patch.phone = String(phone).trim().slice(0, 40);
  if (bio !== undefined) patch.bio = String(bio).trim().slice(0, 400);
  if (username !== undefined && String(username).trim()) {
    const cleanUser = normalizeUsername(username);
    if (cleanUser.length < 3) throw new Error('El nombre de usuario debe tener al menos 3 caracteres.');
    const owner = await findUserByUsername(cleanUser);
    if (owner && owner.email !== cleanEmail) {
      throw new Error('Ese nombre de usuario ya está en uso por otra cuenta.');
    }
    patch.username = cleanUser;
  }
  if (newPassword !== undefined && String(newPassword).length > 0) {
    if (String(newPassword).length < 6) throw new Error('La nueva contraseña debe tener al menos 6 caracteres.');
    patch.password_hash = hashPassword(newPassword);
  }
  if (Object.keys(patch).length === 0) return findUserByEmail(cleanEmail);

  const res = await sbFetch(
    `/rest/v1/holistic_users?email=eq.${encodeURIComponent(cleanEmail)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(patch)
    }
  );
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`No se pudo actualizar la cuenta (${res.status}): ${t.slice(0, 120)}`);
  }
  const rows = await res.json();
  return Array.isArray(rows) && rows[0] ? rows[0] : findUserByEmail(cleanEmail);
}

// ============================================================================
// PERMISOS POR SERVICIO (ENTITLEMENTS) Y MEMBRESÍAS
// ============================================================================
function computeUserEntitlements(payments = [], enrollments = []) {
  const activeSet = new Set(['free']);
  const now = Date.now();
  const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

  const enrollmentByService = new Map();
  for (const en of enrollments) {
    if (en && en.service_id && !enrollmentByService.has(en.service_id)) {
      enrollmentByService.set(en.service_id, en);
    }
  }

  const grantWithHierarchy = (svc) => {
    if (!svc) return;
    activeSet.add(svc);
    if (svc === 'escritura-terapeutica-scanner') {
      activeSet.add('escritura-terapeutica');
    }
    if (svc === 'membresia-refugio') {
      activeSet.add('membresia-memoria');
    }
    if (svc === 'membresia-santuario') {
      activeSet.add('membresia-refugio');
      activeSet.add('membresia-memoria');
      activeSet.add('escritura-terapeutica');
    }
  };

  for (const p of payments) {
    if (!p || p.status !== 'APPROVED' || !p.service_id) continue;
    if (MONTHLY_SERVICES.has(p.service_id)) {
      const enr = enrollmentByService.get(p.service_id);
      if (enr) {
        if (enr.status === 'active' && (!enr.expires_at || Date.parse(enr.expires_at) > now)) {
          grantWithHierarchy(p.service_id);
        }
      } else {
        const paidAt = Date.parse(p.created_at || 0);
        if (paidAt && now - paidAt <= THIRTY_DAYS_MS) {
          grantWithHierarchy(p.service_id);
        }
      }
    } else {
      grantWithHierarchy(p.service_id);
    }
  }

  for (const en of enrollments) {
    if (en && en.status === 'active' && en.service_id) {
      if (!en.expires_at || Date.parse(en.expires_at) > now) {
        grantWithHierarchy(en.service_id);
      }
    }
  }

  let communityRole = 'member';
  if (activeSet.has('membresia-santuario') || activeSet.has('renacer-interno')) {
    communityRole = 'vip';
  } else if (
    activeSet.has('membresia-refugio') ||
    activeSet.has('membresia-memoria') ||
    activeSet.has('sanacion-consciente') ||
    activeSet.has('escritura-terapeutica')
  ) {
    communityRole = 'paid';
  }

  const hasPaidAccess = Array.from(activeSet).some(svc => PAID_SERVICES.has(svc));

  const allowedChannels = COMMUNITY_CHANNELS
    .filter(ch => activeSet.has(ch.requiredService))
    .map(ch => ch.slug);

  return {
    activeServices: Array.from(activeSet),
    communityRole,
    hasPaidAccess,
    allowedChannels
  };
}

// ============================================================================
// PAGOS, INSCRIPCIONES Y REGLA ÚNICA DE $33 USD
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

async function getPaymentByOrderId(orderId) {
  if (!isSupabaseConfigured() || !orderId) return null;
  const res = await sbFetch(
    `/rest/v1/holistic_payments?order_id=eq.${encodeURIComponent(String(orderId))}&limit=1`,
    { method: 'GET' }
  );
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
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

async function upsertEnrollment({
  userEmail,
  serviceId,
  serviceName = '',
  status = 'active',
  source = 'manual',
  notes = '',
  expiresAt = null,
  autoRenew = true
}) {
  if (!isSupabaseConfigured()) return null;
  const cleanEmail = String(userEmail || '').trim().toLowerCase();
  const cleanService = String(serviceId || '').trim();
  if (!cleanEmail || !cleanService) throw new Error('Correo y servicio requeridos.');

  let computedExpires = expiresAt;
  if (!computedExpires && status === 'active' && MONTHLY_SERVICES.has(cleanService)) {
    computedExpires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  }

  const body = {
    user_email: cleanEmail,
    service_id: cleanService,
    service_name: serviceName || SERVICE_LABELS[cleanService] || cleanService,
    status: status || 'active',
    source: source || 'manual',
    notes: notes || null,
    auto_renew: autoRenew !== false
  };
  if (computedExpires) body.expires_at = computedExpires;
  if (status === 'active') body.cancelled_at = null;

  const res = await sbFetch('/rest/v1/holistic_enrollments?on_conflict=user_email,service_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`No se pudo asignar el servicio (${res.status}): ${t.slice(0, 120)}`);
  }
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function cancelUserEnrollment(id, userEmail) {
  if (!isSupabaseConfigured() || !id || !userEmail) return null;
  const cleanEmail = String(userEmail).trim().toLowerCase();
  const res = await sbFetch(
    `/rest/v1/holistic_enrollments?id=eq.${encodeURIComponent(String(id))}&user_email=eq.${encodeURIComponent(cleanEmail)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        auto_renew: false,
        cancelled_at: new Date().toISOString()
      })
    }
  );
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

async function reconcileExpiredEnrollments(filterEmail = '') {
  if (!isSupabaseConfigured()) return [];
  const nowIso = new Date().toISOString();
  let query = `/rest/v1/holistic_enrollments?status=eq.active&expires_at=lt.${encodeURIComponent(nowIso)}&select=*`;
  if (filterEmail) {
    query += `&user_email=eq.${encodeURIComponent(String(filterEmail).trim().toLowerCase())}`;
  }
  const res = await sbFetch(query, { method: 'GET' });
  if (!res.ok) return [];
  const expiredRows = await res.json();
  if (!Array.isArray(expiredRows) || expiredRows.length === 0) return [];

  const expiredDone = [];
  for (const row of expiredRows) {
    const pRes = await sbFetch(`/rest/v1/holistic_enrollments?id=eq.${encodeURIComponent(row.id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ status: 'expired' })
    });
    if (pRes.ok) {
      expiredDone.push(row);
      await createNotification({
        userEmail: row.user_email,
        type: 'subscription_expired',
        title: `Tu ciclo mensual finalizó · ${row.service_name || row.service_id}`,
        message: 'Tu período de 30 días venció y los canales pagos se pausaron automáticamente. Renueva cuando desees retomar.',
        linkUrl: '/comunidad'
      });
    }
  }
  return expiredDone;
}

async function deleteEnrollment(id) {
  if (!isSupabaseConfigured() || !id) return false;
  const res = await sbFetch(`/rest/v1/holistic_enrollments?id=eq.${encodeURIComponent(String(id))}`, {
    method: 'DELETE'
  });
  return res.ok;
}

// ============================================================================
// QUIZ, ESCÁNER, BITÁCORA MENSUAL, RECURSOS, NOTAS CLÍNICAS Y VIDEOLLAMADAS
// ============================================================================
async function saveArchetypeQuizResult({ userEmail = '', userName = '', predominantArchetype, scores, answers = null, monthKey = '', guideData = null }) {
  if (!isSupabaseConfigured()) return null;
  const now = new Date();
  const mKey = monthKey || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const res = await sbFetch('/rest/v1/archetype_quiz_results', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      user_email: userEmail ? String(userEmail).trim().toLowerCase() : null,
      user_name: userName ? String(userName).trim() : null,
      predominant_archetype: String(predominantArchetype),
      scores: scores || {},
      answers: answers || null,
      month_key: mKey,
      guide_data: guideData || null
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

async function saveJournalEntry({ id = '', userEmail, monthKey, archetype = '', entryType = 'guia_mensual', promptTitle = '', content }) {
  if (!isSupabaseConfigured()) return null;
  const cleanEmail = String(userEmail || '').trim().toLowerCase();
  if (id) {
    const res = await sbFetch(
      `/rest/v1/holistic_journal_entries?id=eq.${encodeURIComponent(id)}&user_email=eq.${encodeURIComponent(cleanEmail)}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          content: String(content || ''),
          prompt_title: String(promptTitle || ''),
          archetype: archetype ? String(archetype) : null,
          updated_at: new Date().toISOString()
        })
      }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) ? rows[0] : rows;
  }

  const res = await sbFetch('/rest/v1/holistic_journal_entries', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      user_email: cleanEmail,
      month_key: String(monthKey),
      archetype: archetype ? String(archetype) : null,
      entry_type: String(entryType || 'guia_mensual'),
      prompt_title: String(promptTitle || ''),
      content: String(content || '')
    })
  });
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function deleteJournalEntry(id, userEmail) {
  if (!isSupabaseConfigured()) return false;
  const cleanEmail = String(userEmail || '').trim().toLowerCase();
  const res = await sbFetch(
    `/rest/v1/holistic_journal_entries?id=eq.${encodeURIComponent(id)}&user_email=eq.${encodeURIComponent(cleanEmail)}`,
    { method: 'DELETE' }
  );
  return res.ok;
}

async function createResource(payload) {
  if (!isSupabaseConfigured()) return null;
  const res = await sbFetch('/rest/v1/holistic_resources', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      title: String(payload.title || '').trim(),
      description: String(payload.description || '').trim(),
      resource_type: String(payload.resourceType || 'pdf'),
      file_url: payload.fileUrl ? String(payload.fileUrl).trim() : null,
      content_markdown: payload.contentMarkdown ? String(payload.contentMarkdown).trim() : null,
      service_scope: String(payload.serviceScope || 'free').trim(),
      target_user_email: payload.targetUserEmail ? String(payload.targetUserEmail).trim().toLowerCase() : null,
      archetype_tag: payload.archetypeTag ? String(payload.archetypeTag).trim() : null,
      month_key: payload.monthKey ? String(payload.monthKey).trim() : null,
      is_published: payload.isPublished !== false
    })
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`No se pudo crear el recurso (${res.status}): ${t.slice(0, 120)}`);
  }
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function listAllResources() {
  if (!isSupabaseConfigured()) return [];
  const res = await sbFetch('/rest/v1/holistic_resources?order=created_at.desc', { method: 'GET' });
  return res.ok ? res.json() : [];
}

async function deleteResource(id) {
  if (!isSupabaseConfigured()) return false;
  const res = await sbFetch(`/rest/v1/holistic_resources?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
  return res.ok;
}

async function createClinicalNote({ userEmail, title, noteText, serviceId = '' }) {
  if (!isSupabaseConfigured()) return null;
  const res = await sbFetch('/rest/v1/holistic_clinical_notes', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      user_email: String(userEmail || '').trim().toLowerCase(),
      title: String(title || '').trim(),
      note_text: String(noteText || '').trim(),
      service_id: serviceId ? String(serviceId).trim() : null
    })
  });
  if (!res.ok) throw new Error('No se pudo guardar la nota terapéutica.');
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function deleteClinicalNote(id) {
  if (!isSupabaseConfigured()) return false;
  const res = await sbFetch(`/rest/v1/holistic_clinical_notes?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
  return res.ok;
}

async function listLiveSessions() {
  if (!isSupabaseConfigured()) return [];
  const res = await sbFetch('/rest/v1/holistic_live_sessions?order=is_live.desc,created_at.desc', { method: 'GET' });
  return res.ok ? res.json() : [];
}

async function createLiveSession(payload) {
  if (!isSupabaseConfigured()) return null;
  const baseSlug = String(payload.roomSlug || payload.title || 'sala-sagrada')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'sala-sagrada';
  const roomSlug = payload.roomSlug ? baseSlug : `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;

  const res = await sbFetch('/rest/v1/holistic_live_sessions', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      title: String(payload.title || '').trim(),
      description: String(payload.description || '').trim(),
      service_scope: String(payload.serviceScope || 'free').trim(),
      target_user_email: payload.targetUserEmail ? String(payload.targetUserEmail).trim().toLowerCase() : null,
      provider: payload.provider === 'google_meet' ? 'google_meet' : 'embedded',
      room_slug: roomSlug,
      meet_url: payload.meetUrl ? String(payload.meetUrl).trim() : null,
      scheduled_at: payload.scheduledAt || null,
      duration_minutes: Number(payload.durationMinutes) || 45,
      is_live: Boolean(payload.isLive),
      recording_url: payload.recordingUrl ? String(payload.recordingUrl).trim() : null
    })
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`No se pudo crear la sala (${res.status}): ${t.slice(0, 120)}`);
  }
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function updateLiveSession(id, patch) {
  if (!isSupabaseConfigured()) return null;
  const body = {};
  if (patch.isLive !== undefined) body.is_live = Boolean(patch.isLive);
  if (patch.recordingUrl !== undefined) body.recording_url = patch.recordingUrl ? String(patch.recordingUrl).trim() : null;
  if (patch.meetUrl !== undefined) body.meet_url = patch.meetUrl ? String(patch.meetUrl).trim() : null;
  if (patch.title !== undefined) body.title = String(patch.title).trim();
  if (patch.description !== undefined) body.description = String(patch.description || '').trim();
  if (patch.scheduledAt !== undefined) body.scheduled_at = patch.scheduledAt || null;
  if (patch.serviceScope !== undefined) body.service_scope = String(patch.serviceScope).trim();
  if (patch.durationMinutes !== undefined) body.duration_minutes = Number(patch.durationMinutes) || 45;

  const res = await sbFetch(`/rest/v1/holistic_live_sessions?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(body)
  });
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function deleteLiveSession(id) {
  if (!isSupabaseConfigured()) return false;
  const res = await sbFetch(`/rest/v1/holistic_live_sessions?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
  return res.ok;
}

// ============================================================================
// COMUNIDAD ESTILO GITHUB DISCUSSIONS + PUBLICIDAD
// ============================================================================
async function listCommunityChannelsSummary(allowedChannelsSet = new Set(['anuncios', 'despertar-gratuito'])) {
  if (!isSupabaseConfigured()) {
    return COMMUNITY_CHANNELS.map(ch => Object.assign({}, ch, {
      unlocked: allowedChannelsSet.has(ch.slug),
      postsCount: 0
    }));
  }
  const res = await sbFetch('/rest/v1/holistic_community_posts?select=channel_slug', { method: 'GET' });
  const rows = res.ok ? await res.json() : [];
  const counts = {};
  if (Array.isArray(rows)) {
    for (const r of rows) {
      counts[r.channel_slug] = (counts[r.channel_slug] || 0) + 1;
    }
  }
  return COMMUNITY_CHANNELS.map(ch => Object.assign({}, ch, {
    unlocked: allowedChannelsSet.has(ch.slug),
    postsCount: counts[ch.slug] || 0
  }));
}

async function listCommunityPosts({ channelSlug = '', tag = '', search = '', limit = 50 } = {}) {
  if (!isSupabaseConfigured()) return [];
  let url = `/rest/v1/holistic_community_posts?order=is_pinned.desc,created_at.desc&limit=${Number(limit) || 50}`;
  if (channelSlug) url += `&channel_slug=eq.${encodeURIComponent(channelSlug)}`;
  if (tag && tag !== 'all') url += `&tag=eq.${encodeURIComponent(tag)}`;
  const res = await sbFetch(url, { method: 'GET' });
  const rows = res.ok ? await res.json() : [];
  if (!Array.isArray(rows)) return [];
  if (!search) return rows;
  const q = String(search).toLowerCase();
  return rows.filter(r =>
    String(r.title || '').toLowerCase().includes(q) ||
    String(r.body || '').toLowerCase().includes(q) ||
    String(r.author_name || '').toLowerCase().includes(q)
  );
}

async function getCommunityPostById(postId) {
  if (!isSupabaseConfigured() || !postId) return null;
  const [postRes, commRes] = await Promise.all([
    sbFetch(`/rest/v1/holistic_community_posts?id=eq.${encodeURIComponent(postId)}&limit=1`, { method: 'GET' }),
    sbFetch(`/rest/v1/holistic_community_comments?post_id=eq.${encodeURIComponent(postId)}&order=created_at.asc`, { method: 'GET' })
  ]);
  const posts = postRes.ok ? await postRes.json() : [];
  if (!Array.isArray(posts) || !posts[0]) return null;
  const comments = commRes.ok ? await commRes.json() : [];
  return { post: posts[0], comments: Array.isArray(comments) ? comments : [] };
}

async function createCommunityPost({ channelSlug, tag, authorEmail, authorName, authorRole, title, body, isPinned = false }) {
  const res = await sbFetch('/rest/v1/holistic_community_posts', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      channel_slug: String(channelSlug),
      tag: String(tag || 'Reflexión'),
      author_email: String(authorEmail || '').trim().toLowerCase(),
      author_name: String(authorName || 'Alma en Camino').trim(),
      author_role: String(authorRole || 'member'),
      title: String(title || '').trim(),
      body: String(body || '').trim(),
      is_pinned: Boolean(isPinned)
    })
  });
  if (!res.ok) throw new Error('No se pudo publicar el tema.');
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function updateCommunityPost(id, patch) {
  const body = {};
  if (patch.isPinned !== undefined) body.is_pinned = Boolean(patch.isPinned);
  if (patch.isLocked !== undefined) body.is_locked = Boolean(patch.isLocked);
  const res = await sbFetch(`/rest/v1/holistic_community_posts?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(body)
  });
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function deleteCommunityPost(id) {
  const res = await sbFetch(`/rest/v1/holistic_community_posts?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
  return res.ok;
}

async function createCommunityComment({ postId, authorEmail, authorName, authorRole, body }) {
  const res = await sbFetch('/rest/v1/holistic_community_comments', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      post_id: String(postId),
      author_email: String(authorEmail || '').trim().toLowerCase(),
      author_name: String(authorName || 'Alma en Camino').trim(),
      author_role: String(authorRole || 'member'),
      body: String(body || '').trim()
    })
  });
  if (!res.ok) throw new Error('No se pudo publicar la respuesta.');
  const rows = await res.json();
  // Sync comments_count
  const cRes = await sbFetch(`/rest/v1/holistic_community_comments?post_id=eq.${encodeURIComponent(postId)}&select=id`, { method: 'GET' });
  if (cRes.ok) {
    const allComments = await cRes.json();
    await sbFetch(`/rest/v1/holistic_community_posts?id=eq.${encodeURIComponent(postId)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ comments_count: Array.isArray(allComments) ? allComments.length : 0 })
    });
  }
  return Array.isArray(rows) ? rows[0] : rows;
}

async function toggleCommunityReaction(postId, userEmail) {
  const cleanEmail = String(userEmail || '').trim().toLowerCase();
  const checkRes = await sbFetch(
    `/rest/v1/holistic_community_reactions?post_id=eq.${encodeURIComponent(postId)}&user_email=eq.${encodeURIComponent(cleanEmail)}&select=id`,
    { method: 'GET' }
  );
  const existing = checkRes.ok ? await checkRes.json() : [];
  let liked = false;
  if (Array.isArray(existing) && existing.length > 0) {
    await sbFetch(
      `/rest/v1/holistic_community_reactions?id=eq.${encodeURIComponent(existing[0].id)}`,
      { method: 'DELETE' }
    );
    liked = false;
  } else {
    await sbFetch('/rest/v1/holistic_community_reactions', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ post_id: String(postId), user_email: cleanEmail })
    });
    liked = true;
  }
  const allRes = await sbFetch(
    `/rest/v1/holistic_community_reactions?post_id=eq.${encodeURIComponent(postId)}&select=id`,
    { method: 'GET' }
  );
  const all = allRes.ok ? await allRes.json() : [];
  const count = Array.isArray(all) ? all.length : 0;
  await sbFetch(`/rest/v1/holistic_community_posts?id=eq.${encodeURIComponent(postId)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ upvotes_count: count })
  });
  return { liked, upvotesCount: count };
}

async function listCommunityAds(onlyActive = false) {
  if (!isSupabaseConfigured()) return [];
  let url = '/rest/v1/holistic_community_ads?order=created_at.desc';
  if (onlyActive) url += '&is_active=eq.true';
  const res = await sbFetch(url, { method: 'GET' });
  return res.ok ? res.json() : [];
}

async function createCommunityAd(payload) {
  const res = await sbFetch('/rest/v1/holistic_community_ads', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      sponsor_name: String(payload.sponsorName || '').trim(),
      headline: String(payload.headline || '').trim(),
      body: String(payload.body || '').trim(),
      image_url: payload.imageUrl ? String(payload.imageUrl).trim() : null,
      cta_text: String(payload.ctaText || 'Conocer más').trim(),
      cta_url: String(payload.ctaUrl || '#').trim(),
      target_audience: String(payload.targetAudience || 'free'),
      is_active: payload.isActive !== false
    })
  });
  if (!res.ok) throw new Error('No se pudo guardar el anuncio.');
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function updateCommunityAd(id, patch) {
  const body = {};
  if (patch.isActive !== undefined) body.is_active = Boolean(patch.isActive);
  const res = await sbFetch(`/rest/v1/holistic_community_ads?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(body)
  });
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function deleteCommunityAd(id) {
  const res = await sbFetch(`/rest/v1/holistic_community_ads?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
  return res.ok;
}

// ============================================================================
// PERFIL 360° (USUARIO Y ADMINISTRACIÓN)
// ============================================================================
async function getHolisticProfile(email) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const user = await findUserByEmail(cleanEmail);
  if (!user) return null;

  await reconcileExpiredEnrollments(cleanEmail).catch(() => {});

  const [
    payRes,
    enrollRes,
    quizRes,
    scanRes,
    resRes,
    journalRes,
    notesRes,
    sessRes,
    notifRes,
    mentRes,
    vipRes,
    tplMap
  ] = await Promise.all([
    sbFetch(`/rest/v1/holistic_payments?user_email=eq.${encodeURIComponent(cleanEmail)}&order=created_at.desc&select=order_id,service_id,service_name,amount,currency,status,created_at`, { method: 'GET' }),
    sbFetch(`/rest/v1/holistic_enrollments?user_email=eq.${encodeURIComponent(cleanEmail)}&order=created_at.desc`, { method: 'GET' }),
    sbFetch(`/rest/v1/archetype_quiz_results?user_email=eq.${encodeURIComponent(cleanEmail)}&order=created_at.desc&select=id,predominant_archetype,scores,month_key,guide_data,created_at`, { method: 'GET' }),
    sbFetch(`/rest/v1/scanner_results?user_email=eq.${encodeURIComponent(cleanEmail)}&order=created_at.desc&select=id,detected_pattern,created_at`, { method: 'GET' }),
    sbFetch('/rest/v1/holistic_resources?is_published=eq.true&order=created_at.desc', { method: 'GET' }),
    sbFetch(`/rest/v1/holistic_journal_entries?user_email=eq.${encodeURIComponent(cleanEmail)}&order=created_at.desc`, { method: 'GET' }),
    sbFetch(`/rest/v1/holistic_clinical_notes?user_email=eq.${encodeURIComponent(cleanEmail)}&order=created_at.desc`, { method: 'GET' }),
    sbFetch('/rest/v1/holistic_live_sessions?order=is_live.desc,created_at.desc', { method: 'GET' }),
    sbFetch(`/rest/v1/holistic_notifications?user_email=eq.${encodeURIComponent(cleanEmail)}&order=created_at.desc&limit=40`, { method: 'GET' }),
    sbFetch(`/rest/v1/holistic_mentorship_progress?user_email=eq.${encodeURIComponent(cleanEmail)}&order=updated_at.desc`, { method: 'GET' }),
    sbFetch(`/rest/v1/holistic_vip_messages?user_email=eq.${encodeURIComponent(cleanEmail)}&order=created_at.asc&limit=80`, { method: 'GET' }),
    getActiveTemplatesByArchetype()
  ]);

  const payments = payRes.ok ? await payRes.json() : [];
  const enrollments = enrollRes.ok ? await enrollRes.json() : [];
  const archetypes = quizRes.ok ? await quizRes.json() : [];
  const scanners = scanRes.ok ? await scanRes.json() : [];
  const allResources = resRes.ok ? await resRes.json() : [];
  const journalEntries = journalRes.ok ? await journalRes.json() : [];
  const clinicalNotes = notesRes.ok ? await notesRes.json() : [];
  const allSessions = sessRes.ok ? await sessRes.json() : [];
  const notifications = notifRes.ok ? await notifRes.json() : [];
  const mentorshipProgress = mentRes.ok ? await mentRes.json() : [];
  const vipMessages = vipRes.ok ? await vipRes.json() : [];

  const entitlements = computeUserEntitlements(payments, enrollments);
  const activeSet = new Set(entitlements.activeServices);

  const resources = (Array.isArray(allResources) ? allResources : []).filter(r => {
    if (r.service_scope === 'personal') {
      return String(r.target_user_email || '').trim().toLowerCase() === cleanEmail;
    }
    return activeSet.has(r.service_scope);
  });

  const liveSessions = (Array.isArray(allSessions) ? allSessions : []).filter(s => {
    if (s.service_scope === 'personal') {
      return String(s.target_user_email || '').trim().toLowerCase() === cleanEmail;
    }
    return activeSet.has(s.service_scope);
  });

  const usedScannerOffer = Array.isArray(payments) && payments.some(
    p => p.service_id === 'escritura-terapeutica-scanner' && p.status === 'APPROVED'
  );

  const isVip = activeSet.has('membresia-santuario') || activeSet.has('renacer-interno');
  const hasMentorship = entitlements.hasPaidAccess;

  return {
    user: {
      id: user.id,
      email: user.email,
      username: user.username || '',
      fullName: user.full_name || '',
      phone: user.phone || '',
      avatarUrl: user.avatar_url || '',
      bio: user.bio || '',
      hasPassword: Boolean(user.password_hash),
      hasGoogle: Boolean(user.google_sub),
      createdAt: user.created_at
    },
    entitlements,
    hasPaidAccess: entitlements.hasPaidAccess,
    usedScannerOffer,
    payments: Array.isArray(payments) ? payments : [],
    enrollments: Array.isArray(enrollments) ? enrollments : [],
    archetypes: Array.isArray(archetypes) ? archetypes : [],
    scanners: Array.isArray(scanners) ? scanners : [],
    resources,
    journalEntries: Array.isArray(journalEntries) ? journalEntries : [],
    clinicalNotes: Array.isArray(clinicalNotes) ? clinicalNotes : [],
    liveSessions,
    notifications: Array.isArray(notifications) ? notifications : [],
    mentorshipProgress: hasMentorship && Array.isArray(mentorshipProgress) ? mentorshipProgress : [],
    vipMessages: isVip && Array.isArray(vipMessages) ? vipMessages : [],
    archetypeTemplates: tplMap || {}
  };
}

async function listUsersAdmin(search = '') {
  if (!isSupabaseConfigured()) return [];
  await reconcileExpiredEnrollments().catch(() => {});
  const [usersRes, enrollRes, payRes] = await Promise.all([
    sbFetch('/rest/v1/holistic_users?order=created_at.desc&select=id,email,username,full_name,phone,avatar_url,google_sub,created_at&limit=200', { method: 'GET' }),
    sbFetch('/rest/v1/holistic_enrollments?status=eq.active&select=user_email,service_id,service_name,status,expires_at', { method: 'GET' }),
    sbFetch('/rest/v1/holistic_payments?status=eq.APPROVED&select=user_email,service_id,service_name,status,created_at', { method: 'GET' })
  ]);
  const users = usersRes.ok ? await usersRes.json() : [];
  const enrollments = enrollRes.ok ? await enrollRes.json() : [];
  const payments = payRes.ok ? await payRes.json() : [];

  const q = String(search || '').trim().toLowerCase();
  const filtered = (Array.isArray(users) ? users : []).filter(u => {
    if (!q) return true;
    return (
      String(u.email || '').toLowerCase().includes(q) ||
      String(u.full_name || '').toLowerCase().includes(q) ||
      String(u.username || '').toLowerCase().includes(q)
    );
  });

  return filtered.map(u => {
    const uPay = (Array.isArray(payments) ? payments : []).filter(p => p.user_email === u.email);
    const uEnr = (Array.isArray(enrollments) ? enrollments : []).filter(e => e.user_email === u.email);
    const ent = computeUserEntitlements(uPay, uEnr);
    return Object.assign({}, u, { activeServices: ent.activeServices });
  });
}

// ============================================================================
// LEADS DE LANDING (EMBUDO ORGÁNICO)
// ============================================================================
async function saveLandingLead({ fullName, email, phone, source = 'taller', utm = null, userAgent = '' }) {
  if (!isSupabaseConfigured()) throw new Error('Base de datos no disponible');
  const cleanEmail = String(email).trim().toLowerCase();
  const existingRes = await sbFetch(
    `/rest/v1/landing_leads?email=eq.${encodeURIComponent(cleanEmail)}&select=id,submissions&limit=1`,
    { method: 'GET' }
  );
  const existing = existingRes.ok ? await existingRes.json() : [];
  if (Array.isArray(existing) && existing[0]) {
    await sbFetch(`/rest/v1/landing_leads?id=eq.${encodeURIComponent(existing[0].id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        full_name: fullName,
        phone,
        submissions: (existing[0].submissions || 1) + 1,
        updated_at: new Date().toISOString()
      })
    });
    return { created: false };
  }
  const res = await sbFetch('/rest/v1/landing_leads', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      full_name: fullName,
      email: cleanEmail,
      phone,
      source,
      utm: utm || null,
      consent: true,
      consent_at: new Date().toISOString(),
      user_agent: String(userAgent || '').slice(0, 300)
    })
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`No se pudo guardar el registro (${res.status}): ${t.slice(0, 120)}`);
  }
  return { created: true };
}

async function markLeadJoinedCommunity(email) {
  if (!isSupabaseConfigured() || !email) return false;
  const cleanEmail = String(email).trim().toLowerCase();
  const res = await sbFetch(`/rest/v1/landing_leads?email=eq.${encodeURIComponent(cleanEmail)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      joined_community: true,
      joined_community_at: new Date().toISOString()
    })
  });
  return res.ok;
}

async function listLandingLeads() {
  if (!isSupabaseConfigured()) return [];
  const res = await sbFetch('/rest/v1/landing_leads?order=created_at.desc&limit=5000', { method: 'GET' });
  return res.ok ? res.json() : [];
}

// ============================================================================
// OTP RECUPERACIÓN CLAVE, NOTIFICACIONES, BANCO IA, TAREAS, MENTORÍAS 1:1 Y VIP
// ============================================================================
async function createPasswordResetCode({ email, codeHash, expiresAt, ipAddress = '' }) {
  if (!isSupabaseConfigured()) return null;
  const cleanEmail = String(email || '').trim().toLowerCase();
  const res = await sbFetch('/rest/v1/holistic_password_resets', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      email: cleanEmail,
      code_hash: String(codeHash),
      expires_at: expiresAt,
      attempts: 0,
      ip_address: String(ipAddress || '').slice(0, 64)
    })
  });
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function getLatestPasswordReset(email) {
  if (!isSupabaseConfigured()) return null;
  const cleanEmail = String(email || '').trim().toLowerCase();
  const res = await sbFetch(
    `/rest/v1/holistic_password_resets?email=eq.${encodeURIComponent(cleanEmail)}&used_at=is.null&order=created_at.desc&limit=1`,
    { method: 'GET' }
  );
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

async function incrementResetAttempt(id, currentAttempts = 0) {
  if (!isSupabaseConfigured() || !id) return false;
  const res = await sbFetch(`/rest/v1/holistic_password_resets?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ attempts: Number(currentAttempts) + 1 })
  });
  return res.ok;
}

async function markResetUsed(id) {
  if (!isSupabaseConfigured() || !id) return false;
  const res = await sbFetch(`/rest/v1/holistic_password_resets?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ used_at: new Date().toISOString() })
  });
  return res.ok;
}

async function listArchetypeTemplates(archetypeKey = '') {
  if (!isSupabaseConfigured()) return [];
  let q = '/rest/v1/holistic_archetype_templates?order=archetype_key.asc,active.desc,created_at.desc&limit=300';
  if (archetypeKey) {
    q = `/rest/v1/holistic_archetype_templates?archetype_key=eq.${encodeURIComponent(archetypeKey)}&order=active.desc,created_at.desc&limit=200`;
  }
  const res = await sbFetch(q, { method: 'GET' });
  return res.ok ? res.json() : [];
}

async function getActiveTemplatesByArchetype() {
  if (!isSupabaseConfigured()) return {};
  const res = await sbFetch('/rest/v1/holistic_archetype_templates?active=eq.true&order=created_at.desc', { method: 'GET' });
  const rows = res.ok ? await res.json() : [];
  const map = {};
  if (Array.isArray(rows)) {
    for (const r of rows) {
      if (!map[r.archetype_key]) map[r.archetype_key] = r;
    }
  }
  return map;
}

async function createArchetypeTemplate(tpl) {
  if (!isSupabaseConfigured()) return null;
  const res = await sbFetch('/rest/v1/holistic_archetype_templates?on_conflict=code', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify({
      code: String(tpl.code).slice(0, 80),
      archetype_key: String(tpl.archetype_key || 'nino'),
      title: String(tpl.title || '').slice(0, 180),
      subtitle: String(tpl.subtitle || '').slice(0, 300),
      reflection_prompt: String(tpl.reflection_prompt || '').slice(0, 1000),
      daily_practice: String(tpl.daily_practice || '').slice(0, 1000),
      prompts: Array.isArray(tpl.prompts) ? tpl.prompts : [],
      somatic_anchor: String(tpl.somatic_anchor || '').slice(0, 500),
      shadow_work: String(tpl.shadow_work || '').slice(0, 600),
      affirmation: String(tpl.affirmation || '').slice(0, 400),
      active: Boolean(tpl.active),
      ai_generated: tpl.ai_generated !== false,
      source: String(tpl.source || 'ai_custom')
    })
  });
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function activateArchetypeTemplate(id) {
  if (!isSupabaseConfigured() || !id) return null;
  const getRes = await sbFetch(`/rest/v1/holistic_archetype_templates?id=eq.${encodeURIComponent(id)}&limit=1`, { method: 'GET' });
  const rows = getRes.ok ? await getRes.json() : [];
  const target = Array.isArray(rows) && rows[0] ? rows[0] : null;
  if (!target) return null;

  await sbFetch(
    `/rest/v1/holistic_archetype_templates?archetype_key=eq.${encodeURIComponent(target.archetype_key)}&active=eq.true`,
    { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ active: false }) }
  );
  const upRes = await sbFetch(`/rest/v1/holistic_archetype_templates?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ active: true })
  });
  if (!upRes.ok) return null;
  const updated = await upRes.json();
  return Array.isArray(updated) ? updated[0] : updated;
}

async function createNotification({ userEmail, type = 'info', title, message, linkUrl = '', sentViaEmail = false }) {
  if (!isSupabaseConfigured() || !userEmail || !title || !message) return null;
  const res = await sbFetch('/rest/v1/holistic_notifications', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      user_email: String(userEmail).trim().toLowerCase(),
      type: String(type).slice(0, 40),
      title: String(title).slice(0, 180),
      message: String(message).slice(0, 600),
      link_url: linkUrl ? String(linkUrl).slice(0, 250) : null,
      sent_via_email: Boolean(sentViaEmail)
    })
  });
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function listUserNotifications(userEmail) {
  if (!isSupabaseConfigured() || !userEmail) return [];
  const res = await sbFetch(
    `/rest/v1/holistic_notifications?user_email=eq.${encodeURIComponent(String(userEmail).trim().toLowerCase())}&order=created_at.desc&limit=40`,
    { method: 'GET' }
  );
  return res.ok ? res.json() : [];
}

async function markNotificationsRead(userEmail, id = '') {
  if (!isSupabaseConfigured() || !userEmail) return false;
  const cleanEmail = String(userEmail).trim().toLowerCase();
  const filter = id
    ? `/rest/v1/holistic_notifications?id=eq.${encodeURIComponent(id)}&user_email=eq.${encodeURIComponent(cleanEmail)}`
    : `/rest/v1/holistic_notifications?user_email=eq.${encodeURIComponent(cleanEmail)}&is_read=eq.false`;
  const res = await sbFetch(filter, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ is_read: true })
  });
  return res.ok;
}

async function deleteUserNotification(userEmail, id = '') {
  if (!isSupabaseConfigured() || !userEmail) return false;
  const cleanEmail = String(userEmail).trim().toLowerCase();
  const filter = id
    ? `/rest/v1/holistic_notifications?id=eq.${encodeURIComponent(id)}&user_email=eq.${encodeURIComponent(cleanEmail)}`
    : `/rest/v1/holistic_notifications?user_email=eq.${encodeURIComponent(cleanEmail)}&is_read=eq.true`;
  const res = await sbFetch(filter, {
    method: 'DELETE',
    headers: { Prefer: 'return=minimal' }
  });
  return res.ok;
}

async function listUsersEligibleForService(serviceScope = 'free', targetEmail = '') {
  if (!isSupabaseConfigured()) return [];
  if (serviceScope === 'personal' && targetEmail) {
    const u = await findUserByEmail(targetEmail);
    return u ? [{ email: u.email, fullName: u.full_name || u.email }] : [];
  }
  const all = await listUsersAdmin('');
  if (serviceScope === 'free') {
    return all.map(u => ({ email: u.email, fullName: u.full_name || u.email }));
  }
  return all
    .filter(u => Array.isArray(u.activeServices) && u.activeServices.includes(serviceScope))
    .map(u => ({ email: u.email, fullName: u.full_name || u.email }));
}

async function listAdminTasks(scope = '') {
  if (!isSupabaseConfigured()) return [];
  let q = '/rest/v1/holistic_admin_tasks?order=status.asc,due_date.asc.nullslast,created_at.desc&limit=200';
  if (scope) {
    q = `/rest/v1/holistic_admin_tasks?scope=eq.${encodeURIComponent(scope)}&order=status.asc,due_date.asc.nullslast,created_at.desc&limit=100`;
  }
  const res = await sbFetch(q, { method: 'GET' });
  return res.ok ? res.json() : [];
}

async function createAdminTask({ title, description = '', scope = 'semanal', serviceId = '', dueDate = null, dueTime = '', autoGenerated = false }) {
  if (!isSupabaseConfigured() || !title) return null;
  const res = await sbFetch('/rest/v1/holistic_admin_tasks', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      title: String(title).trim().slice(0, 180),
      description: String(description || '').trim().slice(0, 600),
      scope: ['diario', 'semanal', 'mensual'].includes(scope) ? scope : 'semanal',
      service_id: serviceId ? String(serviceId).trim() : null,
      due_date: dueDate || null,
      due_time: dueTime ? String(dueTime).slice(0, 20) : null,
      status: 'pendiente',
      auto_generated: Boolean(autoGenerated)
    })
  });
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function updateAdminTask(id, patch = {}) {
  if (!isSupabaseConfigured() || !id) return null;
  const body = {};
  if (patch.status !== undefined) {
    body.status = patch.status === 'completada' ? 'completada' : 'pendiente';
    body.completed_at = body.status === 'completada' ? new Date().toISOString() : null;
  }
  if (patch.title !== undefined) body.title = String(patch.title).trim();
  if (patch.description !== undefined) body.description = String(patch.description).trim();
  if (patch.scope !== undefined) body.scope = patch.scope;
  if (patch.dueDate !== undefined) body.due_date = patch.dueDate || null;
  if (patch.dueTime !== undefined) body.due_time = patch.dueTime || null;

  const res = await sbFetch(`/rest/v1/holistic_admin_tasks?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(body)
  });
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function deleteAdminTask(id) {
  if (!isSupabaseConfigured() || !id) return false;
  const res = await sbFetch(`/rest/v1/holistic_admin_tasks?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
  return res.ok;
}

async function getMentorshipProgress(userEmail) {
  if (!isSupabaseConfigured() || !userEmail) return [];
  const res = await sbFetch(
    `/rest/v1/holistic_mentorship_progress?user_email=eq.${encodeURIComponent(String(userEmail).trim().toLowerCase())}&order=updated_at.desc`,
    { method: 'GET' }
  );
  return res.ok ? res.json() : [];
}

async function upsertMentorshipProgress({
  userEmail,
  serviceId,
  sessionsTotal,
  sessionsCompleted,
  femaleLineageNotes,
  maleLineageNotes,
  rootPattern,
  integrationHomework,
  sessionLogs,
  nextSessionAt
}) {
  if (!isSupabaseConfigured() || !userEmail || !serviceId) return null;
  const body = {
    user_email: String(userEmail).trim().toLowerCase(),
    service_id: String(serviceId).trim(),
    updated_at: new Date().toISOString()
  };
  if (sessionsTotal !== undefined) body.sessions_total = Math.max(1, Number(sessionsTotal) || 1);
  if (sessionsCompleted !== undefined) body.sessions_completed = Math.max(0, Number(sessionsCompleted) || 0);
  if (femaleLineageNotes !== undefined) body.female_lineage_notes = String(femaleLineageNotes || '');
  if (maleLineageNotes !== undefined) body.male_lineage_notes = String(maleLineageNotes || '');
  if (rootPattern !== undefined) body.root_pattern = String(rootPattern || '');
  if (integrationHomework !== undefined) body.integration_homework = String(integrationHomework || '');
  if (Array.isArray(sessionLogs)) body.session_logs = sessionLogs;
  if (nextSessionAt !== undefined) body.next_session_at = nextSessionAt || null;

  const res = await sbFetch('/rest/v1/holistic_mentorship_progress?on_conflict=user_email,service_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify(body)
  });
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function markVipMessagesRead(userEmail) {
  if (!isSupabaseConfigured() || !userEmail) return false;
  const cleanEmail = String(userEmail).trim().toLowerCase();
  const res = await sbFetch(
    `/rest/v1/holistic_vip_messages?user_email=eq.${encodeURIComponent(cleanEmail)}&sender_role=eq.student&is_read=eq.false`,
    { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ is_read: true }) }
  );
  return res.ok;
}

async function listVipMessages(userEmail = '', limit = 100) {
  if (!isSupabaseConfigured()) return [];
  const q = userEmail
    ? `/rest/v1/holistic_vip_messages?user_email=eq.${encodeURIComponent(String(userEmail).trim().toLowerCase())}&order=created_at.asc&limit=${limit}`
    : `/rest/v1/holistic_vip_messages?order=created_at.desc&limit=${limit}`;
  const res = await sbFetch(q, { method: 'GET' });
  return res.ok ? res.json() : [];
}

async function createVipMessage({ userEmail, senderRole = 'student', messageText = '', audioUrl = '' }) {
  if (!isSupabaseConfigured() || !userEmail) return null;
  const res = await sbFetch('/rest/v1/holistic_vip_messages', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      user_email: String(userEmail).trim().toLowerCase(),
      sender_role: senderRole === 'admin' ? 'admin' : 'student',
      message_text: String(messageText || '').trim().slice(0, 2000) || null,
      audio_url: audioUrl ? String(audioUrl).trim() : null
    })
  });
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function getOperationsAndMetrics() {
  if (!isSupabaseConfigured()) return null;
  await reconcileExpiredEnrollments().catch(() => {});

  const now = Date.now();
  const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
  const monthKey = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

  const [
    usersRes,
    enrollRes,
    payRes,
    journalRes,
    quizRes,
    postsRes,
    commentsRes,
    sessionsRes,
    resourcesRes,
    leadsRes,
    tasks,
    vipMessages
  ] = await Promise.all([
    sbFetch('/rest/v1/holistic_users?select=email,full_name,username,phone,created_at', { method: 'GET' }),
    sbFetch('/rest/v1/holistic_enrollments?order=created_at.desc', { method: 'GET' }),
    sbFetch('/rest/v1/holistic_payments?order=created_at.desc', { method: 'GET' }),
    sbFetch('/rest/v1/holistic_journal_entries?select=user_email,month_key,created_at&order=created_at.desc&limit=500', { method: 'GET' }),
    sbFetch('/rest/v1/archetype_quiz_results?select=user_email,predominant_archetype,month_key,created_at&order=created_at.desc&limit=500', { method: 'GET' }),
    sbFetch('/rest/v1/holistic_community_posts?select=channel_slug,author_email,author_name,created_at', { method: 'GET' }),
    sbFetch('/rest/v1/holistic_community_comments?select=author_email,created_at', { method: 'GET' }),
    sbFetch('/rest/v1/holistic_live_sessions?order=is_live.desc,created_at.desc', { method: 'GET' }),
    sbFetch('/rest/v1/holistic_resources?select=service_scope,month_key,resource_type,created_at', { method: 'GET' }),
    sbFetch('/rest/v1/landing_leads?select=email,joined_community,created_at', { method: 'GET' }),
    listAdminTasks(),
    listVipMessages('', 60)
  ]);

  const users = usersRes.ok ? await usersRes.json() : [];
  const enrollments = enrollRes.ok ? await enrollRes.json() : [];
  const payments = payRes.ok ? await payRes.json() : [];
  const journals = journalRes.ok ? await journalRes.json() : [];
  const quizzes = quizRes.ok ? await quizRes.json() : [];
  const posts = postsRes.ok ? await postsRes.json() : [];
  const comments = commentsRes.ok ? await commentsRes.json() : [];
  const sessions = sessionsRes.ok ? await sessionsRes.json() : [];
  const resources = resourcesRes.ok ? await resourcesRes.json() : [];
  const leads = leadsRes.ok ? await leadsRes.json() : [];

  const userMap = new Map(users.map(u => [u.email, u]));
  const lastActivityByEmail = new Map();
  const bumpActivity = (email, dt) => {
    if (!email || !dt) return;
    const t = Date.parse(dt);
    if (!Number.isFinite(t)) return;
    if (!lastActivityByEmail.has(email) || t > lastActivityByEmail.get(email)) {
      lastActivityByEmail.set(email, t);
    }
  };
  journals.forEach(j => bumpActivity(j.user_email, j.created_at));
  quizzes.forEach(q => bumpActivity(q.user_email, q.created_at));
  posts.forEach(p => bumpActivity(p.author_email, p.created_at));
  comments.forEach(c => bumpActivity(c.author_email, c.created_at));

  const approvedPayments = payments.filter(p => p.status === 'APPROVED');
  let revenueUSD = 0;
  let revenueCOP = 0;
  approvedPayments.forEach(p => {
    const cur = String(p.currency || '').toUpperCase();
    const amt = Number(p.amount || 0);
    if (cur === 'USD') revenueUSD += amt;
    else revenueCOP += amt;
  });

  const activeEnrollments = enrollments.filter(e => e.status === 'active' && (!e.expires_at || Date.parse(e.expires_at) > now));
  const expiringSoon = activeEnrollments.filter(e => e.expires_at && (Date.parse(e.expires_at) - now) <= 5 * 24 * 60 * 60 * 1000);
  const expiredEnrollments = enrollments.filter(e => e.status === 'expired');

  // Roster by service/community
  const serviceRoster = {};
  Object.keys(SERVICE_LABELS).forEach(k => { serviceRoster[k] = []; });
  const pushRoster = (svc, email, extra = {}) => {
    if (!svc) return;
    if (!serviceRoster[svc]) serviceRoster[svc] = [];
    if (serviceRoster[svc].some(x => x.email === email)) return;
    const u = userMap.get(email) || {};
    serviceRoster[svc].push({
      email,
      fullName: u.full_name || u.username || email,
      phone: u.phone || '',
      expiresAt: extra.expires_at || null,
      autoRenew: extra.auto_renew !== false,
      source: extra.source || 'paid'
    });
  };
  activeEnrollments.forEach(e => pushRoster(e.service_id, e.user_email, e));
  approvedPayments.forEach(p => {
    if (!MONTHLY_SERVICES.has(p.service_id)) {
      pushRoster(p.service_id, p.user_email, { source: 'bold' });
    }
  });

  // Inactive paid students (>7 days without practice/quiz/post)
  const paidEmails = new Set();
  Object.entries(serviceRoster).forEach(([svc, members]) => {
    if (PAID_SERVICES.has(svc)) members.forEach(m => paidEmails.add(m.email));
  });
  const inactiveStudents = [];
  paidEmails.forEach(email => {
    const u = userMap.get(email);
    const lastTs = lastActivityByEmail.get(email) || (u ? Date.parse(u.created_at) : 0);
    const days = Math.floor((now - lastTs) / (24 * 60 * 60 * 1000));
    if (days >= 7) {
      inactiveStudents.push({
        email,
        fullName: (u && (u.full_name || u.username)) || email,
        daysInactive: days
      });
    }
  });

  // Auto-checklist ("Qué falta hacer esta semana / este mes")
  const hasThisMonthAudio = resources.some(r => r.month_key === monthKey && r.resource_type === 'audio');
  const hasWeeklyLive = sessions.some(s => s.is_live || (s.scheduled_at && Date.parse(s.scheduled_at) >= sevenDaysAgo));
  const pendingCheckItems = [];
  if (!hasThisMonthAudio) {
    pendingCheckItems.push({ code: 'audio_mensual', label: `Subir audio semanal / mensual de ${monthKey} para Memoria Sagrada y Despertar`, scope: 'semanal' });
  }
  if (!hasWeeklyLive) {
    pendingCheckItems.push({ code: 'sesion_vivo', label: 'Programar o activar la sesión en vivo de Sanación Consciente / El Refugio de esta semana', scope: 'semanal' });
  }
  const unreadVip = vipMessages.filter(m => m.sender_role === 'student' && !m.is_read);
  if (unreadVip.length > 0) {
    pendingCheckItems.push({ code: 'vip_inbox', label: `Responder ${unreadVip.length} mensaje(s) prioritario(s) 1 a 1 en El Santuario VIP`, scope: 'diario' });
  }
  if (inactiveStudents.length > 0) {
    pendingCheckItems.push({ code: 'inactivos', label: `Enviar recordatorio amoroso a ${inactiveStudents.length} alumna(s) con +7 días sin práctica`, scope: 'semanal' });
  }
  if (expiringSoon.length > 0) {
    pendingCheckItems.push({ code: 'por_vencer', label: `${expiringSoon.length} suscripción(es) vencen en los próximos 5 días`, scope: 'diario' });
  }

  // Community & archetype metrics
  const channelCounts = {};
  const activeCommunityAuthors = new Set();
  posts.forEach(p => {
    channelCounts[p.channel_slug] = (channelCounts[p.channel_slug] || 0) + 1;
    if (p.author_email) activeCommunityAuthors.add(p.author_email);
  });
  comments.forEach(c => { if (c.author_email) activeCommunityAuthors.add(c.author_email); });

  const archetypeDistribution = { nino: 0, victima: 0, saboteador: 0, complaciente: 0 };
  quizzes.forEach(q => {
    const k = String(q.predominant_archetype || '').toLowerCase();
    if (k.includes('nino') || k.includes('niño')) archetypeDistribution.nino++;
    else if (k.includes('victima') || k.includes('víctima')) archetypeDistribution.victima++;
    else if (k.includes('saboteador')) archetypeDistribution.saboteador++;
    else if (k.includes('complaciente')) archetypeDistribution.complaciente++;
  });

  const leadsTotal = leads.length;
  const leadsJoined = leads.filter(l => l.joined_community).length;

  return {
    metrics: {
      totalUsers: users.length,
      paidUsersCount: paidEmails.size,
      activeSubscriptions: activeEnrollments.length,
      expiringSoonCount: expiringSoon.length,
      expiredSubscriptions: expiredEnrollments.length,
      revenueUSD,
      revenueCOP,
      approvedPaymentsCount: approvedPayments.length,
      communityPostsCount: posts.length,
      communityCommentsCount: comments.length,
      communityParticipantsCount: activeCommunityAuthors.size,
      channelCounts,
      liveSessionsCount: sessions.length,
      leadsTotal,
      leadsJoined,
      archetypeDistribution
    },
    serviceLabels: SERVICE_LABELS,
    serviceRoster,
    recentPayments: payments.slice(0, 40),
    activeEnrollments: activeEnrollments.slice(0, 60),
    inactiveStudents,
    pendingCheckItems,
    tasks,
    vipMessages,
    upcomingSessions: sessions
  };
}

module.exports = {
  saveLandingLead,
  markLeadJoinedCommunity,
  listLandingLeads,
  COMMUNITY_CHANNELS,
  SERVICE_LABELS,
  isSupabaseConfigured,
  getCmsFromSupabase,
  saveCmsToSupabase,
  uploadImageToSupabase,
  uploadResourceToSupabase,
  hashPassword,
  verifyPassword,
  normalizeUsername,
  findUserByEmail,
  findUserByUsername,
  findUserByIdentifier,
  createHolisticUser,
  upsertGoogleUser,
  updateUserAccount,
  computeUserEntitlements,
  hasUsedScannerOffer,
  recordPaymentOrder,
  getPaymentByOrderId,
  updatePaymentOrderStatus,
  upsertEnrollment,
  deleteEnrollment,
  saveArchetypeQuizResult,
  saveScannerResult,
  saveJournalEntry,
  deleteJournalEntry,
  createResource,
  listAllResources,
  deleteResource,
  createClinicalNote,
  deleteClinicalNote,
  listLiveSessions,
  createLiveSession,
  updateLiveSession,
  deleteLiveSession,
  listCommunityChannelsSummary,
  listCommunityPosts,
  getCommunityPostById,
  createCommunityPost,
  updateCommunityPost,
  deleteCommunityPost,
  createCommunityComment,
  toggleCommunityReaction,
  listCommunityAds,
  createCommunityAd,
  updateCommunityAd,
  deleteCommunityAd,
  getHolisticProfile,
  listUsersAdmin,
  cancelUserEnrollment,
  reconcileExpiredEnrollments,
  createPasswordResetCode,
  getLatestPasswordReset,
  incrementResetAttempt,
  markResetUsed,
  listArchetypeTemplates,
  getActiveTemplatesByArchetype,
  createArchetypeTemplate,
  activateArchetypeTemplate,
  createNotification,
  listUserNotifications,
  markNotificationsRead,
  deleteUserNotification,
  listUsersEligibleForService,
  listAdminTasks,
  createAdminTask,
  updateAdminTask,
  deleteAdminTask,
  getMentorshipProgress,
  upsertMentorshipProgress,
  markVipMessagesRead,
  listVipMessages,
  createVipMessage,
  getOperationsAndMetrics
};
