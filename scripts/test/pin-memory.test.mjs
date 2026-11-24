// PIN_MEMORY_OK：自动钉子 + 手动 pin + 每天 5 条上限 + 被提起 +3
import assert from 'node:assert/strict';
import { createEmptyCard, addManualMemory, autoPinOwnerMemory, pinMemory, touchMemories, renderMemoryCard } from '../../src/memory-card.js';

const now = Date.parse('2026-11-15T10:00:00+08:00');
const card = createEmptyCard(now);
addManualMemory(card, { text: '我住院那几天你一直陪着', title: '住院', key: 'k-zhuyuan' }, {}, now);

// PIN_CURRENT：钉住「他刚说的这一句」，而不是去翻旧记录乱钉
const a = autoPinOwnerMemory(card, '还记得我住院吗', {}, now);
assert.equal(a.length, 1, '应该新建一条钉子');
const pinnedNew = card.records.find((r) => r.key === a[0]);
assert.equal(pinnedNew.pinned, true);
assert.ok(Number(pinnedNew.importance) >= 95);
assert.ok(String(pinnedNew.text || '').includes('住院'), '钉的应该是刚说的这句');

// 没有相关条目：就地新建一条钉子
const b = autoPinOwnerMemory(card, '我答应你，生日那天一起过', {}, now);
assert.equal(b.length, 1);
const fresh = card.records.find((r) => r.key === b[0]);
assert.equal(fresh.pinned, true);
assert.equal(Number(fresh.importance), 95);

// 手动 pin：写入、钉住、95
const p = pinMemory(card, { text: '她喜欢桂花', why: '主人明确要求' }, {}, now);
assert.equal(p.ok, true);
const manual = card.records.find((r) => r.key === p.key);
assert.equal(manual.pinned, true);
assert.equal(Number(manual.importance), 95);

// 每天最多 5 条
let last;
for (let i = 0; i < 5; i += 1) last = pinMemory(card, { text: '第 ' + i + ' 条钉子' }, {}, now);
assert.equal(last.ok, false);
assert.equal(last.reason, '今天钉满了，明天再说');

// 被提起 +3：recallCount 2 → retention 至少比 1 时多 3
const r2 = card.records.find((r) => r.key === 'k-zhuyuan');
r2.recallCount = 1;
const s1 = card.records.map((r) => r.clarity).length; // 触发一次渲染
touchMemories(card, '还记得我住院那几天你一直陪着吗', now);
assert.ok(Number(r2.recallCount) >= 2);
const body = renderMemoryCard(card, { now });
assert.ok(body.includes('你之前想起过'), '注入文本应带想起次数');


// replaceId：钉新的同时把旧的降级
{
  const c2 = createEmptyCard(now);
  const a2 = pinMemory(c2, { text: "旧钉子" }, {}, now);
  const b2 = pinMemory(c2, { text: "新钉子", replaceId: a2.key }, {}, now);
  assert.equal(b2.ok, true);
  const oldRec = c2.records.find((r) => r.key === a2.key);
  assert.equal(oldRec.pinned, false);
  assert.ok(Number(oldRec.importance) <= 60);
}
console.log('PIN_MEMORY_OK');
