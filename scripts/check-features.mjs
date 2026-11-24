#!/usr/bin/env node
// scripts/check-features.mjs
// 面板功能自检：把「前端 PAGES 里真实存在的页」和「docs/FEATURES.md 里记录的页」对一遍，
// 再扫每页实际调用的 /api/* 接口，最后探活关键接口。
//
// 用法：
//   node scripts/check-features.mjs            # 只报告差异（有差异 exit 1）
//   node scripts/check-features.mjs --update   # 用当前代码重写 FEATURES.md 的页面表
//
// 起因：白名单页（allow）在 2026-11-22 的导航精简里被删，两天后才发现——因为没有任何清单记录过它。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONSOLE_DIR = process.env.HER_CONSOLE_ROOT || process.env.HER_CONSOLE || '/opt/her-console';
const APP_JS = path.join(CONSOLE_DIR, 'public', 'assets', 'app.js');
const OUT = path.join(ROOT, 'docs', 'FEATURES.md');
const BASE = process.env.HER_PANEL_BASE || 'http://127.0.0.1:7800';
const TOKEN = (() => { try { return fs.readFileSync(path.join(CONSOLE_DIR, 'token.txt'), 'utf8').trim(); } catch { return ''; } })();

function parsePages(src) {
  const m = src.match(/const PAGES = \[([\s\S]*?)\n\];/);
  if (!m) return [];
  const out = [];
  for (const line of m[1].split('\n')) {
    const g = line.match(/id:\s*'([^']+)'\s*,\s*title:\s*'([^']*)'\s*,\s*render:\s*(\w+)/);
    if (g) out.push({ id: g[1], title: g[2], render: g[3] });
  }
  return out;
}

function apisByPage(src, pages) {
  const map = new Map();
  for (let i = 0; i < pages.length; i++) {
    const fn = pages[i].render;
    const start = src.indexOf(`function ${fn}(`);
    if (start < 0) { map.set(pages[i].id, []); continue; }
    const nextStarts = pages.slice(i + 1).map((p) => src.indexOf(`function ${p.render}(`)).filter((x) => x > start);
    const end = nextStarts.length ? Math.min(...nextStarts) : Math.min(src.length, start + 20000);
    const body = src.slice(start, end);
    const set = new Set();
    for (const mm of body.matchAll(/api\(\s*'([^']+)'/g)) set.add(mm[1]);
    for (const mm of body.matchAll(/api\(\s*`([^`]+)`/g)) set.add(mm[1].split('?')[0]);
    map.set(pages[i].id, [...set].sort());
  }
  return map;
}

function parseDocTable(md) {
  const ids = new Set();
  for (const line of md.split('\n')) {
    const g = line.match(/^\|\s*\d*\s*\|\s*`([a-z0-9-]+)`\s*\|/);
    if (g) ids.add(g[1]);
    const g2 = line.match(/^\|\s*—\s*\|\s*`([a-z0-9-]+)`\s*\|/);
    if (g2) ids.add(g2[1]);
  }
  return ids;
}

function buildTable(pages, apis) {
  const rows = pages.map((p, i) => {
    const list = (apis.get(p.id) || []).filter((x) => x.startsWith('/api/'));
    return `| ${i + 1} | \`${p.id}\` | ${p.title} | ${list.length ? list.map((x) => '`' + x + '`').join('、') : '—'} | 在用 |`;
  });
  return ['| # | 页面 id | 名字 | 实际调用的接口（自动扫描） | 状态 |', '|---|---|---|---|---|', ...rows].join('\n');
}

async function probe(list) {
  const bad = [];
  for (const apiPath of list) {
    try {
      const r = await fetch(BASE + apiPath, { headers: TOKEN ? { 'x-her-token': TOKEN } : {} });
      if (r.status === 404) bad.push(`${apiPath} → 404`);
      else if (r.status >= 500) bad.push(`${apiPath} → ${r.status}`);
    } catch (e) {
      bad.push(`${apiPath} → 连不上（${e && e.message}）`);
    }
  }
  return bad;
}

const src = fs.readFileSync(APP_JS, 'utf8');
const pages = parsePages(src);
if (!pages.length) { console.error('PAGES_NOT_FOUND', APP_JS); process.exit(1); }
const apis = apisByPage(src, pages);
const md = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
const docIds = parseDocTable(md);

const codeIds = new Set(pages.map((p) => p.id));
const missingInDoc = [...codeIds].filter((x) => !docIds.has(x));
const missingInCode = [...docIds].filter((x) => !codeIds.has(x));

const table = buildTable(pages, apis);
if (process.argv.includes('--update')) {
  const startFlag = '<!-- PAGES:START -->';
  const endFlag = '<!-- PAGES:END -->';
  let next;
  if (md.includes(startFlag)) {
    next = md.replace(new RegExp(`${startFlag}[\\s\\S]*?${endFlag}`), `${startFlag}\n${table}\n${endFlag}`);
  } else {
    next = md + `\n\n## 页面表（自动生成，勿手改）\n\n${startFlag}\n${table}\n${endFlag}\n`;
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, next);
  console.log(`FEATURES_UPDATED ${OUT} pages=${pages.length}`);
}

const allApis = new Set();
for (const list of apis.values()) for (const x of list) if (x.startsWith('/api/')) allApis.add(x);
const readOnly = [...allApis].filter((x) => /\/api\/(allow|overview|features|plugins|panel\/|cost)/.test(x));
const probeList = [...new Set([...readOnly.slice(0, 20), '/api/allow', '/api/overview'])];
const bad = await probe(probeList);

console.log(`PAGES_IN_CODE ${pages.length}`);
console.log(`PAGES_IN_DOC  ${docIds.size}`);
if (missingInDoc.length) console.log(`DOC_MISSING ${missingInDoc.join(',')}`);
if (missingInCode.length) console.log(`CODE_MISSING ${missingInCode.join(',')}`);
if (bad.length) console.log(`API_BAD ${bad.join(' | ')}`);
const fail = missingInDoc.length || missingInCode.length || bad.length;
console.log(fail ? 'FEATURES_DIFF' : 'FEATURES_OK');
process.exit(fail ? 1 : 0);
