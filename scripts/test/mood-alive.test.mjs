import assert from 'node:assert/strict';
import { MOODS, moodEvent, decayMood, detectMoodEvents, proactiveFactor } from '../../src/mood-lib.js';

const base = () => Object.fromEntries(MOODS.map((m) => [m.id, m.base]));
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

// 1) 事件加减分
{
  const v = base();
  moodEvent(v, 'praised');
  assert.equal(v.happy, 40); // 34 + 6
  const c = base();
  moodEvent(c, 'complimented');
  assert.equal(c.happy, 39); // 34 + 5
  const p = base();
  moodEvent(p, 'poked');
  assert.equal(p.curious, 35); // 32 + 3
  const w = base();
  moodEvent(w, 'watchedVideo');
  assert.equal(w.curious, 36); // 32 + 4
  const a = base();
  moodEvent(a, 'argued');
  assert.equal(a.happy, 26); // 34 - 8
  const i = base();
  moodEvent(i, 'ignored');
  assert.equal(i.happy, 30); // 34 - 4
  assert.equal(i.calm, 24); // 26 - 2
}

// 2) 事件识别
assert.deepEqual(detectMoodEvents('谢谢，这个真靠谱'), ['praised']);
assert.deepEqual(detectMoodEvents('[拍一拍] 拍了拍你'), ['poked']);
assert.deepEqual(detectMoodEvents('这个 B 站视频讲得不错'), ['watchedVideo']);
assert.deepEqual(detectMoodEvents('哦'), ['ignored']);

// 3) 回落：每小时 2%，3 小时掉掉约 6% 的差距
{
  const t0 = 1_760_000_000_000;
  const st = { values: { ...base(), happy: 100, excited: 60 }, lastDecayAt: t0 };
  decayMood(st, t0 + 3 * 3600 * 1000);
  const happyGap = 100 - 34;
  assert.ok(near((100 - st.values.happy) / happyGap, 0.06, 1e-9), `happy 掉了 ${(100 - st.values.happy) / happyGap}`);
  assert.ok(near((60 - st.values.excited) / (60 - 30), 0.06, 1e-9));
  // 低于基线不拉高
  assert.ok(st.values.happy > 34);
  const low = { values: { ...base(), happy: 20 }, lastDecayAt: t0 };
  decayMood(low, t0 + 3 * 3600 * 1000);
  assert.equal(low.values.happy, 20);
  // 1 分钟后基本不动
  const st2 = { values: { ...base(), happy: 100 }, lastDecayAt: t0 };
  decayMood(st2, t0 + 60 * 1000);
  assert.ok(st2.values.happy > 99.9);
}

// 4) 行为联动
{
  assert.equal(proactiveFactor({ values: { happy: 30, excited: 30 } }), 0.5);
  assert.equal(proactiveFactor({ values: { happy: 70, excited: 70 } }), 1);
  assert.equal(proactiveFactor({ happy: 30, excited: 30 }, { socialV2: { proactive: { lowMoodBelow: 50, lowMoodFactor: 0.3 } } }), 0.3);
  assert.equal(proactiveFactor({ values: { happy: 40, excited: 40 } }), 1); // 均值 40 不算「低于」
}

console.log('MOOD_ALIVE_OK');


