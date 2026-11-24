#!/usr/bin/env node
// 构建/增量更新记忆向量索引。
// 用法：node scripts/build-memory-vectors.mjs [--full]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { rebuild, loadIndex, vectorsPath } from '../src/lib/memory-vectors.js';

const full = process.argv.includes('--full');
const HOME = os.homedir();
const MEM = path.join(HOME, '.dsh/surfcore/characters/char-mvugwthv/memory/memory-card.json');
const STATE = path.join(HOME, '.dsh/surfcore/state');

const card = JSON.parse(fs.readFileSync(MEM, 'utf8'));
const records = card.records || card.memories || [];
console.log(`[向量] 卡片 ${records.length} 条`);

const file = vectorsPath(STATE);
if (full && fs.existsSync(file)) {
  fs.renameSync(file, `${file}.bak.${Date.now()}`);
  console.log('[向量] 已备份旧索引，全量重建');
}

const n = await rebuild(records, { stateDir: STATE, log: (m) => console.log(m) });
console.log(`[向量] 索引 ${n} 条，文件 ${file}`);
const idx = loadIndex(file);
console.log(`[向量] 校验：dim=${idx.dim} items=${idx.items.length}`);
