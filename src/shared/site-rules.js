/**
 * Supported detail-page sites that can receive an injected floating button.
 * YouTube is intentionally excluded from content-script injection for store compliance.
 */
export const INJECTABLE_SITES = [
  { id: 'bilibili', label: '哔哩哔哩 (bilibili.com)' },
  { id: 'bilibili-live', label: '哔哩哔哩直播 (live.bilibili.com)' },
  { id: 'douyin', label: '抖音 (douyin.com)' },
  { id: 'douyin-live', label: '抖音直播 (live.douyin.com)' },
  { id: 'kuaishou', label: '快手 (kuaishou.com)' },
  { id: 'acfun', label: 'AcFun (acfun.cn)' },
  { id: 'netease', label: '网易云音乐 (music.163.com)' },
  { id: 'qqmusic', label: 'QQ 音乐 (y.qq.com)' },
  { id: 'kugou', label: '酷狗音乐 (kugou.com)' },
  { id: 'kuwo', label: '酷我音乐 (kuwo.cn)' },
  { id: 'qishui', label: '汽水音乐 (music.douyin.com)' }
];

/**
 * Resolve the effective media URL for the current document.
 * Handles NetEase Music desktop web where song/playlist views live inside `#g_iframe`.
 */
export function resolveDocumentMediaUrl(doc, win) {
  const currentHref = win.location.href;
  try {
    const urlObj = new URL(currentHref);
    const host = urlObj.hostname.toLowerCase();
    if (host === 'music.163.com') {
      const iframe = doc.getElementById('g_iframe');
      if (iframe && iframe.contentWindow && iframe.contentWindow.location) {
        const innerHref = iframe.contentWindow.location.href;
        if (innerHref && innerHref.startsWith('https://music.163.com/')) {
          if (innerHref.includes('/song?id=') || innerHref.includes('/playlist?id=')) {
            return innerHref;
          }
        }
      }
    }
    if (host === 'y.qq.com' && urlObj.pathname.includes('/player')) {
      const link = doc.querySelector(
        '.song_info__name a[href*="songDetail"], .player_music__info a[href*="songDetail"], .songlist__item--playing a[href*="songDetail"], a[href*="songDetail"]'
      );
      if (link) {
        const href = link.getAttribute('href');
        if (href) {
          return new URL(href, 'https://y.qq.com/').toString();
        }
      }
    }
  } catch {
    // Ignore cross-origin or transient iframe access errors.
  }
  return currentHref;
}

/**
 * Verified native inline button mount selectors from live site layout inspection.
 */
export const INLINE_MOUNT_RULES = {
  bilibili: {
    targetDoc: 'main',
    selectors: [
      '#arc_toolbar_report .video-toolbar-left-main',
      '#arc_toolbar_report .video-toolbar-left'
    ]
  },
  'bilibili-live': {
    targetDoc: 'main',
    position: 'prepend',
    selectors: [
      '#head-info-vm > .header-center',
      '#head-info-vm .up-ctnr .right-ctnr',
      '#head-info-vm .header-info-ctnr'
    ]
  },
  netease: {
    targetDoc: 'netease-iframe',
    selectors: ['#content-operation']
  },
  qqmusic: {
    targetDoc: 'main',
    selectors: [
      'div.data__actions[role="toolbar"]',
      '.data__actions',
      '.mod_songlist_toolbar'
    ]
  },
  acfun: {
    targetDoc: 'main',
    selectors: ['div.action-area .right-area', 'div.action-area']
  },
  kugou: {
    targetDoc: 'main',
    selectors: ['.singerContent .album .btnArea2', '#audioModule .mode-volume-list']
  },
  kuwo: {
    targetDoc: 'main',
    selectors: ['div.btns']
  }
};

/**
 * Find the native inline mount container for a given site.
 * Returns `{ container, targetDoc }` or `null` if unavailable.
 */
export function findInlineMountTarget(siteId, doc) {
  const rule = INLINE_MOUNT_RULES[siteId];
  if (!rule || !doc) {
    return null;
  }

  let targetDoc = doc;
  if (rule.targetDoc === 'netease-iframe') {
    try {
      const iframe = doc.getElementById('g_iframe');
      if (!iframe || !iframe.contentDocument) {
        return null;
      }
      targetDoc = iframe.contentDocument;
    } catch {
      return null;
    }
  }

  for (const selector of rule.selectors) {
    const container = targetDoc.querySelector(selector);
    if (container) {
      return { container, targetDoc, position: rule.position || 'append' };
    }
  }
  return null;
}

/**
 * Return true if the URL is a concrete detail page where the floating button should appear.
 * Chrome/Firefox extension keeps YouTube excluded; userscript opts in with `{ allowYoutube: true }`.
 */
export function isDetailPageUrl(info, options = {}) {
  if (!info || !info.supported) {
    return false;
  }
  if (info.isYoutube && !options.allowYoutube) {
    return false;
  }
  return (
    info.kind === 'video' ||
    info.kind === 'music' ||
    info.kind === 'playlist' ||
    info.kind === 'live'
  );
}
