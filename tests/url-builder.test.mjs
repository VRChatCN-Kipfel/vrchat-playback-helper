import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isDetailPageUrl } from '../src/shared/site-rules.js';
import {
  DEFAULT_SETTINGS,
  buildPlaybackUrl,
  buildSlotPushUrl,
  cleanMediaUrl,
  detectMediaKind,
  isValidWorldId
} from '../src/shared/url-builder.js';

test('defaults to v4 unified endpoint with url parameter last and encoded', () => {
  const raw = 'https://www.bilibili.com/video/BV1aAhm6vEA6?p=2&spm_id_from=333.1007';
  const result = buildPlaybackUrl(raw);
  assert.equal(
    result,
    'https://api.kipfel.link/v4/vrc?url=https%3A%2F%2Fwww.bilibili.com%2Fvideo%2FBV1aAhm6vEA6%3Fp%3D2'
  );
});

test('includes valid custom world before url on v4, ignores public pool', () => {
  const withWorld = buildPlaybackUrl('https://www.bilibili.com/video/BV1aAhm6vEA6', {
    apiVersion: 'v4',
    world: 'my_world_01'
  });
  assert.equal(
    withWorld,
    'https://api.kipfel.link/v4/vrc?world=my_world_01&url=https%3A%2F%2Fwww.bilibili.com%2Fvideo%2FBV1aAhm6vEA6'
  );

  const withPublic = buildPlaybackUrl('https://www.bilibili.com/video/BV1aAhm6vEA6', {
    apiVersion: 'v4',
    world: 'public'
  });
  assert.equal(
    withPublic,
    'https://api.kipfel.link/v4/vrc?url=https%3A%2F%2Fwww.bilibili.com%2Fvideo%2FBV1aAhm6vEA6'
  );
});

test('formats music cdn, accompaniment track, and non-default vocal level before url', () => {
  const url = buildPlaybackUrl('https://music.163.com/#/song?id=1330348068', {
    apiVersion: 'v4',
    musicCdn: 'aly',
    musicTrack: 'accompaniment',
    vocalLevel: 0
  });
  assert.equal(
    url,
    'https://api.kipfel.link/v4/vrc?cdn=aly&track=accompaniment&vocal=0&url=https%3A%2F%2Fmusic.163.com%2Fsong%3Fid%3D1330348068'
  );

  const defaultVocal = buildPlaybackUrl('https://music.163.com/#/song?id=1330348068', {
    apiVersion: 'v4',
    musicTrack: 'accompaniment',
    vocalLevel: 18
  });
  assert.equal(
    defaultVocal,
    'https://api.kipfel.link/v4/vrc?track=accompaniment&url=https%3A%2F%2Fmusic.163.com%2Fsong%3Fid%3D1330348068'
  );
});

test('supports v1 routing for video, music, and playlist', () => {
  assert.equal(
    buildPlaybackUrl('https://www.bilibili.com/video/BV17PTT6FEJJ', { apiVersion: 'v1' }),
    'https://api.kipfel.link/v1/vrc?url=https%3A%2F%2Fwww.bilibili.com%2Fvideo%2FBV17PTT6FEJJ'
  );
  assert.equal(
    buildPlaybackUrl('https://music.163.com/song?id=347230', { apiVersion: 'v1' }),
    'https://api.kipfel.link/v1/music?url=https%3A%2F%2Fmusic.163.com%2Fsong%3Fid%3D347230'
  );
  assert.equal(
    buildPlaybackUrl('https://music.163.com/#/playlist?id=3778678', { apiVersion: 'v1' }),
    'https://api.kipfel.link/v1/playlist?url=https%3A%2F%2Fmusic.163.com%2Fplaylist%3Fid%3D3778678'
  );
});

