#!/usr/bin/env node
// 余额快照：每天记一次 DeepSeek 余额，用「余额差」校准面板估算。
// 输出 ~/.dsh/surfcore/state/balance-history.json（保留 400 天）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOME = os.homedir();
const STATE = path.join(HOME, '.dsh/surfcore/state');
const CRED = path.join(HOME, '.dsh/.credentials.yaml');
const OUT = path.join(STATE, 'balance-history.json');

function readKey() {
  try {
    const t = fs.readFileSync(CRED, 'utf8');
    const m = t.match(/DEEPSEEK_API_KEY:\s*([^\s#]+)/);
    return m ? m[1] : '';
  } catch { return ''; }
}

const key = readKey();
if (!key) { console.error('[balance] 没读到 DEEPSEEK_API_KEY'); process.exit(1); }

const r = await fetch('https://api.deepseek.com/user/balance', {
  headers: { Authorization: `Bearer ${key}` },
  signal: AbortSignal.timeout(20000),
});
if (!r.ok) { console.error('[balance] HTTP', r.status, (await r.text()).slice(0, 200)); process.exit(1); }
const j = await r.json();
const info = (j.balance_infos || [])[0] || {};
const cny = Number(info.total_balance);

const now = new Date();
const day = new Date(now.getTime() + 8 * 3600e3).toISOString().slice(0, 10);
let hist = { days: [] };
try { hist = JSON.parse(fs.readFileSync(OUT, 'utf8')) || { days: [] }; } catch {}
hist.days = (hist.days || []).filter((d) => d && d.day !== day);
hist.days.push({ day, at: now.toISOString(), balance: cny, currency: info.currency || 'CNY' });
hist.days = hist.days.slice(-400);
hist.updatedAt = now.toISOString();
fs.mkdirSync(STATE, { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(hist, null, 1));

// 近 7 天实际花费 = 首尾余额差
const days = hist.days;
const first = days[0], last = days[days.length - 1];
console.log(`[balance] ${day} 余额 ¥${cny}（历史 ${days.length} 天）`);
if (days.length > 1) console.log(`[balance] ${first.day}→${last.day} 实际花 ${(first.balance - last.balance).toFixed(2)} 元`);
