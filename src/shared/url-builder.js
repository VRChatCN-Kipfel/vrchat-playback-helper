export const API_ORIGIN = 'https://api.kipfel.link';
export const API_PERMISSION_PATTERN = 'https://api.kipfel.link/*';

export const DEFAULT_SETTINGS = {
  apiVersion: 'v4',
  world: '',
  musicTrack: 'original',
  vocalLevel: 18,
  musicCdn: '',
  enableWorldPush: false,
  enableFloatingButton: true,
  enableInlineButton: true,
  uiLang: 'auto',
  disabledSites: []
};

const WORLD_ID_PATTERN = /^[A-Za-z0-9_]{1,64}$/;
const TRACKING_PARAMS = [
  'spm_id_from',
  'vd_source',
  'from_spmid',
  'share_source',
  'share_medium',
  'share_plat',
  'share_session_id',
  'share_tag',
  'share_from',
  'unique_k',
  'buvid',
  'seid',
  'mid',
  'timestamp',
  'up_id',
  'bbid',
  'ts',
  'source',
  'is_story_h5',
  'plat_id',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'uct',
  'app_version',
  'userid'
];

const UNSUPPORTED_HOSTS = [
  { host: 'v.qq.com', label: '腾讯视频' },
  { host: 'iqiyi.com', label: '爱奇艺' },
  { host: 'youku.com', label: '优酷' },
  { host: 'mgtv.com', label: '芒果TV' },
  { host: 'ixigua.com', label: '西瓜视频' },
  { host: 'tv.sohu.com', label: '搜狐视频' }
];

/**
 * Check whether a custom world ID meets api.kipfel.link requirements.
 * Public pool ("public") is disabled by upstream.
 */
export function isValidWorldId(world) {
  if (typeof world !== 'string') {
    return false;
  }
  const trimmed = world.trim();
  if (!trimmed) {
    return false;
  }
  if (trimmed.toLowerCase() === 'public') {
    return false;
  }
  return WORLD_ID_PATTERN.test(trimmed);
}

/**
 * Normalize NetEase Music hash URLs (e.g. /#/song?id=123) into canonical HTTP URLs.
 */
function normalizeNeteaseUrl(urlObj) {
  const hash = urlObj.hash || '';
  if (hash.startsWith('#/')) {
    const inner = hash.slice(1);
    const qIdx = inner.indexOf('?');
    const innerPath = qIdx === -1 ? inner : inner.slice(0, qIdx);
    const innerQuery = qIdx === -1 ? '' : inner.slice(qIdx + 1);
    if (innerPath === '/song' || innerPath === '/m/song') {
      const params = new URLSearchParams(innerQuery);
      const id = params.get('id');
      if (id) {
        return `https://music.163.com/song?id=${encodeURIComponent(id)}`;
      }
    }
    if (innerPath === '/playlist' || innerPath === '/m/playlist') {
      const params = new URLSearchParams(innerQuery);
      const id = params.get('id');
      if (id) {
        return `https://music.163.com/playlist?id=${encodeURIComponent(id)}`;
      }
    }
  }

  const pathname = urlObj.pathname;
  if (pathname === '/song' || pathname === '/m/song') {
    const id = urlObj.searchParams.get('id');
    if (id) {
      return `https://music.163.com/song?id=${encodeURIComponent(id)}`;
    }
  }
  if (pathname === '/playlist' || pathname === '/m/playlist') {
    const id = urlObj.searchParams.get('id');
    if (id) {
      return `https://music.163.com/playlist?id=${encodeURIComponent(id)}`;
    }
  }
  return urlObj.toString();
}

/**
 * Strip tracking parameters while keeping functional parameters like Bilibili's `p`.
 */
