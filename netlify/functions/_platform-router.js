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
  signUserToken,
  verifyUserToken,
  verifyAdminToken,
  adminSecret,
  loginRateLimiter
}) {
  const router = express.Router();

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
        allowedChannels: new Set(supabase.COMMUNITY_CHANNELS.map(c => c.slug))
      };
    }

    const decoded = verifyUserToken(bearer);
    if (!decoded || !decoded.email) {
      return { role: 'guest', email: '', allowedChannels: new Set(['anuncios', 'despertar-gratuito']), communityRole: 'guest' };
    }

    const profile = await supabase.getHolisticProfile(decoded.email);
    if (!profile) {
      return { role: 'guest', email: '', allowedChannels: new Set(['anuncios', 'despertar-gratuito']), communityRole: 'guest' };
    }

    return {
      role: 'user',
      email: profile.user.email,
      fullName: profile.user.fullName || profile.user.username || profile.user.email.split('@')[0],
      communityRole: profile.entitlements.communityRole,
      allowedChannels: new Set(profile.entitlements.allowedChannels)
    };
  }

  // ============================================================================
  // 1. GOOGLE OAUTH & CONFIGURACIÓN DE AUTH
  // ============================================================================
  router.get('/auth/config', (req, res) => {
    const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    res.json({
      googleEnabled: Boolean(clientId && !clientId.startsWith('REEMPLAZAR')),
      googleClientId: clientId && !clientId.startsWith('REEMPLAZAR') ? clientId : ''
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

      const user = await supabase.upsertGoogleUser({
        email: info.email,
        fullName: info.name || info.given_name || '',
        googleSub: info.sub || '',
        avatarUrl: info.picture || ''
      });

      const token = signUserToken(user.email);
      return res.json({
        success: true,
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

      const user = await supabase.upsertGoogleUser({
        email: gUser.email,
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

  router.post('/admin/platform/live-sessions', requireAdminAuth, async (req, res) => {
    try {
      const payload = req.body || {};
      if (!payload.title) return res.status(400).json({ error: 'Título de sesión obligatorio.' });
      const session = await supabase.createLiveSession(payload);
      res.status(201).json({ success: true, session });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.patch('/admin/platform/live-sessions/:id', requireAdminAuth, async (req, res) => {
    const session = await supabase.updateLiveSession(req.params.id, req.body || {});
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

  return router;
}

module.exports = { createPlatformRouter };
