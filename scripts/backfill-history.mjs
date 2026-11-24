// BACKFILL_HISTORY（2026-11-21）：从 NapCat 拉私聊历史，按天压成事实，写记忆卡 + 实体档案。
// 用法：node scripts/backfill-history.mjs [天数=7] [--dry]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { chatDirect } from '../src/llm-direct.js';
import { loadMemoryCard, addManualMemory, saveMemoryCardOutputs } from '../src/memory-card.js';

const DAYS = Number(process.argv[2] || 7);
const DRY = process.argv.includes('--dry');
const OWNER = 3160624852;
const BOT = 3042876599;
const TOK = 'n5T0xf6IXoKMEYqrORPI8ijwXT5osV6J';
const API = 'http://127.0.0.1:3000';

async function call(ep, body) {
  const r = await fetch(`${API}/${ep}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOK}` },
    body: JSON.stringify(body),
  });
  return r.json();
}

function textOf(m) {
  const segs = Array.isArray(m.message) ? m.message : [];
  const parts = [];
  for (const s of segs) {
    if (s.type === 'text') parts.push(s.data?.text || '');
    else if (s.type === 'image') parts.push('[图片]');
    else if (s.type === 'mface' || s.type === 'face') parts.push('[表情]');
    else if (s.type === 'record') parts.push('[语音]');
  }
  return parts.join('').trim();
}

async function main() {
  const since = Date.now() / 1000 - DAYS * 86400;
  let seq = null;
  const all = [];
  const seenIds = new Set();
  for (let page = 0; page < 60; page++) {
    const body = { user_id: OWNER, count: 100 };
    if (seq) body.message_seq = seq;
    const r = await call('get_friend_msg_history', body);
    const msgs = r?.data?.messages || [];
    if (!msgs.length) break;
    let old = false;
    for (const m of msgs) {
      if (m.time < since) { old = true; continue; }
      if (seenIds.has(m.message_id)) continue; // DEDUP_BY_ID：分页会重复返回同一段
      seenIds.add(m.message_id);
      all.push(m);
    }
    seq = msgs[0]?.message_seq;
    if (old || !seq) break;
  }
  all.sort((a, b) => a.time - b.time);
  if (all.length) {
    const f = new Date(all[0].time * 1000).toLocaleString('zh-CN');
    const l = new Date(all[all.length - 1].time * 1000).toLocaleString('zh-CN');
    console.log(`[回填] 时间跨度 ${f} -> ${l}`);
  }
  console.log(`[回填] 拉到 ${all.length} 条（${DAYS} 天）`);
  if (!all.length) return;

  // 按天分组
  const byDay = new Map();
  for (const m of all) {
    const d = new Date(m.time * 1000);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(m);
  }

  const cfg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'config.json'), 'utf8'));
  const PATHS = {
    dir: path.join(os.homedir(), '.dsh', 'surfcore', 'characters', 'char-mvugwthv', 'memory'),
  };
  PATHS.json = path.join(PATHS.dir, 'memory-card.json');
  PATHS.markdown = path.join(PATHS.dir, 'memory-card-full.md');
  PATHS.promptQq = path.join(PATHS.dir, 'memory-card-prompt-qq.md');
  PATHS.promptBili = path.join(PATHS.dir, 'memory-card-prompt-bili.md');
  PATHS.inbox = path.join(PATHS.dir, 'memory-inbox.jsonl');
  const card = loadMemoryCard(PATHS);
  if (!card) { console.log('[回填] 读不到卡'); return; }

  const stateDir = process.env.DSH_STATE_DIR || path.join(os.homedir(), '.dsh', 'surfcore', 'state');
  const entFile = path.join(stateDir, 'entities.json');
  let ent = { events: [] };
  try { ent = JSON.parse(fs.readFileSync(entFile, 'utf8')); } catch {}
  if (!Array.isArray(ent.events)) ent.events = [];

  let total = 0;
  for (const [day, msgs] of byDay) {
    const lines = msgs.map((m) => {
      const who = Number(m.sender?.user_id) === BOT ? '她' : '他';
      const hh = new Date(m.time * 1000).toTimeString().slice(0, 5);
      return `${hh} ${who}：${textOf(m).slice(0, 120)}`;
    }).filter((l) => l.length > 6).slice(-220).join('\n');
    if (lines.length < 200) continue;
    const r = await chatDirect({
      messages: [
        { role: 'system', content: '你是记忆整理助手，只输出 JSON 数组，不要解释。' },
        { role: 'user', content: `把下面这段聊天记录压成 3~6 条「事实」。要求：每条必须有具体名词（人/地点/物品/数字/时间/课程/承诺），不写评价、不写感受、不写寒暄、不写「聊了很多」这类空话；只写他或她做过的、说定的、发生的事。每条 15~40 字。只输出 JSON 数组。\n\n${lines}` },
      ],
      model: 'deepseek-chat', temperature: 0.2, maxTokens: 700,
    });
    const m = String(r.text || '').match(/\[[\s\S]*\]/);
    if (!m) { console.log(`[回填] ${day} 模型没给数组`); continue; }
    let facts = [];
    try { facts = JSON.parse(m[0]); } catch { continue; }
    facts = facts.map((s) => String(s).replace(/\s+/g, ' ').trim()).filter((s) => s.length >= 8).slice(0, 6);
    console.log(`[回填] ${day}: ${msgs.length} 条聊天 → ${facts.length} 条事实`);
    for (const f of facts) console.log('   -', f);
    if (DRY) continue;
    facts.forEach((f, i) => {
      addManualMemory(card, {
        text: f, title: `回填-${day}-${i + 1}`, key: `回填-${day}-${i + 1}.owner`,
        importance: 72, tags: ['backfill', 'owner'],
      }, cfg.memoryCard || {});
      total++;
      const id = 'bf' + Date.now().toString(36) + i;
      ent.events.push({ id, at: Date.parse(day + 'T12:00:00+08:00'), source: 'backfill', who: '他', topic: '回填', summary: f.slice(0, 200), status: '过去' });
    });
  }
  if (!DRY) {
    saveMemoryCardOutputs(PATHS, card, cfg.memoryCard || {});
    ent.events = ent.events.slice(-400);
    fs.writeFileSync(entFile, JSON.stringify(ent));
    console.log(`[回填] 写入 ${total} 条记忆，档案 ${ent.events.length} 条`);
  }
}

main().catch((e) => { console.error('[回填] 失败：', e.message); process.exit(1); });