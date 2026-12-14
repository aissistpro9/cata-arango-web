const nodemailer = require('nodemailer');
const { escapeHtml, sanitizeHeaderText, isValidEmail, getSiteUrl } = require('./_security');

let cachedTransporter = null;
let cachedKey = '';

function getSmtpConfig() {
  const host = (process.env.SMTP_HOST || '').trim() || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || 465);
  const user = (process.env.SMTP_USER || process.env.GMAIL_USER || '').trim();
  const pass = (process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || '').trim();
  const fromEmail = (process.env.SMTP_FROM || user).trim();
  return { host, port, user, pass, fromEmail, configured: Boolean(user && pass) };
}

function isSmtpConfigured() {
  return getSmtpConfig().configured;
}

function getTransporter() {
  const cfg = getSmtpConfig();
  if (!cfg.configured) return null;
  const key = `${cfg.host}:${cfg.port}:${cfg.user}:${cfg.pass.length}`;
  if (cachedTransporter && cachedKey === key) return cachedTransporter;
  cachedTransporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 465,
    auth: { user: cfg.user, pass: cfg.pass }
  });
  cachedKey = key;
  return cachedTransporter;
}

async function verifySmtpConnection() {
  const cfg = getSmtpConfig();
  if (!cfg.configured) {
    return { configured: false, ok: false, error: 'GMAIL_USER / GMAIL_APP_PASSWORD no configurados' };
  }
  try {
    const tx = getTransporter();
    await tx.verify();
    return { configured: true, ok: true, host: cfg.host, port: cfg.port, user: cfg.user };
  } catch (err) {
    return { configured: true, ok: false, host: cfg.host, port: cfg.port, user: cfg.user, error: err.message };
  }
}

