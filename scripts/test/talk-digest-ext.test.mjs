// 谈心归档扩展单测：PLAN_B 写 talk-digests.jsonl / 不改记忆卡 / 到点只跑一次 / 7 天前不进 talkLine。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createTalkDigest, recentTalkEntries } from '../../src/ext/talk-digest.js';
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
const talkFile = path.join(stateDir, 'talk-digests.jsonl');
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

const lines1 = fs.readFileSync(talkFile, 'utf8').split('\n').filter(Boolean);
assert.equal(lines1.length, 1, 'jsonl 应多一行');
const row1 = JSON.parse(lines1[0]);
assert.deepEqual(Object.keys(row1).sort(), ['at', 'day', 'key', 'seg', 'summary']);
assert.equal(row1.day, '2026-11-13');
assert.equal(row1.key, '谈心-2026-11-13-1');
assert.equal(row1.seg, 'private:1');
assert.ok(row1.at > 0);
assert.ok(String(row1.summary).length > 0);
assert.ok(String(row1.summary).includes('他讲了：'), '摘要为 null 时应走本地兜底');

assert.equal(card.records.length, 0, 'PLAN_B 不应再写记忆卡');
assert.equal(saves, 0, 'PLAN_B 不应再 save 记忆卡');

const r2 = await ext.tick();
assert.equal(r2, null);
assert.equal(fs.readFileSync(talkFile, 'utf8').split('\n').filter(Boolean).length, 1, '同日不应重复归档');

fs.writeFileSync(socialFile, JSON.stringify({ conversations: { 'private:2': mkConv(60000) } }));
clock += 60 * 1000;
const r3 = await ext.runOnce();
assert.deepEqual(r3.keys, ['谈心-2026-11-13-2'], 'key 应按 jsonl 里已有的最大序号递增');
assert.equal(fs.readFileSync(talkFile, 'utf8').split('\n').filter(Boolean).length, 2);

const progress = JSON.parse(fs.readFileSync(path.join(stateDir, 'talk-digest.json'), 'utf8'));
assert.equal(progress.lastRunDay, '2026-11-13');
assert.deepEqual(progress.lastKeys, ['谈心-2026-11-13-2']);

// 7 天前的条目不能进 talkLine
const oldAt = clock - 8 * 864e5;
fs.appendFileSync(talkFile, JSON.stringify({ day: '2026-11-05', key: '谈心-2026-11-05-1', at: oldAt, seg: 'private:9', summary: '很久以前的事' }) + '\n');
const recent = recentTalkEntries(talkFile, clock, { max: 2, days: 7 });
assert.equal(recent.length, 2, '最多 2 条');
assert.ok(recent.every((e) => !String(e.summary).includes('很久以前的事')), '7 天前的条目不进 talkLine');
assert.ok(recent.every((e) => String(e.summary).length > 0));

console.log('TALK_DIGEST_EXT_OK');
