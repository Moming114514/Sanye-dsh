// mem-snapshot.mjs —— 看「这句话会让她回忆起什么」
// 用法：node scripts/mem-snapshot.mjs "你明天几点上课"
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { searchEpisodes } from '../src/ext/episodes.js';
import { queryTop } from '../src/lib/memory-vectors.js';

const q = process.argv.slice(2).join(' ').trim();
if (!q) { console.log('用法: node scripts/mem-snapshot.mjs "查询语句"'); process.exit(1); }
const DSH_HOME = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
const STATE = path.join(DSH_HOME, 'surfcore', 'state');
const MEM = path.join(DSH_HOME, 'surfcore', 'characters', 'char-mvugwthv', 'memory');

function bigrams(s) {
  const t = String(s).replace(/\s+/g, '');
  const out = [];
  for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2));
  return out;
}

// 1) 往事原文（episodes）
let eps = [];
try { eps = searchEpisodes({ dir: MEM, query: q, k: 3, days: 45 }) || []; } catch (e) { console.log('episodes 检索失败', e.message); }

// 2) 向量相似
let vec = [];
try { vec = await queryTop(q, { stateDir: STATE, k: 5, threshold: 0.42 }) || []; } catch (e) { console.log('向量检索失败', e.message); }

// 3) 记忆卡（话题 bigram）
let card = [];
try {
  const c = JSON.parse(fs.readFileSync(path.join(MEM, 'memory-card.json'), 'utf8'));
  const qb = new Set(bigrams(q));
  const recs = (c.records || []).filter((r) => r && r.text && !r.supersededBy);
  card = recs.map((r) => {
    const tb = bigrams(r.text);
    let hit = 0;
    for (const b of tb) if (qb.has(b)) hit++;
    return { text: String(r.text), score: +(hit / Math.max(8, qb.size)).toFixed(3), pinned: !!r.pinned };
  }).filter((x) => x.score >= 0.12).sort((a, b) => b.score - a.score).slice(0, 5);
} catch (e) { console.log('记忆卡读取失败', e.message); }

console.log(`\n查询：${q}\n${'='.repeat(60)}`);
console.log(`\n[往事原文] ${eps.length} 条`);
for (const e of eps) console.log('  -', String(e.user || e.text || '').slice(0, 60), '→', String(e.assistant || '').slice(0, 50));
console.log(`\n[向量相似] ${vec.length} 条`);
for (const v of vec) console.log('  -', Number(v.score).toFixed(3), String(v.text).slice(0, 70));
console.log(`\n[记忆卡命中] ${card.length} 条`);
for (const c of card) console.log('  -', c.score, c.pinned ? '★' : ' ', String(c.text).slice(0, 70));
const total = eps.length + vec.length + card.length;
console.log(`\n共 ${total} 条候选；实际注入规则：去重 + 最多 14 条`);