#!/usr/bin/env node
/**
 * 一次性回填：2026-11-17 18:00 – 2026-11-18 03:00（东八区）私聊要点。
 *
 * - 从 memory-inbox.jsonl(.1) 里取窗口内私聊消息，按时间排序拼文本
 * - 调 freeai.summarize 压成 6~12 条事实要点（每条 ≤40 字）
 * - 用 addManualMemory 写进记忆卡（key: 昨晚.<要点前12字>，tags 带 owner），再 saveMemoryCardOutputs
 * - 幂等：同 key 已存在直接跳过
 *
 * 跑法（必须以 dsh 用户跑，freeai 的 key 在 dsh 的 home 下）：
 *   su - dsh -c 'cd /home/dsh/apps/surfcore && node scripts/backfill-20261117-night.mjs'
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { summarize } from '../src/lib/freeai.js';
import {
  addManualMemory,
  loadMemoryCard,
  normalizeMemoryCardConfig,
  resolveMemoryCardPaths,
  saveMemoryCardOutputs,
} from '../src/memory-card.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MEMORY_DIR = process.env.SURFCORE_MEMORY_DIR || '/home/dsh/.dsh/surfcore/characters/char-mvugwthv/memory';
const TZ = 8 * 3600e3;
const START = Date.parse('2026-11-17T18:00:00+08:00');
const END = Date.parse('2026-11-18T03:00:00+08:00');
const MAX_TOTAL_CHARS = 12000;
const MAX_PER_MSG = 80;
const CHUNK_CHARS = 2500;
const MAX_FACTS = 12;
const MIN_FACTS = 6;
const KEY_PREFIX = '昨晚.';

const TAIL_PROMPT = '\n\n（请归纳成 5 条能独立成立的事实要点，一行一条，每条不超过 40 字；写清谁做了什么/约定了什么，不复述原句，不写评价。）';

function atOf(o) {
  const v = o.at ?? o.time ?? o.timestamp ?? o.createdAt ?? o.ts;
  if (typeof v === 'number' && Number.isFinite(v)) return v < 1e11 ? v * 1000 : v;
  if (typeof v === 'string') {
    const t = Date.parse(v);
    if (Number.isFinite(t)) return t;
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) return n < 1e11 ? n * 1000 : n;
  }
  return 0;
}

function isPrivate(o) {
  const k = String(o.conversationKey || o.convKey || '');
  if (/private:/i.test(k)) return true;
  if (o.private === true || o.direct === true) return true;
  if (String(o.kind || '') === 'private') return true;
  return false;
}

function isSelfMsg(o) {
  if (o.isSelf === true) return true;
  const role = String(o.role || o.sender || '').toLowerCase();
  return role === 'self' || role === 'assistant' || role === 'bot';
}

function textOf(o) {
  return String(o.text ?? o.plain ?? o.content ?? o.message ?? '').replace(/\s+/g, ' ').trim();
}

function hhmm(ts) {
  const d = new Date(ts + TZ);
  return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
}

function loadWindowMessages() {
  const dir = MEMORY_DIR;
  const files = ['memory-inbox.jsonl.1', 'memory-inbox.jsonl'];
  const rows = [];
  for (const f of files) {
    let raw = '';
    try {
      raw = fs.readFileSync(path.join(dir, f), 'utf8');
    } catch {
      continue;
    }
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      let o;
      try {
        o = JSON.parse(line);
      } catch {
        continue;
      }
      if (!o || typeof o !== 'object') continue;
      const at = atOf(o);
      if (!at || at < START || at >= END) continue;
      if (!isPrivate(o)) continue;
      const text = textOf(o);
      if (!text) continue;
      rows.push({ at, text, self: isSelfMsg(o) });
    }
  }
  rows.sort((a, b) => a.at - b.at);
  return rows;
}

/** 拼文本：总量上限 MAX_TOTAL_CHARS，超了就从中间成对砍（保头保尾）。 */
function buildTranscript(rows, cap = MAX_TOTAL_CHARS) {
  const all = rows.map((r) => hhmm(r.at) + ' ' + (r.self ? '她' : '他') + '：' + r.text.slice(0, MAX_PER_MSG));
  let total = all.reduce((n, s) => n + s.length + 1, 0);
  if (total <= cap) return all;
  // 保头保尾：从头尾各取一半预算
  const out = [];
  let used = 0;
  const half = Math.floor(cap / 2);
  let head = [];
  let hsum = 0;
  for (const s of all) {
    if (hsum + s.length + 1 > half) break;
    head.push(s);
    hsum += s.length + 1;
  }
  const tail = [];
  let tsum = 0;
  for (let i = all.length - 1; i >= head.length; i -= 1) {
    const s = all[i];
    if (tsum + s.length + 1 > half) break;
    tail.unshift(s);
    tsum += s.length + 1;
  }
  out.push(...head, ...tail);
  used = hsum + tsum;
  void used;
  return out;
}

