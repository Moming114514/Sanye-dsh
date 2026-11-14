// 私聊策略库：固定 fixture（不读线上 styles.jsonl），四套各命中一次、无命中/关闭/只要求无例句返回空、≤90 字。
import assert from 'node:assert/strict';
import { pickStyle, describeStyles } from '../../src/lib/style-bank.js';

const styles = [
  { id: 'shy', when: ['可爱', '喜欢你', '夸'], examples: ['你这么说我有点不知道接什么', '……你别老盯我看'] },
  { id: 'playful', when: ['笑死', '吹牛', '互损'], examples: ['你才吹牛，我这是有目共睹', '行行行，你说得都对'] },
  { id: 'comfort', when: ['累', '撑不住', '难受'], examples: ['我在呢，不用急着说清楚', '先歇一会儿，别硬扛'] },
  { id: 'serious', when: ['怎么办', '对不对', '正事'], examples: ['先把结论说了，再讲原因', '这事我建议先拆开看'] },
];

const on = { socialV2: { styleBank: { enabled: true, styles } } };
const off = { socialV2: { styleBank: { enabled: false, styles } } };
const noExamples = { socialV2: { styleBank: { enabled: true, examples: false, styles } } };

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

const outs = cases.map(([, t]) => pickStyle(t, on));
assert.equal(new Set(outs).size, 4, '四套应返回不同内容');

assert.equal(pickStyle('今天天气不错，出去走走', on), '');
assert.equal(pickStyle('你好可爱啊', off), '');
assert.equal(pickStyle('你好可爱啊', noExamples), '', '只要要求时不能给例句');
assert.equal(pickStyle('', on), '');

assert.ok(describeStyles().includes('playful'), 'describeStyles 应含四套语气要求');

console.log('STYLE_BANK_OK');
