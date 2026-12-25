import { getExtensionApi } from './storage.js';

const SUPPORTED_LOCALES = ['zh_CN', 'ja', 'en'];
let cachedMessages = null;
let cachedLocale = 'auto';

/**
 * Load an explicit locale override (`zh_CN`, `ja`, or `en`).
 * Passing `auto` clears the override and delegates to browser.i18n.getMessage.
 */
export async function initI18n(preferredLang = 'auto') {
  if (!preferredLang || preferredLang === 'auto' || !SUPPORTED_LOCALES.includes(preferredLang)) {
    cachedMessages = null;
    cachedLocale = 'auto';
    return;
  }

  if (cachedLocale === preferredLang && cachedMessages) {
    return;
  }

  try {
    const api = getExtensionApi();
    const url = api.runtime.getURL(`_locales/${preferredLang}/messages.json`);
    const resp = await fetch(url);
    if (resp.ok) {
      cachedMessages = await resp.json();
      cachedLocale = preferredLang;
      return;
    }
  } catch {
    // Fallback to native browser.i18n below.
  }

  cachedMessages = null;
  cachedLocale = 'auto';
}

/**
 * Translate a message key with optional substitution array.
 */
export function t(key, substitutions = []) {
  const subs = Array.isArray(substitutions) ? substitutions : [substitutions];

  if (cachedMessages && cachedMessages[key] && typeof cachedMessages[key].message === 'string') {
    let text = cachedMessages[key].message;
    const placeholders = cachedMessages[key].placeholders;
    if (placeholders && typeof placeholders === 'object') {
      for (const [name, meta] of Object.entries(placeholders)) {
        const content = meta && typeof meta.content === 'string' ? meta.content : '';
        const match = content.match(/^\$(\d+)$/);
        const value = match ? (subs[Number(match[1]) - 1] ?? '') : content;
        text = text.replace(new RegExp(`\\$${name}\\$`, 'gi'), String(value));
      }
    }
    return text;
  }

  const api = getExtensionApi();
  if (api && api.i18n && typeof api.i18n.getMessage === 'function') {
    const msg = api.i18n.getMessage(key, subs.map(String));
    if (msg) {
      return msg;
    }
  }
  return key;
}

/**
 * Apply `data-i18n` and `data-i18n-placeholder` attributes across a document.
 */
export function applyI18nToDom(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) {
    const key = el.getAttribute('data-i18n');
    if (key) {
      el.textContent = t(key);
    }
  }
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) {
    const key = el.getAttribute('data-i18n-placeholder');
    if (key) {
      el.setAttribute('placeholder', t(key));
    }
  }
  for (const el of root.querySelectorAll('[data-i18n-title]')) {
    const key = el.getAttribute('data-i18n-title');
    if (key) {
      el.setAttribute('title', t(key));
    }
  }
}
