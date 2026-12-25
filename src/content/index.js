import { DEFAULT_SETTINGS, buildPlaybackUrl, detectMediaKind, isValidWorldId } from '../shared/url-builder.js';
import { findInlineMountTarget, isDetailPageUrl, resolveDocumentMediaUrl } from '../shared/site-rules.js';

const HOST_ID = 'vrchat-playback-helper-root';
const INLINE_HOST_ID = 'vrchat-playback-helper-inline';
const FLOATING_POS_KEY = 'vrcFloatingPos';
const ORB_SIZE = 42;
const VIEWPORT_PAD = 8;
const IS_USERSCRIPT = typeof __VRC_USERSCRIPT_EXT__ !== 'undefined';
const ext = IS_USERSCRIPT ? __VRC_USERSCRIPT_EXT__ : (globalThis.browser || globalThis.chrome);

const FALLBACK_LABELS = {
  extName: 'VRChat 播放小助手',
  btnCopyVrc: '复制 VRC 链接',
  btnCopied: '已复制！',
  btnCopyFailed: '复制失败',
  btnPushWorld: '推送到世界',
  btnPushing: '推送中…',
  btnPushed: '已推送到世界槽位',
  btnCollapse: '收起',
  btnExpand: '展开 VRChat 播放小助手',
  trackOriginal: '原唱',
  trackAccompaniment: '伴奏',
  labelApiVersion: '接口版本',
  labelApiV4: 'v4',
  labelApiV1: 'v1',
  labelTrack: '音轨模式',
  labelVocal: '人声比例',
  labelPreview: '生成地址预览',
  btnOpenOptions: '设置',
  labelWorld: '自定义世界 ID（可选）',
  placeholderWorld: '1-64 位字母/数字/下划线',
  labelEnableWorldPush: '启用「推送到世界槽位（/p）」功能',
  labelEnableInline: '页面原生嵌入',
  sectionLanguage: '界面语言',
  langAuto: '跟随浏览器',
  langZhCN: '简体中文',
  langJa: '日本語',
  langEn: 'English',
  btnSave: '保存设置',
  msgSaved: '设置已保存',
  kindVideo: '视频',
  kindMusic: '音乐',
  kindPlaylist: '歌单',
  kindLive: '直播',
  kindUnknown: '链接',
  errPermissionRequired: '尚未授权访问 api.kipfel.link',
  errWorldRequired: '请先设置自定义世界 ID',
  errPublicPoolDisabled: '公共池 public 已停用',
  errWorldDisabled: '该世界 ID 已被停用',
  errWorldNotFound: '找不到对应的世界或槽位记录',
  errSlotPoolFull: '槽位池已满',
  errNetwork: '请求失败，请检查网络',
  errPushUnsupported: '当前页面不支持推送',
  errGeneric: '操作失败：$DETAIL$',
  worldInvalid: '世界 ID 格式不正确'
};

let currentSettings = { ...DEFAULT_SETTINGS };
let labels = { ...FALLBACK_LABELS };
let hasApiPermission = false;
let localApiVersion = 'v4';
let localTrack = 'original';
let localVocal = 18;
let isMenuOpen = false;
let floatingPos = null;
let lastHref = '';
let statusTimer = null;
let outsideClickBound = false;
let resizeBound = false;

function formatLabel(key, detail = '') {
  const raw = labels[key] || (ext.i18n && ext.i18n.getMessage(key)) || FALLBACK_LABELS[key] || key;
  return detail ? raw.replace(/\$DETAIL\$/gi, String(detail)) : raw;
}

function getKindLabel(kind) {
  switch (kind) {
    case 'video':
      return formatLabel('kindVideo');
    case 'music':
      return formatLabel('kindMusic');
    case 'playlist':
      return formatLabel('kindPlaylist');
    case 'live':
      return formatLabel('kindLive');
    default:
      return formatLabel('kindUnknown');
  }
}

function getEffectiveSettings(info) {
  return {
    ...currentSettings,
    apiVersion: localApiVersion,
    musicTrack: info && info.kind === 'music' ? localTrack : currentSettings.musicTrack,
    vocalLevel: localVocal
  };
}

function clampFloatingPos(pos) {
  const maxX = Math.max(VIEWPORT_PAD, window.innerWidth - ORB_SIZE - VIEWPORT_PAD);
  const maxY = Math.max(VIEWPORT_PAD, window.innerHeight - ORB_SIZE - VIEWPORT_PAD);
  const rawX = pos && Number.isFinite(pos.x) ? pos.x : window.innerWidth - ORB_SIZE - 16;
  const rawY = pos && Number.isFinite(pos.y) ? pos.y : 76;
  return {
    x: Math.round(Math.min(maxX, Math.max(VIEWPORT_PAD, rawX))),
    y: Math.round(Math.min(maxY, Math.max(VIEWPORT_PAD, rawY)))
  };
}

async function loadFloatingPos() {
  try {
    const stored = await ext.storage.local.get({ [FLOATING_POS_KEY]: null });
    const pos = stored && stored[FLOATING_POS_KEY];
    if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
      floatingPos = clampFloatingPos(pos);
      return;
    }
  } catch {
    // Fallback to default top-right corner below.
  }
  floatingPos = clampFloatingPos(null);
}

async function saveFloatingPos(pos) {
  floatingPos = clampFloatingPos(pos);
  try {
    await ext.storage.local.set({ [FLOATING_POS_KEY]: floatingPos });
  } catch {
    // Ignore storage write errors.
  }
}

function applyHostPosition(host) {
  if (!host) {
    return;
  }
  floatingPos = clampFloatingPos(floatingPos);
  host.style.left = `${floatingPos.x}px`;
  host.style.top = `${floatingPos.y}px`;
}

