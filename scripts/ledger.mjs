// scripts/ledger.mjs —— 往变更台账顶部追加一条（人读 LEDGER.md + 机读 state/change-ledger.jsonl）
// 用法：
//   node scripts/ledger.mjs "一句话说清改了什么" \
//     --file "src/bridge.js:14844" --file "src/memory-card.js:1533" \
//     --why "为什么要改" --rollback "怎么退" [--layer bridge|prompt|panel|local]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const args = process.argv.slice(2);
if (!args.length) {
  console.error('用法: node scripts/ledger.mjs "摘要" --file a.js:12 --why 原因 --rollback 退法');
  console.error('  或: node scripts/ledger.mjs --from-file entry.json  （中文环境推荐，避免 locale 乱码）');
  process.exit(2);
}

const opts = { file: [], why: '', rollback: '', layer: 'bridge' };
let title = '';

// --from-file：整条记录走 JSON，绕开 shell/locale 对中文参数的破坏
const fi = args.indexOf('--from-file');
if (fi >= 0 && args[fi + 1]) {
  const data = JSON.parse(fs.readFileSync(args[fi + 1], 'utf8'));
  title = String(data.title || '').trim();
  opts.file = Array.isArray(data.files) ? data.files.map(String) : [];
  opts.why = String(data.why || '');
  opts.rollback = String(data.rollback || '');
  opts.layer = String(data.layer || 'bridge');
  if (!title) { console.error('from-file 缺 title'); process.exit(2); }
} else {
  if (args[0].startsWith('--')) { console.error('第一个参数应为摘要文本'); process.exit(2); }
  title = args[0];
  for (let i = 1; i < args.length; i += 1) {
    const a = args[i];
    if (a === '--file' && args[i + 1]) { opts.file.push(args[++i]); continue; }
    if (a === '--why' && args[i + 1]) { opts.why = args[++i]; continue; }
    if (a === '--rollback' && args[i + 1]) { opts.rollback = args[++i]; continue; }
    if (a === '--layer' && args[i + 1]) { opts.layer = args[++i]; continue; }
  }
}

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CANDIDATES = [
  path.join(ROOT, 'LEDGER.md'),
  path.join(ROOT, '..', 'LEDGER.md'),
  'D:/AI/sanye-memo/LEDGER.md',
];
const ledgerPath = CANDIDATES.find((p) => { try { return fs.existsSync(p); } catch { return false; } }) || CANDIDATES[0];

const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
const session = process.env.DSH_SESSION_ID || `${os.hostname()}:${process.pid}`;

const lines = [`## ${stamp} · ${title}`];
for (const f of opts.file) lines.push(`- 文件：\`${f}\``);
if (opts.why) lines.push(`- 原因：${opts.why}`);
if (opts.rollback) lines.push(`- 回退：${opts.rollback}`);
lines.push(`- 会话：\`${session}\` · 层：${opts.layer}`);
const block = lines.join('\n') + '\n\n';

let text = '';
try { text = fs.readFileSync(ledgerPath, 'utf8'); } catch { text = '# 变更台账\n\n---\n\n'; }
const anchor = '---\n\n';
const at = text.indexOf(anchor);
text = at >= 0
  ? text.slice(0, at + anchor.length) + block + text.slice(at + anchor.length)
  : text + '\n' + block;
fs.writeFileSync(ledgerPath, text, 'utf8');
console.log('LEDGER_OK', ledgerPath, '|', stamp, '|', title);

// 机读副本
const jsonl = path.join(ROOT, 'state', 'change-ledger.jsonl');
try {
  fs.mkdirSync(path.dirname(jsonl), { recursive: true });
  fs.appendFileSync(jsonl, JSON.stringify({
    at: now.toISOString(), session, layer: opts.layer, title,
    files: opts.file, why: opts.why, rollback: opts.rollback,
  }) + '\n', 'utf8');
  console.log('JSONL_OK', jsonl);
} catch (e) {
  console.log('JSONL_SKIP', e.message);
}
