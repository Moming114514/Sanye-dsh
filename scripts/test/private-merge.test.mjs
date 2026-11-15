import assert from 'node:assert/strict';
import { createPrivateMerger } from '../../src/lib/private-merge.js';

// 假时钟 + 假定时器
let clock = 0;
const timers = [];
const setTimer = (fn, ms) => { const t = { fn, at: clock + ms, id: timers.length + 1 }; timers.push(t); return t.id; };
const clearTimer = (id) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers[i].at = Infinity; };
const advance = (ms) => {
  const target = clock + ms;
  for (;;) {
    const due = timers.filter((t) => t.at <= target).sort((a, b) => a.at - b.at)[0];
    if (!due) break;
    clock = due.at;
    timers.splice(timers.indexOf(due), 1);
    due.fn();
  }
  clock = target;
};

// 1) 300ms 内两条 → 只唤醒 1 次，且含 2 条
{
  clock = 0; timers.length = 0;
  const wakes = [];
  const m = createPrivateMerger({ windowMs: 4000, now: () => clock, setTimer, clearTimer });
  m.push('private:1', '在吗', (texts) => wakes.push(texts));
  advance(300);
  m.push('private:1', '我有件事想说', (texts) => wakes.push(texts));
  advance(4300);
  assert.equal(wakes.length, 1);
  assert.deepEqual(wakes[0], ['在吗', '我有件事想说']);
}

// 2) 间隔 5 秒 → 唤醒 2 次
{
  clock = 0; timers.length = 0;
  const wakes = [];
  const m = createPrivateMerger({ windowMs: 4000, now: () => clock, setTimer, clearTimer });
  m.push('private:1', '第一句', (texts) => wakes.push(texts));
  advance(5000);
  m.push('private:1', '第二句', (texts) => wakes.push(texts));
  advance(4000);
  assert.equal(wakes.length, 2);
  assert.deepEqual(wakes[0], ['第一句']);
  assert.deepEqual(wakes[1], ['第二句']);
}

// 3) 群聊不启用：不同 key 互不影响，且调用方只对 private 挂窗口（这里验证 key 隔离）
{
  clock = 0; timers.length = 0;
  const wakes = [];
  const m = createPrivateMerger({ windowMs: 4000, now: () => clock, setTimer, clearTimer });
  m.push('private:1', 'a', (texts) => wakes.push(['p', texts]));
  m.push('group:9', 'b', (texts) => wakes.push(['g', texts]));
  advance(4000);
  assert.equal(wakes.length, 2);
}

// 4) cancel 后不再唤醒
{
  clock = 0; timers.length = 0;
  const wakes = [];
  const m = createPrivateMerger({ windowMs: 4000, now: () => clock, setTimer, clearTimer });
  m.push('private:2', 'x', (texts) => wakes.push(texts));
  assert.equal(m.cancel('private:2'), true);
  advance(5000);
  assert.equal(wakes.length, 0);
}

console.log('PRIVATE_MERGE_OK');
