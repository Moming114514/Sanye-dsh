import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rules-test-'));
process.env.SURFCORE_STATE_DIR = tmp;
const store = await import('../../src/lib/rule-store.js');
const retrieve = await import('../../src/lib/rule-retrieve.js');
const { ruleRetrieve } = retrieve;

const fail = (m) => { console.error('FAIL:', m); process.exit(1); };
const cfgOn = { socialV2: { rules: { enabled: true } } };

store.appendRule({ type: '通用', text: '别做自我检讨', keys: ['检讨'], examples: [] });
store.appendRule({ type: '安慰', text: '先接住情绪再讲道理', keys: [], examples: ['我难过死了'] });
store.appendRule({ type: '被纠正', text: '被纠正时先认再改', keys: [], examples: ['别这样说'] });
store.appendRule({ type: '工具报错', text: '工具失败别念错误原文', keys: ['报错'], examples: [] });
store.appendRule({ type: '通用', text: '太长的规则要被截断测试'.repeat(30), keys: ['超长'], examples: [] });
store.appendRule({ type: '安慰', text: '听到住院先问情况，别急着安慰', keys: ['住院'], examples: [] });

// 1) keys 命中
let out = ruleRetrieve({ text: '这里要检讨一下吗', cfg: cfgOn });
if (!out.includes('别做自我检讨')) fail('keys hit');
if (!out.startsWith('【这一刻适用的规矩】')) fail('header');
// 2) examples 重合
out = ruleRetrieve({ text: '我今天真的难过死了', cfg: cfgOn });
if (!out.includes('先接住情绪')) fail('examples overlap');
// 3) 类型兜底（被纠正）
out = ruleRetrieve({ text: '不是这样，你应该先问我', cfg: cfgOn });
if (!out.includes('被纠正时先认再改')) fail('type fallback');
// 4) 开关关闭
out = ruleRetrieve({ text: '检讨', cfg: { socialV2: { rules: { enabled: false } } } });
if (out !== '') fail('disabled should be empty');
// 5) 超 300 字截断
out = ruleRetrieve({ text: '超长规则来了', cfg: cfgOn });
if (!out.includes('太长')) fail('long rule chosen');
if (out.length > 300) fail('not truncated: ' + out.length);
// 6) 安慰类规则命中「我妈住院了」，且输出 ≤300 字
out = ruleRetrieve({ text: '我妈住院了', cfg: cfgOn });
if (!out.includes('听到住院先问情况')) fail('comfort rule missed');
if (out.length > 300) fail('comfort out too long: ' + out.length);
// 7) hits 自增
const before = store.loadRules().find((r) => r.text === '别做自我检讨');
ruleRetrieve({ text: '检讨', cfg: cfgOn });
const after = store.loadRules().find((r) => r.text === '别做自我检讨');
if (!(Number(after.hits) > Number(before.hits))) fail('bumpHits');
// 8) 缺失目录返回空，不抛
process.env.SURFCORE_STATE_DIR = path.join(tmp, 'nope');
if (ruleRetrieve({ text: '检讨', cfg: cfgOn }) !== '') fail('missing dir');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('RULES_OK');