function updateMenuPlacement(shadow) {
  if (!shadow) {
    return;
  }
  const menu = shadow.querySelector('.vrc-menu');
  const pos = clampFloatingPos(floatingPos);
  const openRight = pos.x < window.innerWidth / 2;
  const openUp = pos.y > window.innerHeight * 0.55;

  if (menu) {
    menu.setAttribute('data-align-x', openRight ? 'left' : 'right');
    menu.setAttribute('data-align-y', openUp ? 'up' : 'down');
    menu.style.transformOrigin = `${openUp ? 'bottom' : 'top'} ${openRight ? 'left' : 'right'}`;
  }
  const anchor = shadow.querySelector('.vrc-anchor');
  if (anchor) {
    anchor.setAttribute('data-align-x', openRight ? 'left' : 'right');
    anchor.setAttribute('data-align-y', openUp ? 'up' : 'down');
  }
}

async function copyText(text) {
  if (IS_USERSCRIPT && typeof GM_setClipboard === 'function') {
    try {
      GM_setClipboard(text, 'text');
      return true;
    } catch {
      // Fallback below.
    }
  }
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below.
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  textarea.remove();
  return ok;
}

async function refreshSettingsAndLabels() {
  try {
    const area = ext.storage.sync || ext.storage.local;
    const stored = await area.get(DEFAULT_SETTINGS);
    currentSettings = {
      ...DEFAULT_SETTINGS,
      ...stored,
      enableFloatingButton: stored.enableFloatingButton !== false,
      enableInlineButton: stored.enableInlineButton !== false,
      disabledSites: Array.isArray(stored.disabledSites) ? stored.disabledSites : []
    };
    localApiVersion = currentSettings.apiVersion === 'v1' ? 'v1' : 'v4';
    localTrack = currentSettings.musicTrack === 'accompaniment' ? 'accompaniment' : 'original';
    localVocal = Number.isFinite(Number(currentSettings.vocalLevel))
      ? Math.max(0, Math.min(100, Number(currentSettings.vocalLevel)))
      : 18;
  } catch {
    currentSettings = { ...DEFAULT_SETTINGS };
  }

  try {
    const resp = await ext.runtime.sendMessage({ type: 'GET_CONTENT_LABELS' });
    if (resp && resp.ok) {
      labels = { ...FALLBACK_LABELS, ...resp.labels };
      hasApiPermission = Boolean(resp.hasApiPermission);
    }
  } catch {
    // Keep fallback labels.
  }
}

function getNeteaseIframeDoc() {
  try {
    const iframe = document.getElementById('g_iframe');
    return iframe && iframe.contentDocument ? iframe.contentDocument : null;
  } catch {
    return null;
  }
}

function removeFloatingWidget() {
  const existing = document.getElementById(HOST_ID);
  if (existing) {
    existing.remove();
  }
}

function removeInlineWidget() {
  const existing = document.getElementById(INLINE_HOST_ID);
  if (existing) {
    existing.remove();
  }
  const iframeDoc = getNeteaseIframeDoc();
  if (iframeDoc) {
    const iframeExisting = iframeDoc.getElementById(INLINE_HOST_ID);
    if (iframeExisting) {
      iframeExisting.remove();
    }
  }
}

function findExistingInlineHost() {
  const mainEl = document.getElementById(INLINE_HOST_ID);
  if (mainEl) {
    return mainEl;
  }
  const iframeDoc = getNeteaseIframeDoc();
  return iframeDoc ? iframeDoc.getElementById(INLINE_HOST_ID) : null;
}

function removeAllWidgets() {
  removeFloatingWidget();
  removeInlineWidget();
}

function createSvgIcon(targetDoc, kind) {
  const svg = targetDoc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  if (kind === 'check') {
    const path = targetDoc.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M4.5 10.5l3.5 3.5 7.5-8');
    svg.appendChild(path);
    return svg;
  }

  if (kind === 'push') {
    const p1 = targetDoc.createElementNS('http://www.w3.org/2000/svg', 'path');
    p1.setAttribute('d', 'M10 13V4');
    const p2 = targetDoc.createElementNS('http://www.w3.org/2000/svg', 'path');
    p2.setAttribute('d', 'M6.5 7.5L10 4l3.5 3.5');
    const p3 = targetDoc.createElementNS('http://www.w3.org/2000/svg', 'path');
    p3.setAttribute('d', 'M4 13.5v1.5a1.5 1.5 0 0 0 1.5 1.5h9a1.5 1.5 0 0 0 1.5-1.5v-1.5');
    svg.appendChild(p1);
    svg.appendChild(p2);
    svg.appendChild(p3);
    return svg;
  }

  // Default: link icon
  const p1 = targetDoc.createElementNS('http://www.w3.org/2000/svg', 'path');
  p1.setAttribute('d', 'M8.5 11.5l3-3');
  const p2 = targetDoc.createElementNS('http://www.w3.org/2000/svg', 'path');
  p2.setAttribute('d', 'M11 6.5l1.2-1.2a2.83 2.83 0 0 1 4 4L15 10.5');
  const p3 = targetDoc.createElementNS('http://www.w3.org/2000/svg', 'path');
  p3.setAttribute('d', 'M9 13.5l-1.2 1.2a2.83 2.83 0 1 1-4-4L5 9.5');
  svg.appendChild(p1);
  svg.appendChild(p2);
  svg.appendChild(p3);
  return svg;
}

function createSharedButtonStyles() {
  return `
    [hidden] {
      display: none !important;
    }
    .vrc-btn {
      appearance: none;
      border: none;
      cursor: pointer;
      border-radius: 8px;
      padding: 7px 11px;
      font-size: 12px;
      font-weight: 600;
      line-height: 1;
      transition: transform 0.14s ease, opacity 0.14s ease, filter 0.14s ease, background 0.14s ease, color 0.14s ease;
      white-space: nowrap;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans", "Microsoft YaHei", sans-serif;
    }
    .vrc-btn:active {
      transform: scale(0.96);
    }
    .vrc-btn:disabled {
      opacity: 0.6;
      cursor: wait;
    }
    .vrc-primary {
      background: linear-gradient(135deg, #06b6d4, #2563eb);
      color: #ffffff;
    }
    .vrc-primary:hover {
      filter: brightness(1.06);
    }
    .vrc-push {
      background: rgba(99, 102, 241, 0.2);
      color: #818cf8;
      border: 1px solid rgba(99, 102, 241, 0.35);
    }
    @media (prefers-color-scheme: light) {
      .vrc-push {
        color: #4f46e5;
      }
    }
  `;
}

