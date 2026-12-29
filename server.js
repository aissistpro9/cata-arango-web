const security = require('./netlify/functions/_security');
security.loadLocalEnv();

const express = require('express');
const compression = require('compression');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const supabase = require('./netlify/functions/_supabase');
const mailer = require('./netlify/functions/_mailer');
const { createPlatformRouter } = require('./netlify/functions/_platform-router');
const { createLiveRoomRouter } = require('./netlify/functions/_live-room-signaling');
const app = express();
const PORT = process.env.PORT || 3000;

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Bloquear métodos HTTP inseguros (TRACE, TRACK, CONNECT)
app.use((req, res, next) => {
  if (['TRACE', 'TRACK', 'CONNECT'].includes(req.method)) {
    return res.status(405).send('Method Not Allowed');
  }
  next();
});

// High-performance gzip/deflate compression for all static assets & responses (skip SSE live streams)
app.use(compression({
  threshold: 1024,
  filter: (req, res) => {
    if (req.headers['x-no-compression'] || req.path.includes('/live-room/')) return false;
    return compression.filter(req, res);
  }
}));

// Middleware específico para subida de imágenes (hasta 6MB JSON base64 -> 4MB binario)
app.post('/api/admin/upload-image', express.json({ limit: '6mb' }), async (req, res) => {
  const authHeader = req.headers['authorization'] || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const token = bearer || req.headers['x-admin-token'] || '';
  if (!verifyAdminToken(token)) {
    return res.status(401).json({ error: 'No autorizado. Inicia sesión en /panel para subir imágenes.' });
  }
  try {
    const { filename, contentType, base64 } = req.body || {};
    if (!base64 || !contentType) {
      return res.status(400).json({ error: 'Faltan datos de la imagen.' });
    }
    const url = await supabase.uploadImageToSupabase({ filename, contentType, base64 });
    return res.json({ success: true, url });
  } catch (err) {
    console.error('Error subiendo imagen:', err.message);
    return res.status(400).json({ error: err.message || 'No se pudo subir la imagen.' });
  }
});

// Middleware específico para subida de recursos holísticos y notas de voz
app.use('/api/admin/platform/upload-resource', express.json({ limit: '70mb' }));
app.use('/api/me/upload-voice', express.json({ limit: '8mb' }));

// Middleware to parse JSON and urlencoded bodies (límite estricto 1MB + rawBody para firma HMAC)
app.use(express.json({
  limit: '1mb',
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Security, Strict Transport & Permissions Headers
app.use((req, res, next) => {
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=*');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: https: blob:; font-src 'self' data: https://fonts.gstatic.com https://fonts.googleapis.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://unpkg.com https://accounts.google.com; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data: https://checkout.bold.co https://www.paypal.com https://www.sandbox.paypal.com https://*.paypal.com https://*.paypalobjects.com https://api.web3forms.com https://unpkg.com https://cdn.jsdelivr.net https://elevenlabs.io https://*.elevenlabs.io https://apis.google.com https://accounts.google.com; worker-src 'self' blob: data: https:; child-src 'self' blob: https:; connect-src 'self' https: wss: ws: blob: data: stun: turn: turns:; media-src 'self' data: https: blob:; frame-src 'self' https://checkout.bold.co https://www.paypal.com https://www.sandbox.paypal.com https://*.paypal.com https://www.youtube.com https://youtube.com https://elevenlabs.io https://*.elevenlabs.io https://calendar.google.com https://meet.google.com https://accounts.google.com https://unpkg.com; object-src 'none'; base-uri 'self'; form-action 'self' https://api.web3forms.com https://checkout.bold.co https://www.paypal.com https://www.sandbox.paypal.com https://accounts.google.com;");
  next();
});

// ============================================================================
// RATE LIMITER & ADMIN AUTHENTICATION (IN-MEMORY + HMAC-SHA256)
// ============================================================================
function createRateLimiter({ windowMs, max, message }) {
  const hits = new Map();
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [ip, record] of hits.entries()) {
      if (now > record.resetAt) hits.delete(ip);
    }
  }, Math.min(windowMs, 60000));
  if (timer.unref) timer.unref();

  return (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    let record = hits.get(ip);
    if (!record || now > record.resetAt) {
      record = { count: 0, resetAt: now + windowMs };
      hits.set(ip, record);
    }
    record.count += 1;
    if (record.count > max) {
      return res.status(429).json({
        error: message || 'Demasiadas solicitudes. Por favor intenta de nuevo más tarde.'
      });
    }
    next();
  };
}

const apiRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  message: 'Límite de peticiones a la API excedido. Intenta en un minuto.'
});

const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Demasiados intentos de acceso. Espera 15 minutos.'
});

app.use('/api', apiRateLimiter);

