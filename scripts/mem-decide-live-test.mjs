// 真实调用一次 mem0 决策链（不写真实记忆卡）：用于验证 prompt → JSON → 应用。
import fs from 'node:fs';
import path from 'node:path';
import { chatDirect } from '../src/llm-direct.js';
import { buildUpdateMemoryMessages, parseMemoryOps, applyMemoryOps } from '../src/lib/mem-decide.js';

const cfg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'config.json'), 'utf8'));
const card = {
  records: [
    { id: 'mem_a', text: '他11月18日感冒了，嗓子疼', createdAt: '2026-11-18T00:00:00.000Z', lastSeenAt: '2026-11-18T00:00:00.000Z', supersededBy: '', pinned: false, key: 'k_a' },
    { id: 'mem_b', text: '他11月17日在麦当劳吃了巨无霸和薯条', createdAt: '2026-11-17T00:00:00.000Z', lastSeenAt: '2026-11-17T00:00:00.000Z', supersededBy: '', pinned: false, key: 'k_b' },
    { id: 'mem_c', text: '他问：你还记得星期三的事情吗', createdAt: '2026-11-21T00:00:00.000Z', lastSeenAt: '2026-11-21T00:00:00.000Z', supersededBy: '', pinned: false, key: 'k_c' },
  ],
};
const facts = ['他11月18日说感冒已经完全好了', '他11月17日在麦当劳吃的是巨无霸、薯条和雪碧', '他问你还记得星期三的事情吗'];
const msgs = buildUpdateMemoryMessages({ oldMemories: card.records, facts, today: '2026-11-22' });
const r = await chatDirect({ messages: msgs, model: 'deepseek-chat', temperature: 0, maxTokens: 900 });
console.log('RAW:', String(r.text || '').slice(0, 600));
const ops = parseMemoryOps(r.text);
console.log('OPS:', JSON.stringify(ops));
const stats = applyMemoryOps(card, ops, { now: Date.now() });
console.log('STATS:', JSON.stringify(stats));
console.log('RECORDS:', card.records.map((x) => `${x.id}|${x.text}|sup=${x.supersededBy || '-'}`).join('\n'));