function createFloatingStyles() {
  return `
    :host {
      all: initial;
      position: fixed;
      top: 76px;
      left: 0;
      z-index: 2147483640;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans", "Microsoft YaHei", sans-serif;
      --menu-bg: rgba(15, 23, 42, 0.92);
      --menu-surface: rgba(30, 41, 59, 0.9);
      --menu-border: rgba(110, 231, 255, 0.28);
      --menu-text: #f1f5f9;
      --menu-muted: #94a3b8;
      --seg-bg: rgba(148, 163, 184, 0.16);
      --seg-active: linear-gradient(135deg, #06b6d4, #2563eb);
      --shadow: 0 18px 42px rgba(0, 0, 0, 0.42);
    }
    @media (prefers-color-scheme: light) {
      :host {
        --menu-bg: rgba(255, 255, 255, 0.95);
        --menu-surface: rgba(241, 245, 249, 0.95);
        --menu-border: rgba(14, 165, 233, 0.3);
        --menu-text: #0f172a;
        --menu-muted: #475569;
        --seg-bg: rgba(148, 163, 184, 0.2);
        --shadow: 0 16px 36px rgba(15, 23, 42, 0.18);
      }
    }
    ${createSharedButtonStyles()}
    .vrc-anchor {
      position: relative;
      width: ${ORB_SIZE}px;
      height: ${ORB_SIZE}px;
    }
    @keyframes vrc-orb-pulse {
      0%, 100% {
        box-shadow: 0 8px 22px rgba(37, 99, 235, 0.38), 0 0 0 0 rgba(6, 182, 212, 0.38);
      }
      50% {
        box-shadow: 0 10px 26px rgba(37, 99, 235, 0.48), 0 0 0 7px rgba(6, 182, 212, 0);
      }
    }
    .vrc-orb {
      width: ${ORB_SIZE}px;
      height: ${ORB_SIZE}px;
      border-radius: 50%;
      border: 1px solid rgba(255, 255, 255, 0.32);
      background: linear-gradient(135deg, #06b6d4, #2563eb);
      color: #ffffff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: grab;
      padding: 0;
      touch-action: none;
      user-select: none;
      transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), filter 0.18s ease;
      animation: vrc-orb-pulse 3s ease-in-out infinite;
    }
    .vrc-orb:hover {
      transform: scale(1.08);
      filter: brightness(1.06);
    }
    .vrc-orb[data-dragging="true"] {
      cursor: grabbing;
      animation: none;
      transform: scale(1.04);
      box-shadow: 0 14px 30px rgba(37, 99, 235, 0.48);
    }
    .vrc-orb-icon {
      font-size: 16px;
      line-height: 1;
      display: inline-block;
      pointer-events: none;
      transition: transform 0.26s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .vrc-orb[data-open="true"] {
      animation: none;
      box-shadow: 0 8px 24px rgba(37, 99, 235, 0.44);
    }
    .vrc-orb[data-open="true"] .vrc-orb-icon {
      transform: rotate(90deg) scale(1.05);
    }
    .vrc-menu {
      position: absolute;
      width: 280px;
      padding: 12px;
      border-radius: 14px;
      background: var(--menu-bg);
      color: var(--menu-text);
      border: 1px solid var(--menu-border);
      box-shadow: var(--shadow);
      backdrop-filter: blur(14px);
      display: flex;
      flex-direction: column;
      gap: 10px;
      opacity: 0;
      transform: translateY(-8px) scale(0.92);
      pointer-events: none;
      transition: opacity 0.22s cubic-bezier(0.22, 1, 0.36, 1), transform 0.26s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .vrc-menu[data-align-x="right"] {
      right: 0;
      left: auto;
    }
    .vrc-menu[data-align-x="left"] {
      left: 0;
      right: auto;
    }
    .vrc-menu[data-align-y="down"] {
      top: 52px;
      bottom: auto;
      transform: translateY(-8px) scale(0.92);
    }
    .vrc-menu[data-align-y="up"] {
      bottom: 52px;
      top: auto;
      transform: translateY(8px) scale(0.92);
    }
    .vrc-menu[data-open="true"] {
      opacity: 1;
      transform: translateY(0) scale(1);
      pointer-events: auto;
    }
    .vrc-menu-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .vrc-badges {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
    }
    .vrc-badge {
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      background: rgba(37, 99, 235, 0.2);
      color: #60a5fa;
    }
    .vrc-badge-subtle {
      background: var(--seg-bg);
      color: var(--menu-muted);
    }
    @media (prefers-color-scheme: light) {
      .vrc-badge {
        color: #2563eb;
      }
    }
    .vrc-close {
      appearance: none;
      border: none;
      background: transparent;
      color: var(--menu-muted);
      cursor: pointer;
      width: 24px;
      height: 24px;
      border-radius: 6px;
      font-size: 16px;
      line-height: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .vrc-close:hover {
      background: var(--seg-bg);
      color: var(--menu-text);
    }
    .vrc-field {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .vrc-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--menu-muted);
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .vrc-seg {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 4px;
      padding: 3px;
      border-radius: 9px;
      background: var(--seg-bg);
    }
    .vrc-seg-btn {
      appearance: none;
      border: none;
      background: transparent;
      color: var(--menu-muted);
      font-size: 12px;
      font-weight: 600;
      padding: 6px 8px;
      border-radius: 7px;
      cursor: pointer;
      transition: background 0.16s ease, color 0.16s ease;
    }
    .vrc-seg-btn[data-active="true"] {
      background: var(--seg-active);
      color: #ffffff;
    }
    .vrc-slider {
      width: 100%;
      accent-color: #06b6d4;
      cursor: pointer;
    }
    .vrc-preview {
      width: 100%;
      box-sizing: border-box;
      resize: none;
      border-radius: 8px;
      border: 1px solid var(--menu-border);
      background: var(--menu-surface);
      color: var(--menu-text);
      padding: 6px 8px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 10.5px;
      line-height: 1.4;
      word-break: break-all;
    }
    .vrc-actions {
      display: flex;
      gap: 6px;
    }
    .vrc-actions .vrc-btn {
      flex: 1;
      padding: 8px 10px;
    }
    .vrc-toast {
      position: absolute;
      right: 0;
      top: calc(100% + 8px);
      padding: 6px 10px;
      border-radius: 9px;
      background: rgba(15, 23, 42, 0.94);
      color: #f8fafc;
      font-size: 12px;
      white-space: nowrap;
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.28);
      pointer-events: none;
      z-index: 2;
    }
    .vrc-anchor[data-align-x="left"] .vrc-toast {
      left: 0;
      right: auto;
    }
    .vrc-anchor[data-align-y="up"] .vrc-toast {
      bottom: calc(100% + 8px);
      top: auto;
    }
    .vrc-toast[data-tone="error"] {
      background: rgba(185, 28, 28, 0.95);
    }
    .vrc-gm-details {
      border-top: 1px solid var(--menu-border);
      padding-top: 8px;
      font-size: 11.5px;
      color: var(--menu-muted);
    }
    .vrc-gm-details summary {
      cursor: pointer;
      font-weight: 600;
      user-select: none;
    }
    .vrc-gm-body {
      display: flex;
      flex-direction: column;
      gap: 7px;
      margin-top: 8px;
    }
    .vrc-gm-input,
    .vrc-gm-select {
      width: 100%;
      box-sizing: border-box;
      border-radius: 7px;
      border: 1px solid var(--menu-border);
      background: var(--menu-surface);
      color: var(--menu-text);
      padding: 5px 8px;
      font-size: 12px;
      font-family: inherit;
    }
    .vrc-gm-check {
      display: flex;
      align-items: center;
      gap: 6px;
      color: var(--menu-text);
      cursor: pointer;
    }
  `;
}

