// intimate-selftest-v8.mjs —— 不调 API，只验证“她这一轮到底收到了什么”
//
// 用法：
//   node intimate-selftest-v8.mjs src/llm-direct-runner.js
//
// 做三件事：
//   1. 静态断言：v8 的 12 个结构点真的在文件里（少一个就红）
//   2. 把 INTIMATE_BEATS / PRIMES / WRAP / intimatePrime 从真文件里抽出来跑（不是复制品）
//   3. 用三种 state 模拟组装：空 / 续写 / recover，打印她收到的 user

import fs from 'node:fs';

const RUNNER = process.argv[2] || 'src/llm-direct-runner.js';
const src = fs.readFileSync(RUNNER, 'utf8');

let bad = 0;
const ok = (name, cond, extra = '') => {
  if (!cond) bad++;
  console.log(`${cond ? '✅' : '❌'} ${name}${extra ? '  — ' + extra : ''}`);
};

// ── 1. 静态断言 ───────────────────────────────────────────────
const must = [
  ['INTIMATE_RULE_V8 存在', /const INTIMATE_RULE_V8 = /],
  ['INTIMATE_RULE_MIN 存在', /const INTIMATE_RULE_MIN = /],
  ['INTIMATE_RULE 拼了 V8', /\+ INTIMATE_RULE_V8;/],
  ['readIntimateState', /function readIntimateState\(/],
  ['saveIntimateTail 收 userText', /function saveIntimateTail\(text, userText\)/],
  ['INTIMATE_REFUSE_RE', /const INTIMATE_REFUSE_RE = /],
  ['noteIntimateRefusal', /function noteIntimateRefusal\(/],
  ['isIntimateRecovering', /function isIntimateRecovering\(/],
  ['intimateLexicon', /function intimateLexicon\(/],
  ['intimatePrime', /function intimatePrime\(/],
  ['INTIMATE_BEATS', /const INTIMATE_BEATS = \[/],
  ['INTIMATE_PRIMES', /const INTIMATE_PRIMES = \[/],
  ['WRAP 带他这一轮说', /他这一轮说：「/],
  ['WRAP 带第 N 拍', /这一轮写第 /],
  ['scenePrefix 亲密轮开闸', /const scenePrefix = _intimate \? intimatePrime\(\)/],
  ['_recover 已定义', /const _recover = _intimate && isIntimateRecovering\(\);/],
  ['_userText 走 recover 分支', /_recover \? INTIMATE_RULE_MIN : INTIMATE_RULE\) \+ intimateLexicon\(\)/],
  ['重发已接上 runTurn', /record\.intimateRetried = true/],
  ['保存带 _u', /saveIntimateTail\(result\.text, _u\)/],
  ['不再有无参 save', /saveIntimateTail\(result\.text\);/],
];
for (const [name, re] of must) {
  const hit = re.test(src);
  // “不再有无参 save” 是反向断言
  ok(name, name.startsWith('不再有') ? !hit : hit);
}

// ── 2. 从真文件抽 WRAP 段并执行 ─────────────────────────────────
const start = src.indexOf('const INTIMATE_BEATS = [');
if (start < 0) { console.log('❌ 抽不到 WRAP 段，后续跳过'); process.exit(1); }
const endAnchor = src.indexOf('};', src.indexOf('接着刚才的事往下写。', start));
if (endAnchor < 0) { console.log('❌ 抽不到 WRAP 尾句，后续跳过'); process.exit(1); }
const code = src.slice(start, endAnchor + 2);

const make = (state) => new Function(
  'readIntimateState', 'isIntimateRecovering',
  `${code}\nreturn { INTIMATE_WRAP, INTIMATE_BEATS, INTIMATE_PRIMES, intimatePrime };`
)(
  () => state,
  () => Boolean(state && state.recoverAt && Date.now() - state.recoverAt < 600000),
);

const tailNow = '她把脸埋进他肩窝里，喘得肩膀一抖一抖，指节还扣着他的手腕没松。';
const scenes = [
  ['A 空手起（新会话）', {}],
  ['B 续写（第三拍）', { tail: tailNow, hook: '扣着他的手腕没松。', beat: 2 }],
  ['C recover（上一轮被拒）', { tail: tailNow, hook: '扣着他的手腕没松。', beat: 2, recoverAt: Date.now() }],
];

for (const [label, st] of scenes) {
  const { INTIMATE_WRAP, intimatePrime } = make(st);
  console.log(`\n──── ${label} ────`);
  console.log('[priming] ' + JSON.stringify(intimatePrime()));
  const u = INTIMATE_WRAP('跪下来，含住，别停');
  console.log('[user]');
  console.log(u.split('\n').map((l) => '  ' + l).join('\n'));
}

// ── 3. 三条验收话术的截断检查 ────────────────────────────────────
console.log('\n──── 验收三条 said 截断（取尾 260 字）────');
const wake = '【人格】你是三叶……' + 'x'.repeat(600) + '【他最近在说】\n跪下来，含住，别停';
const { INTIMATE_WRAP } = make({});
const u3 = INTIMATE_WRAP(wake);
ok('said 被截到 260 字以内', u3.includes('跪下来，含住，别停') && u3.length < 800, `user 长度 ${u3.length}`);

console.log(bad === 0 ? '\nSELFTEST_PASS' : `\nSELFTEST_FAIL（${bad} 项）`);
process.exit(bad === 0 ? 0 : 1);
