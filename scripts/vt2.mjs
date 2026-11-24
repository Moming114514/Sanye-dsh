import { queryTop } from '../src/lib/memory-vectors.js';
const q = '薯条的事你还记得吗';
const r = await queryTop(q, { k: 8, threshold: 0.25 });
console.log('N', r.length);
for (const x of r) console.log(x.score.toFixed(3), String(x.text || '').slice(0, 40));