function createInlineStyles() {
  return `
    :host {
      all: initial;
      display: inline-flex;
      align-items: center;
      margin-left: 8px;
      vertical-align: middle;
      position: relative;
      z-index: 2;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans", "Microsoft YaHei", sans-serif;
    }
    .vrc-inline-group {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      line-height: 1;
    }
    ${createSharedButtonStyles()}
    .vrc-inline-btn {
      box-sizing: border-box;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      height: 28px;
      padding: 0 10px;
      border-radius: 6px;
      border: 1px solid rgba(6, 182, 212, 0.35);
      background: rgba(6, 182, 212, 0.1);
      color: #0284c7;
      font-size: 13px;
      font-weight: 500;
      line-height: 1;
    }
    .vrc-inline-btn:hover {
      background: rgba(6, 182, 212, 0.18);
      border-color: rgba(6, 182, 212, 0.55);
      color: #0369a1;
    }
    .vrc-inline-btn[data-copied="true"] {
      color: #059669;
      background: rgba(16, 185, 129, 0.12);
      border-color: rgba(16, 185, 129, 0.45);
    }
    .vrc-inline-push {
      color: #4f46e5;
      background: rgba(99, 102, 241, 0.1);
      border-color: rgba(99, 102, 241, 0.35);
    }
    .vrc-inline-push:hover {
      color: #4338ca;
      background: rgba(99, 102, 241, 0.18);
      border-color: rgba(99, 102, 241, 0.55);
    }
    @media (prefers-color-scheme: dark) {
      .vrc-inline-btn {
        color: #38bdf8;
        background: rgba(56, 189, 248, 0.12);
        border-color: rgba(56, 189, 248, 0.38);
      }
      .vrc-inline-btn:hover {
        color: #7dd3fc;
        background: rgba(56, 189, 248, 0.22);
        border-color: rgba(56, 189, 248, 0.58);
      }
      .vrc-inline-btn[data-copied="true"] {
        color: #34d399;
        background: rgba(52, 211, 153, 0.14);
        border-color: rgba(52, 211, 153, 0.45);
      }
      .vrc-inline-push {
        color: #a5b4fc;
        background: rgba(129, 140, 248, 0.14);
        border-color: rgba(129, 140, 248, 0.38);
      }
      .vrc-inline-push:hover {
        color: #c7d2fe;
        background: rgba(129, 140, 248, 0.24);
        border-color: rgba(129, 140, 248, 0.58);
      }
    }
    /* Per-site layout, height, and border-radius matching measured native action bars */
    :host([data-site="bilibili"]) .vrc-inline-btn,
    :host([data-site="acfun"]) .vrc-inline-btn {
      height: 28px;
      padding: 0 10px;
      border-radius: 6px;
      font-size: 13px;
    }
    :host([data-site="bilibili-live"]) {
      margin-left: 8px;
    }
    :host([data-site="bilibili-live"]) .vrc-inline-btn {
      height: 22px;
      padding: 0 8px;
      border-radius: 4px;
      font-size: 12px;
    }
    :host([data-site="bilibili-live"][data-variant="bili-live-header"]) {
      margin: 0 4px 0 0;
    }
    :host([data-site="bilibili-live"][data-variant="bili-live-header"]) .vrc-inline-btn {
      height: 30px;
      padding: 0 11px;
      border-radius: 6px;
      font-size: 12px;
    }
    :host([data-site="acfun"]) {
      margin-left: 8px;
    }
    :host([data-site="netease"]) {
      clear: left;
      float: left;
      margin: 8px 0 10px 0;
    }
    :host([data-site="netease"]) .vrc-inline-btn {
      height: 31px;
      padding: 0 11px;
      border-radius: 4px;
      font-size: 12px;
    }
    :host([data-site="qqmusic"]) .vrc-inline-btn {
      height: 38px;
      padding: 0 14px;
      border-radius: 2px;
      font-size: 14px;
    }
    :host([data-site="qqmusic"][data-variant="qq-detail"]) {
      vertical-align: top;
      margin: 10px 6px 0 0;
    }
    :host([data-site="qqmusic"][data-variant="qq-player"]) {
      display: flex;
      width: 100%;
      margin: 10px 0 0 0;
    }
    :host([data-site="qqmusic"][data-variant="qq-player"]) .vrc-inline-btn {
      color: #38bdf8;
      background: rgba(56, 189, 248, 0.14);
      border-color: rgba(56, 189, 248, 0.42);
    }
    :host([data-site="qqmusic"][data-variant="qq-player"]) .vrc-inline-btn:hover {
      color: #7dd3fc;
      background: rgba(56, 189, 248, 0.24);
      border-color: rgba(56, 189, 248, 0.6);
    }
    :host([data-site="kuwo"]) {
      margin-left: 0;
      margin-right: 10px;
    }
    :host([data-site="kuwo"]) .vrc-inline-btn {
      height: 40px;
      padding: 0 20px;
      border-radius: 22px;
      font-size: 15px;
    }
    :host([data-site="kugou"]) {
      display: flex;
      justify-content: center;
      width: 100%;
      margin: 10px 0 0 0;
    }
    :host([data-site="kugou"]) .vrc-inline-btn {
      min-width: 230px;
      height: 38px;
      padding: 0 16px;
      border-radius: 19px;
      font-size: 13px;
    }
    .vrc-toast {
      position: absolute;
      left: 0;
      top: calc(100% + 6px);
      padding: 5px 9px;
      border-radius: 6px;
      background: rgba(15, 23, 42, 0.94);
      color: #f8fafc;
      font-size: 12px;
      white-space: nowrap;
      box-shadow: 0 6px 16px rgba(0, 0, 0, 0.25);
      pointer-events: none;
      z-index: 1000;
    }
    .vrc-toast[data-tone="error"] {
      background: rgba(185, 28, 28, 0.95);
    }
    .vrc-gm-details {
      border-top: 1px solid var(--menu-border);
      padding-top: 8px;
      font-size: 11.5px;
      color: var(--menu-muted);
    }
    .vrc-gm-details summary {
      cursor: pointer;
      font-weight: 600;
      user-select: none;
    }
    .vrc-gm-body {
      display: flex;
      flex-direction: column;
      gap: 7px;
      margin-top: 8px;
    }
    .vrc-gm-input,
    .vrc-gm-select {
      width: 100%;
      box-sizing: border-box;
      border-radius: 7px;
      border: 1px solid var(--menu-border);
      background: var(--menu-surface);
      color: var(--menu-text);
      padding: 5px 8px;
      font-size: 12px;
      font-family: inherit;
    }
    .vrc-gm-check {
      display: flex;
      align-items: center;
      gap: 6px;
      color: var(--menu-text);
      cursor: pointer;
    }
  `;
}

