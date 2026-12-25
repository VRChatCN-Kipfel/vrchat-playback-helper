/* global GM_getValue, GM_setValue, GM_registerMenuCommand, GM_xmlhttpRequest, __VRC_LOCALES__ */

const GM_ERROR_CODE_MAP = {
  WORLD_REQUIRED: 'errWorldRequired',
  PUBLIC_POOL_DISABLED: 'errPublicPoolDisabled',
  WORLD_DISABLED: 'errWorldDisabled',
  WORLD_OR_SLOT_NOT_FOUND: 'errWorldNotFound',
  SLOT_POOL_FULL: 'errSlotPoolFull'
};

const gmChangeListeners = new Set();

function resolveUserscriptLocale(preferredLang = 'auto') {
  if (preferredLang && preferredLang !== 'auto' && __VRC_LOCALES__[preferredLang]) {
    return preferredLang;
  }
  const nav = (navigator.language || 'zh-CN').toLowerCase();
  if (nav.startsWith('ja')) {
    return 'ja';
  }
  if (nav.startsWith('en')) {
    return 'en';
  }
  return 'zh_CN';
}

function getGmMessage(locale, key) {
  const dict = __VRC_LOCALES__[locale] || __VRC_LOCALES__.zh_CN || {};
  const entry = dict[key];
  return entry && typeof entry.message === 'string' ? entry.message : '';
}

function gmRead(defaults) {
  const result = {};
  if (defaults && typeof defaults === 'object') {
    for (const [key, fallback] of Object.entries(defaults)) {
      const value = typeof GM_getValue === 'function' ? GM_getValue(key, fallback) : fallback;
      result[key] = value === undefined ? fallback : value;
    }
  }
  return Promise.resolve(result);
}

function gmWrite(items) {
  const changes = {};
  if (items && typeof items === 'object') {
    for (const [key, newValue] of Object.entries(items)) {
      const oldValue = typeof GM_getValue === 'function' ? GM_getValue(key, undefined) : undefined;
      if (typeof GM_setValue === 'function') {
        GM_setValue(key, newValue);
      }
      changes[key] = { oldValue, newValue };
    }
  }
  for (const listener of gmChangeListeners) {
    try {
      listener(changes, 'local');
    } catch {
      // Ignore listener errors.
    }
  }
  return Promise.resolve();
}

function gmPushToWorldSlot(rawUrl, world, scope = '') {
  const trimmedWorld = typeof world === 'string' ? world.trim() : '';
  if (!trimmedWorld) {
    return Promise.resolve({ ok: false, errorKey: 'errWorldRequired', detail: '' });
  }
  if (trimmedWorld.toLowerCase() === 'public') {
    return Promise.resolve({ ok: false, errorKey: 'errPublicPoolDisabled', detail: '' });
  }
  if (!isValidWorldId(trimmedWorld)) {
    return Promise.resolve({ ok: false, errorKey: 'worldInvalid', detail: '' });
  }
  const info = detectMediaKind(rawUrl);
  if (!info.canPushToSlot) {
    return Promise.resolve({ ok: false, errorKey: 'errPushUnsupported', detail: '' });
  }
  const requestUrl = buildSlotPushUrl(rawUrl, trimmedWorld, scope);
  if (!requestUrl) {
    return Promise.resolve({ ok: false, errorKey: 'errWorldRequired', detail: '' });
  }

  return new Promise((resolve) => {
    if (typeof GM_xmlhttpRequest !== 'function') {
      resolve({ ok: false, errorKey: 'errNetwork', detail: 'GM_xmlhttpRequest unavailable' });
      return;
    }
    GM_xmlhttpRequest({
      method: 'GET',
      url: requestUrl,
      onload: (response) => {
        if (response.status === 444) {
          resolve({ ok: false, errorKey: 'errWorldNotFound', detail: 'HTTP 444' });
          return;
        }
        let payload = null;
        try {
          payload = JSON.parse(response.responseText || '');
        } catch {
          payload = null;
        }
        if (response.status < 200 || response.status >= 300 || (payload && payload.error)) {
          const code = payload && typeof payload.code === 'string' ? payload.code : '';
          const mappedKey = GM_ERROR_CODE_MAP[code];
          if (mappedKey) {
            resolve({ ok: false, errorKey: mappedKey, detail: code });
            return;
          }
          resolve({
            ok: false,
            errorKey: 'errGeneric',
            detail: (payload && payload.message) || `HTTP ${response.status}`
          });
          return;
        }
        resolve({
          ok: true,
          pool: payload && payload.pool ? payload.pool : '',
          total: payload && typeof payload.total === 'number' ? payload.total : 0,
          name: payload && payload.name ? payload.name : ''
        });
      },
      onerror: () => resolve({ ok: false, errorKey: 'errNetwork', detail: '' }),
      ontimeout: () => resolve({ ok: false, errorKey: 'errNetwork', detail: 'timeout' })
    });
  });
}

