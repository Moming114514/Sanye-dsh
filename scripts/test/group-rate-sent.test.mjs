// 群频率：只有真的发出去才计数；wakeGate 放行只记尝试时间。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'group-rate-'));
process.env.SURFCORE_STATE_DIR = dir;
const gr = await import('../../src/ext/group-rate.js');

const key = 'group:10001';
let t = Date.parse('2026-11-14T10:00:00+08:00');

// 1) 连续 20 次 wakeGate 放行（每次隔 7 分钟，越过 normal 的 6 分钟 minGap）→ count 仍为 0
for (let i = 0; i < 20; i += 1) {
  t += 7 * 60 * 1000;
  const r = gr.default.wakeGate({ key, reason: 'sample', now: t });
  assert.equal(r, true, `第 ${i + 1} 次应放行：${JSON.stringify(r)}`);
}
let rate = gr.groupRates().find((x) => x.gid === '10001');
assert.equal(rate.count, 0, '放行不应计数');

// 2) 调 3 次 noteSent → count=3，lastSentAt 更新
for (let i = 0; i < 3; i += 1) gr.noteSent('10001', t + i);
rate = gr.groupRates().find((x) => x.gid === '10001');
assert.equal(rate.count, 3);
assert.ok(rate.lastSentAt > 0);

// 3) count 到 perDay 后 wakeGate 拒（自定义 perDay=3，并放开 minGap）
gr.setGroupCustom('10001', { perDay: 3, minGapMin: 0 });
t += 7 * 60 * 1000;
const blocked = gr.default.wakeGate({ key, reason: 'sample', now: t });
assert.ok(blocked && blocked.allow === false, '到顶应拒绝');
assert.match(blocked.reason, /今天已 3\/3 句/);

// 4) minGap 仍按 lastAt 生效：两次尝试间隔 1 分钟（normal 6 分钟）
const key2 = 'group:10002';
const t2 = t + 60 * 60 * 1000;
assert.equal(gr.default.wakeGate({ key: key2, reason: 'sample', now: t2 }), true);
const gap = gr.default.wakeGate({ key: key2, reason: 'sample', now: t2 + 60 * 1000 });
assert.ok(gap && gap.allow === false, '间隔不足应拒绝');
assert.match(gap.reason, /最小间隔/);

console.log('GROUP_RATE_SENT_OK');
