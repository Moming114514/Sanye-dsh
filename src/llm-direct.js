// src/llm-direct.js —— P1「半脱壳」：不经 DSH，直连 DeepSeek Chat Completions
//
// 本模块只做三件事：
//   1) readDeepseekKey()：从 ~/.dsh/.credentials.yaml 取 DEEPSEEK_API_KEY；
//   2) chatDirect()：非流式单轮/多轮补全，60s 超时，错误带 HTTP 状态 + 响应体前 300 字；
//   3) chatDirectStream()：SSE 流式版本（可选能力，按 data: 帧逐行解析）。
//
// 注意：本模块**不接管唤醒路径**。bridge 目前只在 /api/llm/direct 只读诊断路由里
// 调用它；sendWakePromptV2 / 人格卡 / 记忆注入的行为完全不变。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DIRECT_API_URL = 'https://api.deepseek.com/chat/completions';
export const DIRECT_DEFAULT_MODEL = 'deepseek-chat';
export const DIRECT_TIMEOUT_MS = 60_000;
export const CREDENTIALS_PATH = path.join(os.homedir(), '.dsh', '.credentials.yaml');

// P2 扩展：工具循环需要 assistant.tool_calls 与 role:'tool' 回填；
// 不传 tools 的旧调用方行为完全不变（仍拒绝空 content）。
const ROLES = new Set(['system', 'user', 'assistant', 'tool']);

function normalizeToolCalls(toolCalls, index) {
  if (!Array.isArray(toolCalls)) throw new Error(`messages[${index}].tool_calls 必须是数组`);
  return toolCalls.map((call, callIndex) => {
    const id = String(call?.id ?? '');
    const name = String(call?.function?.name ?? '');
    if (!id || !name) {
      throw new Error(`messages[${index}].tool_calls[${callIndex}] 缺少 id/function.name`);
    }
    const args = typeof call?.function?.arguments === 'string'
      ? call.function.arguments
      : JSON.stringify(call?.function?.arguments ?? {});
    return { id, type: 'function', function: { name, arguments: args } };
  });
}

/**
 * 读取 DeepSeek API key。
 * 凭据文件形如：
 *   refs:
 *     DEEPSEEK_API_KEY: sk-...
 * 找不到文件 / 找不到 key 时抛出可直接展示给人看的错误（不包含其它凭据内容）。
 * @returns {string}
 */
