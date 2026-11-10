import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';
import { createLargeSampler, LARGE_SAMPLE_DAILY_CAP } from '../../src/lib/large-sample.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'large-sample-'));
const file = path.join(tmp, 'large-sample.json');
const now = 1794068873372; // 固定时刻，避免跨日抖动
const day = new Date(now + 8 * 3600e3).toISOString().slice(0, 10);

function seed(count) {
  fs.writeFileSync(file, JSON.stringify({ 'group:1': { day, count, lastAt: now - 10 * 60 * 1000 } }));
}

// 1) 配 200：第 61 次仍放行
seed(60);
const s200 = createLargeSampler({ stateDir: tmp, now: () => now, maxPerDay: 200, log: () => {} });
assert.equal(s200.trySample('group:1', 1, () => 0), true, '61st should pass with cap 200');
const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
assert.equal(saved['group:1'].count, 61);

// 2) 未配：默认仍是 60，第 61 次被拒
seed(60);
const sDefault = createLargeSampler({ stateDir: tmp, now: () => now, log: () => {} });
assert.equal(sDefault.trySample('group:1', 1, () => 0), false, '61st should be blocked with default cap');
assert.equal(JSON.parse(fs.readFileSync(file, 'utf8'))['group:1'].count, 60);

// 3) setMaxPerDay 热更新
sDefault.setMaxPerDay(200);
assert.equal(sDefault.trySample('group:1', 1, () => 0), true, 'after setMaxPerDay(200) 61st should pass');
assert.equal(LARGE_SAMPLE_DAILY_CAP, 60);

// 4) 跨天清零
fs.writeFileSync(file, JSON.stringify({ 'group:1': { day: '2020-01-01', count: 999, lastAt: 0 } }));
assert.equal(s200.trySample('group:1', 1, () => 0), true, 'new day resets count');
assert.equal(JSON.parse(fs.readFileSync(file, 'utf8'))['group:1'].count, 1);

fs.rmSync(tmp, { recursive: true, force: true });
console.log('LARGE_SAMPLE_CFG_OK');
