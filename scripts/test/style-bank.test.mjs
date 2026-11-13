// 私聊策略库：四套各命中一次、无命中/关闭返回空、输出 ≤90 字。
import assert from 'node:assert/strict';
import { pickStyle } from '../../src/lib/style-bank.js';

const on = { socialV2: { styleBank: { enabled: true } } };
const off = { socialV2: { styleBank: { enabled: false } } };

const cases = [
  ['shy', '你好可爱啊，我有点喜欢你了'],
  ['playful', '笑死我了，刚才谁在吹牛'],
  ['comfort', '今天真的好累，有点撑不住'],
  ['serious', '你觉得这事该怎么办，对不对'],
];

for (const [id, text] of cases) {
  const out = pickStyle(text, on);
  assert.ok(out.startsWith('【这句的语气参考】（别照抄）'), `${id} 应有标题`);
  assert.ok(out.includes('\n- '), `${id} 应有例子行`);
  assert.ok(out.length <= 90, `${id} 超长 ${out.length}`);
}

// 四套分别命中不同内容（不是同一套）
const outs = cases.map(([, t]) => pickStyle(t, on));
assert.equal(new Set(outs).size, 4, '四套应返回不同内容');

// 无命中
assert.equal(pickStyle('今天天气不错，出去走走', on), '');

// 关闭
assert.equal(pickStyle('你好可爱啊', off), '');

// 空文本
assert.equal(pickStyle('', on), '');

console.log('STYLE_BANK_OK');
