import assert from 'node:assert/strict';
import { ignoredGroup, groupModeSettings } from '../../src/lib/group-ignore.js';

// 1) 命中 ignoreGroups 的群：不写 recentMessages（模拟入站处理）
const cfg = { socialV2: { ignoreGroups: ['123456'] } };
const recent = [];
const onIncoming = (gid, text) => {
  if (ignoredGroup(cfg, gid)) return;
  recent.push({ gid: String(gid), text });
};
onIncoming('123456', 'hi');
onIncoming(123456, '数字形式也要拦');
onIncoming('999', 'yo');
assert.deepEqual(recent, [{ gid: '999', text: 'yo' }]);
assert.equal(ignoredGroup(cfg, 123456), true);
assert.equal(ignoredGroup(cfg, '999'), false);
assert.equal(ignoredGroup({}, '123456'), false);

// 2) 三档映射
const normal = groupModeSettings('normal');
assert.equal(normal.ignore, false);
assert.equal(normal.wake.mode, 'active');
assert.equal(normal.wake.triggers.anyMessage, true);
assert.equal(normal.wake.triggers.question, true);
assert.equal(normal.wake.triggers.probability, 0.05);

const called = groupModeSettings('called');
assert.equal(called.ignore, false);
assert.equal(called.wake.mode, 'active');
assert.equal(called.wake.triggers.anyMessage, false);
assert.equal(called.wake.triggers.question, false);
assert.equal(called.wake.triggers.probability, 0);
assert.equal(called.wake.triggers.atMention, true);
assert.equal(called.wake.triggers.nameMention, true);
assert.equal(called.wake.triggers.poke, true);

const ignore = groupModeSettings('ignore');
assert.equal(ignore.ignore, true);
assert.equal(ignore.wake, null);

assert.equal(groupModeSettings('bogus'), null);

console.log('IGNORE_GROUP_OK');
