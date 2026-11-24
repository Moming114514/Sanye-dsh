// mem-backup.mjs —— 每周记忆快照：原文底账 + 卡片 + 提示词打包，保留最近 8 份
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const HOME = process.env.DSH_HOME || '/home/dsh/.dsh';
const MEM = path.join(HOME, 'surfcore/characters/char-mvugwthv/memory');
const OUT = path.join(HOME, 'surfcore/state/backups');
const KEEP = 8;

fs.mkdirSync(OUT, { recursive: true });
const d = new Date();
const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
const file = path.join(OUT, `mem-${stamp}.tar.gz`);

const items = ['chat-archive', 'memory-card.json', 'memory-card-prompt-qq.md', 'diary.md']
  .filter((name) => fs.existsSync(path.join(MEM, name)));

execFileSync('tar', ['-czf', file, '-C', MEM, ...items], { stdio: 'inherit' });

const all = fs.readdirSync(OUT).filter((f) => /^mem-\d{8}-\d{4}\.tar\.gz$/.test(f)).sort();
for (const old of all.slice(0, Math.max(0, all.length - KEEP))) {
  fs.unlinkSync(path.join(OUT, old));
}
const size = fs.statSync(file).size;
console.log(`MEM_BACKUP_OK ${path.basename(file)} ${size}B keep=${Math.min(all.length, KEEP)}`);
