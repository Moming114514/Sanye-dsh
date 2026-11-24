// DAILY_RECALL_EXT：每天 08:30 之后，把「昨天 00:00–24:00（东八区）」的私聊压成 3~5 条事实写进记忆卡。
//
// 与 talk-digest 同一套做法：
//   - 进度落 state/daily-recall.json 的 {lastRunDay}，当天跑过就不再跑
//   - tick 允许「过了 08:30 当天补跑」（不能写成分钟严格 == 30，桥一重启就整天错过）
//   - 摘要失败、写卡失败都只记日志，不抛
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { summarize } from '../lib/freeai.js';
import { chatDirect } from '../llm-direct.js';
import { rankRecords } from '../lib/mem-rank.js';
import { buildUpdateMemoryMessages, parseMemoryOps, applyMemoryOps } from '../lib/mem-decide.js';
import {
  addManualMemory,
  loadMemoryCard,
  makeRecord,
  normalizeMemoryCardConfig,
  resolveMemoryCardPaths,
  saveMemoryCardOutputs,
} from '../memory-card.js';

const TZ = 8 * 3600e3;
const MAX_TOTAL_CHARS = 12000;
const MAX_PER_MSG = 80;
const CHUNK_CHARS = 2500;
const MAX_FACTS = 5;
const MIN_FACTS = 3;
const KEY_PREFIX = '昨天-';
const TAIL_PROMPT = '\n\n（请归纳成 5 条能独立成立的事实要点，一行一条，每条不超过 45 字。硬要求：每条必须带上对话里出现的具体名词——人名/地点/物品/数字/时间/课程名之类，宁可写得土也不能抽象；禁止「聊了一些事」「表达了很多感情」「气氛很好」这种概括，禁止评价和感想；只保留他做了什么、说了什么约定、她的具体反应。没有具体名词可留的就不写这条，宁少勿空。）'; // KEEP_SPECIFIC

export const manifest = {
  id: 'daily-recall',
  title: '每日回顾',
  kind: 'tool',
  layer: '记忆',
  enabledByDefault: true,
  hot: true,
  hooks: [],
  config: ['socialV2.dailyRecall'],
  stateFiles: ['daily-recall.json'],
};

export function stateDir() {
  return process.env.DSH_STATE_DIR
    || process.env.SURFCORE_STATE_DIR
    || path.join(os.homedir(), '.dsh', 'surfcore', 'state');
}

export function memoryDir() {
  return process.env.SURFCORE_MEMORY_DIR
    || path.join(os.homedir(), '.dsh', 'surfcore', 'characters', 'char-mvugwthv', 'memory');
}

function east8Day(ts) {
  return new Date(Number(ts) + TZ).toISOString().slice(0, 10);
}

/** 东八区「今天 00:00」的绝对毫秒。 */
function east8StartOfDay(ts) {
  const d = new Date(Number(ts) + TZ);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - TZ;
}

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

function isPrivateMsg(o) {
  const k = String(o.conversationKey || o.convKey || '');
  if (/private:/i.test(k)) return true;
  if (o.private === true || o.direct === true) return true;
  return String(o.kind || '') === 'private';
}

function isSelfMsg(o) {
  if (o.isSelf === true) return true;
  const role = String(o.role || o.sender || '').toLowerCase();
  return role === 'self' || role === 'assistant' || role === 'bot';
}

function hhmm(ts) {
  const d = new Date(ts + TZ);
  return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
}