export function readDeepseekKey() {
  let text;
  try {
    text = fs.readFileSync(CREDENTIALS_PATH, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new Error(`找不到 DeepSeek 凭据文件：${CREDENTIALS_PATH}（需要 DEEPSEEK_API_KEY）`);
    }
    throw new Error(`读取 DeepSeek 凭据文件失败（${CREDENTIALS_PATH}）：${error?.message ?? error}`);
  }
  const match = text.match(/DEEPSEEK_API_KEY\s*:\s*(\S+)/);
  const key = match?.[1]?.replace(/^['"]|['"]$/g, '').trim() ?? '';
  if (!key || !key.startsWith('sk-')) {
    throw new Error(`凭据文件 ${CREDENTIALS_PATH} 中没有有效的 DEEPSEEK_API_KEY`);
  }
  return key;
}

function cleanSurrogates(input) {
  return String(input ?? '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/g, '')
    .replace(/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');
}

function normalizeMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error('messages 必须是非空数组');
  }
  return messages.map((message, index) => {
    if (!message || typeof message !== 'object') {
      throw new Error(`messages[${index}] 必须是 { role, content } 对象`);
    }
    if (typeof message.content === 'string') {
      message = { ...message, content: cleanSurrogates(message.content) };
    }
    const role = String(message.role ?? '');
    if (!ROLES.has(role)) throw new Error(`messages[${index}].role 不支持：${role || '(空)'}`);

    if (role === 'tool') {
      const toolCallId = String(message.tool_call_id ?? '');
      if (!toolCallId) throw new Error(`messages[${index}].tool_call_id 必须是非空字符串`);
      if (typeof message.content !== 'string') {
        throw new Error(`messages[${index}].content 必须是字符串（工具结果）`);
      }
      return { role, tool_call_id: toolCallId, content: message.content };
    }

    // assistant 携带 tool_calls 时 content 允许为空（DeepSeek 正常会返回空串）。
    if (role === 'assistant' && Array.isArray(message.tool_calls) && message.tool_calls.length > 0) {
      const content = typeof message.content === 'string' ? message.content : '';
      return { role, content, tool_calls: normalizeToolCalls(message.tool_calls, index) };
    }

    if (typeof message.content !== 'string' || message.content.trim() === '') {
      throw new Error(`messages[${index}].content 必须是非空字符串`);
    }
    return { role, content: message.content };
  });
}

function timeoutSignal(signal) {
  const timeout = AbortSignal.timeout(DIRECT_TIMEOUT_MS);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

function explainFetchError(error, signal) {
  const name = error?.name;
  if (name === 'TimeoutError' || (name === 'AbortError' && !signal?.aborted)) {
    return new Error(`直连 DeepSeek 超时（${DIRECT_TIMEOUT_MS / 1000}s）`);
  }
  if (name === 'AbortError') return new Error('直连 DeepSeek 请求已取消');
  return new Error(`直连 DeepSeek 请求失败：${error?.message ?? error}`);
}

/**
 * 非流式补全。
 * @param {object} options
 * @param {{role: string, content: string}[]} options.messages
 * @param {string} [options.model='deepseek-chat']
 * @param {number} [options.temperature=0.9]
 * @param {number} [options.maxTokens=800]
 * @param {AbortSignal} [options.signal]
 * @param {object[]} [options.tools] OpenAI function 格式的工具声明（P2，可选）
 * @returns {Promise<{text: string, usage: object|null, toolCalls: object[], message: object, finishReason: string|null}>}
 */
export async function chatDirect({
  messages,
  model = DIRECT_DEFAULT_MODEL,
  temperature = 0.9,
  topP = 1,
  presencePenalty = 0,
  frequencyPenalty = 0,
  maxTokens = 800,
  signal,
  tools,
} = {}) {
  const key = readDeepseekKey();
  const resolvedModel = String(model || DIRECT_DEFAULT_MODEL);
  const payload = {
    model: resolvedModel,
    messages: normalizeMessages(messages),
    temperature,
    top_p: topP,
    presence_penalty: presencePenalty,
    frequency_penalty: frequencyPenalty,
    max_tokens: maxTokens,
    stream: false,
  };
  // P2：OpenAI function calling。不传 tools 时 payload 与 P1 完全一致。
  if (Array.isArray(tools) && tools.length > 0) {
    payload.tools = tools;
    payload.tool_choice = 'auto';
  }

  let response;
  let raw;
  try {
    response = await fetch(DIRECT_API_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${key}`,
      },
      body: JSON.stringify(payload),
      signal: timeoutSignal(signal),
    });
    raw = await response.text();
  } catch (error) {
    throw explainFetchError(error, signal);
  }

  if (!response.ok) {
    const statusText = response.statusText ? ` ${response.statusText}` : '';
    throw new Error(`DeepSeek HTTP ${response.status}${statusText}：${raw.slice(0, 300)}`);
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(`DeepSeek 返回非 JSON（HTTP ${response.status}）：${raw.slice(0, 300)}`);
  }

  const message = data?.choices?.[0]?.message ?? {};
  const text = String(message?.content ?? '');
  const toolCalls = Array.isArray(message?.tool_calls) ? message.tool_calls : [];
  // 只有「既没有文本也没有工具调用」才算空响应；带 tool_calls 的空 content 是正常的。
  if (!text.trim() && toolCalls.length === 0) {
    throw new Error(`DeepSeek 返回空 content（model=${resolvedModel}）：${raw.slice(0, 300)}`);
  }
  return {
    text,
    usage: data?.usage ?? null,
    toolCalls,
    message,
    finishReason: data?.choices?.[0]?.finish_reason ?? null,
  };
}

/**
 * SSE 流式补全（可选能力）。逐行解析 `data: {...}`，忽略心跳/注释行；
 * `data: [DONE]` 结束。usage 依赖服务端返回（DeepSeek 在 stream_options.include_usage 时给）。
 * @param {object} options 同 chatDirect，另加 onDelta(deltaText)
 * @returns {Promise<{text: string, usage: object|null}>}
 */
export async function chatDirectStream({
  messages,
  model = DIRECT_DEFAULT_MODEL,
  temperature = 0.9,
  presencePenalty = 0,
  frequencyPenalty = 0,
  maxTokens = 800,
  signal,
  onDelta,
} = {}) {
  const key = readDeepseekKey();
  const resolvedModel = String(model || DIRECT_DEFAULT_MODEL);
  const payload = {
    model: resolvedModel,
    messages: normalizeMessages(messages),
    temperature,
    top_p: topP,
    presence_penalty: presencePenalty,
    frequency_penalty: frequencyPenalty,
    max_tokens: maxTokens,
    stream: true,
    stream_options: { include_usage: true },
  };

  let response;
  try {
    response = await fetch(DIRECT_API_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${key}`,
      },
      body: JSON.stringify(payload),
      signal: timeoutSignal(signal),
    });
  } catch (error) {
    throw explainFetchError(error, signal);
  }

  if (!response.ok) {
    const statusText = response.statusText ? ` ${response.statusText}` : '';
    const raw = await response.text().catch(() => '');
    throw new Error(`DeepSeek HTTP ${response.status}${statusText}：${raw.slice(0, 300)}`);
  }
  if (!response.body) throw new Error('DeepSeek 流式响应没有 body');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let usage = null;
  let finished = false;

  // 返回 true 表示收到 [DONE]，可以停止读取。
  const consumeLine = (line) => {
    if (!line.startsWith('data:')) return false;
    const payloadText = line.slice(5).trim();
    if (!payloadText || payloadText === '[DONE]') return payloadText === '[DONE]';
    let event;
    try {
      event = JSON.parse(payloadText);
    } catch {
      return false; // 心跳/非 JSON 帧：跳过
    }
    const delta = event?.choices?.[0]?.delta?.content;
    if (typeof delta === 'string' && delta) {
      text += delta;
      try { onDelta?.(delta); } catch {}
    }
    if (event?.usage) usage = event.usage;
    return false;
  };

  try {
    while (!finished) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).replace(/\r$/, '');
        buffer = buffer.slice(newline + 1);
        if (consumeLine(line)) { finished = true; break; }
      }
    }
    if (!finished) {
      buffer += decoder.decode();
      for (const line of buffer.split('\n')) {
        if (consumeLine(line.replace(/\r$/, ''))) break;
      }
    }
  } catch (error) {
    throw explainFetchError(error, signal);
  } finally {
    try { await reader.cancel(); } catch {}
  }

  if (!text.trim()) {
    throw new Error(`DeepSeek 流式返回空 content（model=${resolvedModel}）`);
  }
  return { text, usage };
}