function chunksOf(lines, size = CHUNK_CHARS) {
  const chunks = [];
  let cur = [];
  let n = 0;
  for (const s of lines) {
    if (n + s.length + 1 > size && cur.length) {
      chunks.push(cur.join('\n'));
      cur = [];
      n = 0;
    }
    cur.push(s);
    n += s.length + 1;
  }
  if (cur.length) chunks.push(cur.join('\n'));
  return chunks;
}

const ECHO_RE = /^(第\s*\d+\s*行|对话记录|以下是|下面|聊天记录)/;
const LAZY_RE = /(他们|二人|双方|两人)?.{0,6}(聊|说|谈)(了|得)?(很久|很多|一些|一会儿)|没有具体|无法(判断|确定)/;

function cleanFact(line) {
  let s = String(line || '')
    .replace(/^\s*(?:\d+\s*[.、)）:：]|[-*•·]|第\s*\d+\s*[条行])\s*/u, '')
    .replace(/^["'“”‘’\s]+|["'“”‘’\s]+$/gu, '')
    .trim();
  if (!s) return '';
  if (ECHO_RE.test(s)) return '';
  if (LAZY_RE.test(s)) return '';
  if (s.length > 40) s = s.slice(0, 40);
  return s.replace(/[，,。.!！?？；;、\s]+$/u, '').trim();
}

const KW_RE = /约定|说好|答应|保证|发誓|以后|下次|记得|别忘|喜欢|讨厌|害怕|难过|开心|想你|陪我|陪我|帮|教|学|考|睡觉|晚安|早安|困|累|哭|笑|生气|对不起|谢谢|重要|在乎|永远|第一次|计划|明天|周末|打工|游戏|代码|项目|记忆|心里|主人|她/g;

/** 模型不给力时的兜底事实：挑有信息量的原话，做成「他说/她说…」的独立陈述。 */
function fallbackFacts(rows, want) {
  const scored = rows
    .map((r, i) => {
      const t = r.text;
      let score = 0;
      const kw = t.match(KW_RE);
      if (kw) score += kw.length * 3;
      score += Math.min(t.length, 60) / 20;
      if (r.self) score += 0.5;
      return { ...r, i, score };
    })
    .filter((r) => r.text.length >= 8)
    .sort((a, b) => b.score - a.score);
  const out = [];
  const seen = new Set();
  for (const r of scored) {
    if (out.length >= want) break;
    const body = r.text.slice(0, 30).replace(/[，,。.!！?？；;、\s]+$/u, '');
    if (!body) continue;
    const sig = body.slice(0, 8);
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push({ at: r.at, text: (r.self ? '她说：' : '他说：') + body });
  }
  out.sort((a, b) => a.at - b.at);
  return out;
}

async function extractFacts(rows, log) {
  const transcript = buildTranscript(rows);
  const totalChars = transcript.reduce((n, s) => n + s.length + 1, 0);
  const chunks = chunksOf(transcript);
  log(`窗口消息 ${rows.length} 条，文本 ${totalChars} 字，分 ${chunks.length} 块送摘要`);
  const perChunk = [];
  for (let i = 0; i < chunks.length; i += 1) {
    const out = await summarize({ text: chunks[i] + TAIL_PROMPT, maxTokens: 500, log });
    const facts = String(out || '')
      .split('\n')
      .map(cleanFact)
      .filter(Boolean);
    log(`块 ${i + 1}/${chunks.length}：摘要返回 ${facts.length} 条`);
    perChunk.push(facts);
  }
  // 跨块轮转取，保证整晚都覆盖到；再按时间顺序还原
  const picked = [];
  const maxLen = Math.max(0, ...perChunk.map((f) => f.length));
  for (let rank = 0; rank < maxLen; rank += 1) {
    for (let i = 0; i < perChunk.length; i += 1) {
      if (perChunk[i][rank]) picked.push({ at: i, rank, text: perChunk[i][rank] });
    }
  }
  const seen = new Set();
  const uniq = [];
  for (const p of picked) {
    const sig = p.text.slice(0, 8);
    if (seen.has(sig)) continue;
    seen.add(sig);
    uniq.push(p);
    if (uniq.length >= MAX_FACTS) break;
  }
  uniq.sort((a, b) => a.at - b.at || a.rank - b.rank);
  let facts = uniq.map((p) => p.text);
  if (facts.length < MIN_FACTS) {
    log(`摘要只给了 ${facts.length} 条，启用本地兜底补到 ${MIN_FACTS} 条`);
    const fb = fallbackFacts(rows, MIN_FACTS);
    for (const f of fb) {
      if (facts.length >= MIN_FACTS) break;
      const sig = f.text.slice(0, 8);
      if (facts.some((x) => x.slice(0, 8) === sig)) continue;
      facts.push(f.text);
    }
  }
  return facts;
}

function loadLiveConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

async function main() {
  const log = (m) => console.log('[backfill]', m);
  const rows = loadWindowMessages();
  if (!rows.length) {
    console.log('[backfill] 窗口内没有私聊消息');
    return;
  }
  const facts = await extractFacts(rows, log);
  if (!facts.length) {
    console.log('[backfill] 没出任何要点，放弃写入');
    return;
  }
  console.log('[backfill] 要点：');
  for (const f of facts) console.log('  - ' + f);

  if (process.env.DRY === '1') {
    console.log('[backfill] DRY=1，只算不写');
    return;
  }

  const paths = resolveMemoryCardPaths(MEMORY_DIR);
  const card = loadMemoryCard(paths);
  if (!card || !Array.isArray(card.records)) {
    console.error('[backfill] 记忆卡读不出来，退出');
    process.exitCode = 1;
    return;
  }
  const cfg = normalizeMemoryCardConfig(loadLiveConfig().memoryCard || {});
  const existKeys = new Set(card.records.map((r) => String(r.key || '')).filter(Boolean));
  const existNorms = new Set();
  let lastNight = 0;
  for (const r of card.records) {
    if (r.supersededBy) continue;
    const k = String(r.key || '');
    const t = String(r.text || '').replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '');
    if (t) existNorms.add(t.slice(0, 8));
    if (k.startsWith(KEY_PREFIX)) lastNight += 1;
  }
  // 整轮幂等：同一晚已经回填过（摘要模型每次措辞会变，光靠同 key 挡不住重复），直接收工
  if (lastNight >= MIN_FACTS) {
    console.log(`[backfill] 昨晚已经回填过 ${lastNight} 条（key 前缀 ${KEY_PREFIX}），本次跳过，卡片总数 ${card.records.filter((r) => !r.supersededBy).length} 条`);
    return;
  }
  const now = Date.now();
  let added = 0;
  let skipped = 0;
  for (const text of facts) {
    const key = KEY_PREFIX + text.slice(0, 12);
    const norm = text.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '').slice(0, 8);
    if (existKeys.has(key) || (norm && existNorms.has(norm))) {
      skipped += 1;
      continue;
    }
    const res = addManualMemory(card, {
      key,
      text,
      detail: '来自 2026-11-17 夜里的私聊（回填）',
      why: '补上昨晚的对话要点',
      scope: 'qq',
      importance: 78,
      tags: ['owner', 'qq', 'last-night', 'backfill'],
    }, cfg, now);
    if (res && res.added) {
      existKeys.add(key);
      if (norm) existNorms.add(norm);
      added += 1;
    } else {
      skipped += 1;
    }
  }
  if (added > 0) {
    saveMemoryCardOutputs(paths, card, cfg, now);
  }
  const total = card.records.filter((r) => !r.supersededBy).length;
  console.log(`[backfill] 新增 ${added} 条，跳过 ${skipped} 条；卡片总数 ${total} 条（records ${card.records.length}）`);
}

main().catch((err) => {
  console.error('[backfill] 失败:', err && err.stack ? err.stack : err);
  process.exitCode = 1;
});