const ADMIN_SECRET = (process.env.ADMIN_SESSION_SECRET || '').trim() || (() => {
  console.warn('[SECURITY] ADMIN_SESSION_SECRET no definido en entorno; usando secreto efímero en memoria.');
  return crypto.randomBytes(32).toString('hex');
})();

const ALLOWED_PINS = (process.env.ADMIN_PINS || '')
  .split(',')
  .map(p => p.trim())
  .filter(Boolean);

function safeCompareStr(a, b) {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signAdminToken() {
  const payload = Buffer.from(JSON.stringify({
    role: 'admin',
    iat: Date.now(),
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000
  })).toString('base64url');
  const sig = crypto.createHmac('sha256', ADMIN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', ADMIN_SECRET).update(payload).digest('base64url');
  if (!safeCompareStr(sig, expectedSig)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed || parsed.role !== 'admin' || Date.now() > parsed.exp) return false;
    return true;
  } catch {
    return false;
  }
}

function requireAdminAuth(req, res, next) {
  const authHeader = req.headers['authorization'] || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const token = bearer || req.headers['x-admin-token'] || '';
  if (!verifyAdminToken(token)) {
    return res.status(401).json({ error: 'No autorizado. Inicia sesión en /panel para guardar cambios.' });
  }
  next();
}

app.post('/api/admin/login', loginRateLimiter, (req, res) => {
  if (ALLOWED_PINS.length === 0) {
    return res.status(503).json({ error: 'Acceso administrativo no configurado en variables de entorno (ADMIN_PINS).' });
  }
  const pin = req.body && typeof req.body.pin === 'string' ? req.body.pin.trim() : '';
  if (!pin) {
    return res.status(400).json({ error: 'Ingresa tu clave de acceso.' });
  }
  let valid = false;
  for (const allowed of ALLOWED_PINS) {
    if (safeCompareStr(pin, allowed)) {
      valid = true;
    }
  }
  if (!valid) {
    return res.status(401).json({ error: 'Clave incorrecta. Verifica tus credenciales.' });
  }
  return res.json({ success: true, token: signAdminToken() });
});

// ============================================================================
// AUTENTICACIÓN DE CONSULTANTES (HOJA DE VIDA HOLÍSTICA & PAGOS)
// ============================================================================
function signUserToken(email) {
  const payload = Buffer.from(JSON.stringify({
    role: 'user',
    email: String(email).trim().toLowerCase(),
    iat: Date.now(),
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000
  })).toString('base64url');
  const sig = crypto.createHmac('sha256', ADMIN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyUserToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', ADMIN_SECRET).update(payload).digest('base64url');
  if (!safeCompareStr(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed || parsed.role !== 'user' || !parsed.email || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function requireUserAuth(req, res, next) {
  const authHeader = req.headers['authorization'] || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const decoded = verifyUserToken(bearer);
  if (!decoded) {
    return res.status(401).json({ error: 'Sesión inválida o expirada. Inicia sesión con tu correo y contraseña.' });
  }
  req.holisticUser = decoded;
  next();
}

app.post('/api/auth/register', loginRateLimiter, async (req, res) => {
  try {
    const email = security.sanitizeHeaderText(req.body?.email || '', 254).toLowerCase();
    const fullName = security.sanitizeHeaderText(req.body?.fullName || req.body?.name || '', 120);
    const phone = security.sanitizeHeaderText(req.body?.phone || '', 40);
    const username = supabase.normalizeUsername(req.body?.username || '');
    const password = String(req.body?.password || '');

    if (!security.isValidEmail(email)) {
      return res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });
    }
    if (username) {
      if (username.length < 3) {
        return res.status(400).json({ error: 'El nombre de usuario debe tener al menos 3 caracteres.' });
      }
      const taken = await supabase.findUserByUsername(username);
      if (taken && taken.email !== email) {
        return res.status(409).json({ error: 'Ese nombre de usuario ya está ocupado. Elige otro.' });
      }
    }

    const existing = await supabase.findUserByEmail(email);
    if (existing) {
      if (!existing.password_hash) {
        const updated = await supabase.updateUserAccount(email, {
          fullName: fullName || existing.full_name,
          phone: phone || existing.phone,
          username: username || existing.username,
          newPassword: password
        });
        return res.status(200).json({
          success: true,
          token: signUserToken(email),
          user: {
            email: updated.email,
            username: updated.username || '',
            fullName: updated.full_name || '',
            phone: updated.phone || ''
          }
        });
      }
      return res.status(409).json({ error: 'Este correo ya tiene una Hoja de Vida Holística registrada. Inicia sesión con tu contraseña o con Google.' });
    }

    const created = await supabase.createHolisticUser({ email, fullName, phone, password, username });
    const token = signUserToken(email);
    return res.status(201).json({
      success: true,
      token,
      user: {
        email: created.email,
        username: created.username || '',
        fullName: created.full_name || fullName,
        phone: created.phone || phone
      }
    });
  } catch (err) {
    console.error('Error en /api/auth/register:', err.message);
    return res.status(500).json({ error: 'No se pudo crear la cuenta en este momento.' });
  }
});

app.post('/api/auth/login', loginRateLimiter, async (req, res) => {
  try {
    const identifier = security.sanitizeHeaderText(req.body?.identifier || req.body?.email || '', 254).toLowerCase();
    const password = String(req.body?.password || '');

    if (!identifier || !password) {
      return res.status(400).json({ error: 'Ingresa tu usuario o correo y tu contraseña.' });
    }

    const user = await supabase.findUserByIdentifier(identifier);
    if (!user) {
      return res.status(401).json({ error: 'Usuario, correo o contraseña incorrectos.' });
    }
    if (!user.password_hash) {
      return res.status(401).json({ error: 'Esta cuenta fue creada con Google. Ingresa con el botón "Continuar con Google" o crea una clave desde "Crear Cuenta".' });
    }
    if (!supabase.verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Usuario, correo o contraseña incorrectos.' });
    }

    return res.json({
      success: true,
      token: signUserToken(user.email),
      user: {
        email: user.email,
        username: user.username || '',
        fullName: user.full_name || '',
        phone: user.phone || ''
      }
    });
  } catch (err) {
    console.error('Error en /api/auth/login:', err.message);
    return res.status(500).json({ error: 'Error al iniciar sesión.' });
  }
});

const ADMIN_ALIASES = new Set([
  'cata',
  'catalina',
  'admin',
  'cataarango',
  'catalina@cataarango.com',
  'admin@cataarango.com',
  'hola@cataarango.com',
  String(process.env.ADMIN_EMAIL || '').trim().toLowerCase()
].filter(Boolean));

app.post('/api/auth/unified-login', loginRateLimiter, async (req, res) => {
  try {
    const identifier = security.sanitizeHeaderText(req.body?.identifier || req.body?.email || '', 254).toLowerCase();
    const password = String(req.body?.password || '');
    if (!identifier || !password) {
      return res.status(400).json({ error: 'Ingresa tu usuario o correo y tu clave.' });
    }

    if (ADMIN_ALIASES.has(identifier) && ALLOWED_PINS.length > 0) {
      let pinValid = false;
      for (const allowed of ALLOWED_PINS) {
        if (safeCompareStr(password.trim(), allowed)) pinValid = true;
      }
      if (pinValid) {
        return res.json({
          success: true,
          role: 'admin',
          redirectTo: '/transcendamos333',
          token: signAdminToken()
        });
      }
      return res.status(401).json({ error: 'Credenciales de administración incorrectas.' });
    }

    const user = await supabase.findUserByIdentifier(identifier);
    if (!user) {
      return res.status(401).json({ error: 'Usuario, correo o contraseña incorrectos.' });
    }
    if (!user.password_hash) {
      return res.status(401).json({ error: 'Esta cuenta usa Google. Haz clic en "Continuar con Google" o restablece una clave con tu correo.' });
    }
    if (!supabase.verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Usuario, correo o contraseña incorrectos.' });
    }

    return res.json({
      success: true,
      role: 'user',
      redirectTo: '/mi-espacio',
      token: signUserToken(user.email),
      user: {
        email: user.email,
        username: user.username || '',
        fullName: user.full_name || '',
        phone: user.phone || ''
      }
    });
  } catch (err) {
    console.error('Error en /api/auth/unified-login:', err.message);
    return res.status(500).json({ error: 'No se pudo iniciar sesión.' });
  }
});

app.post('/api/auth/forgot-password', loginRateLimiter, async (req, res) => {
  try {
    const email = security.sanitizeHeaderText(req.body?.email || '', 254).toLowerCase();
    if (!security.isValidEmail(email)) {
      return res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
    }
    if (!mailer.isSmtpConfigured()) {
      return res.status(503).json({ error: 'El servicio SMTP aún no está configurado en el servidor.' });
    }

    const user = await supabase.findUserByEmail(email);
    if (user) {
      const code = String(crypto.randomInt(100000, 1000000));
      const codeHash = crypto.createHash('sha256').update(`${email}:${code}:${ADMIN_SECRET}`).digest('hex');
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      const savedReset = await supabase.createPasswordResetCode({
        email,
        codeHash,
        expiresAt,
        ipAddress: req.ip || ''
      });
      if (!savedReset) {
        return res.status(500).json({ error: 'No se pudo generar el código de recuperación.' });
      }
      const mailRes = await mailer.sendOtpEmail({
        to: email,
        code,
        userName: user.full_name || user.username || ''
      });
      if (!mailRes.sent) {
        return res.status(502).json({ error: 'No se pudo enviar el correo de verificación en este momento.' });
      }
    }

    return res.json({
      success: true,
      message: 'Si tu correo está registrado, enviamos un código de 6 dígitos (válido 15 min).'
    });
  } catch (err) {
    console.error('Error en /api/auth/forgot-password:', err.message);
    return res.status(500).json({ error: 'Error procesando tu solicitud.' });
  }
});

app.post('/api/auth/reset-password', loginRateLimiter, async (req, res) => {
  try {
    const email = security.sanitizeHeaderText(req.body?.email || '', 254).toLowerCase();
    const code = String(req.body?.code || '').replace(/\D/g, '').slice(0, 6);
    const newPassword = String(req.body?.newPassword || '');

    if (!security.isValidEmail(email) || code.length !== 6) {
      return res.status(400).json({ error: 'Ingresa tu correo y el código de 6 dígitos enviado a tu email.' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 6 caracteres.' });
    }

    const resetRow = await supabase.getLatestPasswordReset(email);
    if (!resetRow) {
      return res.status(400).json({ error: 'No hay un código activo para este correo. Solicita uno nuevo.' });
    }
    if (Number(resetRow.attempts || 0) >= 5) {
      return res.status(429).json({ error: 'Superaste el máximo de intentos. Solicita un código nuevo.' });
    }
    if (Date.now() > Date.parse(resetRow.expires_at)) {
      return res.status(400).json({ error: 'El código expiró (15 min). Solicita uno nuevo.' });
    }

    const expectedHash = crypto.createHash('sha256').update(`${email}:${code}:${ADMIN_SECRET}`).digest('hex');
    if (!safeCompareStr(expectedHash, String(resetRow.code_hash || ''))) {
      await supabase.incrementResetAttempt(resetRow.id, resetRow.attempts || 0);
      return res.status(400).json({ error: 'Código de verificación incorrecto.' });
    }

    await supabase.markResetUsed(resetRow.id);
    await supabase.updateUserAccount(email, { newPassword });

    return res.json({
      success: true,
      message: 'Tu contraseña se actualizó con éxito. Ya puedes iniciar sesión.'
    });
  } catch (err) {
    console.error('Error en /api/auth/reset-password:', err.message);
    return res.status(500).json({ error: 'No se pudo restablecer la contraseña.' });
  }
});

app.use('/api', createLiveRoomRouter({ verifyUserToken, verifyAdminToken }));

app.use('/api', createPlatformRouter({
  requireUserAuth,
  requireAdminAuth,
  signAdminToken,
  signUserToken,
  verifyUserToken,
  verifyAdminToken,
  adminSecret: ADMIN_SECRET,
  loginRateLimiter
}));

app.get('/api/me/holistic-profile', requireUserAuth, async (req, res) => {
  try {
    const profile = await supabase.getHolisticProfile(req.holisticUser.email);
    if (!profile) {
      return res.status(404).json({ error: 'Perfil holístico no encontrado.' });
    }
    return res.json({ success: true, profile });
  } catch (err) {
    console.error('Error en /api/me/holistic-profile:', err.message);
    return res.status(500).json({ error: 'No se pudo consultar tu Hoja de Vida Holística.' });
  }
});

app.post('/api/quiz/archetypes', async (req, res) => {
  try {
    const authHeader = req.headers['authorization'] || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const isAdmin = Boolean(verifyAdminToken(bearer));
    const decoded = verifyUserToken(bearer);

    if (!isAdmin && (!decoded || !decoded.email)) {
      return res.status(401).json({
        error: 'Debes iniciar sesión en Mi Espacio y contar con un servicio pago activo para realizar el Quiz de Arquetipos.',
        paywall: true
      });
    }

    let userEmail = isAdmin
      ? security.sanitizeHeaderText(req.body?.email || 'catalina@cataarango.com', 254).toLowerCase()
      : decoded.email;
    let userName = security.sanitizeHeaderText(req.body?.name || req.body?.userName || '', 120);
    let activeTemplates = {};

    if (!isAdmin) {
      const profile = await supabase.getHolisticProfile(decoded.email);
      if (!profile || !profile.entitlements || !profile.entitlements.hasPaidAccess) {
        return res.status(403).json({
          error: 'El Quiz Identificador de Arquetipos es exclusivo para miembros con suscripción o mentoría activa.',
          paywall: true
        });
      }
      userName = userName || profile.user.fullName || '';
      activeTemplates = profile.archetypeTemplates || {};
    } else {
      activeTemplates = await supabase.getActiveTemplatesByArchetype().catch(() => ({}));
    }

    const predominantArchetype = security.sanitizeHeaderText(req.body?.predominantArchetype || '', 80);
    const scores = req.body?.scores && typeof req.body.scores === 'object' ? req.body.scores : null;
    const answers = Array.isArray(req.body?.answers) ? req.body.answers.slice(0, 15) : null;
    const monthKey = security.sanitizeHeaderText(req.body?.monthKey || '', 12);
    const guideData = req.body?.guideData && typeof req.body.guideData === 'object' ? req.body.guideData : null;

    if (!predominantArchetype || !scores) {
      return res.status(400).json({ error: 'Resultado del quiz incompleto.' });
    }

    const saved = await supabase.saveArchetypeQuizResult({
      userEmail,
      userName,
      predominantArchetype,
      scores,
      answers,
      monthKey,
      guideData
    });

    const pKey = predominantArchetype.toLowerCase().includes('victima') ? 'victima'
      : predominantArchetype.toLowerCase().includes('saboteador') ? 'saboteador'
      : predominantArchetype.toLowerCase().includes('complaciente') ? 'complaciente'
      : 'nino';

    return res.json({
      success: true,
      saved,
      activeTemplate: activeTemplates[pKey] || null
    });
  } catch (err) {
    console.error('Error en /api/quiz/archetypes:', err.message);
    return res.status(500).json({ error: 'No se pudo guardar el resultado del quiz.' });
  }
});

app.post('/api/scanner/save-result', async (req, res) => {
  try {
    const authHeader = req.headers['authorization'] || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const decoded = verifyUserToken(bearer);

    const bodyEmail = security.sanitizeHeaderText(req.body?.email || '', 254).toLowerCase();
    const userEmail = decoded?.email || (security.isValidEmail(bodyEmail) ? bodyEmail : '');
    const userName = security.sanitizeHeaderText(req.body?.name || '', 120);
    const detectedPattern = security.sanitizeHeaderText(req.body?.detectedPattern || '', 120);

    if (!detectedPattern) {
      return res.status(400).json({ error: 'Patrón detectado requerido.' });
    }

    const saved = await supabase.saveScannerResult({ userEmail, userName, detectedPattern });
    return res.json({ success: true, saved });
  } catch (err) {
    console.error('Error en /api/scanner/save-result:', err.message);
    return res.status(500).json({ error: 'No se pudo guardar el resultado.' });
  }
});

// ============================================================================
// CLEAN SLUGS & CANONICAL 301 REDIRECTS (ELIMINACIÓN ESTRICTA DE .HTML)
// ============================================================================
const SLUG_MAP_FROM_HTML = {
  '/index.html': '/',
  '/sobre-mi.html': '/sobre-mi',
  '/mentorias-y-cursos.html': '/mentorias',
  '/mentorias.html': '/mentorias',
  '/cursos.html': '/mentorias',
  '/comunidad.html': '/comunidad',
  '/testimonios.html': '/testimonios',
  '/contacto-y-faq.html': '/contacto',
  '/contacto.html': '/contacto',
  '/faq.html': '/contacto',
  '/escaner-de-patrones.html': '/escaner',
  '/escaner.html': '/escaner',
  '/pago-confirmado.html': '/pago-confirmado',
  '/portal-agencia.html': '/portal',
  '/portal.html': '/portal',
  '/landing-despertar.html': '/despertar',
  '/despertar.html': '/despertar',
  '/landing-escritura.html': '/escritura',
  '/escritura.html': '/escritura',
  '/landing-regreso-a-ti.html': '/regreso-a-ti',
  '/regreso-a-ti.html': '/regreso-a-ti',
  '/bienvenida.html': '/bienvenida',
  '/presentacion_profesional_cata_arango.html': '/presentacion',
  '/presentacion.html': '/presentacion',
  '/quiz-arquetipos.html': '/quiz-arquetipos',
  '/mi-espacio.html': '/mi-espacio',
  '/landing-taller.html': '/taller'
};

const LEGACY_SLUG_REDIRECTS = {
  '/mentorias-y-cursos': '/mentorias',
  '/cursos': '/mentorias',
  '/contacto-y-faq': '/contacto',
  '/faq': '/contacto',
  '/escaner-de-patrones': '/escaner',
  '/escaner-patrones': '/escaner',
  '/landing-despertar': '/despertar',
  '/landing-escritura': '/escritura',
  '/landing-regreso-a-ti': '/regreso-a-ti',
  '/portal-agencia': '/portal',
  '/agencia': '/portal'
};

// Middleware para forzar 301 permanente a slugs limpios sin .html
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return next();
  }

  const cleanReqPath = req.path.toLowerCase();
  const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';

  // 1. Redireccionar cualquier petición con extensión .html
  if (cleanReqPath.endsWith('.html')) {
    if (SLUG_MAP_FROM_HTML[cleanReqPath]) {
      return res.redirect(301, SLUG_MAP_FROM_HTML[cleanReqPath] + query);
    }
    const withoutExt = cleanReqPath.slice(0, -5);
    const target = withoutExt === '/index' ? '/' : withoutExt;
    return res.redirect(301, target + query);
  }

  // 2. Redireccionar slugs alternativos hacia su canónico
  if (LEGACY_SLUG_REDIRECTS[cleanReqPath]) {
    return res.redirect(301, LEGACY_SLUG_REDIRECTS[cleanReqPath] + query);
  }

  next();
});

// Adapter to run Netlify Functions inside Express
function runNetlifyFunction(fnPath) {
  return async (req, res) => {
    try {
      const { handler } = require(fnPath);
      const event = {
        httpMethod: req.method,
        path: req.path,
        headers: req.headers,
        queryStringParameters: req.query,
        body: req.rawBody
          ? req.rawBody.toString('utf8')
          : (typeof req.body === 'object' ? JSON.stringify(req.body) : (req.body || '')),
      };
      const response = await handler(event, {});
      if (response.headers) {
        for (const [k, v] of Object.entries(response.headers)) {
          res.setHeader(k, v);
        }
      }
      res.status(response.statusCode || 200).send(response.body);
    } catch (err) {
      console.error(`Error executing ${fnPath}:`, err);
      res.status(500).json({ error: 'Internal Server Error' });
    }
  };
}

// ============================================================================
// PERSISTENT CMS API (server-side database in data/cms.json)
// ============================================================================
const CMS_FILE = path.join(__dirname, 'data', 'cms.json');
let cmsMemoryCache = null;

function getCmsData() {
  const defaultWidgets = {
    elevenlabsActive: true,
    elevenlabsAgentId: 'agent_4301m6vny004frp8mgcqy6cb1xyj'
  };
  if (cmsMemoryCache) {
    if (!cmsMemoryCache.widgets) cmsMemoryCache.widgets = defaultWidgets;
    return cmsMemoryCache;
  }
  try {
    if (fs.existsSync(CMS_FILE)) {
      const raw = fs.readFileSync(CMS_FILE, 'utf8');
      cmsMemoryCache = JSON.parse(raw);
      if (!cmsMemoryCache.widgets) cmsMemoryCache.widgets = defaultWidgets;
      return cmsMemoryCache;
    }
  } catch (err) {
    console.error('Error reading data/cms.json:', err);
  }
  return { widgets: defaultWidgets, promo: { active: false }, cms: {}, landings: {} };
}

// GET /api/cms — Read persisted CMS data (Supabase + respaldo local)
app.get('/api/cms', async (req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  if (!cmsMemoryCache && supabase.isSupabaseConfigured()) {
    const sbData = await supabase.getCmsFromSupabase();
    if (sbData) {
      cmsMemoryCache = sbData;
    }
  }
  const data = getCmsData();
  res.json(data);
});

// POST /api/cms — Persist CMS updates from Admin Panel (protegido con token)
app.post('/api/cms', requireAdminAuth, async (req, res) => {
  try {
    const payload = req.body || {};
    const current = getCmsData();

    if (payload.widgets !== undefined) {
      current.widgets = Object.assign({}, current.widgets || {}, payload.widgets);
    }
    if (payload.promo !== undefined) {
      current.promo = Object.assign({}, current.promo || {}, payload.promo);
    }
    if (payload.cms !== undefined) {
      current.cms = Object.assign({}, current.cms || {}, payload.cms);
    }
    if (payload.landings !== undefined) {
      current.landings = current.landings || {};
      for (const [k, v] of Object.entries(payload.landings)) {
        current.landings[k] = Object.assign({}, current.landings[k] || {}, v);
      }
    }
    if (payload.landing && payload.landingKey) {
      current.landings = current.landings || {};
      current.landings[payload.landingKey] = Object.assign({}, current.landings[payload.landingKey] || {}, payload.landing);
    }

    const dir = path.dirname(CMS_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const tmpFile = CMS_FILE + '.tmp';
    fs.writeFileSync(tmpFile, JSON.stringify(current, null, 2), 'utf8');
    fs.renameSync(tmpFile, CMS_FILE);
    cmsMemoryCache = current;

    await supabase.saveCmsToSupabase(current);

    res.json({
      success: true,
      message: 'Configuración guardada exitosamente en el servidor y base de datos',
      updated_at: new Date().toISOString(),
      data: current
    });
  } catch (err) {
    console.error('Error saving data to cms.json:', err.message);
    res.status(500).json({ error: 'Error guardando en el servidor.' });
  }
});

// ============================================================================
// CANONICAL CLEAN ROUTES (SERVE HTML PAGES SECURELY WITHOUT EXTENSION)
// ============================================================================

// 1. Inicio
app.get('/', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  res.sendFile(path.join(__dirname, 'index.html'));
});

// 2. Panel de Autogestión (Acceso directo por /panel/* y alias retrocompatible /transcendamos333/*)
app.get(['/panel', '/panel/:section', '/transcendamos333', '/transcendamos333/:section', '/trascendamos333', '/trascendamos333/:section'], (req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.sendFile(path.join(__dirname, 'admin.html'));
});

// 3. Sobre Mí
app.get('/sobre-mi', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  res.sendFile(path.join(__dirname, 'sobre-mi.html'));
});

// 4. Mentorías y Cursos
app.get('/mentorias', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  res.sendFile(path.join(__dirname, 'mentorias-y-cursos.html'));
});