function showToast(shadow, doc, message, tone = 'ok') {
  const container = shadow.querySelector('.vrc-anchor') || shadow;
  let toast = container.querySelector('.vrc-toast');
  if (!toast) {
    toast = doc.createElement('div');
    toast.className = 'vrc-toast';
    container.appendChild(toast);
  }
  toast.textContent = message;
  toast.setAttribute('data-tone', tone);
  if (statusTimer) {
    clearTimeout(statusTimer);
  }
  statusTimer = setTimeout(() => {
    const el = container.querySelector('.vrc-toast');
    if (el) {
      el.remove();
    }
  }, 2400);
}

function createCopyButton(targetDoc, info, notify, variant = 'menu') {
  const copyBtn = targetDoc.createElement('button');
  copyBtn.type = 'button';
  const isInline = variant === 'inline';
  copyBtn.className = isInline ? 'vrc-btn vrc-inline-btn' : 'vrc-btn vrc-primary';

  const setBtnContent = (text, iconKind) => {
    copyBtn.textContent = '';
    if (isInline) {
      copyBtn.appendChild(createSvgIcon(targetDoc, iconKind));
    }
    const span = targetDoc.createElement('span');
    span.textContent = text;
    copyBtn.appendChild(span);
  };

  setBtnContent(formatLabel('btnCopyVrc'), 'link');

  copyBtn.addEventListener('click', async (event) => {
    event.stopPropagation();
    const effectiveUrl = resolveDocumentMediaUrl(document, window);
    const formatted = buildPlaybackUrl(effectiveUrl, getEffectiveSettings(info));
    if (!formatted) {
      notify(formatLabel('btnCopyFailed'), 'error');
      return;
    }
    const ok = await copyText(formatted);
    if (ok) {
      notify(formatLabel('btnCopied'));
      copyBtn.setAttribute('data-copied', 'true');
      setBtnContent(formatLabel('btnCopied'), 'check');
      setTimeout(() => {
        copyBtn.removeAttribute('data-copied');
        setBtnContent(formatLabel('btnCopyVrc'), 'link');
      }, 1800);
    } else {
      notify(formatLabel('btnCopyFailed'), 'error');
    }
  });
  return copyBtn;
}

function createPushButton(targetDoc, info, notify, variant = 'menu') {
  const canShowPush =
    info.canPushToSlot &&
    currentSettings.enableWorldPush &&
    hasApiPermission &&
    isValidWorldId(currentSettings.world);
  if (!canShowPush) {
    return null;
  }

  const isInline = variant === 'inline';
  const pushBtn = targetDoc.createElement('button');
  pushBtn.type = 'button';
  pushBtn.className = isInline ? 'vrc-btn vrc-inline-btn vrc-inline-push' : 'vrc-btn vrc-push';

  const setBtnContent = (text) => {
    pushBtn.textContent = '';
    if (isInline) {
      pushBtn.appendChild(createSvgIcon(targetDoc, 'push'));
    }
    const span = targetDoc.createElement('span');
    span.textContent = text;
    pushBtn.appendChild(span);
  };

  setBtnContent(formatLabel('btnPushWorld'));

  pushBtn.addEventListener('click', async (event) => {
    event.stopPropagation();
    pushBtn.disabled = true;
    setBtnContent(formatLabel('btnPushing'));
    const effectiveUrl = resolveDocumentMediaUrl(document, window);
    try {
      const resp = await ext.runtime.sendMessage({
        type: 'PUSH_TO_WORLD',
        url: effectiveUrl,
        world: currentSettings.world
      });
      if (resp && resp.ok) {
        notify(formatLabel('btnPushed'));
      } else {
        const errKey = (resp && resp.errorKey) || 'errGeneric';
        const detail = (resp && resp.detail) || '';
        notify(formatLabel(errKey, detail), 'error');
      }
    } catch {
      notify(formatLabel('errNetwork'), 'error');
    } finally {
      pushBtn.disabled = false;
      setBtnContent(formatLabel('btnPushWorld'));
    }
  });
  return pushBtn;
}

