import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import createQzonePost, { manifest, inWindow, east8Day } from '../../src/ext/qzone-post.js';

const DAY = '2026-11-14';
const OWNER = '3160624852';
const ts = (h, m) => Date.UTC(2026, 10, 14, h - 8, m);

function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qzone-post-'));
  return dir;
}

function setup(dir, { tech = [], social = {}, mood = 70, owner = OWNER } = {}) {
  fs.writeFileSync(path.join(dir, 'tech-notes.json'), JSON.stringify({ items: tech }));
  fs.writeFileSync(path.join(dir, 'social-v2.json'), JSON.stringify({ conversations: social }));
  const logs = [];
  const calls = [];
  const ext = createQzonePost({
    cfg: { ownerQQ: owner, socialV2: { qzonePost: { enabled: true, moodMin: 60 } } },
    log: (m) => logs.push(m),
    deliverPrompt: (key, prompt, opts) => {
      calls.push({ key, prompt, opts });
      return { ok: true };
    },
    stateDir: dir,
    techNotesFile: path.join(dir, 'tech-notes.json'),
    socialV2File: path.join(dir, 'social-v2.json'),
    now: () => current,
    getMood: () => ({ values: { happy: mood, excited: 10 } }),
  });
  return { ext, logs, calls };
}

let current = ts(20, 30);

// 1) 窗口外
{
  const dir = sandbox();
  current = ts(19, 0);
  const { ext, calls } = setup(dir);
  assert.equal(ext.runOnce().reason, 'window');
  assert.equal(calls.length, 0);
}

// 2) 今天已发
{
  const dir = sandbox();
  fs.writeFileSync(path.join(dir, 'qzone-post.json'), JSON.stringify({ day: DAY, count: 1, lastAt: ts(20, 0) }));
  current = ts(20, 30);
  const { ext, calls } = setup(dir, { tech: [{ title: '今天的笔记', at: ts(15, 0) }] });
  assert.equal(ext.runOnce().reason, 'done');
  assert.equal(calls.length, 0);
}

// 3) 无素材
{
  const dir = sandbox();
  current = ts(20, 30);
  const { ext, logs, calls } = setup(dir);
  assert.equal(ext.runOnce().reason, 'no-material');
  assert.ok(logs.some((l) => l.includes('[说说] 今日无素材，跳过')));
  assert.equal(calls.length, 0);
}

// 4) 心情不足
{
  const dir = sandbox();
  current = ts(20, 30);
  const { ext, calls } = setup(dir, { tech: [{ title: '今天的笔记', at: ts(15, 0) }], mood: 20 });
  assert.equal(ext.runOnce().reason, 'mood');
  assert.equal(calls.length, 0);
}

// 5) 正常触发一次（tech-notes 素材）
{
  const dir = sandbox();
  current = ts(20, 30);
  const { ext, logs, calls } = setup(dir, { tech: [{ title: '今天第一次把 DSH 插件链路跑通', at: ts(15, 0) }] });
  const r = ext.runOnce();
  assert.equal(r.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].key, `private:${OWNER}`);
  assert.equal(calls[0].opts.reason, 'qzone-post');
  assert.ok(calls[0].prompt.includes('ugcRight=64'));
  assert.ok(calls[0].prompt.includes('[SKIP]'));
  assert.ok(logs.some((l) => l.includes('[说说] 今日机会已给（第 1 次）')));
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'qzone-post.json'), 'utf8'));
  assert.equal(saved.day, DAY);
  assert.equal(saved.count, 1);
  // 同一天再 tick 不再给
  assert.equal(ext.tick().reason, 'done');
  assert.equal(calls.length, 1);
}

// 6) 没素材时用当天最长的一条非 self 聊天
{
  const dir = sandbox();
  current = ts(20, 30);
  const social = {
    'group:1': {
      recentMessages: [
        { text: '短', plain: '短', time: ts(18, 0), isSelf: false },
        { text: '今天把那台旧电脑的系统重装了一遍，顺手换了一块固态，开机快多了', plain: '今天把那台旧电脑的系统重装了一遍，顺手换了一块固态，开机快多了', time: ts(18, 5), isSelf: false },
        { text: '不该选这个，太长了', plain: '不该选这个，太长了', time: ts(18, 9), isSelf: true },
      ],
    },
  };
  const { ext, calls } = setup(dir, { social });
  assert.equal(ext.runOnce().ok, true);
  assert.ok(calls[0].prompt.includes('今天把那台旧电脑的系统重装了一遍'));
}

// 7) 窗口边界与日切
assert.equal(inWindow(ts(20, 0)), true);
assert.equal(inWindow(ts(21, 59)), true);
assert.equal(inWindow(ts(22, 0)), false);
assert.equal(east8Day(ts(0, 10)), DAY);

console.log('QZONE_POST_OK');

