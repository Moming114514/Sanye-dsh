#!/usr/bin/env node
// scripts/p3-direct-smoke.mjs —— LLM_DIRECT_PATCH（P3）冒烟
//
//   /opt/node-v22.23.4/bin/node scripts/p3-direct-smoke.mjs            # 只读：发送工具根本不注册
//   /opt/node-v22.23.4/bin/node scripts/p3-direct-smoke.mjs --dry-run  # 干跑：发送工具注册但被拦（不碰 QQ）
//   /opt/node-v22.23.4/bin/node scripts/p3-direct-smoke.mjs private:xxx bootstrap
//
// 走 bridge 的 /api/llm/direct-wake：
//   · 提示词 = bridge 真实的 buildWakePromptV2(key, reason)（人格/记忆/消息/工具说明全在里面）
//   · 两种模式下都**不可能发出任何 QQ 消息**（只读模式没注册发送工具；干跑模式执行时被拦）
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const dryRun = argv.includes('--dry-run');
const positional = argv.filter((item) => !item.startsWith('--'));

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
const port = Number(cfg.consolePort) || 3100;
const consoleToken = String(cfg.consoleToken || '');
const ownerQQ = String(cfg.ownerQQ || '');
const key = String(positional[0] || `private:${ownerQQ}`).trim();
const reason = String(positional[1] || 'bootstrap').trim();

if (!consoleToken) {
  console.error('config.json 缺 consoleToken，无法调用控制台 API');
  process.exit(2);
}

const body = dryRun ? { key, reason, dryRun: true } : { key, reason, send: false };
const startedAt = Date.now();
const res = await fetch(`http://127.0.0.1:${port}/api/llm/direct-wake`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-console-token': consoleToken },
  body: JSON.stringify(body),
});
const text = await res.text();
let data = null;
try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 500) }; }

console.log(`=== /api/llm/direct-wake（${dryRun ? '--dry-run' : 'send=false'}） ===`);
console.log('key           :', key);
console.log('reason        :', reason);
console.log('http          :', res.status, `(${Date.now() - startedAt}ms)`);
console.log('ok            :', data?.ok);
console.log('promptChars   :', data?.promptChars);
console.log('toolsExposed  :', data?.toolsExposed);
console.log('steps         :', data?.steps);
console.log('ms            :', data?.ms);
console.log('usage         :', JSON.stringify(data?.usage ?? null));
console.log('toolCalls     :', JSON.stringify(data?.toolCalls ?? []));
console.log('dryRun        :', data?.dryRun, '| dryRunSent =', data?.dryRunSent);
console.log('sent(真实发送):', data?.sent);
console.log('error         :', data?.error ?? null);
console.log('--- 回复文本（前 1200 字）---');
console.log(String(data?.text ?? data?.raw ?? '').slice(0, 1200));
console.log('--- end ---');
if (!data?.ok) process.exit(1);
