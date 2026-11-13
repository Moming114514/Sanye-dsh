#!/usr/bin/env node
// 谈心自动归档：从 social-v2 的 recentMessages 里找「≥6 轮 + 情绪词」的连续片段，
// 压成 3 行摘要后写进角色记忆卡（importance=8，key=谈心-YYYY-MM-DD-序号），同日同序号跳过。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadMemoryCard,
  resolveMemoryCardPaths,
  saveMemoryCardOutputs,
  addManualMemory,
  createEmptyCard,
} from '../src/memory-card.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EMOTION = /害怕|难受|撑不住|想哭|累|理想|梦想|从前|以后/;
const MIN_MESSAGES = 6;
const MAX_SEG_CHARS = 3000;
const GAP_MS = 10 * 60 * 1000;

function resolveStateDir() {
  if (process.env.SURFCORE_STATE_DIR) return process.env.SURFCORE_STATE_DIR;
  const repoState = path.join(ROOT, 'state');
  if (fs.existsSync(path.join(repoState, 'social-v2.json'))) return repoState;
  return path.join(os.homedir(), '.dsh', 'surfcore', 'state');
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

export function splitRuns(messages) {
  const sorted = (messages || [])
    .map((m) => ({ m, at: msgAt(m) }))
    .filter((x) => x.at > 0)
    .sort((a, b) => a.at - b.at);
  const runs = [];
  let cur = [];
  for (const item of sorted) {
    if (cur.length && item.at - cur[cur.length - 1].at > GAP_MS) {
      runs.push(cur);
      cur = [];
    }
    cur.push(item);
  }
  if (cur.length) runs.push(cur);
  return runs;
}

export function detectSegments(conversations, { now = Date.now() } = {}) {
  const day = east8Day(now);
  const segs = [];
  let seq = 0;
  for (const [key, conv] of Object.entries(conversations || {})) {
    const msgs = Array.isArray(conv && conv.recentMessages) ? conv.recentMessages : [];
    for (const run of splitRuns(msgs)) {
      if (run.length < MIN_MESSAGES) continue;
      const joined = run.map((x) => msgText(x.m)).filter(Boolean).join('\n');
      if (!EMOTION.test(joined)) continue;
      let text = joined;
      if (text.length > MAX_SEG_CHARS) text = text.slice(-MAX_SEG_CHARS);
      seq += 1;
      segs.push({
        key,
        date: day,
        seq,
        archiveKey: `谈心-${day}-${seq}`,
        text,
        startedAt: run[0].at,
        endAt: run[run.length - 1].at,
      });
    }
  }
  return segs;
}

function fallbackSummary(seg) {
  const lines = seg.text.split('\n').filter(Boolean);
  const first = lines[0] || '';
  const last = lines[lines.length - 1] || '';
  const who = first.split(/[:：]/)[0] || '对方';
  return [
    `${who}说了：${first.replace(/^[^:：]*[:：]/, '').slice(0, 80)}`,
    '状态：情绪比较重，需要被接住。',
    `她回应：${last.replace(/^[^:：]*[:：]/, '').slice(0, 80)}`,
  ].join('\n');
}

async function modelSummary(seg) {
  const key = process.env.DEEPSEEK_API_KEY || '';
  if (!key) return fallbackSummary(seg);
  const res = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
    body: JSON.stringify({
      model: 'deepseek-chat',
      temperature: 0.3,
      max_tokens: 200,
      messages: [
        { role: 'system', content: '把一段聊天压成 3 行：1) 谁说了什么 2) 他的状态 3) 她怎么回应的。只输出 3 行，不要编号。' },
        { role: 'user', content: seg.text.slice(0, 3000) },
      ],
    }),
  });
  if (!res.ok) throw new Error('model HTTP ' + res.status);
  const j = await res.json();
  const out = String(j?.choices?.[0]?.message?.content || '').trim();
  if (!out) throw new Error('model empty');
  return out;
}

