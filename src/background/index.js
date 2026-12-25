import { pushToWorldSlot } from '../shared/api.js';
import { initI18n, t } from '../shared/i18n.js';
import { getExtensionApi, loadSettings } from '../shared/storage.js';
import { API_PERMISSION_PATTERN, buildPlaybackUrl } from '../shared/url-builder.js';

const MENU_ID = 'vrchat-copy-kipfel-link';
const CONTENT_LABEL_KEYS = [
  'extName',
  'btnCopyVrc',
  'btnCopied',
  'btnCopyFailed',
  'btnPushWorld',
  'btnPushing',
  'btnPushed',
  'btnCollapse',
  'btnExpand',
  'trackOriginal',
  'trackAccompaniment',
  'labelApiVersion',
  'labelApiV4',
  'labelApiV1',
  'labelTrack',
  'labelVocal',
  'labelPreview',
  'kindVideo',
  'kindMusic',
  'kindPlaylist',
  'kindLive',
  'kindUnknown',
  'errPermissionRequired',
  'errWorldRequired',
  'errPublicPoolDisabled',
  'errWorldDisabled',
  'errWorldNotFound',
  'errSlotPoolFull',
  'errNetwork',
  'errPushUnsupported',
  'errGeneric',
  'worldInvalid'
];

const ext = getExtensionApi();

function setupContextMenu() {
  if (!ext.contextMenus) {
    return;
  }
  ext.contextMenus.removeAll(() => {
    ext.contextMenus.create({
      id: MENU_ID,
      title: ext.i18n.getMessage('ctxCopyLink') || 'Copy as VRChat Playback Link',
      contexts: ['link', 'page']
    });
  });
}

ext.runtime.onInstalled.addListener(() => {
  setupContextMenu();
});

if (ext.runtime.onStartup) {
  ext.runtime.onStartup.addListener(() => {
    setupContextMenu();
  });
}

async function ensureOffscreenDocument() {
  if (!ext.offscreen) {
    return false;
  }
  const hasDoc = await ext.offscreen.hasDocument();
  if (hasDoc) {
    return true;
  }
  await ext.offscreen.createDocument({
    url: 'offscreen/offscreen.html',
    reasons: ['CLIPBOARD'],
    justification: 'Write the formatted VRChat playback URL to the clipboard from the context menu.'
  });
  return true;
}

async function writeClipboardFromBackground(text) {
  if (ext.offscreen) {
    const ready = await ensureOffscreenDocument();
    if (ready) {
      const resp = await ext.runtime.sendMessage({ type: 'OFFSCREEN_COPY', text });
      return Boolean(resp && resp.ok);
    }
  }

  if (globalThis.navigator && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

if (ext.contextMenus) {
  ext.contextMenus.onClicked.addListener(async (info, tab) => {
    if (info.menuItemId !== MENU_ID) {
      return;
    }
    const rawUrl = info.linkUrl || info.pageUrl || (tab && tab.url) || '';
    if (!rawUrl) {
      return;
    }
    const settings = await loadSettings();
    const formatted = buildPlaybackUrl(rawUrl, settings);
    if (!formatted) {
      return;
    }
    await writeClipboardFromBackground(formatted);
  });
}

async function hasApiPermission() {
  if (!ext.permissions || typeof ext.permissions.contains !== 'function') {
    return false;
  }
  try {
    return await ext.permissions.contains({ origins: [API_PERMISSION_PATTERN] });
  } catch {
    return false;
  }
}

async function buildContentLabels(preferredLang) {
  await initI18n(preferredLang);
  const labels = {};
  for (const key of CONTENT_LABEL_KEYS) {
    labels[key] = t(key);
  }
  return labels;
}

ext.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') {
    return false;
  }

  if (message.type === 'GET_CONTENT_LABELS') {
    (async () => {
      const settings = await loadSettings();
      const labels = await buildContentLabels(settings.uiLang);
      const granted = await hasApiPermission();
      sendResponse({ ok: true, labels, hasApiPermission: granted });
    })();
    return true;
  }

  if (message.type === 'CHECK_API_PERMISSION') {
    hasApiPermission().then((granted) => sendResponse({ ok: true, granted }));
    return true;
  }

  if (message.type === 'PUSH_TO_WORLD') {
    (async () => {
      const granted = await hasApiPermission();
      if (!granted) {
        sendResponse({ ok: false, errorKey: 'errPermissionRequired', detail: '' });
        return;
      }
      const settings = await loadSettings();
      const world = typeof message.world === 'string' ? message.world : settings.world;
      const scope = typeof message.scope === 'string' ? message.scope : '';
      const result = await pushToWorldSlot(message.url, world, scope);
      sendResponse(result);
    })();
    return true;
  }

  return false;
});