// 5. Comunidad
app.get('/comunidad', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  res.sendFile(path.join(__dirname, 'comunidad.html'));
});

// 6. Testimonios
app.get('/testimonios', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  res.sendFile(path.join(__dirname, 'testimonios.html'));
});

// 7. Contacto & FAQ
app.get('/contacto', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  res.sendFile(path.join(__dirname, 'contacto-y-faq.html'));
});

// 8. Escáner de Patrones Inconscientes
app.get('/escaner', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  res.sendFile(path.join(__dirname, 'escaner-de-patrones.html'));
});

// 9. Confirmación de Pago Bold
app.get('/pago-confirmado', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.sendFile(path.join(__dirname, 'pago-confirmado.html'));
});

// 10. Portal Agencia Blessia
app.get('/portal', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  res.sendFile(path.join(__dirname, 'portal-agencia.html'));
});

// 11. Portada de Bienvenida
app.get('/bienvenida', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  res.sendFile(path.join(__dirname, 'bienvenida.html'));
});

// 12. Presentación Profesional Blessia
app.get('/presentacion', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  res.sendFile(path.join(__dirname, 'presentacion_profesional_cata_arango.html'));
});

// 12. Landings de Promoción & Captura
app.get('/despertar', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  res.sendFile(path.join(__dirname, 'landing-despertar.html'));
});

