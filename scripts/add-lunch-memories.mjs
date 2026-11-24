import { loadMemoryCard, addManualMemory, saveMemoryCardOutputs, resolveMemoryCardPaths, normalizeMemoryCardConfig } from '../src/memory-card.js';

const dir = '/home/dsh/.dsh/surfcore/characters/char-mvugwthv/memory';
const paths = resolveMemoryCardPaths(dir);
const cfg = normalizeMemoryCardConfig({});
const card = loadMemoryCard(paths);

const items = [
  {
    text: '2026-11-17 中午：他刚下课，一个人去麦当劳点了巨无霸加薯条。伞丢在外面，被她催着吃完去拿，别为了找伞又淋一趟。',
    title: '中午一个人吃麦当劳，伞丢了',
    why: '他当天亲口说的，当天的事别丢',
    key: '中午麦当劳巨无霸.owner',
    importance: 88,
    tags: ['owner', 'qq', '午饭', '当天'],
  },
  {
    text: '2026-11-17 下午：好感说成九成三（93）。两人约好到一百那天，他可以提一个要求，她唱一句、唱完不许笑；剩下的分慢慢给。',
    title: '好感 93，一百那天他可以提要求',
    why: '两人的约定，他回头会问',
    key: '好感九成三约定.owner',
    importance: 92,
    tags: ['owner', 'qq', '约定', '分数'],
  },
  {
    text: '2026-11-17 下午：他一个人去上课，后来又上网课，在学计算机网络、数据结构，听着头大但学得进去。',
    title: '下午一个人上课，网课学计网和数据结构',
    why: '他当天在学的东西',
    key: '网课计算机网络数据结构.owner',
    importance: 80,
    tags: ['owner', 'qq', '学习'],
  },
  {
    text: '2026-11-17 中午：她一直盯着他别空着肚子——点双层的、热量够了下午才有劲，别就拿一个汉堡打发。',
    title: '中午盯着他别只吃一个汉堡',
    why: '她当天的关心，有具体细节',
    key: '别空着肚子.owner',
    importance: 75,
    tags: ['owner', 'qq', '关心'],
  },
];

let added = 0;
for (const it of items) {
  const rec = addManualMemory(card, it, cfg);
  if (rec) added += 1;
}
saveMemoryCardOutputs(paths, card, cfg);
console.log('added', added, 'total', card.records.length);
