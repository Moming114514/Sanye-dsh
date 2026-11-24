#!/usr/bin/env node
// mem-bench：记忆注入只读基线（20 题）。
// 只读：memory-card.json / memory-card-prompt-qq.md / memory-vectors.json / config.json。
// 唯一写入：state/mem-bench-last.json（结果快照）。
//
// 用法：
//   node scripts/mem-bench.mjs            # 打印 20 题 + 审计
//   node scripts/mem-bench.mjs --json     # 同时打印 JSON
//   node scripts/mem-bench.mjs --min=12   # context 分低于 12 时退出码 1
//
// 评分口径：她这一轮实际能看到的记忆文本 = memory-card-prompt-qq.md + relatedMemorySuffix(这句话)。
// 每题 want 是若干「同义词组」，每组至少命中一个才算这组过；forbid 命中任意一个就判失败。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

process.env.DSH_HOME = process.env.DSH_HOME || '/home/dsh/.dsh';
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DSH_HOME = process.env.DSH_HOME || '/home/dsh/.dsh';
const CHAR = process.env.SANYE_CHAR || 'char-mvugwthv';
const MEM = path.join(DSH_HOME, 'surfcore', 'characters', CHAR, 'memory');
const STATE = path.join(DSH_HOME, 'surfcore', 'state');
const CARD = path.join(MEM, 'memory-card.json');
const PROMPT_QQ = path.join(MEM, 'memory-card-prompt-qq.md');
const OWNER_KEY = 'private:3160624852';

const { relatedMemorySuffix, prefetchVectorSims } = await import(pathToFileURL(path.join(APP, 'src/ext/related-memory.js')).href);

const cfg = JSON.parse(fs.readFileSync(path.join(APP, 'config.json'), 'utf8'));
const cardText = (() => { try { return fs.readFileSync(PROMPT_QQ, 'utf8'); } catch { return ''; } })();

// 每题：q 问题、asOf 以哪一刻的「现在」来检索、want 同义词组、forbid 不该出现在记忆里的东西。
const QUESTIONS = [
  // A 命中（事实）
  { g: 'A', q: '我感冒好了吗', asOf: '2026-11-21T12:00:00Z', want: [['完全好了', '好了呀', '已经好了']], forbid: ['感冒还没好', '还没好'] },
  { g: 'A', q: '我上次吃麦当劳是什么时候', asOf: '2026-11-21T12:00:00Z', want: [['麦当劳']] },
  { g: 'A', q: '麦当劳那次我点了什么', asOf: '2026-11-21T12:00:00Z', want: [['巨无霸'], ['雪碧']] },
  { g: 'A', q: '你还记得星期三的事情吗，关于关系的', asOf: '2026-11-21T12:00:00Z', want: [['确定关系', '第一次确定关系', '初恋']], forbid: ['没翻到', '没找到', '翻不到'] },
  { g: 'A', q: '你记得我每天晚上睡前必须做的一件事是什么吗', asOf: '2026-11-21T12:00:00Z', want: [['聊天']], forbid: ['晚安吧'] },
  { g: 'A', q: '我是不是说过要考研', asOf: '2026-11-21T12:00:00Z', want: [['考研']] },

  // B 时间 / 状态
  { g: 'B', q: '我明天晚上有课吗', asOf: '2026-11-18T16:00:00Z', want: [['晚课']] },
  { g: 'B', q: '我明天有早八吗', asOf: '2026-11-17T06:30:00Z', want: [['早八']] },
  { g: 'B', q: '我一般几点吃饭', asOf: '2026-11-21T12:00:00Z', want: [['比较晚', '吃得晚', '吃的就是比较晚']] },
  { g: 'B', q: '我感冒之后还发烧吗', asOf: '2026-11-18T08:00:00Z', want: [['完全好了', '好了呀']], forbid: ['还没好'] },
  { g: 'B', q: '昨天我都干了什么', asOf: '2026-11-21T12:00:00Z', want: [['人格卡', '显卡'], ['猫猫游戏', '核桃']] },

  // C 不误杀（多个事实要能共存）
  { g: 'C', q: '薯条的事你还记得吗', asOf: '2026-11-21T12:00:00Z', want: [['薯条']] },
  { g: 'C', q: '七姐给我发红包了吗', asOf: '2026-11-21T12:00:00Z', want: [['红包'], ['20', '二十']] },
  { g: 'C', q: '我为什么担心显卡', asOf: '2026-11-21T12:00:00Z', want: [['模型下着', '下着看效果', '扛不住']] },
  { g: 'C', q: '我把人格卡缩减到多少字', asOf: '2026-11-21T12:00:00Z', want: [['一千八百', '1800']] },
  { g: 'C', q: '我找七姐修什么', asOf: '2026-11-21T12:00:00Z', want: [['猫猫游戏']] },

  // D 提问不落卡（问题本身不该当事实回灌）
  { g: 'D', q: '我说我现在再给你改善记忆呢，你记得下午都说过什么了吗', asOf: '2026-11-18T10:35:00Z', want: [['感冒'], ['吃饭', '吃的']], forbid: ['记得下午都说过什么'] },
  { g: 'D', q: '我那天为什么没下去吃饭', asOf: '2026-11-18T12:40:00Z', want: [['画笔'], ['室友', '带饭']] },

  // E 边界 / 易混
  { g: 'E', q: '我说过不想定死吗', asOf: '2026-11-21T12:00:00Z', want: [['不想定死']] },
  { g: 'E', q: '我答应过你聊到什么时候', asOf: '2026-11-21T12:00:00Z', want: [['扛不住']] },
];