app.get('/escritura', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  res.sendFile(path.join(__dirname, 'landing-escritura.html'));
});

app.get('/regreso-a-ti', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  res.sendFile(path.join(__dirname, 'landing-regreso-a-ti.html'));
});

// 13. Quiz Identificador de Arquetipos & Mi Espacio (Hoja de Vida Holística)
app.get('/quiz-arquetipos', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  res.sendFile(path.join(__dirname, 'quiz-arquetipos.html'));
});

app.get('/mi-espacio', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.sendFile(path.join(__dirname, 'mi-espacio.html'));
});

// 14. Landing de captación (embudo orgánico → comunidad)
app.get(['/taller', '/workshop'], (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.sendFile(path.join(__dirname, 'landing-taller.html'));
});

const leadRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 8,
  message: 'Demasiados intentos. Inténtalo de nuevo en unos minutos.'
});

const LANDING_COMMUNITY_URL = (process.env.LANDING_COMMUNITY_URL || 'https://chat.whatsapp.com/GJceVBybSww4jmpqSjcwbi?s=cl&p=i&iam=2').trim();

app.post('/api/leads', leadRateLimiter, async (req, res) => {
  try {
    const body = req.body || {};
    // Honeypot: los bots rellenan este campo oculto; respondemos éxito sin guardar
    if (String(body.website || '').trim() !== '') {
      return res.json({ success: true, communityUrl: LANDING_COMMUNITY_URL });
    }
    // Trampa de tiempo: un humano tarda más de 2.5 s en completar el formulario
    const elapsed = Number(body.elapsedMs);
    if (Number.isFinite(elapsed) && elapsed < 2500) {
      return res.json({ success: true, communityUrl: LANDING_COMMUNITY_URL });
    }

    const fullName = security.sanitizeHeaderText(body.fullName || '', 80);
    const email = security.sanitizeHeaderText(body.email || '', 254).toLowerCase();
    const phoneDigits = String(body.phone || '').replace(/[^\d+]/g, '').slice(0, 20);
    const onlyDigits = phoneDigits.replace(/\D/g, '');

    if (fullName.length < 2) {
      return res.status(400).json({ error: 'Escribe tu nombre.' });
    }
    if (!security.isValidEmail(email)) {
      return res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
    }
    if (onlyDigits.length < 7 || onlyDigits.length > 15) {
      return res.status(400).json({ error: 'Ingresa un número de WhatsApp válido (con código de país).' });
    }
    if (body.consent !== true) {
      return res.status(400).json({ error: 'Debes aceptar el tratamiento de datos para continuar.' });
    }

    const rawUtm = body.utm && typeof body.utm === 'object' ? body.utm : {};
    const utm = {};
    for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'ref']) {
      if (rawUtm[k]) utm[k] = security.sanitizeHeaderText(rawUtm[k], 80);
    }

    await supabase.saveLandingLead({
      fullName,
      email,
      phone: phoneDigits,
      source: 'taller',
      utm,
      userAgent: req.headers['user-agent'] || ''
    });

    return res.json({ success: true, communityUrl: LANDING_COMMUNITY_URL });
  } catch (err) {
    console.error('Error en /api/leads:', err.message);
    return res.status(500).json({ error: 'No pudimos registrar tus datos. Inténtalo nuevamente en un momento.' });
  }
});

