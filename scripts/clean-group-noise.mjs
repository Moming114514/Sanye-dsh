// 2026-11-23：把记忆卡里「群聊里别人的闲聊」标记为失效（只标记，不删除）。
// 用法：
//   node scripts/clean-group-noise.mjs            # 只统计
//   node scripts/clean-group-noise.mjs --apply    # 真写盘（自动备份）
import fs from 'node:fs';
import path from 'node:path';

const HOME = process.env.HOME || process.env.USERPROFILE || '/home/dsh';
const CARD = process.env.SURFCORE_MEMCARD
  || path.join(HOME, '.dsh/surfcore/characters/char-mvugwthv/memory/memory-card.json');
const APPLY = process.argv.includes('--apply');

const raw = fs.readFileSync(CARD, 'utf8');
const card = JSON.parse(raw);
const recs = card.records || [];

const isGroupNoise = (r) => {
  const ck = String(r.conversationKey || '');
  const tags = Array.isArray(r.tags) ? r.tags : [];
  if (!ck.startsWith('group:')) return false;
  if (r.isOwner === true) return false;
  if (tags.includes('owner')) return false;
  if (String(r.source || '') === 'qq-self') return false; // 她在群里说的话留着
  if (r.supersededBy) return false;
  return true;
};

const hits = recs.filter(isGroupNoise);
const byDay = {};
for (const r of hits) {
  const d = String(r.createdAt || '').slice(0, 10) || 'unknown';
  byDay[d] = (byDay[d] || 0) + 1;
}
const imps = hits.map((r) => Number(r.importance) || 0);
const avg = imps.length ? (imps.reduce((a, b) => a + b, 0) / imps.length).toFixed(1) : '0';

console.log('卡总条数:', recs.length);
console.log('命中群聊噪声:', hits.length, '| 平均 importance:', avg);
console.log('按天:', Object.entries(byDay).sort().map(([d, n]) => `${d}=${n}`).join(' '));
console.log('样例:');
for (const r of hits.slice(0, 6)) {
  console.log('  -', String(r.text || '').slice(0, 50).replace(/\s+/g, ' '), '| imp', r.importance, '|', r.conversationKey);
}

if (!APPLY) {
  console.log('\n(dry-run) 加 --apply 才写盘');
  process.exit(0);
}

const now = new Date().toISOString();
for (const r of hits) {
  r.supersededBy = 'group-noise';
  r.supersededAt = now;
  r.supersededReason = 'group-noise';
}
const bak = `${CARD}.bak-groupnoise-${Date.now()}`;
fs.copyFileSync(CARD, bak);
fs.writeFileSync(CARD, JSON.stringify(card, null, 2), 'utf8');
console.log('\n已写盘 | 备份:', bak.split('/').pop());
console.log('标记后卡条数:', card.records.length);