function buildEditorialHtml({ title, preheader, bodyHtml, ctaLabel, ctaUrl }) {
  const safeTitle = escapeHtml(title || 'Cata Arango · Ecosistema Holístico');
  const safePreheader = escapeHtml(preheader || 'Mensaje de tu Ecosistema Holístico Cata Arango');
  const safeCtaUrl = String(ctaUrl || `${getSiteUrl()}/mi-espacio`).replace(/["<>]/g, '');
  const safeCtaLabel = ctaLabel ? escapeHtml(ctaLabel) : '';

  const ctaBlock = safeCtaLabel
    ? `<div style="margin:26px 0 10px;text-align:center;">
         <a href="${safeCtaUrl}" style="display:inline-block;background:#1C3D2A;color:#F8F4EC;text-decoration:none;font-weight:700;font-size:14px;letter-spacing:0.6px;padding:14px 28px;border-radius:999px;border:1px solid #B8964A;">${safeCtaLabel}</a>
       </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#F3EDE2;font-family:'Helvetica Neue',Arial,sans-serif;color:#1F2B24;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${safePreheader}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:28px 14px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#FAF7F1;border:1px solid #E3DACB;border-radius:18px;overflow:hidden;box-shadow:0 12px 30px rgba(28,61,42,0.08);">
        <tr>
          <td style="background:#1C3D2A;padding:24px 28px;text-align:center;border-bottom:2px solid #B8964A;">
            <p style="margin:0;font-size:11px;letter-spacing:2.4px;text-transform:uppercase;color:#DFC48C;font-weight:700;">CATA ARANGO · TERAPIA HOLÍSTICA</p>
            <h1 style="margin:8px 0 0;font-family:Georgia,serif;font-size:24px;font-weight:500;color:#FAF7F1;line-height:1.25;">${safeTitle}</h1>
          </td>
        </tr>
        <tr>
          <td style="padding:28px 28px 22px;font-size:15px;line-height:1.7;color:#2E3A33;">
            ${bodyHtml}
            ${ctaBlock}
          </td>
        </tr>
        <tr>
          <td style="padding:18px 28px 24px;background:#F3EDE2;border-top:1px solid #E3DACB;text-align:center;font-size:12px;color:#6A746C;line-height:1.6;">
            Enviado con presencia desde tu plataforma <strong>Mi Espacio Holístico</strong>.<br>
            Este espacio acompaña procesos de autoconocimiento emocional y no reemplaza atención médica o psiquiátrica de urgencia.
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

async function sendMail({ to, subject, title, preheader, bodyHtml, ctaLabel, ctaUrl }) {
  const cleanTo = sanitizeHeaderText(to || '', 254).toLowerCase();
  if (!isValidEmail(cleanTo)) {
    return { sent: false, reason: 'invalid_recipient' };
  }
  const cfg = getSmtpConfig();
  if (!cfg.configured) {
    return { sent: false, reason: 'smtp_unconfigured' };
  }
  const tx = getTransporter();
  const safeSubject = sanitizeHeaderText(subject || 'Notificación · Cata Arango', 160);
  const html = buildEditorialHtml({ title, preheader, bodyHtml, ctaLabel, ctaUrl });
  try {
    const info = await tx.sendMail({
      from: `"Cata Arango · Terapia Holística" <${cfg.fromEmail}>`,
      to: cleanTo,
      subject: safeSubject,
      html
    });
    return { sent: true, messageId: info.messageId };
  } catch (err) {
    console.error('[SMTP] Error enviando correo a', cleanTo, err.message);
    return { sent: false, reason: err.message };
  }
}

async function sendOtpEmail({ to, code, userName }) {
  const safeName = escapeHtml(userName || 'Alma consciente');
  const safeCode = escapeHtml(String(code || '').trim());
  const siteUrl = getSiteUrl();
  const bodyHtml = `
    <p>Hola <strong>${safeName}</strong>,</p>
    <p>Recibimos una solicitud para restablecer tu clave de acceso en <strong>Mi Espacio Holístico</strong>. Usa el siguiente código de verificación de un solo uso:</p>
    <div style="margin:22px auto;max-width:260px;background:#FFFFFF;border:1.5px dashed #B8964A;border-radius:14px;padding:18px 16px;text-align:center;">
      <div style="font-size:11px;letter-spacing:1.8px;text-transform:uppercase;color:#8A6D30;margin-bottom:6px;font-weight:700;">Tu Código OTP</div>
      <div style="font-family:Consolas,monospace;font-size:32px;letter-spacing:6px;font-weight:800;color:#1C3D2A;">${safeCode}</div>
    </div>
    <p style="font-size:13px;color:#5D6860;">Este código vence en <strong>15 minutos</strong> y acepta máximo 5 intentos. Si no solicitaste este cambio, ignora este mensaje.</p>
  `;
  return sendMail({
    to,
    subject: 'Tu código de verificación · Mi Espacio Cata Arango',
    title: 'Restablece tu Clave de Acceso',
    preheader: `Tu código de verificación es ${safeCode} (válido 15 minutos).`,
    bodyHtml,
    ctaLabel: 'Ir a Mi Espacio',
    ctaUrl: `${siteUrl}/mi-espacio`
  });
}

async function sendSubscriptionNoticeEmail({ to, userName, serviceName, type, expiresAt }) {
  const safeName = escapeHtml(userName || 'Alma consciente');
  const rawService = sanitizeHeaderText(serviceName || 'Membresía Holística', 120);
  const safeServiceHtml = escapeHtml(rawService);
  const expText = expiresAt ? new Date(expiresAt).toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
  const siteUrl = getSiteUrl();
  let subject = `Actualización de tu acceso · ${rawService}`;
  let title = 'Tu Ecosistema Holístico';
  let bodyHtml = '';

  if (type === 'activated') {
    subject = `Acceso activado · ${rawService}`;
    title = `Bienvenida a ${rawService}`;
    bodyHtml = `<p>Hola <strong>${safeName}</strong>, tu acceso a <strong>${safeServiceHtml}</strong> está activo en tu plataforma.</p>
      ${expText ? `<p>Vigencia del ciclo mensual actual hasta: <strong>${escapeHtml(expText)}</strong>.</p>` : ''}
      <p>Ya puedes ingresar a tu Bóveda Premium, salas en vivo dentro de la web y tu Quiz Identificador de Arquetipo.</p>`;
  } else if (type === 'expired') {
    subject = `Tu ciclo mensual finalizó · ${rawService}`;
    title = 'Ciclo Mensual Vencido';
    bodyHtml = `<p>Hola <strong>${safeName}</strong>, te informamos que tu período de 30 días en <strong>${safeServiceHtml}</strong> finalizó (${escapeHtml(expText)}).</p>
      <p>Tu historial, notas y proceso siguen guardados en tu Hoja de Vida Holística, y tus recursos gratuitos de Nivel 0 siguen abiertos. Puedes renovar cuando sientas el llamado.</p>`;
  } else if (type === 'cancelled') {
    subject = `Suscripción cancelada · ${rawService}`;
    title = 'Confirmación de Cancelación';
    bodyHtml = `<p>Hola <strong>${safeName}</strong>, confirmamos la cancelación de renovación automática para <strong>${safeServiceHtml}</strong>.</p>
      <p>Mantendrás tu acceso vigente hasta finalizar tu ciclo pagado${expText ? ` (${escapeHtml(expText)})` : ''}.</p>`;
  } else {
    subject = `Tu acceso vence pronto · ${rawService}`;
    title = 'Recordatorio de Renovación';
    bodyHtml = `<p>Hola <strong>${safeName}</strong>, tu ciclo de <strong>${safeServiceHtml}</strong> vence el <strong>${escapeHtml(expText)}</strong>. Renueva para mantener tus salas en vivo y el Quiz mensual activos.</p>`;
  }

  return sendMail({
    to,
    subject,
    title,
    preheader: subject,
    bodyHtml,
    ctaLabel: 'Abrir Mi Espacio Holístico',
    ctaUrl: `${siteUrl}/mi-espacio`
  });
}

async function sendLiveAlertEmail({ to, userName, roomTitle, startsLabel, joinUrl }) {
  const rawRoom = sanitizeHeaderText(roomTitle || 'Sala Holística', 120);
  const safeName = escapeHtml(userName || 'Alma consciente');
  const safeRoom = escapeHtml(rawRoom);
  const safeStarts = escapeHtml(startsLabel || '¡Comenzando ahora!');
  const bodyHtml = `
    <p>Hola <strong>${safeName}</strong>,</p>
    <p>Estamos abriendo nuestra sala en vivo dentro de la plataforma para: <strong>${safeRoom}</strong>.</p>
    <p style="background:#EEF5F0;border-left:4px solid #1C3D2A;padding:12px 14px;border-radius:8px;">
      <strong>Estado / Horario:</strong> ${safeStarts}<br>
      No necesitas descargar ninguna app externa: te conectas directo desde <strong>Mi Espacio Holístico</strong>.
    </p>
  `;
  return sendMail({
    to,
    subject: `🔴 En Vivo Ahora: ${rawRoom}`,
    title: 'Estamos En Vivo Dentro de la Web',
    preheader: `${rawRoom} · Entra ahora a la sala en vivo.`,
    bodyHtml,
    ctaLabel: 'Entrar a la Sala En Vivo',
    ctaUrl: joinUrl || `${getSiteUrl()}/mi-espacio#envivo`
  });
}

