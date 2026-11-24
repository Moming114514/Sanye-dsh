import { queryTop } from '../src/lib/memory-vectors.js';
const q = process.argv[2] || '钖潯鐨勪簨浣犺繕璁板緱鍚?;
const r = await queryTop(q, { k: 8, threshold: 0.25 });
console.log('N', r.length);
for (const x of r) console.log(x.score.toFixed(3), String(x.text || '').slice(0, 40));

