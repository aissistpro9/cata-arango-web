/**
 * Router Express para Plataforma Holística SaaS:
 * - Google OAuth (GIS ID Token + OAuth2 Redirect)
 * - Gestión de cuenta y bitácora mensual por arquetipo
 * - Comunidad web estilo GitHub Discussions (gratis + niveles de pago + publicidad)
 * - Panel Web Software para Cata (/api/admin/platform/...)
 */

const express = require('express');
const crypto = require('node:crypto');
const supabase = require('./_supabase');
const security = require('./_security');
const mailer = require('./_mailer');
const aiBank = require('../../assets/js/archetype-ai-bank');
const almaKnowledge = require('../../assets/js/alma-knowledge');

function signOAuthState(payloadObj, secret) {
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyOAuthState(stateStr, secret) {
  if (!stateStr || !stateStr.includes('.')) return null;
  const [payload, sig] = stateStr.split('.');
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const bufA = Buffer.from(sig, 'utf8');
  const bufB = Buffer.from(expected, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function safeReturnTo(raw) {
  const val = String(raw || '').trim();
  if (/^\/[a-zA-Z0-9_\-/?=&]*$/.test(val) && !val.startsWith('//')) {
    return val;
  }
  return '/mi-espacio';
}

function getRequestSiteUrl(req) {
  const configured = (process.env.SITE_URL || '').trim().replace(/\/+$/, '');
  if (configured && (!req || !String(req.get('host') || '').includes('localhost'))) {
    return configured;
  }
  if (req && req.get('host')) {
    const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
    return `${proto}://${req.get('host')}`;
  }
  return security.getSiteUrl();
}

function createPlatformRouter({
  requireUserAuth,
  requireAdminAuth,
  signAdminToken,
  signUserToken,
  verifyUserToken,
  verifyAdminToken,
  adminSecret,
  loginRateLimiter
}) {
  const router = express.Router();
  const gsiOriginCache = new Map();

  const GOOGLE_ADMIN_EMAILS = new Set([
    String(process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
    String(process.env.GMAIL_USER || '').trim().toLowerCase(),
    'trascedamosjuntos89@gmail.com'
  ].filter(Boolean));

  async function checkGsiOriginAllowed(clientId, siteUrl) {
    if (!clientId || !siteUrl) return false;
    const key = `${clientId}|${siteUrl}`;
    const cached = gsiOriginCache.get(key);
    if (cached && Date.now() - cached.ts < 5 * 60 * 1000) return cached.allowed;
    try {
      const r = await fetch(
        `https://accounts.google.com/gsi/status?client_id=${encodeURIComponent(clientId)}&as=123`,
        { headers: { Origin: siteUrl, Referer: siteUrl + '/' } }
      );
      const allowed = r.status === 200;
      gsiOriginCache.set(key, { allowed, ts: Date.now() });
      return allowed;
    } catch (_) {
      return false;
    }
  }

  async function resolveActor(req) {
    const authHeader = req.headers['authorization'] || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!bearer) return { role: 'guest', email: '', allowedChannels: new Set(['anuncios', 'despertar-gratuito']), communityRole: 'guest' };

    if (verifyAdminToken && verifyAdminToken(bearer)) {
      return {
        role: 'admin',
        email: 'catalina@cataarango.com',
        fullName: 'Cata Arango',
        communityRole: 'admin',
        hasPaidAccess: true,
        allowedChannels: new Set(supabase.COMMUNITY_CHANNELS.map(c => c.slug))
      };
    }

    const decoded = verifyUserToken(bearer);
    if (!decoded || !decoded.email) {
      return { role: 'guest', email: '', hasPaidAccess: false, allowedChannels: new Set(['anuncios', 'despertar-gratuito']), communityRole: 'guest' };
    }

    const profile = await supabase.getHolisticProfile(decoded.email);
    if (!profile) {
      return { role: 'guest', email: '', hasPaidAccess: false, allowedChannels: new Set(['anuncios', 'despertar-gratuito']), communityRole: 'guest' };
    }

    return {
      role: 'user',
      email: profile.user.email,
      fullName: profile.user.fullName || profile.user.username || profile.user.email.split('@')[0],
      communityRole: profile.entitlements.communityRole,
      hasPaidAccess: Boolean(profile.entitlements.hasPaidAccess),
      allowedChannels: new Set(profile.entitlements.allowedChannels)
    };
  }

  // ============================================================================
  // 1. GOOGLE OAUTH & CONFIGURACIÓN DE AUTH
  // ============================================================================
  router.get('/auth/config', async (req, res) => {
    const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    const cleanId = clientId && !clientId.startsWith('REEMPLAZAR') ? clientId : '';
    const siteUrl = getRequestSiteUrl(req);
    const gisOriginAuthorized = cleanId ? await checkGsiOriginAllowed(cleanId, siteUrl) : false;
    res.json({
      googleEnabled: Boolean(cleanId),
      googleClientId: cleanId,
      gisOriginAuthorized,
      expectedOrigin: siteUrl,
      expectedRedirectUri: `${siteUrl}/api/auth/google/callback`
    });
  });

  // Google Identity Services (ID Token desde botón oficial GIS)
  router.post('/auth/google', loginRateLimiter, async (req, res) => {
    try {
      const credential = String(req.body?.credential || '').trim();
      const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
      if (!clientId || !credential) {
        return res.status(400).json({ error: 'Token de Google o configuración no válidos.' });
      }

      const verifyRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
      if (!verifyRes.ok) {
        return res.status(401).json({ error: 'No se pudo verificar tu sesión con Google.' });
      }
      const info = await verifyRes.json();
      if (info.aud !== clientId || String(info.email_verified) !== 'true' || !info.email) {
        return res.status(401).json({ error: 'Token de Google rechazado por audiencia o verificación.' });
      }

      const cleanEmail = String(info.email).trim().toLowerCase();
      if (GOOGLE_ADMIN_EMAILS.has(cleanEmail) && typeof signAdminToken === 'function') {
        return res.json({
          success: true,
          role: 'admin',
          redirectTo: '/panel',
          token: signAdminToken()
        });
      }

      const user = await supabase.upsertGoogleUser({
        email: cleanEmail,
        fullName: info.name || info.given_name || '',
        googleSub: info.sub || '',
        avatarUrl: info.picture || ''
      });

      const token = signUserToken(user.email);
      return res.json({
        success: true,
        role: 'user',
        token,
        user: {
          email: user.email,
          username: user.username || '',
          fullName: user.full_name || '',
          avatarUrl: user.avatar_url || ''
        }
      });
    } catch (err) {
      console.error('Error en /api/auth/google:', err.message);
      return res.status(500).json({ error: 'Error iniciando sesión con Google.' });
    }
  });

  // Google OAuth2 Redirect Flow (respaldo universal desktop/móvil)
  router.get('/auth/google/start', (req, res) => {
    const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
    if (!clientId || !clientSecret) {
      return res.redirect('/mi-espacio?google_error=config');
    }
    const returnTo = safeReturnTo(req.query.returnTo);
    const siteUrl = getRequestSiteUrl(req);
    const redirectUri = `${siteUrl}/api/auth/google/callback`;
    const state = signOAuthState({ returnTo, exp: Date.now() + 10 * 60 * 1000 }, adminSecret);

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', 'openid email profile');
    authUrl.searchParams.set('prompt', 'select_account');
    authUrl.searchParams.set('state', state);
    return res.redirect(authUrl.toString());
  });

  router.get('/auth/google/callback', async (req, res) => {
    try {
      const code = String(req.query.code || '').trim();
      const stateRaw = String(req.query.state || '').trim();
      const parsedState = verifyOAuthState(stateRaw, adminSecret);
      const returnTo = safeReturnTo(parsedState && parsedState.returnTo);

      if (!code || !parsedState) {
        return res.redirect(`${returnTo}?google_error=cancelled`);
      }

      const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
      const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
      const siteUrl = getRequestSiteUrl(req);
      const redirectUri = `${siteUrl}/api/auth/google/callback`;

      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code'
        }).toString()
      });

      if (!tokenRes.ok) {
        return res.redirect(`${returnTo}?google_error=token`);
      }
      const tokenData = await tokenRes.json();
      const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` }
      });
      if (!profileRes.ok) {
        return res.redirect(`${returnTo}?google_error=userinfo`);
      }
      const gUser = await profileRes.json();
      if (!gUser.email || gUser.email_verified === false) {
        return res.redirect(`${returnTo}?google_error=email`);
      }

      const gCleanEmail = String(gUser.email).trim().toLowerCase();
      if (GOOGLE_ADMIN_EMAILS.has(gCleanEmail) && typeof signAdminToken === 'function') {
        const admToken = signAdminToken();
        return res.redirect(`/transcendamos333#admin_token=${encodeURIComponent(admToken)}`);
      }

      const user = await supabase.upsertGoogleUser({
        email: gCleanEmail,
        fullName: gUser.name || '',
        googleSub: gUser.sub || '',
        avatarUrl: gUser.picture || ''
      });

      const appToken = signUserToken(user.email);
      return res.redirect(`${returnTo}#auth_token=${encodeURIComponent(appToken)}`);
    } catch (err) {
      console.error('Error en /api/auth/google/callback:', err.message);
      return res.redirect('/mi-espacio?google_error=server');
    }
  });

  // ============================================================================
  // 2. CUENTA Y BITÁCORA MENSUAL DEL USUARIO
  // ============================================================================
  router.patch('/me/account', requireUserAuth, async (req, res) => {
    try {
      const updated = await supabase.updateUserAccount(req.holisticUser.email, {
        fullName: req.body?.fullName,
        phone: req.body?.phone,
        username: req.body?.username,
        bio: req.body?.bio,
        newPassword: req.body?.newPassword
      });
      res.json({
        success: true,
        user: {
          email: updated.email,
          username: updated.username || '',
          fullName: updated.full_name || '',
          phone: updated.phone || '',
          bio: updated.bio || '',
          hasPassword: Boolean(updated.password_hash)
        }
      });
    } catch (err) {
      res.status(400).json({ error: err.message || 'No se pudo actualizar tu perfil.' });
    }
  });

  router.post('/me/journal', requireUserAuth, async (req, res) => {
    try {
      const id = String(req.body?.id || '').trim();
      const monthKey = security.sanitizeHeaderText(req.body?.monthKey || '', 12);
      const archetype = security.sanitizeHeaderText(req.body?.archetype || '', 60);
      const entryType = security.sanitizeHeaderText(req.body?.entryType || 'guia_mensual', 40);
      const promptTitle = security.sanitizeHeaderText(req.body?.promptTitle || '', 180);
      const content = String(req.body?.content || '').trim();

      if (!content) {
        return res.status(400).json({ error: 'Escribe tu reflexión antes de guardar.' });
      }
      const now = new Date();
      const validMonth = /^\d{4}-\d{2}$/.test(monthKey)
        ? monthKey
        : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

      const entry = await supabase.saveJournalEntry({
        id,
        userEmail: req.holisticUser.email,
        monthKey: validMonth,
        archetype,
        entryType,
        promptTitle,
        content
      });
      res.json({ success: true, entry });
    } catch (err) {
      res.status(500).json({ error: 'No se pudo guardar en tu bitácora.' });
    }
  });

  router.delete('/me/journal/:id', requireUserAuth, async (req, res) => {
    const ok = await supabase.deleteJournalEntry(req.params.id, req.holisticUser.email);
    res.json({ success: ok });
  });

  // Notificaciones del estudiante
  router.get('/me/notifications', requireUserAuth, async (req, res) => {
    const notifications = await supabase.listUserNotifications(req.holisticUser.email);
    res.json({ success: true, notifications });
  });

  router.post('/me/notifications/read', requireUserAuth, async (req, res) => {
    const ok = await supabase.markNotificationsRead(req.holisticUser.email, req.body?.id || '');
    res.json({ success: ok });
  });

  // CRUD Eliminar notificaciones individuales o leídas
  router.delete('/me/notifications/:id', requireUserAuth, async (req, res) => {
    const ok = await supabase.deleteUserNotification(req.holisticUser.email, req.params.id);
    res.json({ success: ok });
  });

  router.delete('/me/notifications', requireUserAuth, async (req, res) => {
    const ok = await supabase.deleteUserNotification(req.holisticUser.email, '');
    res.json({ success: ok });
  });

  // Feed progresivo anual de El Despertar ($0): 1 carta semanal liberada por semana + reflexión diaria (365 días)
  router.get('/me/despertar-feed', requireUserAuth, (req, res) => {
    const now = new Date();
    const startOfYear = new Date(now.getFullYear(), 0, 1);
    const dayOfYear = Math.max(1, Math.min(365, Math.floor((now - startOfYear) / 86400000) + 1));
    const currentWeek = Math.max(1, Math.min(52, Math.ceil(dayOfYear / 7)));

    const WEEKLY_THEMES = [
      'Soltar el piloto automático y volver al cuerpo',
      'Reconocer la voz crítica sin obedecerla',
      'Poner un límite amoroso sin culpa',
      'Habitar el silencio sin huir hacia la hiperproductividad',
      'Mirar al niño interior con compasión adulta',
      'Honrar tu linaje sin cargar lealtades invisibles',
      'Respirar antes de reaccionar desde la herida',
      'Elegirte sin esperar validación externa',
      'Transformar el perfeccionismo en presencia suficiente',
      'Dar permiso a las emociones incómodas para pasar',
      'Reconstruir la confianza en tu intuición corporal',
      'Cerrar ciclos emocionales con gratitud y soberanía'
    ];

    const DAILY_SEEDS = [
      'Hoy no tienes que demostrar tu valor; solo habitar tu presencia.',
      'Respira profundo tres veces antes de decir que sí a algo que tu cuerpo rechaza.',
      'Lo que hoy te incomoda puede estar mostrándote un límite que necesita nacer.',
      'Elegirte no es egoísmo: es el inicio de vínculos honestos.',
      'Tu sistema nervioso aprende paz cuando bajas el ritmo un 10% hoy.',
      'Observa qué historia te cuentas cuando algo no sale perfecto.',
      'Hoy practica una pausa consciente de 2 minutos sin pantallas.'
    ];

    const unlockedLetters = [];
    for (let w = currentWeek; w >= Math.max(1, currentWeek - 3); w--) {
      const theme = WEEKLY_THEMES[(w - 1) % WEEKLY_THEMES.length];
      unlockedLetters.push({
        week: w,
        year: now.getFullYear(),
        title: `Carta de Consciencia · Semana ${w}`,
        theme,
        excerpt: `Esta semana trabajamos: "${theme}". Dedica 10 minutos a observar en qué momento del día actúas en automático y escribe qué necesita tu cuerpo hoy.`,
        unlocked: true
      });
    }

    const dailyReflection = {
      dayOfYear,
      date: now.toISOString().slice(0, 10),
      title: `Reflexión Diaria · Día ${dayOfYear} de 365`,
      message: DAILY_SEEDS[(dayOfYear - 1) % DAILY_SEEDS.length]
    };

    res.json({
      success: true,
      currentWeek,
      dayOfYear,
      dailyReflection,
      weeklyLetters: unlockedLetters,
      nextUnlockNote: `La Carta de la Semana ${Math.min(52, currentWeek + 1)} se habilitará automáticamente el próximo lunes.`
    });
  });

  // Guardar grabación de sesión en vivo (Biblioteca de Grabaciones o Bitácora 1 a 1)
  router.post('/live-recordings', requireAdminAuth, async (req, res) => {
    try {
      const { title, serviceScope, fileUrl, description, durationSeconds } = req.body || {};
      if (!title) return res.status(400).json({ error: 'Título de grabación requerido.' });
      const saved = await supabase.createResource({
        title: security.sanitizeHeaderText(title, 140),
        description: security.sanitizeHeaderText(
          description || `Grabación oficial de sesión en vivo (${Math.round((Number(durationSeconds) || 0) / 60)} min).`,
          400
        ),
        resourceType: 'recording',
        fileUrl: String(fileUrl || '').trim(),
        contentMarkdown: '',
        serviceScope: String(serviceScope || 'membresia-refugio').trim(),
        archetypeTag: ''
      });
      res.status(201).json({ success: true, recording: saved });
    } catch (err) {
      res.status(500).json({ error: 'No se pudo registrar la grabación.' });
    }
  });

  // Cancelar renovación automática de suscripción mensual
  router.post('/me/enrollments/:id/cancel', requireUserAuth, async (req, res) => {
    try {
      const updated = await supabase.cancelUserEnrollment(req.params.id, req.holisticUser.email);
      if (!updated) return res.status(404).json({ error: 'Suscripción no encontrada.' });
      await supabase.createNotification({
        userEmail: req.holisticUser.email,
        type: 'subscription_cancelled',
        title: `Renovación cancelada · ${updated.service_name || updated.service_id}`,
        message: 'Tu ciclo actual seguirá activo hasta su fecha de vencimiento.',
        linkUrl: '/mi-espacio'
      }).catch(() => {});
      const u = await supabase.findUserByEmail(req.holisticUser.email).catch(() => null);
      await mailer.sendSubscriptionNoticeEmail({
        to: req.holisticUser.email,
        userName: u ? u.full_name : '',
        serviceName: updated.service_name || updated.service_id,
        type: 'cancelled',
        expiresAt: updated.expires_at
      }).catch(() => {});
      res.json({ success: true, enrollment: updated });
    } catch (err) {
      res.status(500).json({ error: 'No se pudo cancelar la renovación.' });
    }
  });

  // Seguimiento 1 a 1 & Árbol Genealógico del alumno (requiere servicio pago activo)
  router.get('/me/mentorship', requireUserAuth, async (req, res) => {
    const profile = await supabase.getHolisticProfile(req.holisticUser.email);
    if (!profile || !profile.entitlements?.hasPaidAccess) {
      return res.status(403).json({ error: 'Disponible para alumnas con mentoría o membresía activa.' });
    }
    const progress = await supabase.getMentorshipProgress(req.holisticUser.email);
    res.json({ success: true, progress });
  });

  router.post('/me/mentorship', requireUserAuth, async (req, res) => {
    try {
      const profile = await supabase.getHolisticProfile(req.holisticUser.email);
      if (!profile || !profile.entitlements?.hasPaidAccess) {
        return res.status(403).json({ error: 'Disponible para alumnas con mentoría o membresía activa.' });
      }
      const allowedMent = ['renacer-interno', 'proceso-despertar', 'regreso-a-ti', 'membresia-santuario', 'membresia-refugio', 'membresia-memoria', 'sanacion-consciente', 'escritura-terapeutica'];
      const rawSvc = security.sanitizeHeaderText(req.body?.serviceId || 'renacer-interno', 60);
      const serviceId = allowedMent.includes(rawSvc) ? rawSvc : 'renacer-interno';
      const saved = await supabase.upsertMentorshipProgress({
        userEmail: req.holisticUser.email,
        serviceId,
        femaleLineageNotes: req.body?.femaleLineageNotes,
        maleLineageNotes: req.body?.maleLineageNotes,
        rootPattern: req.body?.rootPattern,
        integrationHomework: req.body?.integrationHomework
      });
      res.json({ success: Boolean(saved), progress: saved });
    } catch (err) {
      res.status(500).json({ error: 'No se pudo guardar tu progreso.' });
    }
  });

  // Canal Prioritario VIP 1 a 1 (Texto y Notas de Voz)
  router.get('/me/vip-messages', requireUserAuth, async (req, res) => {
    const profile = await supabase.getHolisticProfile(req.holisticUser.email);
    const active = profile ? profile.entitlements.activeServices : [];
    if (!active.includes('membresia-santuario') && !active.includes('renacer-interno')) {
      return res.status(403).json({ error: 'Exclusivo para El Santuario VIP o Renacer Interno.' });
    }
    const messages = await supabase.listVipMessages(req.holisticUser.email);
    res.json({ success: true, messages });
  });

  router.post('/me/upload-voice', requireUserAuth, async (req, res) => {
    try {
      const profile = await supabase.getHolisticProfile(req.holisticUser.email);
      const active = profile ? profile.entitlements.activeServices : [];
      if (!active.includes('membresia-santuario') && !active.includes('renacer-interno')) {
        return res.status(403).json({ error: 'Exclusivo para El Santuario VIP o Renacer Interno.' });
      }
      const { filename, contentType, base64 } = req.body || {};
      const cleanBase64 = String(base64 || '').replace(/^data:[^;]+;base64,/, '').trim();
      const bytes = Buffer.from(cleanBase64, 'base64').length;
      if (!bytes || bytes > 5 * 1024 * 1024) {
        return res.status(400).json({ error: 'La nota de voz debe pesar máximo 5 MB.' });
      }
      const normType = String(contentType || '').toLowerCase().split(';')[0];
      if (!['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/mp3', 'audio/ogg', 'audio/wav'].includes(normType)) {
        return res.status(400).json({ error: 'Formato de audio no permitido.' });
      }
      const url = await supabase.uploadResourceToSupabase({
        filename: filename || `nota-voz-${Date.now()}.webm`,
        contentType: normType,
        base64: cleanBase64
      });
      res.json({ success: true, url });
    } catch (err) {
      res.status(400).json({ error: err.message || 'Error subiendo nota de voz.' });
    }
  });

  router.post('/me/vip-messages', requireUserAuth, async (req, res) => {
    try {
      const profile = await supabase.getHolisticProfile(req.holisticUser.email);
      const active = profile ? profile.entitlements.activeServices : [];
      if (!active.includes('membresia-santuario') && !active.includes('renacer-interno')) {
        return res.status(403).json({ error: 'Exclusivo para El Santuario VIP o Renacer Interno.' });
      }
      const messageText = String(req.body?.messageText || '').trim();
      const audioUrl = String(req.body?.audioUrl || '').trim();
      if (!messageText && !audioUrl) {
        return res.status(400).json({ error: 'Escribe un mensaje o graba una nota de voz.' });
      }
      const msg = await supabase.createVipMessage({
        userEmail: req.holisticUser.email,
        senderRole: 'student',
        messageText,
        audioUrl
      });
      res.status(201).json({ success: true, message: msg });
    } catch (err) {
      res.status(500).json({ error: 'No se pudo enviar el mensaje VIP.' });
    }
  });

  // Plantillas activas del Banco de Guías (requiere acceso pago o admin)
  router.get('/archetype-templates/active', async (req, res) => {
    try {
      const actor = await resolveActor(req);
      if (actor.role === 'guest' || !actor.hasPaidAccess) {
        return res.status(403).json({
          error: 'Exclusivo para miembros con membresía o mentoría activa.',
          paywall: true
        });
      }
      const templates = await supabase.getActiveTemplatesByArchetype();
      res.json({ success: true, templates });
    } catch (err) {
      res.status(500).json({ error: 'No se pudieron cargar las guías activas.' });
    }
  });

  // ============================================================================
  // 3. COMUNIDAD WEB ESTILO GITHUB DISCUSSIONS + PUBLICIDAD
  // ============================================================================
  router.get('/community/channels', async (req, res) => {
    try {
      const actor = await resolveActor(req);
      const [channels, ads] = await Promise.all([
        supabase.listCommunityChannelsSummary(actor.allowedChannels),
        supabase.listCommunityAds(true)
      ]);
      res.json({
        success: true,
        actor: {
          authenticated: actor.role !== 'guest',
          role: actor.communityRole,
          fullName: actor.fullName || ''
        },
        channels,
        ads: Array.isArray(ads) ? ads : []
      });
    } catch (err) {
      res.status(500).json({ error: 'No se pudieron cargar los canales.' });
    }
  });

  router.get('/community/posts', async (req, res) => {
    try {
      const actor = await resolveActor(req);
      const channelSlug = String(req.query.channel || 'despertar-gratuito').trim();
      const tag = String(req.query.tag || 'all').trim();
      const search = String(req.query.q || '').trim();
      const channelDef = supabase.COMMUNITY_CHANNELS.find(c => c.slug === channelSlug);
      if (!channelDef) return res.status(404).json({ error: 'Canal no encontrado.' });

      if (!actor.allowedChannels.has(channelSlug)) {
        return res.json({
          success: true,
          locked: true,
          channel: channelDef,
          posts: []
        });
      }

      const posts = await supabase.listCommunityPosts({ channelSlug, tag, search, limit: 60 });
      res.json({
        success: true,
        locked: false,
        channel: channelDef,
        posts
      });
    } catch (err) {
      res.status(500).json({ error: 'No se pudieron cargar las discusiones.' });
    }
  });

  router.get('/community/posts/:id', async (req, res) => {
    try {
      const actor = await resolveActor(req);
      const detail = await supabase.getCommunityPostById(req.params.id);
      if (!detail) return res.status(404).json({ error: 'Tema no encontrado.' });
      if (!actor.allowedChannels.has(detail.post.channel_slug)) {
        return res.status(403).json({ error: 'Este canal requiere una membresía activa.' });
      }
      res.json({ success: true, post: detail.post, comments: detail.comments });
    } catch (err) {
      res.status(500).json({ error: 'No se pudo cargar el tema.' });
    }
  });

  router.post('/community/posts', async (req, res) => {
    try {
      const actor = await resolveActor(req);
      if (actor.role === 'guest') {
        return res.status(401).json({ error: 'Inicia sesión en Mi Espacio para participar en la comunidad.' });
      }

      const channelSlug = String(req.body?.channelSlug || '').trim();
      const channelDef = supabase.COMMUNITY_CHANNELS.find(c => c.slug === channelSlug);
      if (!channelDef) return res.status(404).json({ error: 'Canal no válido.' });
      if (!actor.allowedChannels.has(channelSlug)) {
        return res.status(403).json({ error: 'Necesitas activar esta membresía para publicar en este canal.' });
      }
      if (channelDef.adminOnlyPost && actor.role !== 'admin') {
        return res.status(403).json({ error: 'Solo Catalina Arango publica nuevos avisos en Anuncios Oficiales (puedes responder en los comentarios).' });
      }

      const title = security.sanitizeHeaderText(req.body?.title || '', 160);
      const tag = security.sanitizeHeaderText(req.body?.tag || 'Reflexión', 40);
      const body = String(req.body?.body || '').trim().slice(0, 4000);
      if (title.length < 3 || body.length < 5) {
        return res.status(400).json({ error: 'Escribe un título y un mensaje para publicar.' });
      }

      const post = await supabase.createCommunityPost({
        channelSlug,
        tag,
        authorEmail: actor.email,
        authorName: actor.fullName,
        authorRole: actor.communityRole,
        title,
        body,
        isPinned: actor.role === 'admin' ? Boolean(req.body?.isPinned) : false
      });
      res.status(201).json({ success: true, post });
    } catch (err) {
      res.status(500).json({ error: err.message || 'No se pudo publicar.' });
    }
  });

  router.post('/community/posts/:id/comments', async (req, res) => {
    try {
      const actor = await resolveActor(req);
      if (actor.role === 'guest') {
        return res.status(401).json({ error: 'Inicia sesión para responder en el foro.' });
      }
      const detail = await supabase.getCommunityPostById(req.params.id);
      if (!detail) return res.status(404).json({ error: 'Tema no encontrado.' });
      if (!actor.allowedChannels.has(detail.post.channel_slug)) {
        return res.status(403).json({ error: 'Acceso restringido a miembros de este nivel.' });
      }
      if (detail.post.is_locked && actor.role !== 'admin') {
        return res.status(403).json({ error: 'Este hilo fue cerrado para nuevas respuestas.' });
      }

      const body = String(req.body?.body || '').trim().slice(0, 3000);
      if (!body) return res.status(400).json({ error: 'Escribe tu respuesta.' });

      const comment = await supabase.createCommunityComment({
        postId: req.params.id,
        authorEmail: actor.email,
        authorName: actor.fullName,
        authorRole: actor.communityRole,
        body
      });
      res.status(201).json({ success: true, comment });
    } catch (err) {
      res.status(500).json({ error: 'No se pudo enviar la respuesta.' });
    }
  });

  router.post('/community/posts/:id/react', async (req, res) => {
    try {
      const actor = await resolveActor(req);
      if (actor.role === 'guest') {
        return res.status(401).json({ error: 'Inicia sesión para apoyar publicaciones.' });
      }
      const result = await supabase.toggleCommunityReaction(req.params.id, actor.email);
      res.json(Object.assign({ success: true }, result));
    } catch (err) {
      res.status(500).json({ error: 'No se pudo registrar tu reacción.' });
    }
  });

  // ============================================================================
  // 4. PANEL WEB DE GESTIÓN PARA CATA (/api/admin/platform/...)
  // ============================================================================
  router.get('/admin/platform/overview', requireAdminAuth, async (req, res) => {
    try {
      const search = String(req.query.q || '').trim();
      const [users, resources, sessions, posts, ads] = await Promise.all([
        supabase.listUsersAdmin(search),
        supabase.listAllResources(),
        supabase.listLiveSessions(),
        supabase.listCommunityPosts({ limit: 80 }),
        supabase.listCommunityAds(false)
      ]);
      res.json({
        success: true,
        serviceLabels: supabase.SERVICE_LABELS,
        channels: supabase.COMMUNITY_CHANNELS,
        users,
        resources,
        sessions,
        posts,
        ads
      });
    } catch (err) {
      res.status(500).json({ error: 'Error cargando plataforma administrativa.' });
    }
  });

  router.get('/admin/platform/users/:email', requireAdminAuth, async (req, res) => {
    try {
      const profile = await supabase.getHolisticProfile(req.params.email);
      if (!profile) return res.status(404).json({ error: 'Usuario no encontrado.' });
      res.json({ success: true, profile });
    } catch (err) {
      res.status(500).json({ error: 'No se pudo cargar el expediente.' });
    }
  });

  router.post('/admin/platform/enrollments', requireAdminAuth, async (req, res) => {
    try {
      const userEmail = security.sanitizeHeaderText(req.body?.userEmail || '', 254).toLowerCase();
      const serviceId = security.sanitizeHeaderText(req.body?.serviceId || '', 60);
      const notes = String(req.body?.notes || '').trim();
      if (!security.isValidEmail(userEmail) || !serviceId) {
        return res.status(400).json({ error: 'Correo y servicio son requeridos.' });
      }
      const enrollment = await supabase.upsertEnrollment({
        userEmail,
        serviceId,
        status: 'active',
        source: 'admin',
        notes
      });
      res.json({ success: true, enrollment });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/admin/platform/enrollments/:id', requireAdminAuth, async (req, res) => {
    const ok = await supabase.deleteEnrollment(req.params.id);
    res.json({ success: ok });
  });

  router.post('/admin/platform/notes', requireAdminAuth, async (req, res) => {
    try {
      const userEmail = security.sanitizeHeaderText(req.body?.userEmail || '', 254).toLowerCase();
      const title = security.sanitizeHeaderText(req.body?.title || '', 150);
      const noteText = String(req.body?.noteText || '').trim();
      const serviceId = security.sanitizeHeaderText(req.body?.serviceId || '', 60);
      if (!security.isValidEmail(userEmail) || !title || !noteText) {
        return res.status(400).json({ error: 'Completa correo, título y nota.' });
      }
      const note = await supabase.createClinicalNote({ userEmail, title, noteText, serviceId });
      res.status(201).json({ success: true, note });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/admin/platform/notes/:id', requireAdminAuth, async (req, res) => {
    const ok = await supabase.deleteClinicalNote(req.params.id);
    res.json({ success: ok });
  });

  router.post('/admin/platform/upload-resource', requireAdminAuth, async (req, res) => {
    try {
      const { filename, contentType, base64 } = req.body || {};
      if (!base64 || !contentType) {
        return res.status(400).json({ error: 'Archivo requerido.' });
      }
      const url = await supabase.uploadResourceToSupabase({ filename, contentType, base64 });
      res.json({ success: true, url });
    } catch (err) {
      res.status(400).json({ error: err.message || 'No se pudo subir el archivo.' });
    }
  });

  router.post('/admin/platform/resources', requireAdminAuth, async (req, res) => {
    try {
      const { title, description, resourceType, fileUrl, contentMarkdown, serviceScope, targetUserEmail, archetypeTag, monthKey } = req.body || {};
      if (!title || !serviceScope) {
        return res.status(400).json({ error: 'Título y servicio destino son obligatorios.' });
      }
      const resource = await supabase.createResource({
        title,
        description,
        resourceType,
        fileUrl,
        contentMarkdown,
        serviceScope,
        targetUserEmail,
        archetypeTag,
        monthKey
      });
      res.status(201).json({ success: true, resource });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/admin/platform/resources/:id', requireAdminAuth, async (req, res) => {
    const ok = await supabase.deleteResource(req.params.id);
    res.json({ success: ok });
  });

  async function dispatchLiveRoomAlerts(session) {
    if (!session || !session.is_live) return;
    const eligible = await supabase.listUsersEligibleForService(session.service_scope, session.target_user_email).catch(() => []);
    const joinUrl = `${security.getSiteUrl()}/mi-espacio#envivo`;
    for (const u of eligible) {
      await supabase.createNotification({
        userEmail: u.email,
        type: 'live_now',
        title: `🔴 Estamos En Vivo: ${session.title}`,
        message: 'La sala integrada ya está abierta dentro de Mi Espacio Holístico. ¡Conéctate ahora!',
        linkUrl: '/mi-espacio#envivo',
        sentViaEmail: mailer.isSmtpConfigured()
      }).catch(() => {});
      await mailer.sendLiveAlertEmail({
        to: u.email,
        userName: u.fullName,
        roomTitle: session.title,
        startsLabel: '¡Sala Abierta En Vivo Ahora!',
        joinUrl
      }).catch(() => {});
    }
  }

  router.post('/admin/platform/live-sessions', requireAdminAuth, async (req, res) => {
    try {
      const payload = req.body || {};
      if (!payload.title) return res.status(400).json({ error: 'Título de sesión obligatorio.' });
      const session = await supabase.createLiveSession(payload);
      if (session && session.is_live) {
        dispatchLiveRoomAlerts(session).catch(() => {});
      }
      res.status(201).json({ success: true, session });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.patch('/admin/platform/live-sessions/:id', requireAdminAuth, async (req, res) => {
    const session = await supabase.updateLiveSession(req.params.id, req.body || {});
    if (session && req.body && req.body.isLive === true) {
      dispatchLiveRoomAlerts(session).catch(() => {});
    }
    res.json({ success: Boolean(session), session });
  });

  router.delete('/admin/platform/live-sessions/:id', requireAdminAuth, async (req, res) => {
    const ok = await supabase.deleteLiveSession(req.params.id);
    res.json({ success: ok });
  });

  router.post('/admin/platform/community/posts', requireAdminAuth, async (req, res) => {
    try {
      const { channelSlug, tag, title, body, isPinned } = req.body || {};
      if (!channelSlug || !title || !body) {
        return res.status(400).json({ error: 'Canal, título y contenido requeridos.' });
      }
      const post = await supabase.createCommunityPost({
        channelSlug,
        tag: tag || 'Anuncio Oficial',
        authorEmail: 'catalina@cataarango.com',
        authorName: 'Cata Arango',
        authorRole: 'admin',
        title,
        body,
        isPinned: Boolean(isPinned)
      });
      res.status(201).json({ success: true, post });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.patch('/admin/platform/community/posts/:id', requireAdminAuth, async (req, res) => {
    const post = await supabase.updateCommunityPost(req.params.id, req.body || {});
    res.json({ success: Boolean(post), post });
  });

  router.delete('/admin/platform/community/posts/:id', requireAdminAuth, async (req, res) => {
    const ok = await supabase.deleteCommunityPost(req.params.id);
    res.json({ success: ok });
  });

  router.post('/admin/platform/ads', requireAdminAuth, async (req, res) => {
    try {
      const { sponsorName, headline, body, imageUrl, ctaText, ctaUrl, targetAudience, isActive } = req.body || {};
      if (!sponsorName || !headline || !ctaUrl) {
        return res.status(400).json({ error: 'Patrocinador, titular y URL son obligatorios.' });
      }
      const ad = await supabase.createCommunityAd({
        sponsorName,
        headline,
        body,
        imageUrl,
        ctaText,
        ctaUrl,
        targetAudience,
        isActive
      });
      res.status(201).json({ success: true, ad });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.patch('/admin/platform/ads/:id', requireAdminAuth, async (req, res) => {
    const ad = await supabase.updateCommunityAd(req.params.id, req.body || {});
    res.json({ success: Boolean(ad), ad });
  });

  router.delete('/admin/platform/ads/:id', requireAdminAuth, async (req, res) => {
    const ok = await supabase.deleteCommunityAd(req.params.id);
    res.json({ success: ok });
  });

  // ============================================================================
  // 5. OPERACIONES DE CATA, MÉTRICAS, TAREAS, BANCO IA, VIP & ALMA
  // ============================================================================
  router.get('/admin/platform/operations', requireAdminAuth, async (req, res) => {
    try {
      const data = await supabase.getOperationsAndMetrics();
      res.json({ success: true, data });
    } catch (err) {
      res.status(500).json({ error: 'No se pudo calcular operaciones y métricas.' });
    }
  });

  router.post('/admin/platform/operations/remind-inactive', requireAdminAuth, async (req, res) => {
    try {
      const email = security.sanitizeHeaderText(req.body?.email || '', 254).toLowerCase();
      const ops = await supabase.getOperationsAndMetrics();
      const targets = email
        ? (ops?.inactiveStudents || []).filter(s => s.email === email)
        : (ops?.inactiveStudents || []);
      let notified = 0;
      let emailsSent = 0;
      for (const t of targets) {
        await supabase.createNotification({
          userEmail: t.email,
          type: 'inactivity_reminder',
          title: 'Retoma tu práctica consciente esta semana',
          message: `Llevas ${t.daysInactive} días sin actividad en tu Hoja de Vida Holística. Tu guía de escritura mensual te espera.`,
          linkUrl: '/mi-espacio#guia',
          sentViaEmail: mailer.isSmtpConfigured()
        }).catch(() => {});
        notified++;
        const mailRes = await mailer.sendInactivityReminderEmail({
          to: t.email,
          userName: t.fullName,
          daysInactive: t.daysInactive
        });
        if (mailRes && mailRes.sent) emailsSent++;
      }
      res.json({ success: true, notified, emailsSent });
    } catch (err) {
      res.status(500).json({ error: 'Error enviando recordatorios.' });
    }
  });

  // Agenda Diaria / Semanal / Mensual
  router.get('/admin/platform/tasks', requireAdminAuth, async (req, res) => {
    const scope = String(req.query.scope || '').trim();
    const tasks = await supabase.listAdminTasks(scope);
    res.json({ success: true, tasks });
  });

  router.post('/admin/platform/tasks', requireAdminAuth, async (req, res) => {
    const { title, description, scope, serviceId, dueDate, dueTime } = req.body || {};
    if (!title) return res.status(400).json({ error: 'Título obligatorio.' });
    const task = await supabase.createAdminTask({ title, description, scope, serviceId, dueDate, dueTime });
    res.status(201).json({ success: Boolean(task), task });
  });

  router.patch('/admin/platform/tasks/:id', requireAdminAuth, async (req, res) => {
    const task = await supabase.updateAdminTask(req.params.id, req.body || {});
    res.json({ success: Boolean(task), task });
  });

  router.delete('/admin/platform/tasks/:id', requireAdminAuth, async (req, res) => {
    const ok = await supabase.deleteAdminTask(req.params.id);
    res.json({ success: ok });
  });

  // Banco IA de 120+ Guías por Arquetipo
  router.get('/admin/platform/archetype-templates', requireAdminAuth, async (req, res) => {
    const archetypeKey = String(req.query.archetype || '').trim();
    const templates = await supabase.listArchetypeTemplates(archetypeKey);
    res.json({ success: true, templates });
  });

  router.post('/admin/platform/archetype-templates/generate', requireAdminAuth, async (req, res) => {
    try {
      const archetypeKey = security.sanitizeHeaderText(req.body?.archetypeKey || 'nino', 40).toLowerCase();
      const themeHint = security.sanitizeHeaderText(req.body?.themeHint || '', 120);
      const activateNow = Boolean(req.body?.activateNow);

      let tpl = aiBank.generateNewAiGuide(archetypeKey, themeHint);

      // Opcional: enriquecer con Gemini si la clave está configurada en entorno
      const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
      if (geminiKey) {
        try {
          const prompt = `Crea una guía breve de escritura terapéutica holística en español para el arquetipo "${archetypeKey}" enfocada en "${themeHint || 'sanación integral'}". Responde SOLO JSON con campos: title, subtitle, reflection_prompt, daily_practice, prompts (array de 3 preguntas), somatic_anchor, shadow_work, affirmation.`;
          const gRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { responseMimeType: 'application/json' }
            })
          });
          if (gRes.ok) {
            const gJson = await gRes.json();
            const txt = gJson?.candidates?.[0]?.content?.parts?.[0]?.text;
            if (txt) {
              const parsed = JSON.parse(txt);
              tpl = Object.assign({}, tpl, parsed, { source: 'gemini_ai', ai_generated: true });
            }
          }
        } catch (_) {}
      }

      const saved = await supabase.createArchetypeTemplate(tpl);
      if (saved && activateNow) {
        await supabase.activateArchetypeTemplate(saved.id);
        saved.active = true;
      }
      res.status(201).json({ success: Boolean(saved), template: saved });
    } catch (err) {
      res.status(500).json({ error: 'No se pudo generar la guía con IA.' });
    }
  });

  router.post('/admin/platform/archetype-templates/:id/activate', requireAdminAuth, async (req, res) => {
    const updated = await supabase.activateArchetypeTemplate(req.params.id);
    if (!updated) return res.status(404).json({ error: 'Guía no encontrada.' });
    res.json({ success: true, template: updated });
  });

  // Seguimiento 1 a 1 & Árbol Genealógico desde Cata
  router.post('/admin/platform/mentorship', requireAdminAuth, async (req, res) => {
    const userEmail = security.sanitizeHeaderText(req.body?.userEmail || '', 254).toLowerCase();
    const serviceId = security.sanitizeHeaderText(req.body?.serviceId || 'renacer-interno', 60);
    if (!security.isValidEmail(userEmail)) {
      return res.status(400).json({ error: 'Correo de alumna inválido.' });
    }
    const saved = await supabase.upsertMentorshipProgress({
      userEmail,
      serviceId,
      sessionsTotal: req.body?.sessionsTotal,
      sessionsCompleted: req.body?.sessionsCompleted,
      femaleLineageNotes: req.body?.femaleLineageNotes,
      maleLineageNotes: req.body?.maleLineageNotes,
      rootPattern: req.body?.rootPattern,
      integrationHomework: req.body?.integrationHomework,
      sessionLogs: req.body?.sessionLogs,
      nextSessionAt: req.body?.nextSessionAt
    });
    res.json({ success: Boolean(saved), progress: saved });
  });

  // Buzón Prioritario VIP (Admin)
  router.get('/admin/platform/vip-messages', requireAdminAuth, async (req, res) => {
    const email = String(req.query.email || '').trim().toLowerCase();
    if (email) await supabase.markVipMessagesRead(email).catch(() => {});
    const messages = await supabase.listVipMessages(email, 120);
    res.json({ success: true, messages });
  });

  router.post('/admin/platform/vip-messages', requireAdminAuth, async (req, res) => {
    const userEmail = security.sanitizeHeaderText(req.body?.userEmail || '', 254).toLowerCase();
    const messageText = String(req.body?.messageText || '').trim();
    const audioUrl = String(req.body?.audioUrl || '').trim();
    if (!security.isValidEmail(userEmail) || (!messageText && !audioUrl)) {
      return res.status(400).json({ error: 'Destinataria y mensaje/audio requeridos.' });
    }
    const msg = await supabase.createVipMessage({
      userEmail,
      senderRole: 'admin',
      messageText,
      audioUrl
    });
    await supabase.markVipMessagesRead(userEmail).catch(() => {});
    await supabase.createNotification({
      userEmail,
      type: 'vip_reply',
      title: 'Cata respondió en tu Buzón Prioritario VIP',
      message: messageText ? messageText.slice(0, 120) : 'Tienes una nueva nota de voz de Cata.',
      linkUrl: '/mi-espacio#vip'
    }).catch(() => {});
    res.status(201).json({ success: Boolean(msg), message: msg });
  });

  // Reentrenamiento de ALMA (ElevenLabs) + Diagnóstico del Sistema
  router.post('/admin/elevenlabs/retrain', requireAdminAuth, async (req, res) => {
    try {
      const promptText = String(req.body?.prompt || almaKnowledge.OFFICIAL_SYSTEM_PROMPT).trim();
      const firstMessage = String(req.body?.firstMessage || almaKnowledge.CONVERSATION_RULES.firstMessage).trim();
      const currentCms = await supabase.getCmsFromSupabase().catch(() => ({})) || {};
      const nextWidgets = Object.assign({}, currentCms.widgets || {}, {
        elevenlabsActive: req.body?.elevenlabsActive !== undefined ? Boolean(req.body.elevenlabsActive) : true,
        elevenlabsAgentId: String(req.body?.agentId || currentCms?.widgets?.elevenlabsAgentId || almaKnowledge.AGENT_ID).trim(),
        elevenlabsPrompt: promptText,
        elevenlabsFirstMessage: firstMessage
      });
      await supabase.saveCmsToSupabase(Object.assign({}, currentCms, { widgets: nextWidgets }));

      const apiKey = (process.env.ELEVENLABS_API_KEY || '').trim();
      let syncedToApi = false;
      let apiError = '';
      if (apiKey && nextWidgets.elevenlabsAgentId) {
        try {
          const elRes = await fetch(`https://api.elevenlabs.io/v1/convai/agents/${encodeURIComponent(nextWidgets.elevenlabsAgentId)}`, {
            method: 'PATCH',
            headers: {
              'xi-api-key': apiKey,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              conversation_config: {
                agent: {
                  first_message: firstMessage,
                  prompt: { prompt: promptText }
                }
              }
            })
          });
          if (elRes.ok) syncedToApi = true;
          else apiError = `HTTP ${elRes.status}: ${(await elRes.text().catch(() => '')).slice(0, 140)}`;
        } catch (err) {
          apiError = err.message;
        }
      }

      res.json({
        success: true,
        savedToPlatform: true,
        syncedToElevenLabsApi: syncedToApi,
        missingApiKey: !apiKey,
        apiError,
        agentId: nextWidgets.elevenlabsAgentId
      });
    } catch (err) {
      res.status(500).json({ error: 'No se pudo actualizar ALMA.' });
    }
  });

  router.get('/admin/system-status', requireAdminAuth, async (req, res) => {
    const smtpStatus = await mailer.verifySmtpConnection();
    const gClientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    const siteUrl = getRequestSiteUrl(req);
    const gisOriginAuthorized = gClientId ? await checkGsiOriginAllowed(gClientId, siteUrl) : false;
    res.json({
      success: true,
      connections: {
        smtp: smtpStatus,
        supabase: { configured: supabase.isSupabaseConfigured() },
        bold: {
          configured: Boolean(((process.env.BOLD_IDENTITY_KEY || process.env.BOLD_API_KEY || '').trim()) && (process.env.BOLD_SECRET_KEY || '').trim()),
          publicKeyConfigured: Boolean((process.env.BOLD_IDENTITY_KEY || process.env.BOLD_API_KEY || '').trim())
        },
        googleOAuth: {
          clientIdConfigured: Boolean(gClientId),
          clientSecretConfigured: Boolean((process.env.GOOGLE_CLIENT_SECRET || '').trim()),
          clientId: gClientId,
          gisOriginAuthorized,
          expectedOrigin: siteUrl,
          expectedRedirectUri: `${siteUrl}/api/auth/google/callback`
        },
        elevenlabs: {
          agentId: almaKnowledge.AGENT_ID,
          apiKeyConfigured: Boolean((process.env.ELEVENLABS_API_KEY || '').trim())
        },
        externalAi: {
          geminiConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
          openaiConfigured: Boolean((process.env.OPENAI_API_KEY || '').trim())
        },
        webrtcLiveRooms: { active: true, mode: 'native-sse-webrtc' }
      }
    });
  });

  return router;
}

module.exports = { createPlatformRouter };