function bindOutsideClick() {
  if (outsideClickBound) {
    return;
  }
  outsideClickBound = true;
  document.addEventListener('pointerdown', (event) => {
    if (!isMenuOpen) {
      return;
    }
    const host = document.getElementById(HOST_ID);
    if (!host) {
      isMenuOpen = false;
      return;
    }
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    if (!path.includes(host) && !host.contains(event.target)) {
      isMenuOpen = false;
      setMenuOpenState(host.shadowRoot, false);
    }
  });
}

function bindWindowResize() {
  if (resizeBound) {
    return;
  }
  resizeBound = true;
  window.addEventListener('resize', () => {
    const host = document.getElementById(HOST_ID);
    if (!host) {
      return;
    }
    applyHostPosition(host);
    updateMenuPlacement(host.shadowRoot);
  });
}

function setMenuOpenState(shadow, open) {
  if (!shadow) {
    return;
  }
  updateMenuPlacement(shadow);
  const orb = shadow.querySelector('.vrc-orb');
  const menu = shadow.querySelector('.vrc-menu');
  if (orb) {
    orb.setAttribute('data-open', open ? 'true' : 'false');
    const icon = orb.querySelector('.vrc-orb-icon');
    if (icon) {
      icon.textContent = open ? '×' : '▶';
    }
    orb.title = open ? formatLabel('btnCollapse') : formatLabel('btnExpand');
    orb.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  if (menu) {
    menu.setAttribute('data-open', open ? 'true' : 'false');
  }
}

function renderFloatingWidget(_mediaUrl, info) {
  removeFloatingWidget();
  bindOutsideClick();
  bindWindowResize();

  const host = document.createElement('div');
  host.id = HOST_ID;
  applyHostPosition(host);
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = createFloatingStyles();
  shadow.appendChild(style);

  const anchor = document.createElement('div');
  anchor.className = 'vrc-anchor';

  const orb = document.createElement('button');
  orb.type = 'button';
  orb.className = 'vrc-orb';
  orb.setAttribute('data-open', isMenuOpen ? 'true' : 'false');
  orb.setAttribute('aria-expanded', isMenuOpen ? 'true' : 'false');
  orb.setAttribute('aria-label', formatLabel('btnExpand'));
  orb.title = isMenuOpen ? formatLabel('btnCollapse') : formatLabel('btnExpand');

  const orbIcon = document.createElement('span');
  orbIcon.className = 'vrc-orb-icon';
  orbIcon.textContent = isMenuOpen ? '×' : '▶';
  orb.appendChild(orbIcon);

  const menu = document.createElement('div');
  menu.className = 'vrc-menu';
  menu.setAttribute('data-open', isMenuOpen ? 'true' : 'false');

  // Header badges + close button
  const head = document.createElement('div');
  head.className = 'vrc-menu-head';

  const badges = document.createElement('div');
  badges.className = 'vrc-badges';
  const platformBadge = document.createElement('span');
  platformBadge.className = 'vrc-badge';
  platformBadge.textContent = info.platformName || formatLabel('extName');
  const kindBadge = document.createElement('span');
  kindBadge.className = 'vrc-badge vrc-badge-subtle';
  kindBadge.textContent = getKindLabel(info.kind);
  badges.appendChild(platformBadge);
  badges.appendChild(kindBadge);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'vrc-close';
  closeBtn.title = formatLabel('btnCollapse');
  closeBtn.setAttribute('aria-label', formatLabel('btnCollapse'));
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', () => {
    isMenuOpen = false;
    setMenuOpenState(shadow, false);
  });

  head.appendChild(badges);
  head.appendChild(closeBtn);
  menu.appendChild(head);

  // Preview element ref updated by controls below
  const preview = document.createElement('textarea');
  preview.className = 'vrc-preview';
  preview.rows = 3;
  preview.readOnly = true;

  const refreshPreview = () => {
    const effectiveUrl = resolveDocumentMediaUrl(document, window);
    preview.value = buildPlaybackUrl(effectiveUrl, getEffectiveSettings(info));
  };

  // API version segmented toggle (v4 / v1)
  const apiField = document.createElement('div');
  apiField.className = 'vrc-field';
  const apiLabel = document.createElement('div');
  apiLabel.className = 'vrc-label';
  apiLabel.textContent = formatLabel('labelApiVersion');
  const apiSeg = document.createElement('div');
  apiSeg.className = 'vrc-seg';

  const v4Btn = document.createElement('button');
  v4Btn.type = 'button';
  v4Btn.className = 'vrc-seg-btn';
  v4Btn.textContent = formatLabel('labelApiV4');
  const v1Btn = document.createElement('button');
  v1Btn.type = 'button';
  v1Btn.className = 'vrc-seg-btn';
  v1Btn.textContent = formatLabel('labelApiV1');

  const syncApiSeg = () => {
    v4Btn.setAttribute('data-active', localApiVersion === 'v4' ? 'true' : 'false');
    v1Btn.setAttribute('data-active', localApiVersion === 'v1' ? 'true' : 'false');
  };
  v4Btn.addEventListener('click', () => {
    localApiVersion = 'v4';
    syncApiSeg();
    refreshPreview();
  });
  v1Btn.addEventListener('click', () => {
    localApiVersion = 'v1';
    syncApiSeg();
    refreshPreview();
  });
  syncApiSeg();
  apiSeg.appendChild(v4Btn);
  apiSeg.appendChild(v1Btn);
  apiField.appendChild(apiLabel);
  apiField.appendChild(apiSeg);
  menu.appendChild(apiField);

  // Music-only controls (Original / Accompaniment + Vocal Level slider)
  if (info.kind === 'music') {
    const trackField = document.createElement('div');
    trackField.className = 'vrc-field';
    const trackLabel = document.createElement('div');
    trackLabel.className = 'vrc-label';
    trackLabel.textContent = formatLabel('labelTrack');
    const trackSeg = document.createElement('div');
    trackSeg.className = 'vrc-seg';

    const origBtn = document.createElement('button');
    origBtn.type = 'button';
    origBtn.className = 'vrc-seg-btn';
    origBtn.textContent = formatLabel('trackOriginal');
    const accBtn = document.createElement('button');
    accBtn.type = 'button';
    accBtn.className = 'vrc-seg-btn';
    accBtn.textContent = formatLabel('trackAccompaniment');

    const vocalField = document.createElement('div');
    vocalField.className = 'vrc-field';
    const vocalLabel = document.createElement('div');
    vocalLabel.className = 'vrc-label';
    const vocalTitle = document.createElement('span');
    vocalTitle.textContent = formatLabel('labelVocal');
    const vocalValue = document.createElement('strong');
    vocalValue.textContent = String(localVocal);
    vocalLabel.appendChild(vocalTitle);
    vocalLabel.appendChild(vocalValue);

    const vocalSlider = document.createElement('input');
    vocalSlider.type = 'range';
    vocalSlider.className = 'vrc-slider';
    vocalSlider.min = '0';
    vocalSlider.max = '100';
    vocalSlider.step = '1';
    vocalSlider.value = String(localVocal);
    vocalSlider.addEventListener('input', () => {
      localVocal = Number(vocalSlider.value);
      vocalValue.textContent = String(localVocal);
      refreshPreview();
    });
    vocalField.appendChild(vocalLabel);
    vocalField.appendChild(vocalSlider);

    const syncTrackSeg = () => {
      const isAcc = localTrack === 'accompaniment';
      origBtn.setAttribute('data-active', isAcc ? 'false' : 'true');
      accBtn.setAttribute('data-active', isAcc ? 'true' : 'false');
      vocalField.hidden = !isAcc;
    };
    origBtn.addEventListener('click', () => {
      localTrack = 'original';
      syncTrackSeg();
      refreshPreview();
    });
    accBtn.addEventListener('click', () => {
      localTrack = 'accompaniment';
      syncTrackSeg();
      refreshPreview();
    });
    syncTrackSeg();
    trackSeg.appendChild(origBtn);
    trackSeg.appendChild(accBtn);
    trackField.appendChild(trackLabel);
    trackField.appendChild(trackSeg);
    menu.appendChild(trackField);
    menu.appendChild(vocalField);
  }

  // URL preview
  const previewField = document.createElement('div');
  previewField.className = 'vrc-field';
  const previewLabel = document.createElement('div');
  previewLabel.className = 'vrc-label';
  previewLabel.textContent = formatLabel('labelPreview');
  refreshPreview();
  previewField.appendChild(previewLabel);
  previewField.appendChild(preview);
  menu.appendChild(previewField);

  // Actions
  const actions = document.createElement('div');
  actions.className = 'vrc-actions';
  const notify = (msg, tone) => showToast(shadow, document, msg, tone);
  actions.appendChild(createCopyButton(document, info, notify, 'menu'));
  const pushBtn = createPushButton(document, info, notify, 'menu');
  if (pushBtn) {
    actions.appendChild(pushBtn);
  }
  menu.appendChild(actions);

  // Compact inline settings block for Userscript (no standalone Options page)
  if (IS_USERSCRIPT) {
    const details = document.createElement('details');
    details.className = 'vrc-gm-details';
    const summary = document.createElement('summary');
    summary.textContent = formatLabel('btnOpenOptions');
    details.appendChild(summary);

    const body = document.createElement('div');
    body.className = 'vrc-gm-body';

    const worldInput = document.createElement('input');
    worldInput.type = 'text';
    worldInput.className = 'vrc-gm-input';
    worldInput.maxLength = 64;
    worldInput.value = currentSettings.world || '';
    worldInput.placeholder = formatLabel('placeholderWorld');

    const worldLabel = document.createElement('label');
    worldLabel.className = 'vrc-field';
    const worldSpan = document.createElement('span');
    worldSpan.className = 'vrc-label';
    worldSpan.textContent = formatLabel('labelWorld');
    worldLabel.appendChild(worldSpan);
    worldLabel.appendChild(worldInput);
    body.appendChild(worldLabel);

    const pushRow = document.createElement('label');
    pushRow.className = 'vrc-gm-check';
    const pushCheck = document.createElement('input');
    pushCheck.type = 'checkbox';
    pushCheck.checked = Boolean(currentSettings.enableWorldPush);
    const pushText = document.createElement('span');
    pushText.textContent = formatLabel('labelEnableWorldPush');
    pushRow.appendChild(pushCheck);
    pushRow.appendChild(pushText);
    body.appendChild(pushRow);

    const inlineRow = document.createElement('label');
    inlineRow.className = 'vrc-gm-check';
    const inlineCheck = document.createElement('input');
    inlineCheck.type = 'checkbox';
    inlineCheck.checked = currentSettings.enableInlineButton !== false;
    const inlineText = document.createElement('span');
    inlineText.textContent = formatLabel('labelEnableInline');
    inlineRow.appendChild(inlineCheck);
    inlineRow.appendChild(inlineText);
    body.appendChild(inlineRow);

    const langSelect = document.createElement('select');
    langSelect.className = 'vrc-gm-select';
    for (const [val, key] of [
      ['auto', 'langAuto'],
      ['zh_CN', 'langZhCN'],
      ['ja', 'langJa'],
      ['en', 'langEn']
    ]) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = formatLabel(key);
      if ((currentSettings.uiLang || 'auto') === val) {
        opt.selected = true;
      }
      langSelect.appendChild(opt);
    }
    body.appendChild(langSelect);

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'vrc-btn vrc-primary';
    saveBtn.textContent = formatLabel('btnSave');
    saveBtn.addEventListener('click', async () => {
      const nextWorld = worldInput.value.trim();
      if (nextWorld && !isValidWorldId(nextWorld)) {
        notify(formatLabel('worldInvalid'), 'error');
        return;
      }
      const area = ext.storage.sync || ext.storage.local;
      await area.set({
        world: nextWorld,
        enableWorldPush: pushCheck.checked,
        enableInlineButton: inlineCheck.checked,
        uiLang: langSelect.value,
        apiVersion: localApiVersion,
        musicTrack: localTrack,
        vocalLevel: localVocal
      });
      notify(formatLabel('msgSaved'));
    });
    body.appendChild(saveBtn);

    details.appendChild(body);
    menu.appendChild(details);
  }

  // Free drag + click-to-toggle on orb
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let originX = 0;
  let originY = 0;
  let didDrag = false;

  const endDrag = async (event, cancelled = false) => {
    if (pointerId === null || event.pointerId !== pointerId) {
      return;
    }
    try {
      orb.releasePointerCapture(pointerId);
    } catch {
      // Ignore if already released.
    }
    pointerId = null;
    orb.removeAttribute('data-dragging');

    if (cancelled) {
      return;
    }
    if (didDrag) {
      updateMenuPlacement(shadow);
      await saveFloatingPos(floatingPos);
    } else {
      isMenuOpen = !isMenuOpen;
      if (isMenuOpen) {
        refreshPreview();
      }
      setMenuOpenState(shadow, isMenuOpen);
    }
  };

  orb.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 && event.pointerType === 'mouse') {
      return;
    }
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    const pos = clampFloatingPos(floatingPos);
    originX = pos.x;
    originY = pos.y;
    didDrag = false;
    try {
      orb.setPointerCapture(pointerId);
    } catch {
      // Ignore capture errors.
    }
  });

  orb.addEventListener('pointermove', (event) => {
    if (pointerId === null || event.pointerId !== pointerId) {
      return;
    }
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (!didDrag && Math.hypot(dx, dy) >= 4) {
      didDrag = true;
      orb.setAttribute('data-dragging', 'true');
    }
    if (didDrag) {
      floatingPos = clampFloatingPos({ x: originX + dx, y: originY + dy });
      applyHostPosition(host);
      updateMenuPlacement(shadow);
    }
  });

  orb.addEventListener('pointerup', (event) => {
    endDrag(event, false);
  });
  orb.addEventListener('pointercancel', (event) => {
    endDrag(event, true);
  });

  orb.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      isMenuOpen = !isMenuOpen;
      if (isMenuOpen) {
        refreshPreview();
      }
      setMenuOpenState(shadow, isMenuOpen);
    }
  });

  anchor.appendChild(orb);
  anchor.appendChild(menu);
  shadow.appendChild(anchor);
  updateMenuPlacement(shadow);
  document.body.appendChild(host);
}

