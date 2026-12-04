/**
 * Módulo Compartido de Seguridad Backend
 * Catalina Arango · Trascendamos Juntos
 *
 * Centraliza carga segura de .env local, CORS estricto, escape HTML,
 * sanitización de cabeceras de correo y validación de entradas.
 */

const fs = require('node:fs');
const path = require('node:path');

let envLoaded = false;

/**
 * Carga el archivo .env de la raíz en desarrollo local si existe,
 * sin sobrescribir variables ya definidas en el entorno (Coolify / Docker).
 */
function loadLocalEnv() {
  if (envLoaded) return;
  envLoaded = true;
  try {
    const envPath = path.resolve(__dirname, '..', '..', '.env');
    if (!fs.existsSync(envPath)) return;
    const raw = fs.readFileSync(envPath, 'utf8');
    const lines = raw.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch (err) {
    console.warn('No se pudo cargar .env local:', err.message);
  }
}

/**
 * Devuelve la URL pública canónica configurada por entorno.
 */
function getSiteUrl() {
  return (process.env.SITE_URL || 'https://cataarango.blessiatech.com').replace(/\/+$/, '');
}

/**
 * Construye encabezados CORS restringidos a los orígenes autorizados.
 */
function getCorsHeaders(event, allowedMethods = 'POST, OPTIONS') {
  const configured = (process.env.ALLOWED_ORIGINS || getSiteUrl())
    .split(',')
    .map(s => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (process.env.NODE_ENV !== 'production') {
    configured.push('http://localhost:3000', 'http://127.0.0.1:3000');
  }

  const reqHeaders = (event && event.headers) || {};
  const origin = String(reqHeaders.origin || reqHeaders.Origin || '').replace(/\/+$/, '');
  const isAllowed = origin && configured.includes(origin);

  const headers = {
    'Vary': 'Origin',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': allowedMethods,
    'Content-Type': 'application/json'
  };

  if (isAllowed) {
    headers['Access-Control-Allow-Origin'] = origin;
  }

  return headers;
}

/**
 * Escapa caracteres HTML peligrosos para prevenir HTML/XSS Injection en correos.
 */
function escapeHtml(val) {
  return String(val === undefined || val === null ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Elimina saltos de línea y caracteres de control para prevenir Email Header Injection.
 */
function sanitizeHeaderText(val, maxLen = 180) {
  return String(val === undefined || val === null ? '' : val)
    .replace(/[\r\n\0]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Valida formato básico y longitud segura de correo electrónico.
 */
function isValidEmail(email) {
  if (!email || typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (trimmed.length > 254 || /[\r\n\0]/.test(trimmed)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

module.exports = {
  loadLocalEnv,
  getSiteUrl,
  getCorsHeaders,
  escapeHtml,
  sanitizeHeaderText,
  isValidEmail
};
