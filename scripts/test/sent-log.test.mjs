import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';
import { createSentLog, appendSent, SENT_LOG_FILE } from '../../src/lib/sent-log.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sent-log-'));
const logs = [];
const sent = createSentLog({ stateDir: tmp, log: (m) => logs.push(m) });

// 1) 追加一行、字段齐全
assert.equal(sent.append({ at: 1700000000000, key: 'group:1', reason: 'atMention', text: '你好[CQ:face,id=1]', via: 'send' }), true);
const file = path.join(tmp, SENT_LOG_FILE);
const lines = fs.readFileSync(file, 'utf8').trim().split('\n');
assert.equal(lines.length, 1);
const row = JSON.parse(lines[0]);
assert.deepEqual(Object.keys(row).sort(), ['at', 'key', 'reason', 'text', 'via']);
assert.equal(row.at, 1700000000000);
assert.equal(row.key, 'group:1');
assert.equal(row.reason, 'atMention');
assert.equal(row.via, 'send');

// 2) 默认值兜底 + 连续追加
sent.append({ key: 'private:2' });
sent.append({ key: 'private:2', text: 'x', via: 'reply' });
const all = fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
assert.equal(all.length, 3);
assert.equal(typeof all[1].at, 'number');
assert.equal(all[1].via, 'send');

// 3) 轮转：把上限压到很小，触发 .1
const rot = createSentLog({ stateDir: tmp, maxBytes: 120, keep: 2, log: (m) => logs.push(m) });
for (let i = 0; i < 12; i += 1) rot.append({ key: 'group:9', text: `padding-${i}`, reason: 'wake' });
assert.ok(fs.existsSync(path.join(tmp, `${SENT_LOG_FILE}.1`)), 'should rotate to .1');
assert.ok(fs.statSync(file).size <= 120 * 4, 'current file should be small after rotation');

// 4) 写失败不抛错，只记日志
const bad = createSentLog({ stateDir: '/dev/null/nope', log: (m) => logs.push(m) });
let threw = false;
try {
  bad.append({ key: 'private:3', text: 'x' });
} catch (e) { threw = true; }
assert.equal(threw, false);
assert.ok(logs.some((m) => m.includes('[sent-log] 写入失败')), 'should log failure');

// 5) 一次性写法可用
assert.equal(appendSent({ key: 'group:5', text: 'ok' }, { stateDir: tmp }), true);

fs.rmSync(tmp, { recursive: true, force: true });
console.log('SENT_LOG_OK');