async function sendInactivityReminderEmail({ to, userName, daysInactive, portalUrl }) {
  const safeName = escapeHtml(userName || 'Alma consciente');
  const days = Number(daysInactive || 7);
  const bodyHtml = `
    <p>Hola <strong>${safeName}</strong>,</p>
    <p>Notamos que llevas más de <strong>${days} días</strong> sin registrar tu práctica o revisar tu guía mensual dentro de tu Hoja de Vida Holística.</p>
    <p>Recuerda que la sanación consciente ocurre en la constancia suave: 10 minutos de escritura con tu guía de arquetipo hoy pueden transformar toda tu semana.</p>
  `;
  return sendMail({
    to,
    subject: 'Te extrañamos en tu práctica consciente · Cata Arango',
    title: 'Un Recordatorio Amoroso para Ti',
    preheader: 'Tu guía de escritura terapéutica y audios están esperándote.',
    bodyHtml,
    ctaLabel: 'Retomar Mi Guía Hoy',
    ctaUrl: portalUrl || `${getSiteUrl()}/mi-espacio`
  });
}

module.exports = {
  getSmtpConfig,
  isSmtpConfigured,
  verifySmtpConnection,
  sendMail,
  sendOtpEmail,
  sendSubscriptionNoticeEmail,
  sendLiveAlertEmail,
  sendInactivityReminderEmail
};
