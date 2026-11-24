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

// 3) 回落：双向回归，半衰期 1.5 小时（MOOD_DECAY2）
{
  const t0 = 1_760_000_000_000;
  const half = Math.pow(0.5, 3 / 1.5); // 3 小时后还剩 25% 差距
  const st = { values: { ...base(), happy: 100, excited: 60 }, lastDecayAt: t0 };
  decayMood(st, t0 + 3 * 3600 * 1000);
  assert.ok(near(st.values.happy, 34 + (100 - 34) * half, 1e-6), `happy=${st.values.happy}`);
  assert.ok(near(st.values.excited, 30 + (60 - 30) * half, 1e-6), `excited=${st.values.excited}`);
  // 低于基线的要往回升（旧版只降不升，calm/focused 会永久卡 0）
  const low = { values: { ...base(), calm: 0, happy: 20 }, lastDecayAt: t0 };
  decayMood(low, t0 + 3 * 3600 * 1000);
  assert.ok(near(low.values.calm, 26 * (1 - half), 1e-6), `calm=${low.values.calm}`);
  assert.ok(near(low.values.happy, 34 + (20 - 34) * half, 1e-6), `happy low=${low.values.happy}`);
  // 1 分钟后基本不动
  const st2 = { values: { ...base(), happy: 100 }, lastDecayAt: t0 };
  decayMood(st2, t0 + 60 * 1000);
  assert.ok(st2.values.happy > 99.3, `1 分钟掉了 ${100 - st2.values.happy}`);
}

// 3.5) 边际递减：>80 之后加不动（MOOD_DIMINISH）
{
  const hi = base(); hi.happy = 95;
  moodEvent(hi, 'praised');      // +6 → 95 处打 1.5 折 ≈ +0.9
  assert.ok(hi.happy < 96.5 && hi.happy > 95, `happy95=${hi.happy}`);
  const mid = base(); mid.happy = 85;
  moodEvent(mid, 'praised');     // +6 → 85 处打 3 折 ≈ +1.8
  assert.ok(mid.happy < 87.5 && mid.happy > 85, `happy85=${mid.happy}`);
  const lowv = base(); lowv.happy = 40;
  moodEvent(lowv, 'praised');    // 低位全额 +6
  assert.equal(lowv.happy, 46);
}

// 4) 行为联动
{
  assert.equal(proactiveFactor({ values: { happy: 30, excited: 30 } }), 0.5);
  assert.equal(proactiveFactor({ values: { happy: 70, excited: 70 } }), 1);
  assert.equal(proactiveFactor({ happy: 30, excited: 30 }, { socialV2: { proactive: { lowMoodBelow: 50, lowMoodFactor: 0.3 } } }), 0.3);
  assert.equal(proactiveFactor({ values: { happy: 40, excited: 40 } }), 1); // 均值 40 不算「低于」
}

console.log('MOOD_ALIVE_OK');


