import assert from 'node:assert/strict';
import { ownerPrivateBypass } from '../../src/lib/closure.js';

const now = Date.parse('2026-11-15T15:00:00+08:00');
const record = { cooldownUntil: now + 20 * 60 * 1000 };
const cfg = { socialV2: { cooldown: { ownerPrivateBypass: true } } };
const cfgOff = { socialV2: { cooldown: { ownerPrivateBypass: false } } };

// 1) 冷却期内主人私聊 → 放行
assert.equal(ownerPrivateBypass({ key: 'private:3160624852', reason: 'private', ownerQQ: '3160624852', config: cfg, record, now }), true);
// 2) 冷却期内主动机会 → 仍拦
assert.equal(ownerPrivateBypass({ key: 'private:3160624852', reason: 'proactiveCheck', ownerQQ: '3160624852', config: cfg, record, now }), false);
// 3) 群聊 / 别人私聊 → 不放行
assert.equal(ownerPrivateBypass({ key: 'group:123', reason: 'private', ownerQQ: '3160624852', config: cfg, record, now }), false);
assert.equal(ownerPrivateBypass({ key: 'private:999', reason: 'private', ownerQQ: '3160624852', config: cfg, record, now }), false);
// 4) 冷却已过 / 无记录 → 不需要放行
assert.equal(ownerPrivateBypass({ key: 'private:3160624852', reason: 'private', ownerQQ: '3160624852', config: cfg, record: { cooldownUntil: now - 1 }, now }), false);
assert.equal(ownerPrivateBypass({ key: 'private:3160624852', reason: 'private', ownerQQ: '3160624852', config: cfg, record: null, now }), false);
// 5) 开关关闭 → 放行失效
assert.equal(ownerPrivateBypass({ key: 'private:3160624852', reason: 'private', ownerQQ: '3160624852', config: cfgOff, record, now }), false);

console.log('OWNER_COOLDOWN_OK');