function renderInlineWidget(info) {
  removeInlineWidget();
  const target = findInlineMountTarget(info.siteId, document);
  if (!target) {
    return;
  }

  const { container, targetDoc, position } = target;
  const host = targetDoc.createElement('span');
  host.id = INLINE_HOST_ID;
  host.setAttribute('data-site', info.siteId);
  if (info.siteId === 'bilibili-live' && container.classList.contains('header-center')) {
    host.setAttribute('data-variant', 'bili-live-header');
  }
  if (info.siteId === 'qqmusic') {
    const isPlayerToolbar = container.classList.contains('mod_songlist_toolbar');
    host.setAttribute('data-variant', isPlayerToolbar ? 'qq-player' : 'qq-detail');
  }
  const shadow = host.attachShadow({ mode: 'open' });

  const style = targetDoc.createElement('style');
  style.textContent = createInlineStyles();
  shadow.appendChild(style);

  const group = targetDoc.createElement('span');
  group.className = 'vrc-inline-group';

  const notify = (msg, tone) => showToast(shadow, targetDoc, msg, tone);
  group.appendChild(createCopyButton(targetDoc, info, notify, 'inline'));
  const pushBtn = createPushButton(targetDoc, info, notify, 'inline');
  if (pushBtn) {
    group.appendChild(pushBtn);
  }

  shadow.appendChild(group);
  if (position === 'prepend' && container.firstChild) {
    container.insertBefore(host, container.firstChild);
  } else {
    container.appendChild(host);
  }
}