export async function archiveSegments(segs, { card, summarize, save, log = () => {} }) {
  const existing = new Set((card.records || []).map((r) => String(r.key || '')));
  let added = 0;
  let skipped = 0;
  for (const seg of segs) {
    if (existing.has(seg.archiveKey)) { skipped += 1; continue; }
    let detail = '';
    try { detail = await summarize(seg); } catch (e) {
      log('[谈心归档] 摘要失败，改用本地摘要：' + (e && e.message ? e.message : e));
      detail = fallbackSummary(seg);
    }
    addManualMemory(card, {
      text: '和主人的一次谈心 ' + seg.date + ' #' + seg.seq,
      title: '谈心 ' + seg.date + ' #' + seg.seq,
      detail,
      key: seg.archiveKey,
      importance: 8,
      scope: 'qq',
      tags: ['谈心', seg.key],
    });
    existing.add(seg.archiveKey);
    added += 1;
  }
  if (added && save) save(card);
  return { added, skipped };
}

async function main() {
  const dry = process.argv.includes('--dry-run');
  const selftest = process.argv.includes('--selftest');
  const stateDir = resolveStateDir();
  if (selftest) return selftestRun(stateDir);

  const socialPath = path.join(stateDir, 'social-v2.json');
  const social = JSON.parse(fs.readFileSync(socialPath, 'utf8'));
  const segs = detectSegments(social.conversations || {}, { now: Date.now() });
  if (dry) {
    console.log('将归档 ' + segs.length + ' 段');
    return;
  }
  const charDir = findCharacterDir(stateDir);
  if (!charDir) { console.log('[谈心归档] 归档 0 段（找不到角色目录）'); return; }
  const paths = resolveMemoryCardPaths(path.join(charDir, 'memory'));
  const card = loadMemoryCard(paths);
  const { added } = await archiveSegments(segs, {
    card,
    summarize: modelSummary,
    save: (c) => saveMemoryCardOutputs(paths, c, {}),
    log: (m) => console.log(m),
  });
  console.log('[谈心归档] 归档 ' + added + ' 段');
}

function selftestRun() {
  const now = Date.parse('2026-11-13T10:00:00+08:00');
  const mk = (t, text, isSelf) => ({ at: t, text, plain: text, isSelf });
  const msgs = [
    mk(now, '我最近好累'), mk(now + 1000, '我妈住院了', false),
    mk(now + 2000, '害怕', true), mk(now + 3000, '撑不住', false),
    mk(now + 4000, '想哭', true), mk(now + 5000, '以后怎么办', false),
    mk(now + 6000, '我在', true),
  ];
  const convs = { 'private:1': { recentMessages: msgs } };
  const segs = detectSegments(convs, { now });
  if (segs.length !== 1) throw new Error('selftest segments=' + segs.length);
  if (segs[0].text.length > 3000) throw new Error('selftest len');
  if (!/^谈心-\d{4}-\d{2}-\d{2}-1$/.test(segs[0].archiveKey)) throw new Error('selftest key');
  const card = createEmptyCard(now);
  card.records.push({ id: 'x', key: segs[0].archiveKey });
  let calls = 0;
  let saved = 0;
  let card2 = null;
  archiveSegments(segs, {
    card,
    summarize: async () => { calls += 1; return 'a\nb\nc'; },
    save: () => { saved += 1; },
  }).then((r) => {
    if (calls !== 0 || saved !== 0 || r.added !== 0) throw new Error('selftest skip');
    card2 = createEmptyCard(now);
    return archiveSegments(segs, {
      card: card2,
      summarize: async () => { calls += 1; return 'a\nb\nc'; },
      save: () => { saved += 1; },
    });
  }).then((r) => {
    if (calls !== 1 || saved !== 1 || r.added !== 1) throw new Error('selftest archive');
    if (!card2.records.length || card2.records[0].key !== segs[0].archiveKey) throw new Error('selftest record');
    console.log('DIGEST_TALKS_SELFTEST_OK');
  }).catch((e) => { console.error('SELFTEST_FAIL', e.message); process.exit(1); });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error('[谈心归档] 失败：' + (e && e.message ? e.message : e)); process.exit(1); });
}
