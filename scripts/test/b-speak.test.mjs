import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';
import { bridgeHarness } from '../audit-bridge-harness.mjs';
import { createTokenGuard } from '../../src/lib/tokens.js';

// ── 1) 提示词：sample 命中，atMention 不命中 ───────────────────────────
const speakCfg = {
  wakeMinSentences: 1,
  maxMessagesPerWake: 2,
  onlyForReasons: ['sample', 'poke'],
  enabled: true,
};
const h = await bridgeHarness({
  config: {
    socialV2: {
      mode: 'reserved2',
      styleLearn: { enabled: false },
      tokenGuard: { enabled: false },
      speak: speakCfg,
    },
  },
  files: { 'state/mode.json': { mode: 'reserved2' } },
});
h.setMode('reserved2');
h.getSocialV2State('group:1');
const samplePrompt = h.buildWakePromptV2('group:1', 'sample') || '';
assert.ok(samplePrompt.includes('【你被叫醒了】'), 'sample prompt should contain the wake line');
assert.ok(samplePrompt.includes('1~2 句'), 'sample prompt should contain sentence range');
const atPrompt = h.buildWakePromptV2('group:1', 'atMention') || '';
assert.ok(!atPrompt.includes('【你被叫醒了】'), 'atMention prompt must not contain the wake line');

// 2) enabled:false 时即使 sample 也不出现
const h2 = await bridgeHarness({
  config: { socialV2: { mode: 'reserved2', styleLearn: { enabled: false }, tokenGuard: { enabled: false }, speak: { ...speakCfg, enabled: false } } },
  files: { 'state/mode.json': { mode: 'reserved2' } },
});
h2.setMode('reserved2');
h2.getSocialV2State('group:1');
assert.ok(!(h2.buildWakePromptV2('group:1', 'sample') || '').includes('【你被叫醒了】'));
await h.close();
await h2.close();

// ── 3) 发送侧：maxOutbound 取 min(原值, maxMessagesPerWake) ────────────
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'speak-cap-'));
const tg = createTokenGuard({
  cfg: { socialV2: { tokenGuard: { enabled: true, maxOutboundPerTurn: 8 } } },
  stateDir: tmp,
  log: () => {},
  now: () => Date.now(),
  ledger: { dailyUsage: () => ({ total: { cost: 0 } }) },
});
const st = { tokenTurnSent: 0, lastWakeReason: 'sample' };
assert.equal(tg.tokenGuardSendBlock('group:1', st, 1, { maxOutbound: 2 }), null);
assert.equal(tg.tokenGuardSendBlock('group:1', st, 1, { maxOutbound: 2 }), null);
const blocked = tg.tokenGuardSendBlock('group:1', st, 1, { maxOutbound: 2 });
assert.ok(blocked, 'third message should be blocked by speak cap');
assert.ok(String(blocked.error).includes('最多发 2 条'), String(blocked.error));

// 不传 maxOutbound 时仍是原来的 8
const st2 = { tokenTurnSent: 0 };
assert.equal(tg.tokenGuardSendBlock('group:1', st2, 8), null);
assert.ok(tg.tokenGuardSendBlock('group:1', st2, 1), '9th should be blocked by default cap');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('SPEAK_WAKE_OK');
