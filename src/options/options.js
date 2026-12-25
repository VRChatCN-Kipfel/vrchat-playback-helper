import { applyI18nToDom, initI18n, t } from '../shared/i18n.js';
import { INJECTABLE_SITES } from '../shared/site-rules.js';
import { getExtensionApi, loadSettings, saveSettings } from '../shared/storage.js';
import { API_PERMISSION_PATTERN, isValidWorldId } from '../shared/url-builder.js';

const ext = getExtensionApi();

const els = {
  apiVersion: document.getElementById('api-version'),
  musicTrack: document.getElementById('music-track'),
  vocalLevel: document.getElementById('vocal-level'),
  vocalValue: document.getElementById('vocal-value'),
  musicCdn: document.getElementById('music-cdn'),
  enableWorldPush: document.getElementById('enable-world-push'),
  worldId: document.getElementById('world-id'),
  worldError: document.getElementById('world-error'),
  permStatus: document.getElementById('perm-status'),
  grantPerm: document.getElementById('grant-perm'),
  revokePerm: document.getElementById('revoke-perm'),
  uiLang: document.getElementById('ui-lang'),
  enableFloatingBtn: document.getElementById('enable-floating-btn'),
  enableInlineBtn: document.getElementById('enable-inline-btn'),
  siteList: document.getElementById('site-list'),
  saveBtn: document.getElementById('save-btn'),
  saveStatus: document.getElementById('save-status')
};

function renderSiteCheckboxes(disabledSites) {
  els.siteList.textContent = '';
  for (const site of INJECTABLE_SITES) {
    const label = document.createElement('label');
    label.className = 'site-item';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.dataset.siteId = site.id;
    checkbox.checked = !disabledSites.includes(site.id);

    const text = document.createElement('span');
    text.textContent = site.label;

    label.appendChild(checkbox);
    label.appendChild(text);
    els.siteList.appendChild(label);
  }
}

async function refreshPermissionStatus() {
  let granted = false;
  if (ext.permissions && typeof ext.permissions.contains === 'function') {
    try {
      granted = await ext.permissions.contains({ origins: [API_PERMISSION_PATTERN] });
    } catch {
      granted = false;
    }
  }
  els.permStatus.textContent = granted ? t('permGranted') : t('permDenied');
  els.permStatus.classList.toggle('granted', granted);
  els.grantPerm.hidden = granted;
  els.revokePerm.hidden = !granted;
}

function validateWorldField() {
  const value = els.worldId.value.trim();
  if (!value) {
    els.worldError.hidden = true;
    return true;
  }
  if (!isValidWorldId(value)) {
    els.worldError.hidden = false;
    els.worldError.textContent = t('worldInvalid');
    return false;
  }
  els.worldError.hidden = true;
  return true;
}

async function init() {
  const settings = await loadSettings();
  await initI18n(settings.uiLang);
  applyI18nToDom(document);
  document.title = t('optionsTitle');

  els.apiVersion.value = settings.apiVersion === 'v1' ? 'v1' : 'v4';
  els.musicTrack.value = settings.musicTrack === 'accompaniment' ? 'accompaniment' : 'original';
  els.vocalLevel.value = String(settings.vocalLevel ?? 18);
  els.vocalValue.textContent = String(els.vocalLevel.value);
  els.musicCdn.value = settings.musicCdn || '';
  els.enableWorldPush.checked = Boolean(settings.enableWorldPush);
  els.worldId.value = settings.world || '';
  els.enableFloatingBtn.checked = settings.enableFloatingButton !== false;
  els.enableInlineBtn.checked = settings.enableInlineButton !== false;
  els.uiLang.value = settings.uiLang || 'auto';

  renderSiteCheckboxes(settings.disabledSites || []);
  validateWorldField();
  await refreshPermissionStatus();
}

els.vocalLevel.addEventListener('input', () => {
  els.vocalValue.textContent = String(els.vocalLevel.value);
});

els.worldId.addEventListener('input', validateWorldField);

els.grantPerm.addEventListener('click', async () => {
  if (!ext.permissions || typeof ext.permissions.request !== 'function') {
    return;
  }
  try {
    await ext.permissions.request({ origins: [API_PERMISSION_PATTERN] });
  } catch {
    // User dismissed or denied permission prompt.
  }
  await refreshPermissionStatus();
});

els.revokePerm.addEventListener('click', async () => {
  if (!ext.permissions || typeof ext.permissions.remove !== 'function') {
    return;
  }
  try {
    await ext.permissions.remove({ origins: [API_PERMISSION_PATTERN] });
  } catch {
    // Ignore revoke errors.
  }
  await refreshPermissionStatus();
});

els.uiLang.addEventListener('change', async () => {
  await initI18n(els.uiLang.value);
  applyI18nToDom(document);
  document.title = t('optionsTitle');
  await refreshPermissionStatus();
  validateWorldField();
});

els.saveBtn.addEventListener('click', async () => {
  if (!validateWorldField()) {
    return;
  }

  const disabledSites = [];
  for (const checkbox of els.siteList.querySelectorAll('input[type="checkbox"][data-site-id]')) {
    if (!checkbox.checked && checkbox.dataset.siteId) {
      disabledSites.push(checkbox.dataset.siteId);
    }
  }

  await saveSettings({
    apiVersion: els.apiVersion.value === 'v1' ? 'v1' : 'v4',
    musicTrack: els.musicTrack.value === 'accompaniment' ? 'accompaniment' : 'original',
    vocalLevel: Number(els.vocalLevel.value),
    musicCdn: els.musicCdn.value.trim(),
    enableWorldPush: els.enableWorldPush.checked,
    enableFloatingButton: els.enableFloatingBtn.checked,
    enableInlineButton: els.enableInlineBtn.checked,
    world: els.worldId.value.trim(),
    uiLang: els.uiLang.value,
    disabledSites
  });

  els.saveStatus.hidden = false;
  els.saveStatus.textContent = t('msgSaved');
  setTimeout(() => {
    els.saveStatus.hidden = true;
  }, 2400);
});

init();