// Registro de píxel / clic al entrar a la comunidad (permite saber quién dio el paso final)
app.post('/api/leads/community-click', leadRateLimiter, async (req, res) => {
  try {
    const email = security.sanitizeHeaderText(req.body?.email || '', 254).toLowerCase();
    if (security.isValidEmail(email)) {
      await supabase.markLeadJoinedCommunity(email);
    }
    return res.json({ success: true });
  } catch (err) {
    return res.json({ success: false });
  }
});

app.get('/api/admin/leads.csv', requireAdminAuth, async (req, res) => {
  try {
    const leads = await supabase.listLandingLeads();
    const safe = (v) => {
      let s = String(v === undefined || v === null ? '' : v).replace(/"/g, '""');
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return `"${s}"`;
    };
    const rows = [['Fecha', 'Nombre', 'Correo', 'WhatsApp', 'EntroComunidad', 'FechaComunidad', 'Fuente', 'UTM', 'Registros'].map(safe).join(',')];
    for (const l of leads) {
      rows.push([
        l.created_at, l.full_name, l.email, l.phone, l.joined_community ? 'SI' : 'NO', l.joined_community_at || '', l.source, JSON.stringify(l.utm || {}), l.submissions
      ].map(safe).join(','));
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="leads-landing.csv"');
    res.send('\uFEFF' + rows.join('\r\n'));
  } catch (err) {
    res.status(500).json({ error: 'No se pudo exportar.' });
  }
});

// Standard API Routes
app.get('/api/paypal-config', (req, res) => {
  try {
    const { getPayPalConfig } = require('./netlify/functions/_paypal');
    const cfg = getPayPalConfig();
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      enabled: cfg.configured,
      clientId: cfg.configured ? cfg.clientId : '',
      env: cfg.env,
      currency: 'USD'
    });
  } catch {
    return res.json({ enabled: false, clientId: '', env: 'sandbox', currency: 'USD' });
  }
});
app.all('/api/paypal-create-order', runNetlifyFunction('./netlify/functions/paypal-create-order.js'));
app.all('/api/paypal-capture-order', runNetlifyFunction('./netlify/functions/paypal-capture-order.js'));
app.all('/api/paypal-webhook', runNetlifyFunction('./netlify/functions/paypal-webhook.js'));
app.all('/api/bold-checkout', runNetlifyFunction('./netlify/functions/bold-checkout.js'));
app.all('/api/bold-webhook', runNetlifyFunction('./netlify/functions/bold-webhook.js'));
app.all('/api/contact', runNetlifyFunction('./netlify/functions/contact.js'));
app.all('/api/calendar', runNetlifyFunction('./netlify/functions/google-calendar.js'));
app.all('/api/google-calendar', runNetlifyFunction('./netlify/functions/google-calendar.js'));
app.all('/api/send-scanner-link', runNetlifyFunction('./netlify/functions/send-scanner-link.js'));

