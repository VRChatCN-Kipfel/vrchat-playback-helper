import { applyI18nToDom, initI18n, t } from '../shared/i18n.js';
import { getExtensionApi, loadSettings, saveSettings } from '../shared/storage.js';
import {
  DEFAULT_SETTINGS,
  buildPlaybackUrl,
  detectMediaKind,
  isValidWorldId
} from '../shared/url-builder.js';

const ext = getExtensionApi();

const els = {
  openOptions: document.getElementById('open-options'),
  platformBadge: document.getElementById('platform-badge'),
  kindBadge: document.getElementById('kind-badge'),
  notice: document.getElementById('notice'),
  apiVersion: document.getElementById('api-version'),
  musicControls: document.getElementById('music-controls'),
  musicTrack: document.getElementById('music-track'),
  vocalRow: document.getElementById('vocal-row'),
  vocalLevel: document.getElementById('vocal-level'),
  vocalValue: document.getElementById('vocal-value'),
  preview: document.getElementById('preview'),
  toggleFloating: document.getElementById('toggle-floating'),
  toggleInline: document.getElementById('toggle-inline'),
  copyBtn: document.getElementById('copy-btn'),
  pushBtn: document.getElementById('push-btn'),
  toast: document.getElementById('toast')
};

let settings = { ...DEFAULT_SETTINGS };
let activeUrl = '';
let mediaInfo = detectMediaKind('');
let hasApiPermission = false;

function kindLabel(kind) {
  switch (kind) {
    case 'video':
      return t('kindVideo');
    case 'music':
      return t('kindMusic');
    case 'playlist':
      return t('kindPlaylist');
    case 'live':
      return t('kindLive');
    default:
      return t('kindUnknown');
  }
}

function showToast(msg, isError = false) {
  els.toast.hidden = false;
  els.toast.textContent = msg;
  els.toast.classList.toggle('error', isError);
  setTimeout(() => {
    els.toast.hidden = true;
  }, 2400);
}

function updatePreview() {
  const effectiveSettings = {
    ...settings,
    apiVersion: els.apiVersion.value,
    musicTrack: els.musicTrack.value,
    vocalLevel: Number(els.vocalLevel.value)
  };
  els.vocalValue.textContent = String(els.vocalLevel.value);
  els.vocalRow.hidden = els.musicTrack.value !== 'accompaniment';

  if (!activeUrl) {
    els.preview.value = '';
    els.copyBtn.disabled = true;
    return;
  }

  const formatted = buildPlaybackUrl(activeUrl, effectiveSettings);
  els.preview.value = formatted;
  els.copyBtn.disabled = !formatted || !mediaInfo.supported;
}

async function init() {
  settings = await loadSettings();
  await initI18n(settings.uiLang);
  applyI18nToDom(document);

  els.apiVersion.value = settings.apiVersion === 'v1' ? 'v1' : 'v4';
  els.musicTrack.value = settings.musicTrack === 'accompaniment' ? 'accompaniment' : 'original';
  els.vocalLevel.value = String(settings.vocalLevel ?? 18);
  els.toggleFloating.checked = settings.enableFloatingButton !== false;
  els.toggleInline.checked = settings.enableInlineButton !== false;

  const tabs = await ext.tabs.query({ active: true, currentWindow: true });
  const tab = tabs && tabs[0];
  activeUrl = tab && tab.url && /^https?:\/\//i.test(tab.url) ? tab.url : '';
  mediaInfo = detectMediaKind(activeUrl);

  try {
    const resp = await ext.runtime.sendMessage({ type: 'CHECK_API_PERMISSION' });
    hasApiPermission = Boolean(resp && resp.granted);
  } catch {
    hasApiPermission = false;
  }

  if (!activeUrl) {
    els.platformBadge.textContent = '—';
    els.kindBadge.textContent = t('kindUnknown');
    els.notice.hidden = false;
    els.notice.textContent = t('labelNoActiveUrl');
  } else {
    els.platformBadge.textContent = mediaInfo.platformName || t('labelUnknownPlatform');
    els.kindBadge.textContent = kindLabel(mediaInfo.kind);

    if (!mediaInfo.supported) {
      els.notice.hidden = false;
      els.notice.textContent = t('labelUnsupported', [mediaInfo.unsupportedLabel || mediaInfo.platformName]);
    } else if (mediaInfo.isYoutube) {
      els.notice.hidden = false;
      els.notice.textContent = t('labelYoutubeHint');
    } else {
      els.notice.hidden = true;
    }
  }

  els.musicControls.hidden = mediaInfo.kind !== 'music';

  const canPush =
    Boolean(activeUrl) &&
    mediaInfo.canPushToSlot &&
    settings.enableWorldPush &&
    hasApiPermission &&
    isValidWorldId(settings.world);
  els.pushBtn.hidden = !canPush;

  updatePreview();
}

els.apiVersion.addEventListener('change', updatePreview);
els.musicTrack.addEventListener('change', updatePreview);
els.vocalLevel.addEventListener('input', updatePreview);

async function persistDisplayModes() {
  settings = await saveSettings({
    enableFloatingButton: els.toggleFloating.checked,
    enableInlineButton: els.toggleInline.checked
  });
}

els.toggleFloating.addEventListener('change', persistDisplayModes);
els.toggleInline.addEventListener('change', persistDisplayModes);

els.openOptions.addEventListener('click', () => {
  if (ext.runtime.openOptionsPage) {
    ext.runtime.openOptionsPage();
  }
});

els.copyBtn.addEventListener('click', async () => {
  const text = els.preview.value;
  if (!text) {
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    showToast(t('btnCopied'));
  } catch {
    showToast(t('btnCopyFailed'), true);
  }
});

els.pushBtn.addEventListener('click', async () => {
  if (!activeUrl) {
    return;
  }
  els.pushBtn.disabled = true;
  els.pushBtn.textContent = t('btnPushing');
  try {
    const resp = await ext.runtime.sendMessage({
      type: 'PUSH_TO_WORLD',
      url: activeUrl,
      world: settings.world
    });
    if (resp && resp.ok) {
      showToast(t('btnPushed'));
    } else {
      const errKey = (resp && resp.errorKey) || 'errGeneric';
      const detail = (resp && resp.detail) || '';
      showToast(t(errKey, detail ? [detail] : []), true);
    }
  } catch {
    showToast(t('errNetwork'), true);
  } finally {
    els.pushBtn.disabled = false;
    els.pushBtn.textContent = t('btnPushWorld');
  }
});

init();
