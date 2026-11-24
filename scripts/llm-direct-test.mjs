#!/usr/bin/env node
// scripts/llm-direct-test.mjs —— 脱机验证 P1 直连（不经 DSH）
//
//   node scripts/llm-direct-test.mjs "你好"
//   node scripts/llm-direct-test.mjs --stream "你好"   # 顺带验证 SSE 解析
//
// 只打印 text 与 usage（以及脱敏后的 key 指纹），不会把完整 key 写进日志。
import { chatDirect, chatDirectStream, readDeepseekKey, DIRECT_DEFAULT_MODEL } from '../src/llm-direct.js';

const argv = process.argv.slice(2);
const useStream = argv.includes('--stream');
const prompt = argv.filter((arg) => arg !== '--stream').join(' ').trim();

if (!prompt) {
  console.error('用法：node scripts/llm-direct-test.mjs [--stream] "你好"');
  process.exit(2);
}

function maskKey(key) {
  return `${key.slice(0, 6)}...${key.slice(-4)}`;
}

try {
  const key = readDeepseekKey();
  console.log(`[llm-direct] key=${maskKey(key)} model=${DIRECT_DEFAULT_MODEL} stream=${useStream}`);
  const startedAt = Date.now();
  const result = useStream
    ? await chatDirectStream({ messages: [{ role: 'user', content: prompt }] })
    : await chatDirect({ messages: [{ role: 'user', content: prompt }] });
  console.log(`[llm-direct] ok in ${Date.now() - startedAt}ms`);
  console.log('--- text ---');
  console.log(result.text);
  console.log('--- usage ---');
  console.log(JSON.stringify(result.usage, null, 2));
} catch (error) {
  console.error('[llm-direct] 失败：' + (error?.message ?? error));
  process.exit(1);
}
