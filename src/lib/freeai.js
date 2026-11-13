// FREEAi：免费模型摘要（OpenAI 兼容 /chat/completions），失败重试 4 次后返回 null。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const SYSTEM_PROMPT = '把对话归纳成恰好 3 行：第1行他讲了什么事（20字内，不复述原句）；第2行他的状态（15字内）；第3行她怎么接的（20字内）。不评价、不建议、不加戏。';

export function freeaiConfigPath() {
  return process.env.FREEAI_CONFIG || path.join(os.homedir(), '.dsh', 'surfcore', 'state', 'freeai.json');
}

export function loadFreeaiConfig() {
  try {
    const j = JSON.parse(fs.readFileSync(freeaiConfigPath(), 'utf8'));
    if (!j || !j.baseUrl || !j.model) return null;
    return { baseUrl: String(j.baseUrl).replace(/\/+$/, ''), apiKey: String(j.apiKey || ''), model: String(j.model) };
  } catch {
    return null;
  }
}

export function desensitize(text) {
  return String(text || '')
    .replace(/https?:\/\/[^\s，。、；！？]+/g, '[链接]')
    .replace(/\d{5,}/g, '[数字]')
    .replace(/Moming|主人/g, '他');
}

const sleepReal = (ms) => new Promise((r) => setTimeout(r, ms));

export async function summarize({
  text,
  maxTokens = 300,
  config = null,
  fetchImpl = globalThis.fetch,
  sleep = sleepReal,
  log = () => {},
} = {}) {
  const cfg = config || loadFreeaiConfig();
  if (!cfg) return null;
  const content = desensitize(text).slice(0, 3000);
  const body = {
    model: cfg.model,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content },
    ],
    max_tokens: Math.max(1, Number(maxTokens) || 300),
    temperature: 0.3,
    thinking: { type: 'disabled' },
  };
  const delays = [2, 4, 6];
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const res = await fetchImpl(cfg.baseUrl + '/chat/completions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(cfg.apiKey ? { authorization: 'Bearer ' + cfg.apiKey } : {}),
        },
        body: JSON.stringify(body),
      });
      if (res && res.ok) {
        const j = await res.json();
        const out = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
        if (out && String(out).trim()) return String(out).trim();
      }
    } catch (e) {
      log('[freeai] 第 ' + attempt + ' 次失败：' + (e && e.message ? e.message : e));
    }
    if (attempt < 4) await sleep(delays[attempt - 1] * 1000);
  }
  return null;
}
