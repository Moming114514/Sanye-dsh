// 主人私聊免唤醒限额 + 被拦时每 6 小时一次说明机会。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createTokenGuard, sendWakeBlockNotice, WAKE_BLOCK_NOTICE_TEXT } from '../../src/lib/tokens.js';

const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tokens-owner-'));
const dayStart = new Date();
dayStart.setHours(0, 0, 0, 0);
const wakeTimes = (n) => Array.from({ length: n }, (_, i) => dayStart.getTime() + 1000 + i * 1000);

let clock = dayStart.getTime() + 12 * 3600 * 1000;
const baseCfg = {
  ownerQQ: '999',
  socialV2: { tokenGuard: { enabled: true, privateMaxWakesPerDay: 60, maxWakesPerDay: 200, minWakeGapMs: 0, maxDailyCostCNY: 0 } },
};

const mk = (cfg, ledger = null) => createTokenGuard({
  cfg,
  stateDir,
  surfcoreDir: stateDir,
  log: () => {},
  now: () => clock,
  ledger,
});

// 1) 主人私聊超 200 次仍放行
const g1 = mk(baseCfg);
assert.equal(g1.tokenGuardWakeBlock('private:999', { wakeTimes: wakeTimes(200) }), null);

// 2) 关掉豁免就恢复限制
const g2 = mk({ ...baseCfg, socialV2: { tokenGuard: { ...baseCfg.socialV2.tokenGuard, ownerPrivateExempt: false } } });
const b2 = g2.tokenGuardWakeBlock('private:999', { wakeTimes: wakeTimes(61) });
assert.ok(b2 && b2.reason === 'day', '关掉豁免应被每日次数拦住');

// 3) 别人私聊第 61 次仍拦，且第一次给说明机会
const g3 = mk(baseCfg);
const b3 = g3.tokenGuardWakeBlock('private:1001', { wakeTimes: wakeTimes(61) });
assert.ok(b3 && b3.reason === 'day');
assert.equal(b3.allowOneNotice, true, '被拦时第一次应允许说明一句');
assert.ok(b3.lastNoticeAt > 0);

// 4) 6 小时内不再给第二次
const b4 = g3.tokenGuardWakeBlock('private:1001', { wakeTimes: wakeTimes(62) });
assert.equal(b4.allowOneNotice, false);
clock += 6 * 3600 * 1000 + 1;
const b5 = g3.tokenGuardWakeBlock('private:1001', { wakeTimes: wakeTimes(63) });
assert.equal(b5.allowOneNotice, true, '满 6 小时应再给一次');

// 5) 花费硬上限：主人私聊也拦（不豁免）
const costly = { dailyUsage: () => ({ qq: { cost: 20, tokens: 0 }, other: { cost: 0, tokens: 0 } }) };
const g6 = mk({ ...baseCfg, socialV2: { tokenGuard: { ...baseCfg.socialV2.tokenGuard, maxDailyCostCNY: 8 } } }, costly);
const b6 = g6.tokenGuardWakeBlock('private:999', { wakeTimes: wakeTimes(1) });
assert.ok(b6 && b6.reason === 'budget', '花费超限时主人私聊也要拦');
assert.equal(b6.allowOneNotice, undefined, '花费硬上限不给说明机会');

// 6) 兜底说明：allowOneNotice=true 时纯发送一次、文本 ≤15 字；false 时不发
const sent = [];
const fakeSend = async (key, msg) => { sent.push({ key, msg }); };
const okSent = await sendWakeBlockNotice({ tokenWake: b3, key: 'private:1001', sendToQQ: fakeSend, log: () => {} });
assert.equal(okSent, true);
assert.equal(sent.length, 1, '只发一次');
assert.equal(sent[0].key, 'private:1001');
assert.ok(String(sent[0].msg).length <= 15, `说明应 ≤15 字，实际 ${sent[0].msg.length}`);
assert.equal(sent[0].msg, WAKE_BLOCK_NOTICE_TEXT);
const noSent = await sendWakeBlockNotice({ tokenWake: b4, key: 'private:1001', sendToQQ: fakeSend, log: () => {} });
assert.equal(noSent, false);
assert.equal(sent.length, 1, '没额度时不应再发');

console.log('TOKENS_PRIVATE_OWNER_OK');
