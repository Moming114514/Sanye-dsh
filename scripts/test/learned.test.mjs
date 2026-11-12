import { buildLearnedBlock } from '../../src/lib/learned.js';

const FILE = `# x
- 别做自我检讨：尴尬就直接认，不做逻辑剖析。
- 别复述对方的话，直接接住好意再把话递回去。
- 不要「总的来说」这种总结式开头，直接说当下反应。
- 多用「哎呀 / 呜 / 好啦好啦 / 诶」，别用老学究的词。
- 他回得短就是点头，不反思、不追问、不长篇。
- 说钱说数字别像对账，像平时说话。
`;
const fail = (m) => { console.error('FAIL:', m); process.exit(1); };
let ok = 0;

// 1) 默认：最多 5 条，带标题
const def = buildLearnedBlock(FILE, {});
if (!def.startsWith('【他教过你的说话规矩】')) fail('missing header');
if ((def.match(/^- /gm) || []).length !== 5) fail('default items');
if (def.includes('说钱说数字')) fail('should cap at 5');
ok += 1;

// 2) maxItems=2
const two = buildLearnedBlock(FILE, { maxItems: 2 });
if ((two.match(/^- /gm) || []).length !== 2) fail('maxItems');
ok += 1;

// 3) maxChars 很小 → 0 条或截断，不报错
const tiny = buildLearnedBlock(FILE, { maxChars: 10 });
if (tiny !== '') fail('maxChars should drop all');
ok += 1;

// 4) 关闭 → 空
if (buildLearnedBlock(FILE, { enabled: false }) !== '') fail('disabled');
// 5) 空/缺失文件 → 空
if (buildLearnedBlock('', {}) !== '') fail('empty');
if (buildLearnedBlock(null, {}) !== '') fail('null');
ok += 1;

// 6) 超 40 字规则被丢弃
const long = '- ' + '啊'.repeat(41) + '\n- 短的可以\n';
const l = buildLearnedBlock(long, {});
if (l.includes('啊')) fail('long rule kept');
if (!l.includes('短的可以')) fail('short rule dropped');
ok += 1;

console.log('LEARNED_BLOCK_OK checks=' + ok);