test('normalizes NetEase hash URLs and strips Bilibili tracking params', () => {
  assert.equal(
    cleanMediaUrl('https://music.163.com/#/song?id=347230&userid=123'),
    'https://music.163.com/song?id=347230'
  );
  assert.equal(
    cleanMediaUrl('https://music.163.com/#/playlist?id=3778678'),
    'https://music.163.com/playlist?id=3778678'
  );
  assert.equal(
    cleanMediaUrl('https://www.bilibili.com/video/BV1aAhm6vEA6/?p=1&vd_source=abc&spm_id_from=333'),
    'https://www.bilibili.com/video/BV1aAhm6vEA6'
  );
  assert.equal(
    cleanMediaUrl('https://www.bilibili.com/video/BV1aAhm6vEA6/?p=3&vd_source=abc'),
    'https://www.bilibili.com/video/BV1aAhm6vEA6?p=3'
  );
});

test('detects unsupported platforms and YouTube flag accurately', () => {
  assert.equal(detectMediaKind('https://www.bilibili.com/bangumi/play/ep123').supported, false);
  assert.equal(detectMediaKind('https://v.qq.com/x/cover/abc.html').supported, false);
  assert.equal(detectMediaKind('https://www.iqiyi.com/v_123.html').supported, false);

  const yt = detectMediaKind('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(yt.supported, true);
  assert.equal(yt.isYoutube, true);
  assert.equal(yt.kind, 'video');
});

test('validates custom world IDs strictly', () => {
  assert.equal(isValidWorldId('demo'), true);
  assert.equal(isValidWorldId('VRC_Club_2026'), true);
  assert.equal(isValidWorldId('public'), false);
  assert.equal(isValidWorldId('PUBLIC'), false);
  assert.equal(isValidWorldId(''), false);
  assert.equal(isValidWorldId('bad-id'), false);
  assert.equal(isValidWorldId('a'.repeat(65)), false);
});

test('builds /p world slot push URL with optional scope', () => {
  assert.equal(
    buildSlotPushUrl('https://www.bilibili.com/video/BV1aAhm6vEA6?p=2', 'my_world', 'parts'),
    'https://api.kipfel.link/p?world=my_world&scope=parts&u=https%3A%2F%2Fwww.bilibili.com%2Fvideo%2FBV1aAhm6vEA6%3Fp%3D2'
  );
  assert.equal(buildSlotPushUrl('https://music.163.com/#/playlist?id=3778678', 'public'), '');
});

test('enables both floating and inline display modes by default and detects QQ Music ryqq_v2', () => {
  assert.equal(DEFAULT_SETTINGS.enableFloatingButton, true);
  assert.equal(DEFAULT_SETTINGS.enableInlineButton, true);
  const qqV2 = detectMediaKind('https://y.qq.com/n/ryqq_v2/songDetail/0039MnYb0qxYhV');
  assert.equal(qqV2.siteId, 'qqmusic');
  assert.equal(qqV2.kind, 'music');
  assert.equal(qqV2.supported, true);
});

test('detects and normalizes Douyin modal_id and vid URLs', () => {
  const raw = 'https://www.douyin.com/jingxuan?modal_id=7713144276187696393';
  const info = detectMediaKind(raw);
  assert.equal(info.siteId, 'douyin');
  assert.equal(info.kind, 'video');
  assert.equal(info.supported, true);
  assert.equal(cleanMediaUrl(raw), 'https://www.douyin.com/video/7713144276187696393');
  assert.equal(
    buildPlaybackUrl(raw),
    'https://api.kipfel.link/v4/vrc?url=https%3A%2F%2Fwww.douyin.com%2Fvideo%2F7713144276187696393'
  );
  assert.equal(
    cleanMediaUrl('https://www.douyin.com/discover?vid=7713144276187696393'),
    'https://www.douyin.com/video/7713144276187696393'
  );
});

test('excludes YouTube in extension mode but allows it for userscript mode', () => {
  const yt = detectMediaKind('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(isDetailPageUrl(yt), false);
  assert.equal(isDetailPageUrl(yt, { allowYoutube: true }), true);
});
