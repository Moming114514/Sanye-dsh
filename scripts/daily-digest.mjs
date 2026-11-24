#!/usr/bin/env node
// 当日记忆整理：把 00:00-18:00 的私聊压成 3~5 条带具体名词的事实，写进记忆卡。
// 用法：node scripts/daily-digest.mjs [--date YYYY-MM-DD] [--dry] [--hour 18]
//
// MEM_DECIDE（2026-11-22）：默认走 mem0 的 ADD/UPDATE/DELETE/NONE 决策；设 MEM_DECIDE=0 可回退到旧的无脑 addManualMemory。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { chatDirect } from '../src/llm-direct.js';
import { loadMemoryCard, addManualMemory, saveMemoryCardOutputs, makeRecord } from '../src/memory-card.js';
import { rankRecords } from '../src/lib/mem-rank.js';
import { buildUpdateMemoryMessages, parseMemoryOps, applyMemoryOps } from '../src/lib/mem-decide.js';

const HOME = os.homedir();
const MEM_DIR = process.env.MEM_DIR || path.join(HOME, '.dsh/surfcore/characters/char-mvugwthv/memory');
const INBOX = path.join(MEM_DIR, 'memory-inbox.jsonl');
const OWNER = process.env.OWNER_QQ || '3160624852';

const PATHS = {
  dir: MEM_DIR,
  json: path.join(MEM_DIR, 'memory-card.json'),
  markdown: path.join(MEM_DIR, 'memory-card-full.md'),
  promptQq: path.join(MEM_DIR, 'memory-card-prompt-qq.md'),
  promptBili: path.join(MEM_DIR, 'memory-card-prompt-bili.md'),
  inbox: INBOX,
};

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const dateArg = (() => { const i = args.indexOf('--date'); return i >= 0 ? args[i + 1] : null; })();
const hourArg = (() => { const i = args.indexOf('--hour'); return i >= 0 ? Number(args[i + 1]) : 18; })();
const day = dateArg || new Date().toISOString().slice(0, 10);

function dayBounds(d) {
  const [y, m, dd] = d.split('-').map(Number);
  return {
    start: new Date(y, m - 1, dd, 0, 0, 0).getTime(),
    end: new Date(y, m - 1, dd, hourArg, 0, 0).getTime(),
  };
}

