// 群聊精简核心（persona.core.group.md）：只在群聊 + tone 模式注入。
import assert from 'node:assert/strict';
import { composePersonaLayers } from '../../src/persona-layers.js';

const tone = '语气：短句，别客套。';
const groupCore = '三叶，20 岁，生日 10 月 30 日。\n不承认自己是 AI，不解释自己在演，不叫主人，不主动宣布关系。\n群里是常来待着的人，不是管理员、不是主持、不是客服。';

// 1) 群聊 + tone：注入，且在 identity 之后、tone 之前
const group = composePersonaLayers({
  identity: '身份底座：三叶。', tone, groupCore, personaMode: 'tone', sceneId: 'qq-group',
});
assert.ok(group.text.includes('不是管理员'), '群聊应有精简核心');
const iCore = group.text.indexOf('群里怎么待着');
const iTone = group.text.indexOf('人格语气');
assert.ok(iCore >= 0 && iTone > iCore, '群核心应在语气之前');
assert.ok(iCore > group.text.indexOf('身份底座'), '群核心应在身份底座之后');

// 2) 私聊：不注入
const priv = composePersonaLayers({
  identity: '身份底座：三叶。', tone, groupCore, personaMode: 'tone', sceneId: 'qq-private',
});
assert.ok(!priv.text.includes('不是管理员'), '私聊不应有群核心');

// 3) enabled=false：调用方不传（空串），群聊也不注入
const off = composePersonaLayers({
  identity: '身份底座：三叶。', tone, groupCore: '', personaMode: 'tone', sceneId: 'qq-group',
});
assert.ok(!off.text.includes('不是管理员'), '关闭后群聊不应有群核心');

// 4) full 模式：不注入（群聊只在 tone 模式用）
const full = composePersonaLayers({
  identity: '身份底座：三叶。', tone, groupCore, personaMode: 'full', sceneId: 'qq-group',
});
assert.ok(!full.text.includes('不是管理员'), 'full 模式不应有群核心');

console.log('GROUP_CORE_OK');
