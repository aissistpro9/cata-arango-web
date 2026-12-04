/**
 * Netlify Serverless Function: contact
 * Procesa mensajes de contacto vía Gmail SMTP autenticado con variables de entorno.
 */

const nodemailer = require('nodemailer');
const {
  loadLocalEnv,
  getCorsHeaders,
  escapeHtml,
  sanitizeHeaderText,
  isValidEmail
} = require('./_security');

loadLocalEnv();

exports.handler = async (event) => {
  const headers = getCorsHeaders(event, 'POST, OPTIONS');

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: JSON.stringify({ message: 'OK' }) };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Método no permitido. Utilice POST.' }) };
  }

  const GMAIL_USER = (process.env.GMAIL_USER || '').trim();
  const GMAIL_APP_PASS = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');

  if (!GMAIL_USER || !GMAIL_APP_PASS) {
    return {
      statusCode: 503,
      headers,
      body: JSON.stringify({ success: false, error: 'Servicio de mensajería temporalmente no disponible.' })
    };
  }

  try {
    const data = JSON.parse(event.body || '{}');

    // Detección anti-spam honeypot
    if (data.botcheck) {
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ success: true, message: 'Procesado' })
      };
    }

    const name = sanitizeHeaderText(data.name || 'Consultante', 120) || 'Consultante';
    const email = sanitizeHeaderText(data.email || '', 254).toLowerCase();
    const phone = sanitizeHeaderText(data.phone || '', 40);
    const service = sanitizeHeaderText(data.service || 'Consulta General', 120) || 'Consulta General';
    const message = String(data.message || '').trim().slice(0, 4000);

    if (email && !isValidEmail(email)) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ success: false, error: 'Por favor ingresa un correo electrónico válido.' })
      };
    }

    const safeName = escapeHtml(name);
    const safeEmail = escapeHtml(email);
    const safePhone = escapeHtml(phone || 'No especificado');
    const safeService = escapeHtml(service);
    const safeMessage = escapeHtml(message || 'Sin mensaje adicional').replace(/\n/g, '<br>');

    let emailSent = false;

    try {
      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: GMAIL_USER,
          pass: GMAIL_APP_PASS
        }
      });

      await transporter.sendMail({
        from: `"Web Catalina Arango" <${GMAIL_USER}>`,
        to: GMAIL_USER,
        replyTo: isValidEmail(email) ? email : undefined,
        subject: sanitizeHeaderText(`📩 [Contacto Web] ${name} - ${service}`),
        html: `
        <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff; border: 1px solid #e5ded5; border-radius: 12px; overflow: hidden;">
          <div style="background: #444a42; color: #fbf9f5; padding: 25px 30px; text-align: center;">
            <h2 style="margin: 0; font-weight: normal; font-size: 22px; letter-spacing: 1px;">Nuevo Mensaje Recibido</h2>
            <p style="margin: 5px 0 0; font-size: 13px; color: #d4c3b3; text-transform: uppercase;">Formulario de Contacto · Trascendamos Juntos</p>
          </div>
          <div style="padding: 30px; color: #3d342d; line-height: 1.6;">
            <p>Hola Catalina, has recibido una nueva solicitud desde tu sitio web:</p>
            <ul style="background: #faf7f2; border-left: 4px solid #a77f60; padding: 15px 20px; list-style: none; margin: 20px 0; border-radius: 4px;">
              <li><strong>Nombre:</strong> ${safeName}</li>
              <li><strong>Correo:</strong> <a href="mailto:${safeEmail}" style="color: #444a42;">${safeEmail}</a></li>
              <li><strong>WhatsApp / Tel:</strong> ${safePhone}</li>
              <li><strong>Servicio o Proceso:</strong> ${safeService}</li>
            </ul>
            <p><strong>Mensaje del consultante:</strong></p>
            <blockquote style="margin: 15px 0; padding: 15px; background: #f5f2ed; border-radius: 8px; font-style: italic;">
              "${safeMessage}"
            </blockquote>
          </div>
          <div style="background: #f7f3ee; padding: 15px 30px; text-align: center; font-size: 12px; color: #8e8378; border-top: 1px solid #ebd9c5;">
            Trascendamos Juntos · Catalina Arango Rivera · Espacio Seguro
          </div>
        </div>
        `
      });

      if (isValidEmail(email)) {
        await transporter.sendMail({
          from: `"Catalina Arango" <${GMAIL_USER}>`,
          to: email,
          subject: 'Recibí tu mensaje · Catalina Arango',
          html: `
          <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; background: #ffffff; border: 1px solid #e5ded5; border-radius: 12px; overflow: hidden;">
            <div style="background: #444a42; color: #fbf9f5; padding: 25px 30px; text-align: center;">
              <h2 style="margin: 0; font-weight: normal; font-size: 22px;">Trascendamos Juntos</h2>
              <p style="margin: 5px 0 0; font-size: 13px; color: #d4c3b3; text-transform: uppercase;">Catalina Arango Rivera</p>
            </div>
            <div style="padding: 30px; color: #3d342d; line-height: 1.7; font-size: 15px;">
              <p>Hola <strong>${safeName}</strong>,</p>
              <p>Gracias por acercarte a este espacio y compartir conmigo. He recibido tu mensaje con respecto a <strong>${safeService}</strong>.</p>
              <p>Reviso cada mensaje con presencia y cuidado. En breve me comunicaré contigo por este medio o por WhatsApp para dar respuesta a tu inquietud y orientarte en el mejor camino para tu proceso.</p>
              <p style="margin-top: 25px; font-style: italic; color: #a77f60;">
                "Sanar no es volverse otra persona, sino regresar a ti misma con compasión."
              </p>
              <p style="margin-top: 20px;">
                Con cariño,<br>
                <strong>Catalina Arango</strong><br>
                <span style="font-size: 13px; color: #8e8378;">Mentora y Terapeuta Holística Integral</span>
              </p>
            </div>
            <div style="background: #f7f3ee; padding: 15px; text-align: center; font-size: 12px; color: #8e8378; border-top: 1px solid #ebd9c5;">
              ¿Deseas agendar una videollamada de 10 min? Puedes hacerlo directamente desde la sección de agenda en la web.
            </div>
          </div>
          `
        });
      }

      emailSent = true;
    } catch (smtpErr) {
      console.error('Error en envío SMTP contacto:', smtpErr.message);
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        message: 'Tu mensaje ha sido enviado con éxito. Te responderé muy pronto.',
        emailSent
      })
    };
  } catch (err) {
    console.error('Error procesando formulario:', err.message);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ success: false, error: 'Error interno al enviar mensaje.' })
    };
  }
};