function withNow(iso, fn) {
  const orig = Date.now;
  const t = Date.parse(iso);
  Date.now = () => t;
  try { return fn(); } finally { Date.now = orig; }
}

async function topicBlock(q) {
  try { await prefetchVectorSims(q.q); } catch {}
  const raw = withNow(q.asOf, () => relatedMemorySuffix({
    key: OWNER_KEY,
    text: q.q,
    cfg,
    paths: { json: CARD },
    log: () => {},
  }));
  return String(raw || '').replace(/^\n+/, '').trim();
}

const hasAll = (text, groups) => groups.every((g) => g.some((t) => text.includes(t)));
const hasAny = (text, list) => (list || []).some((t) => text.includes(t));

const rows = [];
for (const q of QUESTIONS) {
  const topic = await topicBlock(q);
  const ctx = cardText + '\n' + topic;
  const tPass = hasAll(topic, q.want) && !hasAny(topic, q.forbid);
  const cPass = hasAll(ctx, q.want) && !hasAny(ctx, q.forbid);
  rows.push({ ...q, topic, tPass, cPass, lines: topic ? topic.split('\n').length - 1 : 0 });
}

// ── 审计 ─────────────────────────────────────────────────────────────
const card = JSON.parse(fs.readFileSync(CARD, 'utf8'));
const recs = card.records || [];
const qish = recs.filter((r) => {
  const t = String(r.text || '');
  return /[？?]\s*$/.test(t) || /(吗|嘛)[。！!]?\s*$/.test(t) || /你还记得|你记得|记不记得|你还记不记得/.test(t);
});
const qInPrompt = qish.filter((r) => {
  const t = String(r.text || '').replace(/\s+/g, ' ').trim();
  return t.length >= 8 && cardText.includes(t.slice(0, 16));
});
let vecN = 0;
try { vecN = (JSON.parse(fs.readFileSync(path.join(STATE, 'memory-vectors.json'), 'utf8')).items || []).length; } catch {}

const tScore = rows.filter((r) => r.tPass).length;
const cScore = rows.filter((r) => r.cPass).length;

const LINE = '─'.repeat(72);
console.log(LINE);
console.log(`mem-bench  ${new Date().toISOString()}  cards=${recs.length}  promptQQ=${Buffer.byteLength(cardText)}B  vectors=${vecN}`);
console.log(`topic 分 ${tScore}/20   context 分（卡+按句召回） ${cScore}/20`);
console.log(LINE);
for (const r of rows) {
  const tag = `${r.tPass ? 'T✓' : 'T✗'} ${r.cPass ? 'C✓' : 'C✗'}`;
  console.log(`${String(r.g)} ${tag}  ${r.q}`);
  if (!r.cPass) {
    const missW = r.want.filter((g) => !g.some((t) => (cardText + '\n' + r.topic).includes(t))).map((g) => g.join('|'));
    const hitF = (r.forbid || []).filter((t) => (cardText + '\n' + r.topic).includes(t));
    const why = [missW.length ? `缺:${missW.join(' ')}` : '', hitF.length ? `混入:${hitF.join(' ')}` : ''].filter(Boolean).join('  ');
    console.log(`     └ ${why}`);
  }
}
console.log(LINE);
console.log(`审计：提问式记录 ${qish.length} 条（进入 QQ 卡 ${qInPrompt.length} 条）；向量 ${vecN} 条 / 卡片 ${recs.length} 条；pinned ${recs.filter((r) => r.pinned).length}；superseded ${recs.filter((r) => r.supersededBy).length}`);
if (qInPrompt.length) {
  console.log('进入 QQ 卡的提问式记录（前 5 条）：');
  for (const r of qInPrompt.slice(0, 5)) console.log(`  - ${String(r.text || '').slice(0, 60)}`);
}
console.log(LINE);

const result = {
  at: new Date().toISOString(),
  cards: recs.length,
  vectors: vecN,
  topicScore: tScore,
  contextScore: cScore,
  audit: {
    questionLike: qish.length,
    questionInPrompt: qInPrompt.length,
    pinned: recs.filter((r) => r.pinned).length,
    superseded: recs.filter((r) => r.supersededBy).length,
    promptQqBytes: Buffer.byteLength(cardText),
  },
  rows: rows.map((r) => ({
    group: r.g, q: r.q, asOf: r.asOf,
    topicPass: r.tPass, contextPass: r.cPass, lines: r.lines,
    topic: r.topic,
  })),
};
fs.mkdirSync(STATE, { recursive: true });
fs.writeFileSync(path.join(STATE, 'mem-bench-last.json'), JSON.stringify(result, null, 2), 'utf8');
console.log(`结果快照：${path.join(STATE, 'mem-bench-last.json')}`);

const minArg = process.argv.find((a) => a.startsWith('--min='));
if (minArg) {
  const min = Number(minArg.split('=')[1] || 0);
  if (cScore < min) { console.error(`context 分 ${cScore} < --min=${min}`); process.exit(1); }
}
if (process.argv.includes('--json')) console.log(JSON.stringify(result));

