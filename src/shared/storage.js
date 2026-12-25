import { DEFAULT_SETTINGS } from './url-builder.js';

export function getExtensionApi() {
  return globalThis.browser || globalThis.chrome;
}

function getStorageArea() {
  const api = getExtensionApi();
  return api.storage.sync || api.storage.local;
}

export async function loadSettings() {
  const area = getStorageArea();
  try {
    const stored = await area.get(DEFAULT_SETTINGS);
    return {
      ...DEFAULT_SETTINGS,
      ...stored,
      disabledSites: Array.isArray(stored.disabledSites) ? stored.disabledSites : []
    };
  } catch {
    const api = getExtensionApi();
    const stored = await api.storage.local.get(DEFAULT_SETTINGS);
    return {
      ...DEFAULT_SETTINGS,
      ...stored,
      disabledSites: Array.isArray(stored.disabledSites) ? stored.disabledSites : []
    };
  }
}

export async function saveSettings(partial) {
  const current = await loadSettings();
  const next = {
    ...current,
    ...partial,
    disabledSites: Array.isArray(partial.disabledSites ?? current.disabledSites)
      ? (partial.disabledSites ?? current.disabledSites)
      : []
  };
  const area = getStorageArea();
  try {
    await area.set(next);
  } catch {
    const api = getExtensionApi();
    await api.storage.local.set(next);
  }
  return next;
}
