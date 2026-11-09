#!/usr/bin/env node
// 给现有记忆条目补 key（对象.方面）：只补缺失字段，不改其它字段。
// 用法：node scripts/migrate-memory-key.mjs [--dry-run] [--dir <角色/memory 目录>]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  autoMemoryKey, loadMemoryCard, saveMemoryCardOutputs, resolveMemoryCardPaths
} from '../src/memory-card.js';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const dirIdx = args.indexOf('--dir');
let dir = dirIdx >= 0 ? String(args[dirIdx + 1] || '') : '';

function findDefaultDir() {
  const env = String(process.env.SURFCORE_MEMORY_DIR || '').trim();
  if (env) return env;
  const homes = [process.env.DSH_HOME, path.join(os.homedir(), '.dsh'), '/home/dsh/.dsh'].filter(Boolean);
  const dirs = homes.map((h) => path.join(h, 'surfcore', 'characters'));
  let charsDir = dirs.find((d) => { try { return fs.statSync(d).isDirectory(); } catch { return false; } }) || dirs[0];
  let best = null;
  try {
    for (const name of fs.readdirSync(charsDir)) {
      const candidate = path.join(charsDir, name, 'memory');
      const json = path.join(candidate, 'memory-card.json');
      try {
        const st = fs.statSync(json);
        if (!best || st.mtimeMs > best.mtimeMs) best = { dir: candidate, mtimeMs: st.mtimeMs };
      } catch {}
    }
  } catch {}
  return best ? best.dir : '';
}

dir = dir || findDefaultDir();
if (!dir) {
  console.error('找不到记忆目录，请用 --dir 指定（内含 memory-card.json）');
  process.exit(2);
}
const paths = resolveMemoryCardPaths(dir);
if (!fs.existsSync(paths.json)) {
  console.error(`没有找到 ${paths.json}`);
  process.exit(2);
}
const card = loadMemoryCard(paths);
const records = Array.isArray(card?.records) ? card.records : [];
let changed = 0;
for (const rec of records) {
  if (!rec || rec.key) continue;
  rec.key = autoMemoryKey(rec.text || rec.title, rec.tags);
  changed += 1;
}
console.log(`dir=${dir}`);
console.log(`records=${records.length} missing_key_before=${changed}`);
if (dryRun) {
  console.log('DRY_RUN 未写入');
  process.exit(0);
}
if (changed === 0) {
  console.log('无需修改');
  process.exit(0);
}
const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const backup = `${paths.json}.bak.keymem.${stamp}`;
fs.copyFileSync(paths.json, backup);
saveMemoryCardOutputs(paths, card, {}, Date.now());
console.log(`backup=${backup}`);
console.log(`MIGRATED ${changed}`);
