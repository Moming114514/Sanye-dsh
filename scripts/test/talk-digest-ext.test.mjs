// 谈心归档扩展单测：到点只跑一次 / key 递增 / importance=80 / save 调用 / 摘要 null 兜底。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createTalkDigest } from '../../src/ext/talk-digest.js';
import { createEmptyCard, addMemoryRecord } from '../../src/memory-card.js';

const socialDir = fs.mkdtempSync(path.join(os.tmpdir(), 'talk-digest-social-'));
const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'talk-digest-state-'));
process.env.SURFCORE_STATE_DIR = socialDir;
process.env.DSH_STATE_DIR = stateDir;
process.env.FREEAI_CONFIG = path.join(stateDir, 'missing-freeai.json');

const base = Date.parse('2026-11-13T20:00:00+08:00');
const mkConv = (offset = 0) => ({
  recentMessages: Array.from({ length: 8 }, (_, i) => ({
    at: base + offset + i * 1000,
    plain: i === 7 ? '我最近压力好大' : '普通聊天 ' + i,
  })),
});

const socialFile = path.join(socialDir, 'social-v2.json');
fs.writeFileSync(socialFile, JSON.stringify({ conversations: { 'private:1': mkConv(0) } }));

let clock = Date.parse('2026-11-13T23:50:00+08:00');
const card = createEmptyCard(clock);
let saves = 0;
const ext = createTalkDigest({
  cfg: { socialV2: { talkDigest: { enabled: true, hour: 23, minute: 50, maxSegments: 4, minMessages: 6 } }, memoryCard: {} },
  log: () => {},
  memory: { addMemoryRecord },
  save: () => { saves += 1; },
  getCard: () => card,
  now: () => clock,
});

const r1 = await ext.tick();
assert.equal(r1.archived, 1);
assert.deepEqual(r1.keys, ['谈心-2026-11-13-1']);
assert.equal(saves, 1);
const rec = card.records[0];
assert.equal(rec.importance, 80);
assert.equal(rec.source, 'talk-digest');
assert.ok(rec.detail.includes('他讲了：'), '摘要为 null 时应走本地兜底');

const r2 = await ext.tick();
assert.equal(r2, null);
assert.equal(saves, 1);

fs.writeFileSync(socialFile, JSON.stringify({ conversations: { 'private:2': mkConv(60000) } }));
clock += 60 * 1000;
const r3 = await ext.runOnce();
assert.deepEqual(r3.keys, ['谈心-2026-11-13-2']);
assert.equal(card.records.length, 2);

const progress = JSON.parse(fs.readFileSync(path.join(stateDir, 'talk-digest.json'), 'utf8'));
assert.equal(progress.lastRunDay, '2026-11-13');
assert.deepEqual(progress.lastKeys, ['谈心-2026-11-13-2']);

console.log('TALK_DIGEST_EXT_OK');