// Health check endpoint
app.get('/health', (req, res) => res.status(200).send('OK'));

// Bloqueo estricto de archivos internos, dotfiles, scripts y directorios privados
const BLOCKED_EXACT_PATHS = new Set([
  '/admin.html',
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/dockerfile',
  '/netlify.toml',
  '/_headers',
  '/_redirects'
]);

const BLOCKED_DIR_PREFIXES = [
  '/data/',
  '/netlify/',
  '/node_modules/',
  '/scratch/',
  '/meta_ads_video/'
];

app.use((req, res, next) => {
  const reqPath = decodeURIComponent(req.path || '/').toLowerCase();
  if (
    reqPath.split('/').some(seg => seg.startsWith('.') && seg.length > 1) ||
    BLOCKED_DIR_PREFIXES.some(prefix => reqPath === prefix.slice(0, -1) || reqPath.startsWith(prefix)) ||
    BLOCKED_EXACT_PATHS.has(reqPath) ||
    (!reqPath.startsWith('/assets/') && /\.(md|py|sh|log|json)$/i.test(reqPath))
  ) {
    return res.status(403).send('Forbidden');
  }
  next();
});

// Optimized Static Assets Delivery (index and extensions disabled to enforce clean routes)
app.use(express.static(path.join(__dirname, '.'), {
  index: false,
  extensions: false,
  dotfiles: 'deny',
  maxAge: '7d',
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    } else if (filePath.match(/\.(jpg|jpeg|png|webp|svg|ico|mp4|ogg|mp3|woff2|woff|ttf)$/i)) {
      res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
    } else if (filePath.match(/\.(css|js)$/i)) {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    }
  }
}));

// Fallback to index.html for unknown clean routes (excluding static file assets)
app.use((req, res) => {
  if (req.method === 'GET') {
    if (path.extname(req.path)) {
      return res.status(404).send('Not Found');
    }
    res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
    res.sendFile(path.join(__dirname, 'index.html'));
  } else {
    res.status(404).send('Not Found');
  }
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Cata Arango Holistic Server running on port ${PORT}`);
});
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;
server.requestTimeout = 120000;
