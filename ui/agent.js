/* Textos que dependen del nombre del agente (AGENT_NAME, vía GET /api/agent) y del idioma. Sin DOM, para probarlo con bun test. */
import { esc } from './explore.js';
import { translate } from './i18n.js';

// Texto plano (va con textContent): botones y cabecera del chat.
/** @param {string | null} name @param {string} [lang] */
export const chatLabel = (name, lang = 'es') =>
  name ? translate(lang, 'chat.labelNamed', { name }) : translate(lang, 'chat.label');

// HTML de la primera burbuja del chat.
/** @param {string | null} name @param {string} [lang] */
export const greetingHtml = (name, lang = 'es') =>
  esc(name ? translate(lang, 'chat.greetingNamed', { name }) : translate(lang, 'chat.greeting'));

// Error del chat en el idioma de la UI, por el código que manda el servidor ({ error: { code, message } }).
/** @type {Record<string, string>} */
const ERRORS = {
  auth: 'error.model', bad_request: 'error.model',
  rate_limited: 'error.busy', upstream: 'error.busy',
  not_configured: 'error.notConfigured', unreachable: 'error.unreachable',
  message_too_long: 'error.tooLong', internal_error: 'error.generic', offline: 'error.offline',
};
/** @param {string} code @param {string} serverMessage @param {string} [lang] */
export const chatErrorText = (code, serverMessage, lang = 'es') =>
  ERRORS[code] ? translate(lang, ERRORS[code]) : serverMessage || translate(lang, 'error.generic');

// El nombre configurado en el servidor, o null (sin nombre, error o sin red).
/** @param {typeof globalThis.fetch} fetch @returns {Promise<string | null>} */
export const loadAgentName = async fetch => {
  try {
    const res = await fetch('/api/agent');
    if (!res.ok) return null;
    const { name } = await res.json();
    return typeof name === 'string' && name.trim() ? name.trim() : null;
  } catch {
    return null;
  }
};