function evaluateAndRender() {
  if (!document.body) {
    return;
  }
  const effectiveUrl = resolveDocumentMediaUrl(document, window);
  const info = detectMediaKind(effectiveUrl);

  if (!isDetailPageUrl(info, { allowYoutube: IS_USERSCRIPT }) || currentSettings.disabledSites.includes(info.siteId)) {
    removeAllWidgets();
    return;
  }

  if (currentSettings.enableFloatingButton) {
    renderFloatingWidget(effectiveUrl, info);
  } else {
    removeFloatingWidget();
  }

  if (currentSettings.enableInlineButton) {
    renderInlineWidget(info);
  } else {
    removeInlineWidget();
  }
}

function hookNavigationChanges() {
  const check = () => {
    const current = resolveDocumentMediaUrl(document, window);
    if (current !== lastHref) {
      lastHref = current;
      evaluateAndRender();
      return;
    }

    if (!currentSettings.enableInlineButton) {
      return;
    }
    const info = detectMediaKind(current);
    if (!isDetailPageUrl(info, { allowYoutube: IS_USERSCRIPT }) || currentSettings.disabledSites.includes(info.siteId)) {
      return;
    }
    if (!findExistingInlineHost()) {
      renderInlineWidget(info);
    }
  };

  window.addEventListener('popstate', check);
  window.addEventListener('hashchange', check);
  setInterval(check, 1200);
}

if (ext.storage && ext.storage.onChanged) {
  ext.storage.onChanged.addListener(async (changes) => {
    if (changes && Object.keys(changes).length === 1 && Object.prototype.hasOwnProperty.call(changes, FLOATING_POS_KEY)) {
      return;
    }
    await refreshSettingsAndLabels();
    evaluateAndRender();
  });
}

(async () => {
  await Promise.all([refreshSettingsAndLabels(), loadFloatingPos()]);
  lastHref = resolveDocumentMediaUrl(document, window);
  evaluateAndRender();
  hookNavigationChanges();
})();
