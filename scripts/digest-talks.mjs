#!/usr/bin/env node
// 谈心自动归档：只挑 private 会话里「最后 ≥6 条 + 最后 8 条含情绪词」的片段，
// 优先用免费模型压 3 行，失败用本地兜底；写记忆卡 key=谈心-YYYY-MM-DD-N。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadMemoryCard,
  resolveMemoryCardPaths,
  saveMemoryCardOutputs,
  addMemoryRecord,
  createEmptyCard,
} from '../src/memory-card.js';
import { summarize as freeaiSummarize } from '../src/lib/freeai.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EMOTION = /害怕|难受|撑不住|想哭|理想|梦想|从前|以后|走了|住院|焦虑|压力|迷茫|委屈|想家|不甘心/;
const MIN_MESSAGES = 6;
const LOOKBACK = 8;
const MAX_SEGMENTS = 4;
const MAX_SEG_CHARS = 3000;

function resolveStateDir() {
  if (process.env.SURFCORE_STATE_DIR) return process.env.SURFCORE_STATE_DIR;
  const repoState = path.join(ROOT, 'state');
  if (fs.existsSync(path.join(repoState, 'social-v2.json'))) return repoState;
  return path.join(os.homedir(), '.dsh', 'surfcore', 'state');
}

function east8Day(ts) {
  return new Date(Number(ts || Date.now()) + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

function msgAt(m) {
  const t = Number(m.at || m.time || m.timestamp || 0);
  if (t) return t;
  try { return new Date(m.createdAt || 0).getTime() || 0; } catch { return 0; }
}

function msgText(m) {
  return String(m.plain || m.text || '').trim();
}

export function pickSegments(conversations, { now = Date.now() } = {}) {
  const picks = [];
  for (const [key, conv] of Object.entries(conversations || {})) {
    if (!String(key).startsWith('private:')) continue;
    const msgs = (Array.isArray(conv && conv.recentMessages) ? conv.recentMessages : [])
      .map((m) => ({ m, at: msgAt(m), text: msgText(m) }))
      .filter((x) => x.at > 0 && x.text);
    if (msgs.length < MIN_MESSAGES) continue;
    const tail = msgs.slice(-LOOKBACK);
    if (!EMOTION.test(tail.map((x) => x.text).join('\n'))) continue;
    let text = msgs.map((x) => x.text).join('\n');
    if (text.length > MAX_SEG_CHARS) text = text.slice(-MAX_SEG_CHARS);
    picks.push({ key, text, lastAt: msgs[msgs.length - 1].at });
  }
  picks.sort((a, b) => b.lastAt - a.lastAt);
  return picks.slice(0, MAX_SEGMENTS);
}

export function fallbackSummary(text) {
  const lines = String(text || '').split('\n').filter(Boolean);
  const first = lines[0] || '';
  const last = lines[lines.length - 1] || '';
  return [
    '他讲了：' + first.slice(0, 20),
    '状态：情绪比较重',
    '她接：' + last.slice(0, 20),
  ].join('\n');
}

export async function archiveSegments(segs, {
  card,
  summarize,
  fallback = (seg) => fallbackSummary(seg.text),
  now = Date.now(),
  save = null,
  log = () => {},
} = {}) {
  const day = east8Day(now);
  const existing = new Set((card.records || []).map((r) => String(r.key || '')));
  const fpSet = new Set();
  for (const r of card.records || []) {
    for (const t of Array.isArray(r.tags) ? r.tags : []) {
      if (String(t).startsWith('talk:')) fpSet.add(String(t));
    }
  }
  let seq = 0;
  for (const k of existing) {
    const m = k.match(new RegExp('^谈心-' + day + '-(\\d+)$'));
    if (m) seq = Math.max(seq, Number(m[1]));
  }
  let added = 0;
  let failed = 0;
  let skipped = 0;
  const keys = [];
  for (const seg of segs) {
    const fp = 'talk:' + seg.key + '@' + seg.lastAt;
    if (fpSet.has(fp)) { skipped += 1; continue; }
    seq += 1;
    const key = '谈心-' + day + '-' + seq;
    if (existing.has(key)) continue;
    let detail = null;
    try { detail = await summarize({ text: seg.text }); } catch (e) {
      log('[谈心归档] 摘要调用失败：' + (e && e.message ? e.message : e));
    }
    if (!detail) {
      try { detail = fallback(seg); } catch { detail = null; }
    }
    if (!detail) { failed += 1; continue; }
    const r = addMemoryRecord(card, {
      source: 'talk-digest',
      sourceId: 'talk-digest:' + key,
      text: '和主人的一次谈心 ' + day + '（' + seg.key + '）',
      title: '谈心 ' + day + ' #' + seq,
      detail,
      key,
      direct: true,
      manualImportance: 8,
      scope: 'qq',
      platform: 'qq',
      tags: ['谈心', 'talk-digest', fp],
      createdAt: seg.lastAt || now,
      lastSeenAt: seg.lastAt || now,
    }, {}, now);
    if (!r || !r.added) { skipped += 1; continue; }
    fpSet.add(fp);
    existing.add(key);
    keys.push(key);
    added += 1;
  }
  if (added && save) save(card);
  return { added, failed, skipped, keys };
}

function findCharacterDir(stateDir) {
  const bases = [
    path.join(os.homedir(), '.dsh', 'surfcore', 'characters'),
    path.join(path.dirname(stateDir), 'characters'),
  ];
  for (const base of bases) {
    const hit = scanCharacterBase(base);
    if (hit) return hit;
  }
  return '';
}

function scanCharacterBase(base) {
  try {
    const cur = JSON.parse(fs.readFileSync(path.join(base, 'current.json'), 'utf8'));
    const id = cur && (cur.id || cur.characterId);
    if (id && fs.existsSync(path.join(base, String(id), 'memory'))) return path.join(base, String(id));
  } catch { /* ignore */ }
  try {
    for (const d of fs.readdirSync(base)) {
      const dir = path.join(base, d);
      if (fs.existsSync(path.join(dir, 'memory', 'memory-card.json'))) return dir;
    }
  } catch { /* ignore */ }
  return '';
}

function planKeys(card, day, count) {
  let seq = 0;
  for (const r of card.records || []) {
    const m = String(r.key || '').match(new RegExp('^谈心-' + day + '-(\\d+)$'));
    if (m) seq = Math.max(seq, Number(m[1]));
  }
  const out = [];
  for (let i = 0; i < count; i += 1) out.push('谈心-' + day + '-' + (seq + i + 1));
  return out;
}

async function main() {
  if (process.argv.includes('--selftest')) return selftestRun();
  const dry = process.argv.includes('--dry-run');
  const stateDir = resolveStateDir();
  const social = JSON.parse(fs.readFileSync(path.join(stateDir, 'social-v2.json'), 'utf8'));
  const segs = pickSegments(social.conversations || {}, { now: Date.now() });
  const charDir = findCharacterDir(stateDir);
  const paths = charDir ? resolveMemoryCardPaths(path.join(charDir, 'memory')) : null;
  const card = paths ? loadMemoryCard(paths) : createEmptyCard(Date.now());
  const planned = planKeys(card, east8Day(Date.now()), segs.length);
  if (dry) {
    console.log('将归档 ' + segs.length + ' 段：' + planned.join(', '));
    return;
  }
  if (!paths) { console.log('[谈心归档] 归档 0 段 / 失败 0 段（找不到角色目录）'); return; }
  const r = await archiveSegments(segs, {
    card,
    summarize: (x) => freeaiSummarize({ text: x.text, maxTokens: 300, log: (m) => console.log(m) }),
    save: (c) => saveMemoryCardOutputs(paths, c, {}),
    log: (m) => console.log(m),
  });
  console.log('[谈心归档] 归档 ' + r.added + ' 段 / 失败 ' + r.failed + ' 段');
}

async function selftestRun() {
  const { desensitize, summarize } = await import('../src/lib/freeai.js');
  if (desensitize('电话 13812345678 看 https://x.y/z 主人 Moming') !== '电话 [数字] 看 [链接] 他 他') {
    throw new Error('selftest desensitize');
  }
  let calls = 0;
  const cfg = { baseUrl: 'http://fake', apiKey: '', model: 'm' };
  const out = await summarize({
    text: 'x', config: cfg, sleep: async () => {},
    fetchImpl: async () => { calls += 1; return { ok: true, json: async () => ({ choices: [] }) }; },
  });
  if (out !== null || calls !== 4) throw new Error('selftest retry calls=' + calls);
  let fell = 0;
  const card = createEmptyCard(Date.now());
  const now = Date.parse('2026-11-13T10:00:00+08:00');
  const segs = [{ key: 'private:1', text: '我难受\n想哭', lastAt: now }];
  const r = await archiveSegments(segs, {
    card, now,
    summarize: async () => null,
    fallback: () => { fell += 1; return 'a\nb\nc'; },
    save: () => {},
  });
  if (fell !== 1 || r.added !== 1) throw new Error('selftest fallback');
  if (!card.records[0] || !/^谈心-\d{4}-\d{2}-\d{2}-1$/.test(card.records[0].key)) throw new Error('selftest key');
  if (card.records[0].source !== 'talk-digest') throw new Error('selftest source');
  console.log('TALK_DIGEST_SELFTEST_OK');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error('[谈心归档] 失败：' + (e && e.message ? e.message : e)); process.exit(1); });
}
