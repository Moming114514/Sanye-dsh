// mem-rank.js —— 检索融合排序（Generative Agents + 混合检索）
//
// 参考：
//   · Generative Agents (Park et al., 2023)：score = α·recency + β·importance + γ·relevance，
//     recency 用 0.995^小时数（论文里的 decay）。
//   · 混合检索（mem0 / Graphiti 的实践）：关键词命中 + 向量相似度 + 时间新鲜度，
//     本项目按 SANYE §5.1 已拍板的权重 0.4 / 0.4 / 0.2。
//
// 纯函数，不读磁盘。

import { recencyScore, hoursBetween, toMs, isActiveRecord, isValidAt } from './mem-time.js';

export const FUSION_WEIGHTS = Object.freeze({ keyword: 0.4, vector: 0.4, recency: 0.2 });

/** 中文 bigram 集合；英文/数字按词切。 */
export function gramsOf(text) {
  const s = String(text || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ');
  const out = new Set();
  for (const word of s.split(/\s+/).filter(Boolean)) {
    if (/^[a-z0-9]+$/.test(word) && word.length > 2) out.add(word);
    const chars = Array.from(word);
    for (let i = 0; i + 1 < chars.length; i += 1) out.add(chars[i] + chars[i + 1]);
  }
  return out;
}

/** 关键词相关度：查询 bigram 被记录覆盖的比例 ∈ [0,1]。 */
export function keywordScore(queryGrams, recordText) {
  const q = queryGrams instanceof Set ? queryGrams : gramsOf(queryGrams);
  if (!q.size) return 0;
  const r = gramsOf(recordText);
  let hit = 0;
  for (const g of q) if (r.has(g)) hit += 1;
  return hit / q.size;
}

/** 三个分量融合。 */
export function fuseScores({ keyword = 0, vector = 0, recency = 0, importance = 0 } = {}) {
  const clamp = (v) => Math.min(1, Math.max(0, Number(v) || 0));
  const base =
    FUSION_WEIGHTS.keyword * clamp(keyword) +
    FUSION_WEIGHTS.vector * clamp(vector) +
    FUSION_WEIGHTS.recency * clamp(recency);
  // importance 只做小幅排序修正（GA 的 importance 项），不改变 0.4/0.4/0.2 的主权重。
  const importanceBoost = 0.05 * clamp(importance / 100);
  return base + importanceBoost;
}

/**
 * 对单条记录打分。
 * @param {object} record 记忆卡记录
 * @param {object} ctx { asOf, queryGrams, vectorSim, now }
 */
export function scoreRecord(record, { asOf = Date.now(), queryGrams = new Set(), vectorSim = 0 } = {}) {
  const at = Number(asOf);
  if (!isActiveRecord(record, at) || !isValidAt(record, at)) return null;
  const seen = toMs(record.lastSeenAt, toMs(record.createdAt, at));
  const hoursAgo = Math.max(0, hoursBetween(seen, at));
  const rec = recencyScore(hoursAgo);
  const kw = keywordScore(queryGrams, `${record.title || ''} ${record.text || ''}`);
  const importance = Number(record.importance) || 0;
  return {
    id: record.id,
    keyword: kw,
    vector: Math.min(1, Math.max(0, Number(vectorSim) || 0)),
    recency: rec,
    hoursAgo,
    importance,
    score: fuseScores({ keyword: kw, vector: Math.min(1, Math.max(0, Number(vectorSim) || 0)), recency: rec, importance }),
    record,
  };
}

/** 批量排序，返回降序数组。vectorSims 可按 id 传入。 */
export function rankRecords(records, { asOf = Date.now(), query = '', vectorSims = {} } = {}) {
  const queryGrams = gramsOf(query);
  const out = [];
  for (const record of Array.isArray(records) ? records : []) {
    const sim = vectorSims[record.id] ?? vectorSims[record.key] ?? 0;
    const hit = scoreRecord(record, { asOf, queryGrams, vectorSim: sim });
    if (hit) out.push(hit);
  }
  out.sort((a, b) => b.score - a.score || b.importance - a.importance);
  return out;
}