export function cleanMediaUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return '';
  }
  let urlObj;
  try {
    urlObj = new URL(rawUrl.trim());
  } catch {
    return rawUrl.trim();
  }

  const host = urlObj.hostname.toLowerCase();

  if (host === 'music.163.com') {
    return normalizeNeteaseUrl(urlObj);
  }

  if (host === 'www.bilibili.com' || host === 'm.bilibili.com' || host === 'bilibili.com') {
    const bvidMatch = urlObj.pathname.match(/\/video\/(BV[0-9A-Za-z]+)/i);
    if (bvidMatch) {
      const clean = new URL(`https://www.bilibili.com/video/${bvidMatch[1]}`);
      const p = urlObj.searchParams.get('p');
      if (p && /^\d+$/.test(p) && p !== '1') {
        clean.searchParams.set('p', p);
      }
      return clean.toString();
    }
  }

  if (host === 'www.douyin.com' || host === 'douyin.com') {
    if (!urlObj.pathname.startsWith('/video/') && !urlObj.pathname.startsWith('/note/')) {
      const modalId = urlObj.searchParams.get('modal_id') || urlObj.searchParams.get('vid') || '';
      if (/^\d+$/.test(modalId)) {
        return `https://www.douyin.com/video/${modalId}`;
      }
    }
  }

  if (host === 'www.youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
    const v = urlObj.searchParams.get('v');
    if (v && urlObj.pathname === '/watch') {
      const clean = new URL(`https://${host}/watch`);
      clean.searchParams.set('v', v);
      const t = urlObj.searchParams.get('t');
      if (t) {
        clean.searchParams.set('t', t);
      }
      return clean.toString();
    }
  }

  if (host === 'youtu.be') {
    const clean = new URL(urlObj.origin + urlObj.pathname);
    const t = urlObj.searchParams.get('t');
    if (t) {
      clean.searchParams.set('t', t);
    }
    return clean.toString();
  }

  for (const key of TRACKING_PARAMS) {
    urlObj.searchParams.delete(key);
  }

  // RFC 3986: fragment after `#` is never sent to server; strip non-NetEase fragments.
  urlObj.hash = '';
  return urlObj.toString();
}

/**
 * Identify platform, media kind, support status, and slot-push eligibility.
 */
export function detectMediaKind(rawUrl) {
  const result = {
    siteId: 'unknown',
    platformName: '',
    kind: 'unknown',
    supported: true,
    unsupportedLabel: '',
    canPushToSlot: false,
    isYoutube: false
  };

  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return result;
  }

  let urlObj;
  try {
    urlObj = new URL(rawUrl.trim());
  } catch {
    return result;
  }

  const host = urlObj.hostname.toLowerCase();
  const path = urlObj.pathname;
  const hash = urlObj.hash || '';

  // Unsupported platforms documented by api.kipfel.link
  for (const item of UNSUPPORTED_HOSTS) {
    if (host === item.host || host.endsWith('.' + item.host)) {
      return {
        ...result,
        siteId: 'unsupported',
        platformName: item.label,
        supported: false,
        unsupportedLabel: item.label
      };
    }
  }

  if (host === 'www.bilibili.com' || host === 'bilibili.com' || host === 'm.bilibili.com') {
    if (path.startsWith('/bangumi/')) {
      return {
        ...result,
        siteId: 'bilibili',
        platformName: '哔哩哔哩番剧',
        kind: 'video',
        supported: false,
        unsupportedLabel: '哔哩哔哩番剧'
      };
    }
    if (path.startsWith('/video/')) {
      return {
        ...result,
        siteId: 'bilibili',
        platformName: '哔哩哔哩',
        kind: 'video',
        canPushToSlot: true
      };
    }
  }

  if (host === 'b23.tv') {
    return { ...result, siteId: 'bilibili', platformName: '哔哩哔哩', kind: 'video' };
  }

  if (host === 'live.bilibili.com') {
    return { ...result, siteId: 'bilibili-live', platformName: '哔哩哔哩直播', kind: 'live' };
  }

  if (host === 'www.douyin.com' || host === 'douyin.com' || host === 'v.douyin.com') {
    const modalId = urlObj.searchParams.get('modal_id') || urlObj.searchParams.get('vid') || '';
    if (
      path.startsWith('/video/') ||
      path.startsWith('/note/') ||
      host === 'v.douyin.com' ||
      /^\d+$/.test(modalId)
    ) {
      return { ...result, siteId: 'douyin', platformName: '抖音', kind: 'video' };
    }
  }

  if (host === 'live.douyin.com') {
    return { ...result, siteId: 'douyin-live', platformName: '抖音直播', kind: 'live' };
  }

  if (host === 'www.kuaishou.com' && path.startsWith('/short-video/')) {
    return { ...result, siteId: 'kuaishou', platformName: '快手', kind: 'video' };
  }

  if (host === 'www.acfun.cn' && path.startsWith('/v/')) {
    return { ...result, siteId: 'acfun', platformName: 'AcFun', kind: 'video' };
  }

  if (host === 'music.163.com') {
    const isPlaylist = path.includes('/playlist') || hash.startsWith('#/playlist') || hash.startsWith('#/m/playlist');
    if (isPlaylist) {
      return {
        ...result,
        siteId: 'netease',
        platformName: '网易云音乐',
        kind: 'playlist',
        canPushToSlot: true
      };
    }
    const isSong = path.includes('/song') || hash.startsWith('#/song') || hash.startsWith('#/m/song');
    if (isSong) {
      return { ...result, siteId: 'netease', platformName: '网易云音乐', kind: 'music' };
    }
    return { ...result, siteId: 'netease', platformName: '网易云音乐', kind: 'unknown' };
  }

  if (host === 'y.qq.com') {
    if (path.includes('/playlist/')) {
      return { ...result, siteId: 'qqmusic', platformName: 'QQ 音乐', kind: 'playlist' };
    }
    if (path.includes('/songDetail/')) {
      return { ...result, siteId: 'qqmusic', platformName: 'QQ 音乐', kind: 'music' };
    }
  }

  if (host === 'c6.y.qq.com') {
    return { ...result, siteId: 'qqmusic', platformName: 'QQ 音乐', kind: 'music' };
  }

  if (host === 'www.kugou.com' && (path.startsWith('/mixsong/') || path.startsWith('/song/'))) {
    return { ...result, siteId: 'kugou', platformName: '酷狗音乐', kind: 'music' };
  }

  if (host === 'www.kuwo.cn' && path.startsWith('/play_detail/')) {
    return { ...result, siteId: 'kuwo', platformName: '酷我音乐', kind: 'music' };
  }

  if (host === 'music.douyin.com') {
    return { ...result, siteId: 'qishui', platformName: '汽水音乐', kind: 'music' };
  }

  if (host === 'www.youtube.com' || host === 'm.youtube.com' || host === 'youtu.be') {
    return {
      ...result,
      siteId: 'youtube',
      platformName: 'YouTube',
      kind: 'video',
      isYoutube: true
    };
  }

  if (host === 'music.youtube.com') {
    return {
      ...result,
      siteId: 'youtube-music',
      platformName: 'YouTube Music',
      kind: 'music',
      supported: false,
      unsupportedLabel: 'YouTube Music',
      isYoutube: true
    };
  }

  return result;
}

