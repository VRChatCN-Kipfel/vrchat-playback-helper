import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const args = new Set(process.argv.slice(2));

const targets = [];
if (args.has('--target=chrome')) {
  targets.push('chrome');
} else if (args.has('--target=firefox')) {
  targets.push('firefox');
} else if (args.has('--target=userscript')) {
  targets.push('userscript');
} else {
  targets.push('chrome', 'firefox', 'userscript');
}
const shouldPack = args.has('--pack');

function ensureCleanDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function stripModuleSyntax(code) {
  return code
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '')
    .replace(/^export\s+(?=(async\s+)?(function|const|let|var|class)\b)/gm, '');
}

/**
 * Assemble a readable, unminified IIFE content script so no web_accessible_resources
 * are required and Firefox AMO reviewers can inspect the output directly.
 */
function buildContentBundle() {
  const urlBuilder = stripModuleSyntax(
    fs.readFileSync(path.join(ROOT, 'src/shared/url-builder.js'), 'utf8')
  );
  const siteRules = stripModuleSyntax(
    fs.readFileSync(path.join(ROOT, 'src/shared/site-rules.js'), 'utf8')
  );
  const contentEntry = stripModuleSyntax(
    fs.readFileSync(path.join(ROOT, 'src/content/index.js'), 'utf8')
  );

  return [
    '(() => {',
    '  "use strict";',
    '',
    '  // --- src/shared/url-builder.js ---',
    urlBuilder.trim(),
    '',
    '  // --- src/shared/site-rules.js ---',
    siteRules.trim(),
    '',
    '  // --- src/content/index.js ---',
    contentEntry.trim(),
    '})();',
    ''
  ].join('\n');
}

function buildTarget(target) {
  const outDir = path.join(DIST, target);
  ensureCleanDir(outDir);

  const baseManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifests/base.json'), 'utf8'));
  const targetManifest = JSON.parse(
    fs.readFileSync(path.join(ROOT, `manifests/${target}.json`), 'utf8')
  );
  const merged = { ...baseManifest, ...targetManifest };

  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(merged, null, 2) + '\n', 'utf8');

  copyDir(path.join(ROOT, '_locales'), path.join(outDir, '_locales'));
  copyDir(path.join(ROOT, 'assets'), path.join(outDir, 'assets'));
  copyDir(path.join(ROOT, 'src/shared'), path.join(outDir, 'shared'));
  copyDir(path.join(ROOT, 'src/background'), path.join(outDir, 'background'));
  copyDir(path.join(ROOT, 'src/popup'), path.join(outDir, 'popup'));
  copyDir(path.join(ROOT, 'src/options'), path.join(outDir, 'options'));

  if (target === 'chrome') {
    copyDir(path.join(ROOT, 'src/offscreen'), path.join(outDir, 'offscreen'));
  }

  fs.mkdirSync(path.join(outDir, 'content'), { recursive: true });
  fs.writeFileSync(path.join(outDir, 'content/index.js'), buildContentBundle(), 'utf8');

  console.log(`Built ${target} -> ${path.relative(ROOT, outDir)}`);
}

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function collectFiles(dir, baseDir = dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFiles(full, baseDir));
    } else {
      const rel = path.relative(baseDir, full).split(path.sep).join('/');
      files.push({ full, rel });
    }
  }
  return files;
}

/**
 * Pure-Node ZIP creator guaranteeing POSIX forward-slash paths (required by Firefox AMO / CWS).
 */
function createZip(sourceDir, outFile) {
  const entries = collectFiles(sourceDir);
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { full, rel } of entries) {
    const nameBuf = Buffer.from(rel, 'utf8');
    const data = fs.readFileSync(full);
    const compressed = zlib.deflateRawSync(data, { level: 9 });
    const crc = crc32(data);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0x0021, 12); // mod date (1980-01-01)
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(8, 10); // deflate
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x0021, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralSize = centralParts.reduce((sum, b) => sum + b.length, 0);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralSize, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20);

  fs.writeFileSync(outFile, Buffer.concat([...localParts, ...centralParts, endRecord]));
}

