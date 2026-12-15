import { esc } from './explore.js';
import { translate } from './i18n.js';

// Texto plano: va con textContent.
/** @param {string | null} name @param {string} [lang] */
export const chatLabel = (name, lang = 'es') =>
  name ? translate(lang, 'chat.labelNamed', { name }) : translate(lang, 'chat.label');

/** @param {string | null} name @param {string} [lang] */
export const greetingHtml = (name, lang = 'es') =>
  esc(name ? translate(lang, 'chat.greetingNamed', { name }) : translate(lang, 'chat.greeting'));

// Los códigos conocidos se traducen; el resto muestra el mensaje del servidor.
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
