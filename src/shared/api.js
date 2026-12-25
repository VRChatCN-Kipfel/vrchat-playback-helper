import { buildSlotPushUrl, detectMediaKind, isValidWorldId } from './url-builder.js';

const ERROR_CODE_MAP = {
  WORLD_REQUIRED: 'errWorldRequired',
  PUBLIC_POOL_DISABLED: 'errPublicPoolDisabled',
  WORLD_DISABLED: 'errWorldDisabled',
  WORLD_OR_SLOT_NOT_FOUND: 'errWorldNotFound',
  SLOT_POOL_FULL: 'errSlotPoolFull'
};

/**
 * Push a supported playlist or Bilibili multi-part video URL to the user's custom world slot via GET /p.
 * Must only be invoked after explicit user interaction AND after optional host permission is granted.
 */
export async function pushToWorldSlot(rawUrl, world, scope = '') {
  const trimmedWorld = typeof world === 'string' ? world.trim() : '';
  if (!trimmedWorld) {
    return { ok: false, errorKey: 'errWorldRequired', detail: '' };
  }
  if (trimmedWorld.toLowerCase() === 'public') {
    return { ok: false, errorKey: 'errPublicPoolDisabled', detail: '' };
  }
  if (!isValidWorldId(trimmedWorld)) {
    return { ok: false, errorKey: 'worldInvalid', detail: '' };
  }

  const info = detectMediaKind(rawUrl);
  if (!info.canPushToSlot) {
    return { ok: false, errorKey: 'errPushUnsupported', detail: '' };
  }

  const requestUrl = buildSlotPushUrl(rawUrl, trimmedWorld, scope);
  if (!requestUrl) {
    return { ok: false, errorKey: 'errWorldRequired', detail: '' };
  }

  let response;
  try {
    response = await fetch(requestUrl, { method: 'GET' });
  } catch (err) {
    return {
      ok: false,
      errorKey: 'errNetwork',
      detail: err instanceof Error ? err.message : String(err)
    };
  }

  if (response.status === 444) {
    return { ok: false, errorKey: 'errWorldNotFound', detail: 'HTTP 444' };
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok || (payload && payload.error)) {
    const code = payload && typeof payload.code === 'string' ? payload.code : '';
    const mappedKey = ERROR_CODE_MAP[code];
    if (mappedKey) {
      return { ok: false, errorKey: mappedKey, detail: code };
    }
    const detail = (payload && payload.message) || `HTTP ${response.status}`;
    return { ok: false, errorKey: 'errGeneric', detail };
  }

  return {
    ok: true,
    pool: payload && payload.pool ? payload.pool : '',
    total: payload && typeof payload.total === 'number' ? payload.total : 0,
    name: payload && payload.name ? payload.name : ''
  };
}