/**
 * Normalize vocal level to an integer between 0 and 100.
 */
function clampVocalLevel(value) {
  const num = Number.parseInt(String(value), 10);
  if (Number.isNaN(num)) {
    return 18;
  }
  return Math.max(0, Math.min(100, num));
}

/**
 * Build the final api.kipfel.link playback URL.
 * Always places optional parameters BEFORE `url=` and places percent-encoded `url=` LAST,
 * matching api.kipfel.link documentation rules.
 */
export function buildPlaybackUrl(rawUrl, rawSettings = {}) {
  const settings = { ...DEFAULT_SETTINGS, ...rawSettings };
  const cleaned = cleanMediaUrl(rawUrl);
  if (!cleaned) {
    return '';
  }

  const info = detectMediaKind(cleaned);
  const version = settings.apiVersion === 'v1' ? 'v1' : 'v4';
  const params = [];
  let endpoint = '/v4/vrc';

  if (version === 'v1') {
    if (info.kind === 'playlist') {
      endpoint = '/v1/playlist';
    } else if (info.kind === 'music') {
      endpoint = '/v1/music';
    } else {
      endpoint = '/v1/vrc';
    }
  } else {
    endpoint = '/v4/vrc';
  }

  const world = typeof settings.world === 'string' ? settings.world.trim() : '';
  if (version === 'v4' && isValidWorldId(world)) {
    params.push(`world=${encodeURIComponent(world)}`);
  }

  const isMusicLike = info.kind === 'music' || info.kind === 'unknown';
  if (isMusicLike && (endpoint === '/v4/vrc' || endpoint === '/v1/music')) {
    const cdn = typeof settings.musicCdn === 'string' ? settings.musicCdn.trim() : '';
    if (cdn) {
      params.push(`cdn=${encodeURIComponent(cdn)}`);
    }
    if (settings.musicTrack === 'accompaniment' || settings.musicTrack === 'acc') {
      params.push('track=accompaniment');
      const vocal = clampVocalLevel(settings.vocalLevel);
      if (vocal !== 18) {
        params.push(`vocal=${vocal}`);
      }
    }
  }

  // Always keep `url=` last and percent-encoded so inner `&` or `#` never truncate params.
  params.push(`url=${encodeURIComponent(cleaned)}`);
  return `${API_ORIGIN}${endpoint}?${params.join('&')}`;
}

/**
 * Build the /p world slot push URL.
 */
export function buildSlotPushUrl(rawUrl, world, scope = '') {
  const cleaned = cleanMediaUrl(rawUrl);
  const trimmedWorld = typeof world === 'string' ? world.trim() : '';
  if (!cleaned || !isValidWorldId(trimmedWorld)) {
    return '';
  }

  const params = [`world=${encodeURIComponent(trimmedWorld)}`];
  if (scope === 'parts' || scope === 'collection') {
    params.push(`scope=${encodeURIComponent(scope)}`);
  }
  params.push(`u=${encodeURIComponent(cleaned)}`);
  return `${API_ORIGIN}/p?${params.join('&')}`;
}