export function loadWindowMessages(dir, start, end) {
  const rows = [];
  // CHAT_ARCHIVE（2026-11-22）：原文底账优先。chat-archive 按天落盘、永不轮转，
  // inbox 只留最近 2MB 且私聊几乎不进，光靠 inbox 会把私聊摘要跑空。
  const files = [];
  const DAY = 24 * 60 * 60 * 1000;
  for (let t = start; t < end + DAY; t += DAY) {
    const d = new Date(t + TZ);
    const day = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
    const f = path.join(dir, 'chat-archive', `${day}.jsonl`);
    if (!files.includes(f)) files.push(f);
  }
  files.push(path.join(dir, 'memory-inbox.jsonl.1'));
  files.push(path.join(dir, 'memory-inbox.jsonl'));
  const seen = new Set();
  for (const file of files) {
    let raw = '';
    try {
      raw = fs.readFileSync(file, 'utf8');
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
      if (!at || at < start || at >= end) continue;
      if (!isPrivateMsg(o)) continue;
      const text = String(o.text ?? o.plain ?? o.content ?? o.message ?? '').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const key = `${at}|${text}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({ at, text, self: isSelfMsg(o) });
    }
  }
  rows.sort((a, b) => a.at - b.at);
  return rows;
}

function buildTranscript(rows, cap = MAX_TOTAL_CHARS) {
  const all = rows.map((r) => hhmm(r.at) + ' ' + (r.self ? '她' : '他') + '：' + r.text.slice(0, MAX_PER_MSG));
  const total = all.reduce((n, s) => n + s.length + 1, 0);
  if (total <= cap) return all;
  const half = Math.floor(cap / 2);
  const head = [];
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
  return [...head, ...tail];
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

export function cleanFact(line) {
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

const KW_RE = /约定|说好|答应|保证|发誓|以后|下次|记得|别忘|喜欢|讨厌|害怕|难过|开心|想你|陪我|帮|教|学|考|睡觉|晚安|早安|困|累|哭|笑|生气|对不起|谢谢|重要|在乎|永远|第一次|计划|明天|周末|打工|游戏|代码|项目|记忆|心里|主人|她/g;

export function fallbackFacts(rows, want) {
  const scored = rows
    .map((r) => {
      const kw = r.text.match(KW_RE);
      let score = kw ? kw.length * 3 : 0;
      score += Math.min(r.text.length, 60) / 20;
      if (r.self) score += 0.5;
      return { ...r, score };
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

export async function extractFacts(rows, log = () => {}) {
  const transcript = buildTranscript(rows);
  const chunks = chunksOf(transcript);
  const perChunk = [];
  for (let i = 0; i < chunks.length; i += 1) {
    let out = null;
    try {
      out = await summarize({ text: chunks[i] + TAIL_PROMPT, maxTokens: 500 });
    } catch (e) {
      log('[每日回顾] 摘要失败：' + String((e && e.message) || e));
    }
    const facts = String(out || '')
      .split('\n')
      .map(cleanFact)
      .filter(Boolean);
    perChunk.push(facts);
  }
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
  const facts = uniq.map((p) => p.text);
  if (facts.length < MIN_FACTS) {
    for (const f of fallbackFacts(rows, MIN_FACTS)) {
      if (facts.length >= MIN_FACTS) break;
      const sig = f.text.slice(0, 8);
      if (facts.some((x) => x.slice(0, 8) === sig)) continue;
      facts.push(f.text);
    }
  }
  return facts;
}

export function createDailyRecall({ cfg = {}, log = () => {}, memory, save, getCard, now = Date.now } = {}) {
  const conf = () => ({
    enabled: true,
    hour: 8,
    minute: 30,
    maxFacts: MAX_FACTS,
    decide: true,
    ...(cfg && cfg.socialV2 && cfg.socialV2.dailyRecall ? cfg.socialV2.dailyRecall : {}),
  });

  function progressFile() {
    return path.join(stateDir(), 'daily-recall.json');
  }

  function readProgress() {
    try {
      return JSON.parse(fs.readFileSync(progressFile(), 'utf8')) || {};
    } catch {
      return {};
    }
  }

  function writeProgress(p) {
    try {
      fs.mkdirSync(stateDir(), { recursive: true });
      fs.writeFileSync(progressFile(), JSON.stringify(p, null, 2));
    } catch (e) {
      log('[每日回顾] 进度写入失败：' + String((e && e.message) || e));
    }
  }

  async function runOnce() {
    const t = Number(now());
    const day = east8Day(t);
    const startOfToday = east8StartOfDay(t);
    const start = startOfToday - 864e5;
    const end = startOfToday;
    // 记忆 key 用「被回顾的那一天」（昨天）；进度 lastRunDay 用「跑的那一天」（今天）
    const dataDay = east8Day(start);
    const dir = memoryDir();
    const rows = loadWindowMessages(dir, start, end);
    if (!rows.length) {
      log(`[每日回顾] ${dataDay} 没有私聊消息`);
      writeProgress({ lastRunDay: day, lastRunAt: new Date(t).toISOString(), added: 0, messageCount: 0 });
      return { added: 0, failed: 0, messageCount: 0 };
    }
    let facts = [];
    try {
      facts = await extractFacts(rows, log);
    } catch (e) {
      log('[每日回顾] 取要点失败：' + String((e && e.message) || e));
    }
    facts = facts.slice(0, Math.max(MIN_FACTS, Number(conf().maxFacts) || MAX_FACTS));
    if (!facts.length) {
      log('[每日回顾] 没取到要点，跳过写卡');
      writeProgress({ lastRunDay: day, lastRunAt: new Date(t).toISOString(), added: 0, messageCount: rows.length });
      return { added: 0, failed: 1, messageCount: rows.length };
    }
    const paths = resolveMemoryCardPaths(dir);
    const card = typeof getCard === 'function' ? getCard() : loadMemoryCard(paths);
    if (!card || !Array.isArray(card.records)) {
      log('[每日回顾] 记忆卡读不出来，跳过');
      return { added: 0, failed: 1, messageCount: rows.length };
    }
    const cfgm = normalizeMemoryCardConfig((cfg && cfg.memoryCard) || {});
    // MEM0_DECIDE（2026-11-22）：先让模型对「昨天的事实 vs 已有记忆」做 ADD/UPDATE/DELETE/NONE，
    // 只有决策不可用或全 NONE 时才走旧的逐条写入。
    let decided = false;
    if (conf().decide !== false) {
      try {
        const ranked = rankRecords(card.records, { query: facts.join(' '), asOf: t });
        const oldMemories = ranked.slice(0, 20).map((x) => x.record);
        const out = await chatDirect({
          messages: buildUpdateMemoryMessages({ oldMemories, facts, today: dataDay }),
          model: 'deepseek-chat', temperature: 0, maxTokens: 900,
        });
        const ops = parseMemoryOps(out && out.text);
        if (ops.length) {
          const st = applyMemoryOps(card, ops, {
            now: t,
            validAt: start,
            createRecord: (input) => {
              const rec = makeRecord({
                source: 'daily-recall',
                sourceId: `mem0:${dataDay}:${String(input.text).slice(0, 12)}`,
                text: input.text,
                title: input.title,
                key: input.key,
                manualImportance: input.importance,
                tags: input.tags,
                createdAt: t,
                lastSeenAt: t,
                scope: 'qq',
                direct: true,
                manual: true,
              }, cfgm, t);
              // AUTO_PIN：关系节点不靠模型打分，命中关键词就置顶并抬重要度，避免被 5047 字上限挤掉。
              if (/第一次|确定关系|答应|承诺|纪念日|生日|表白|吵架|和好/.test(String(rec.text || ''))) {
                rec.pinned = true;
                rec.importance = Math.max(Number(rec.importance) || 0, 90);
              }
              return rec;
            },
          });
          log(`[每日回顾] mem0 决策：ADD ${st.added} / UPDATE ${st.updated} / DELETE ${st.deleted} / NONE ${st.none} / SKIP ${st.skipped}`);
          decided = true;
        }
      } catch (e) {
        log('[每日回顾] mem0 决策失败，回退旧写卡：' + String((e && e.message) || e));
      }
    }
    if (decided) {
      try {
        if (typeof save === 'function') save(card);
        else saveMemoryCardOutputs(paths, card, cfgm, t);
      } catch (e) {
        log('[每日回顾] 保存记忆卡失败：' + String((e && e.message) || e));
      }
      writeProgress({ lastRunDay: day, lastRunAt: new Date(t).toISOString(), added: 0, messageCount: rows.length });
      log(`[每日回顾] ${dataDay} 回顾完成（mem0 决策）：消息 ${rows.length} 条`);
      return { added: 0, failed: 0, messageCount: rows.length };
    }
    const have = new Set(card.records.map((r) => String(r.key || '')).filter(Boolean));
    let added = 0;
    let seq = 0;
    for (const text of facts) {
      seq += 1;
      const key = KEY_PREFIX + dataDay + '-' + seq;
      if (have.has(key)) continue;
      const r = addManualMemory(card, {
        key,
        text,
        detail: `${dataDay} 的私聊（每日回顾）`,
        why: '每天回顾昨天聊了什么',
        scope: 'qq',
        importance: 72,
        tags: ['owner', 'qq', 'daily-recall'],
      }, cfgm, t);
      if (r && r.added) {
        have.add(key);
        added += 1;
      }
    }
    if (added > 0) {
      try {
        if (typeof save === 'function') save(card);
        else saveMemoryCardOutputs(paths, card, cfgm, t);
      } catch (e) {
        log('[每日回顾] 保存记忆卡失败：' + String((e && e.message) || e));
      }
    }
    writeProgress({ lastRunDay: day, lastRunAt: new Date(t).toISOString(), added, messageCount: rows.length });
    log(`[每日回顾] ${dataDay} 回顾完成：消息 ${rows.length} 条 / 新增 ${added} 条记忆`);
    void memory;
    return { added, failed: 0, messageCount: rows.length };
  }

  async function tick() {
    const c = conf();
    if (c.enabled === false) return null;
    const t = Number(now());
    const d = new Date(t + TZ);
    const _dueMin = Number(c.hour) * 60 + Number(c.minute);
    // DAILY_CATCHUP：过了 08:30 当天还没跑就补跑（不要求分钟严格等于 30）
    if (d.getUTCHours() * 60 + d.getUTCMinutes() < _dueMin) return null;
    const day = east8Day(t);
    if (readProgress().lastRunDay === day) return null;
    try {
      return await runOnce();
    } catch (e) {
      log('[每日回顾] 执行失败：' + String((e && e.message) || e));
      return null;
    }
  }

  return { id: manifest.id, manifest, tick, runOnce };
}

export default createDailyRecall;
