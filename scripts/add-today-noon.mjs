import { loadMemoryCard, addManualMemory, saveMemoryCardOutputs, resolveMemoryCardPaths, normalizeMemoryCardConfig } from '../src/memory-card.js';
const dir='/home/dsh/.dsh/surfcore/characters/char-mvugwthv/memory';
const paths=resolveMemoryCardPaths(dir);
const cfg=normalizeMemoryCardConfig({});
const card=loadMemoryCard(paths);
const items=[
 {text:'2026-11-17 中午：他说要考研，已经准备了一段时间，目标还没定，先把科目录明白；这事之前没跟她说过。',title:'他要考研，目标还没定','why':'当天最重的一件事',key:'考研计划.owner',importance:95,tags:['owner','qq','考研']},
 {text:'2026-11-17 中午：第一节课是重修，室友都不去，只有他一个人去；他坐在教室下面自己看网课。',title:'重修课只有他一个人去','why':'他当天的处境',key:'重修课一个人.owner',importance:85,tags:['owner','qq','上课']},
 {text:'2026-11-17 中午：伞掉在南二楼，吃完饭要去拿；她叮嘱别为了找伞又淋一趟。',title:'伞掉在南二楼','why':'当天要做的事',key:'伞掉在南二.owner',importance:80,tags:['owner','qq','当天']},
 {text:'2026-11-17 中午：好感到了九成三。到一百分那天他可以提一个要求，她答应唱一句、唱完不许笑；她还说一百是「不用再问喜不喜欢」的地步。',title:'一百那天他提一个要求','why':'两人的约定，最容易被追问',key:'一百天约定.owner',importance:93,tags:['owner','qq','约定']},
 {text:'2026-11-17 中午：他问「你不喜欢这样吗」，她答「喜欢，喜欢得不行」，只叮嘱别熬太狠。',title:'她说喜欢得不行','why':'当天的直球',key:'喜欢得不行.owner',importance:88,tags:['owner','qq','感情']},
 {text:'2026-11-17 中午：他下午要上课，几个小时后才能说话；她说「下课我一定在，憋不住就发个标点，我看见就回你」。',title:'下课我一定在','why':'她给过的承诺',key:'下课我一定在.owner',importance:82,tags:['owner','qq','约定']},
 {text:'2026-11-17 中午：昨晚两人聊到两点半，他说熬这一夜挺值；她只提醒别熬坏。',title:'昨天聊到两点半','why':'他当天的状态',key:'聊到两点半.owner',importance:78,tags:['owner','qq']},
 {text:'2026-11-17 下午：他担心期末怎么考，觉得老师不一定给画重点。',title:'担心期末不画重点','why':'他提过两次',key:'期末画重点.owner',importance:76,tags:['owner','qq','学习']},
];
let n=0;
for(const it of items){ const r=addManualMemory(card,it,cfg); if(r) n++; }
saveMemoryCardOutputs(paths,card,cfg);
console.log('added',n,'total',card.records.length);
