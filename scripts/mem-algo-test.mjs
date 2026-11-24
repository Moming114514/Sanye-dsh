// 自测：双时间轴、融合排序、mem0 决策应用。不调模型、不读真实卡。
import assert from 'node:assert';
import { recencyScore, isActiveRecord, expireRecord, filterActive } from '../src/lib/mem-time.js';
import { fuseScores, rankRecords, gramsOf, keywordScore } from '../src/lib/mem-rank.js';
import { parseMemoryOps, applyMemoryOps, buildUpdateMemoryMessages } from '../src/lib/mem-decide.js';

// 1) recency：0.995^24
assert.ok(Math.abs(recencyScore(24) - Math.pow(0.995, 24)) < 1e-12);
assert.ok(recencyScore(0) === 1);

// 2) 融合：kw=1,vec=0,rec=0 -> 0.4
assert.ok(Math.abs(fuseScores({ keyword: 1, vector: 0, recency: 0 }) - 0.4) < 1e-9);
assert.ok(Math.abs(fuseScores({ keyword: 1, vector: 1, recency: 1 }) - 1) < 1e-9);

// 3) 关键词
const q = gramsOf('麦当劳');
assert.ok(keywordScore(q, '刚到麦当劳吃个午饭') > 0.5);
assert.ok(keywordScore(q, '今天晚上有课') === 0);

// 4) 过期过滤
const rec = { id: 'a', text: '我感冒了', createdAt: '2026-11-18T00:00:00.000Z', lastSeenAt: '2026-11-18T00:00:00.000Z' };
assert.ok(isActiveRecord(rec, Date.now()));
expireRecord(rec, { at: Date.now(), byId: 'b' });
assert.ok(!isActiveRecord(rec, Date.now()));
assert.ok(filterActive([rec]).length === 0);

// 5) 决策解析（围栏 JSON）
const raw = '```json\n{"memory":[{"id":"new","text":"他感冒好了","event":"ADD"},{"id":"a","text":"他感冒好了","event":"UPDATE","old_memory":"他感冒了"}]}\n```';
const ops = parseMemoryOps(raw);
assert.strictEqual(ops.length, 2);
assert.strictEqual(ops[0].event, 'ADD');

// 6) 决策应用
const card = { records: [{ id: 'a', text: '他感冒了', pinned: false, key: 'k1', createdAt: '2026-11-18T00:00:00.000Z', lastSeenAt: '2026-11-18T00:00:00.000Z', supersededBy: '' }] };
const stats = applyMemoryOps(card, ops, { now: Date.parse('2026-11-22T00:00:00.000Z'), validAt: Date.parse('2026-11-21T00:00:00.000Z') });
assert.strictEqual(stats.updated, 1);
assert.strictEqual(card.records[0].text, '他感冒好了');
assert.strictEqual(stats.added, 1);
assert.strictEqual(card.records.length, 2);

// 7) DELETE 只失效不物理删
const card2 = { records: [{ id: 'x', text: '旧计划', createdAt: '2026-11-18T00:00:00.000Z', supersededBy: '' }] };
applyMemoryOps(card2, [{ id: 'x', text: '', event: 'DELETE' }], { now: Date.now() });
assert.strictEqual(card2.records.length, 1);
assert.ok(card2.records[0].supersededBy);
assert.ok(card2.records[0].invalidAt);

// 8) 排序过滤已失效
const ranked = rankRecords(card2.records, { query: '旧计划' });
assert.strictEqual(ranked.length, 0);

// 9) prompt 组装
const msgs = buildUpdateMemoryMessages({ oldMemories: [{ id: 'a', text: '他感冒了' }], facts: ['他感冒好了'], today: '2026-11-22' });
assert.ok(msgs[1].content.includes('id=a'));
assert.ok(msgs[1].content.includes('他感冒好了'));

console.log('MEM_ALGO_TEST_PASS');