function readInbox() {
  if (!fs.existsSync(INBOX)) return [];
  const out = [];
  for (const line of fs.readFileSync(INBOX, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch {}
  }
  return out;
}

function tsOf(r) {
  const v = r.at ?? r.ts ?? r.time;
  if (typeof v === 'number') return v;
  const p = Date.parse(String(v || ''));
  return Number.isFinite(p) ? p : 0;
}

function pickDay(rows, start, end) {
  const picked = [];
  for (const r of rows) {
    const key = String(r.conversationKey || r.key || '');
    if (!key.includes(String(OWNER))) continue;
    const ts = tsOf(r);
    if (!ts || ts < start || ts >= end) continue;
    const text = String(r.text || r.content || '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    picked.push({ ts, who: (r.isSelf || r.sender === '你') ? '我' : '他', text });
  }
  picked.sort((a, b) => a.ts - b.ts);
  return picked;
}

const PROMPT = `下面是他和她今天的聊天记录（时间顺序，最多 400 条）。请总结成 3~5 条"今天发生的事实"，写进长期记忆。

要求：
1. 每条都必须是**事实**，带具体名词：人名、地点、物品、数字、时间、课程名、吃的什么、做了什么决定。
2. 禁止概括和评价：不要写"聊了一些事""表达了很多感情""关系更近了"。
3. 每条 20~40 字，第三人称，主语用"他"，不要出现"我"。
4. 只写今天真正发生/说定的，不写猜测。
5. 如果某条只是调情没有事实，跳过它。
6. 输出纯 JSON 数组，不要任何解释：["...", "..."]`;

function syncEntities(facts) {
  // DIGEST_TO_ENTITY（2026-11-21）：摘要层的每条事实同时进实体档案，
  // 让「事实时间线」只有一份（档案），记忆卡只负责检索与衰减。
  try {
    const stateDir = process.env.DSH_STATE_DIR || process.env.SURFCORE_STATE_DIR || path.join(os.homedir(), '.dsh', 'surfcore', 'state');
    const ep = path.join(stateDir, 'entities.json');
    let db = { events: [] };
    try { db = JSON.parse(fs.readFileSync(ep, 'utf8')); } catch {}
    if (!Array.isArray(db.events)) db.events = [];
    const now = Date.now();
    const seen = new Set(db.events.slice(-200).map((e) => String(e.summary || '').slice(0, 40)));
    let n = 0;
    for (const f of facts) {
      const sig = String(f).slice(0, 40);
      if (seen.has(sig)) continue;
      db.events.push({ id: 'dg' + now.toString(36) + n, at: now, source: 'digest', who: '他', topic: '当天摘要', summary: String(f).slice(0, 200), status: '进行中' });
      seen.add(sig); n++;
    }
    db.events = db.events.slice(-400);
    fs.writeFileSync(ep, JSON.stringify(db));
    console.log(`[digest] 同步进档案 ${n} 条`);
  } catch (e) { console.log('[digest] 档案同步失败（不影响写卡）：' + e.message); }
}

async function main() {
  const { start, end } = dayBounds(day);
  const picked = pickDay(readInbox(), start, end);
  console.log(`[digest] ${day} 00:00-${hourArg}:00 命中 ${picked.length} 条`);
  if (picked.length < 10) { console.log('[digest] 太少，跳过'); return; }

  const chunk = picked.slice(-400).map((m) => {
    const d = new Date(m.ts);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm} ${m.who}：${m.text}`;
  }).join('\n');

  const r = await chatDirect({
    messages: [{ role: 'system', content: '你是记忆整理助手，只输出 JSON 数组。' }, { role: 'user', content: PROMPT + '\n\n' + chunk }],
    model: 'deepseek-chat', temperature: 0.3, maxTokens: 600,
  });
  const raw = String(r.text || '');
  const m = raw.match(/\[[\s\S]*\]/);
  if (!m) { console.log('[digest] 模型没给数组：', raw.slice(0, 200)); return; }
  let facts = [];
  try { facts = JSON.parse(m[0]); } catch (e) { console.log('[digest] JSON 解析失败', e.message); return; }
  const ROLEPLAY_DROP = /医院|病房|病床|输液|吊瓶|守了一夜|昏迷/;
  facts = facts.map((s) => String(s).replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 8 && !ROLEPLAY_DROP.test(s))
    .slice(0, 6);
  console.log(`[digest] 得到 ${facts.length} 条：`);
  facts.forEach((f, i) => console.log(`  ${i + 1}. ${f}`));
  if (!facts.length) return;

  const cfg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'config.json'), 'utf8'));
  const card = loadMemoryCard(PATHS);
  if (!card) { console.log('[digest] 读不到记忆卡'); return; }
  const memCfg = cfg.memoryCard || {};
  const now = Date.now();

  if (process.env.MEM_DECIDE !== '0') {
    const ranked = rankRecords(card.records, { query: facts.join(' '), asOf: now });
    const oldMemories = ranked.slice(0, 20).map((x) => x.record);
    let ops = [];
    try {
      const d = await chatDirect({
        messages: buildUpdateMemoryMessages({ oldMemories, facts, today: day }),
        model: 'deepseek-chat', temperature: 0, maxTokens: 900,
      });
      ops = parseMemoryOps(d.text);
      console.log(`[digest] 决策返回 ${ops.length} 条：` + ops.map((o) => `${o.event}:${String(o.text || '').slice(0, 16)}`).join(' | '));
    } catch (e) {
      console.log('[digest] 决策调用失败，回退旧逻辑：' + (e && e.message));
    }
    if (ops.length) {
      const stats = applyMemoryOps(card, ops, {
        now,
        validAt: start,
        createRecord: (input) => makeRecord({
          source: 'digest',
          sourceId: `mem0:${day}:${String(input.text).slice(0, 12)}`,
          text: input.text,
          title: input.title,
          key: input.key,
          manualImportance: input.importance,
          tags: input.tags,
          createdAt: now,
          lastSeenAt: now,
          scope: 'qq',
          direct: true,
          manual: true,
        }, memCfg, now),
      });
      console.log(`[digest] 决策应用：ADD ${stats.added} / UPDATE ${stats.updated} / DELETE ${stats.deleted} / NONE ${stats.none} / SKIP ${stats.skipped}`);
      if (dry) { console.log('[digest] --dry，不写卡'); return; }
      saveMemoryCardOutputs(PATHS, card, memCfg);
      syncEntities(facts);
      console.log('[digest] 写入完成（mem0 决策模式）');
      return;
    }
  }

  if (dry) { console.log('[digest] --dry，不写卡'); return; }
  let added = 0;
  for (let i = 0; i < facts.length; i++) {
    addManualMemory(card, {
      text: facts[i],
      title: `今日-${day}-${i + 1}`,
      key: `今天-${day}-${i + 1}.owner`,
      importance: 70,
      tags: ['daily-digest'],
    }, memCfg);
    added++;
  }
  saveMemoryCardOutputs(PATHS, card, memCfg);
  syncEntities(facts);
  console.log(`[digest] 写入 ${added} 条（旧逻辑）`);
}

main().catch((e) => { console.error('[digest] 失败：', e.message); process.exit(1); });