const gmStorageArea = {
  get: gmRead,
  set: gmWrite
};

const __VRC_USERSCRIPT_EXT__ = {
  storage: {
    sync: gmStorageArea,
    local: gmStorageArea,
    onChanged: {
      addListener(fn) {
        if (typeof fn === 'function') {
          gmChangeListeners.add(fn);
        }
      }
    }
  },
  i18n: {
    getMessage(key) {
      const preferred = typeof GM_getValue === 'function' ? GM_getValue('uiLang', 'auto') : 'auto';
      const locale = resolveUserscriptLocale(preferred);
      return getGmMessage(locale, key);
    }
  },
  runtime: {
    async sendMessage(message) {
      if (!message || typeof message !== 'object') {
        return { ok: false };
      }
      if (message.type === 'GET_CONTENT_LABELS') {
        const stored = await gmRead(DEFAULT_SETTINGS);
        const locale = resolveUserscriptLocale(stored.uiLang);
        const dict = __VRC_LOCALES__[locale] || __VRC_LOCALES__.zh_CN || {};
        const labels = {};
        for (const [key, entry] of Object.entries(dict)) {
          if (entry && typeof entry.message === 'string') {
            labels[key] = entry.message;
          }
        }
        return { ok: true, labels, hasApiPermission: true };
      }
      if (message.type === 'CHECK_API_PERMISSION') {
        return { ok: true, granted: true };
      }
      if (message.type === 'PUSH_TO_WORLD') {
        const stored = await gmRead(DEFAULT_SETTINGS);
        const world = typeof message.world === 'string' ? message.world : stored.world;
        const scope = typeof message.scope === 'string' ? message.scope : '';
        return gmPushToWorldSlot(message.url, world, scope);
      }
      return { ok: false };
    }
  }
};

if (typeof GM_registerMenuCommand === 'function') {
  GM_registerMenuCommand('切换右上角悬浮球 / Toggle Floating Orb', async () => {
    const stored = await gmRead({ enableFloatingButton: true });
    await gmWrite({ enableFloatingButton: !stored.enableFloatingButton });
  });
  GM_registerMenuCommand('切换页面内嵌按钮 / Toggle Inline Button', async () => {
    const stored = await gmRead({ enableInlineButton: true });
    await gmWrite({ enableInlineButton: !stored.enableInlineButton });
  });
  GM_registerMenuCommand('切换默认接口 (v4 / v1)', async () => {
    const stored = await gmRead({ apiVersion: 'v4' });
    const next = stored.apiVersion === 'v1' ? 'v4' : 'v1';
    await gmWrite({ apiVersion: next });
  });
  GM_registerMenuCommand('设置自定义世界 ID / Set World ID', async () => {
    const stored = await gmRead({ world: '' });
    const next = window.prompt('输入自定义 world ID（留空清除，禁止 public）：', stored.world || '');
    if (next === null) {
      return;
    }
    const trimmed = next.trim();
    if (trimmed && !isValidWorldId(trimmed)) {
      window.alert('世界 ID 仅限 1–64 位英文字母、数字或下划线，且不能为 public。');
      return;
    }
    await gmWrite({ world: trimmed, enableWorldPush: Boolean(trimmed) });
  });
}
