import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';
import { createRecallLog } from '../../src/lib/recall-log.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'recall-log-'));
const logs = [];
const log = (m) => logs.push(String(m));

// 1) 缓存写入 + 查询命中
const r = createRecallLog({ stateDir: tmp, log, maxPerGroup: 3 });
r.cacheMessage({ gid: 'g1', msgId: 'm1', userId: 'u1', name: '甲', text: '第一条', at: 1 });
r.cacheMessage({ gid: 'g1', msgId: 'm2', userId: 'u2', name: '乙', text: '第二条', at: 2 });
assert.equal(r.findMessage('g1', 'm1').text, '第一条');
assert.equal(r.findMessage('g1', 'nope'), null);

// 2) 去重：同 msgId 覆盖，不新增
r.cacheMessage({ gid: 'g1', msgId: 'm1', userId: 'u1', name: '甲', text: '第一条(改)', at: 3 });
assert.equal(r.findMessage('g1', 'm1').text, '第一条(改)');
const cacheLines = fs.readFileSync(path.join(tmp, 'msg-cache.jsonl'), 'utf8').trim().split('\n');
assert.equal(cacheLines.length, 2, 'dedupe should not append a second m1 line');

// 3) 每组上限：只留最新 3 条
r.cacheMessage({ gid: 'g1', msgId: 'm3', text: '3', at: 4 });
r.cacheMessage({ gid: 'g1', msgId: 'm4', text: '4', at: 5 });
assert.equal(r.findMessage('g1', 'm1') && r.findMessage('g1', 'm1').text, '第一条(改)', 'm1 still in cache before trim');
r.cacheMessage({ gid: 'g1', msgId: 'm5', text: '5', at: 6 });
assert.equal(r.findMessage('g1', 'm1'), null, 'oldest should be evicted');
assert.equal(r.findMessage('g1', 'm5').text, '5');

// 4) 撤回落盘 + 未命中 text=null
r.appendRecall({ at: 100, gid: 'g1', userId: 'u2', operatorId: 'u2', msgId: 'm5', text: r.findMessage('g1', 'm5')?.text ?? null });
r.appendRecall({ at: 101, gid: 'g1', userId: 'u3', operatorId: '', msgId: 'x9', text: null });
let rows = r.readRecalls(10);
assert.equal(rows.length, 2);
assert.equal(rows[0].msgId, 'x9', 'newest first');
assert.equal(rows[0].text, null);
assert.equal(rows[1].text, '5');

// 5) 轮转
const rot = createRecallLog({ stateDir: tmp, log, maxBytes: 120, keep: 2 });
for (let i = 0; i < 10; i += 1) rot.appendRecall({ at: 200 + i, gid: 'g1', msgId: `r${i}`, text: 'padding-padding' });
assert.ok(fs.existsSync(path.join(tmp, 'recall-log.jsonl.1')), 'should rotate to .1');

// 6) 写失败不抛
const bad = createRecallLog({ stateDir: '/dev/null/nope', log });
assert.equal(bad.cacheMessage({ gid: 'g', msgId: 'm', text: 'x' }), false);
assert.equal(bad.appendRecall({ gid: 'g', msgId: 'm', text: 'x' }), false);
assert.ok(logs.some((m) => m.includes('缓存写入失败')));
assert.ok(logs.some((m) => m.includes('记录写入失败')));

fs.rmSync(tmp, { recursive: true, force: true });
console.log('RECALL_LOG_OK');