function packTarget(target) {
  const sourceDir = path.join(DIST, target);
  const ext = target === 'firefox' ? 'xpi' : 'zip';
  const outFile = path.join(DIST, `vrchat-playback-helper-${target}.${ext}`);
  fs.rmSync(outFile, { force: true });
  createZip(sourceDir, outFile);
  console.log(`Packed ${target} -> ${path.relative(ROOT, outFile)}`);
}

function buildUserscript() {
  fs.mkdirSync(DIST, { recursive: true });
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const baseManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifests/base.json'), 'utf8'));
  const zh = JSON.parse(fs.readFileSync(path.join(ROOT, '_locales/zh_CN/messages.json'), 'utf8'));
  const ja = JSON.parse(fs.readFileSync(path.join(ROOT, '_locales/ja/messages.json'), 'utf8'));
  const en = JSON.parse(fs.readFileSync(path.join(ROOT, '_locales/en/messages.json'), 'utf8'));

  const baseMatches = baseManifest.content_scripts[0].matches || [];
  const matches = [
    ...baseMatches,
    '*://www.youtube.com/*',
    '*://m.youtube.com/*',
    '*://youtu.be/*'
  ];
  const releaseBase = 'https://github.com/VRChatCN-Kipfel/vrchat-playback-helper/releases/latest/download/vrchat-playback-helper.user.js';

  const headerLines = [
    '// ==UserScript==',
    `// @name         ${zh.extName.message}`,
    `// @name:ja      ${ja.extName.message}`,
    `// @name:en      ${en.extName.message}`,
    '// @namespace    https://github.com/VRChatCN-Kipfel/vrchat-playback-helper',
    `// @version      ${pkg.version}`,
    `// @description  ${zh.extDescription.message}`,
    `// @description:ja ${ja.extDescription.message}`,
    `// @description:en ${en.extDescription.message}`,
    '// @author       VRChatCN-Kipfel',
    '// @license      MIT',
    '// @homepageURL  https://github.com/VRChatCN-Kipfel/vrchat-playback-helper',
    '// @supportURL   https://github.com/VRChatCN-Kipfel/vrchat-playback-helper/issues',
    `// @downloadURL  ${releaseBase}`,
    `// @updateURL    ${releaseBase}`,
    ...matches.map((m) => `// @match        ${m}`),
    '// @grant        GM_getValue',
    '// @grant        GM_setValue',
    '// @grant        GM_setClipboard',
    '// @grant        GM_xmlhttpRequest',
    '// @grant        GM_registerMenuCommand',
    '// @connect      api.kipfel.link',
    '// @run-at       document-idle',
    '// @noframes',
    '// ==/UserScript=='
  ];

  const localesJson = JSON.stringify({ zh_CN: zh, ja, en }, null, 2);
  const urlBuilder = stripModuleSyntax(
    fs.readFileSync(path.join(ROOT, 'src/shared/url-builder.js'), 'utf8')
  );
  const siteRules = stripModuleSyntax(
    fs.readFileSync(path.join(ROOT, 'src/shared/site-rules.js'), 'utf8')
  );
  const gmShim = fs.readFileSync(path.join(ROOT, 'src/userscript/gm-shim.js'), 'utf8');
  const contentEntry = stripModuleSyntax(
    fs.readFileSync(path.join(ROOT, 'src/content/index.js'), 'utf8')
  );

  const output = [
    ...headerLines,
    '',
    '(() => {',
    '  "use strict";',
    '',
    `  const __VRC_LOCALES__ = ${localesJson};`,
    '',
    '  // --- src/shared/url-builder.js ---',
    urlBuilder.trim(),
    '',
    '  // --- src/shared/site-rules.js ---',
    siteRules.trim(),
    '',
    '  // --- src/userscript/gm-shim.js ---',
    gmShim.trim(),
    '',
    '  // --- src/content/index.js ---',
    contentEntry.trim(),
    '})();',
    ''
  ].join('\n');

  const outFile = path.join(DIST, 'vrchat-playback-helper.user.js');
  fs.writeFileSync(outFile, output, 'utf8');
  console.log(`Built userscript -> ${path.relative(ROOT, outFile)}`);
}

for (const target of targets) {
  if (target === 'userscript') {
    buildUserscript();
    continue;
  }
  buildTarget(target);
  if (shouldPack) {
    packTarget(target);
  }
}
