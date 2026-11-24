// src/direct-agent.js —— P2「半脱壳」：桥接自己跑「模型 ↔ MCP 工具」循环
//
// 本模块只做离线 / 诊断用途，**不接管唤醒路径**：bridge.js 仍走 DSH，
// sendWakePromptV2 / 人格卡 / config.socialV2 都不受影响。
//
// 一轮的流程：
//   1) chatDirect(messages=[system,user] + tools)；
//   2) 响应里有 tool_calls → 逐个经 MCP stdio 执行 → 结果以 role:'tool' 回填；
//   3) 再请求，直到没有 tool_calls 或达到 maxSteps。
//
// 工具名映射：MCP 的 `qq_list_groups` 暴露给模型时加前缀 `snowluma__`，
// 避免与内置工具 / 其它 MCP server 重名；执行前再剥回 MCP 原名。
import { chatDirect, DIRECT_DEFAULT_MODEL } from './llm-direct.js';

export const DEFAULT_TOOL_PREFIX = 'snowluma__';
export const DEFAULT_MAX_STEPS = 6;
export const DEFAULT_MAX_TOOL_RESULT_CHARS = 12_000;

/** MCP 原名 → 暴露给模型的公开名（已经带前缀 / 已含 __ 的保持不变）。 */
export function toPublicToolName(name, prefix = DEFAULT_TOOL_PREFIX) {
  const raw = String(name ?? '').trim();
  if (!raw) return raw;
  if (raw.startsWith(prefix)) return raw;
  if (raw.includes('__')) return raw;
  return `${prefix}${raw}`;
}

/** 公开名 → MCP 原名（只剥自己这一层前缀）。 */
export function toMcpToolName(publicName, prefix = DEFAULT_TOOL_PREFIX) {
  const name = String(publicName ?? '');
  return name.startsWith(prefix) ? name.slice(prefix.length) : name;
}

function normalizeParameters(parameters) {
  if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters)) {
    return { type: 'object', properties: {} };
  }
  if (!parameters.type) return { type: 'object', ...parameters };
  return parameters;
}

/**
 * 把 MCP 工具描述（{name, description, inputSchema}）或已写好的 OpenAI 工具
 * （{type:'function', function:{...}}）统一成可发给 chatDirect 的结构。
 * @returns {{openai: object, publicName: string, rawName: string, impl: Function|null}[]}
 */
export function normalizeToolList(tools = [], { prefix = DEFAULT_TOOL_PREFIX } = {}) {
  const list = Array.isArray(tools) ? tools : [];
  const seen = new Set();
  return list.map((tool, index) => {
    if (!tool || typeof tool !== 'object') throw new Error(`tools[${index}] 必须是对象`);
    const isOpenAI = Boolean(tool.function);
    const declaredName = String(isOpenAI ? tool.function.name ?? '' : tool.name ?? '').trim();
    if (!declaredName) throw new Error(`tools[${index}] 缺少工具名`);

    const publicName = isOpenAI ? declaredName : toPublicToolName(declaredName, prefix);
    if (seen.has(publicName)) throw new Error(`工具名重复：${publicName}`);
    seen.add(publicName);

    const rawName = isOpenAI ? toMcpToolName(declaredName, prefix) : declaredName;
    const description = String(isOpenAI ? tool.function.description ?? '' : tool.description ?? '');
    const parameters = normalizeParameters(isOpenAI ? tool.function.parameters : tool.inputSchema);
    const impl = typeof tool.call === 'function'
      ? tool.call
      : (typeof tool.impl === 'function' ? tool.impl : null);

    return {
      publicName,
      rawName,
      impl,
      openai: { type: 'function', function: { name: publicName, description, parameters } },
    };
  });
}

function parseToolArguments(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return { ok: true, value: {} };
  if (typeof raw === 'object') return { ok: true, value: raw };
  try {
    const value = JSON.parse(String(raw));
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return { ok: false, error: '参数必须是 JSON 对象' };
    }
    return { ok: true, value };
  } catch (error) {
    return { ok: false, error: error?.message ?? String(error) };
  }
}

function truncate(text, maxChars) {
  const value = String(text ?? '');
  if (!maxChars || value.length <= maxChars) return value;
  return `${value.slice(0, maxChars)}\n…（已截断，原长 ${value.length} 字）`;
}

async function executeToolCall({ entry, publicName, args, callTool, client, maxChars }) {
  const startedAt = Date.now();
  const mcpName = entry?.rawName ?? publicName;
  let text = '';
  let ok = true;

  try {
    let result;
    if (entry?.impl) {
      result = await entry.impl(args);
    } else if (typeof callTool === 'function') {
      result = await callTool(mcpName, args);
    } else if (client && typeof client.callTool === 'function') {
      result = await client.callTool(mcpName, args);
    } else {
      throw new Error(`没有可用的工具执行器（callTool / client / tools[].call）：${publicName}`);
    }

    if (typeof result === 'string') {
      text = result;
    } else {
      text = String(result?.text ?? '');
      if (result?.isError === true) ok = false;
    }
    if (!text.trim()) text = ok ? '（工具没有返回文本）' : '（工具返回错误但没有文本）';
  } catch (error) {
    ok = false;
    text = `工具执行失败：${error?.message ?? error}`;
  }

  return { name: publicName, mcpName, ok, ms: Date.now() - startedAt, text: truncate(text, maxChars) };
}

function addUsage(total, usage) {
  if (!usage || typeof usage !== 'object') return;
  for (const [key, value] of Object.entries(usage)) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      total[key] = (total[key] ?? 0) + value;
    }
  }
}

/**
 * 跑一轮完整的「模型 + 工具」循环。
 *
 * @param {object} options
 * @param {string} options.system system prompt
 * @param {string} options.user 本轮用户输入
 * @param {object[]} [options.tools] MCP 工具描述或 OpenAI 工具声明
 * @param {(name: string, args: object) => Promise<string|{text: string, isError?: boolean}>} [options.callTool] 执行器（收到 MCP 原名）
 * @param {{callTool: Function}} [options.client] 也可直接传 McpStdioClient
 * @param {number} [options.maxSteps=6] 最多请求模型几轮
 * @param {string} [options.model='deepseek-chat']
 * @param {number} [options.temperature=0.7]
 * @param {number} [options.maxTokens=1200]
 * @param {AbortSignal} [options.signal]
 * @param {string} [options.prefix='snowluma__']
 * @param {number} [options.maxToolResultChars=12000] 单个工具结果回填给模型的上限
 * @param {(step: object) => void} [options.onStep] 每步回调（调试/测试用）
 * @returns {Promise<{text: string, steps: number, toolLog: object[], usage: object, messages: object[]}>}
 */
export async function runTurn({
  system,
  user,
  tools = [],
  callTool,
  client,
  maxSteps = DEFAULT_MAX_STEPS,
  model = DIRECT_DEFAULT_MODEL,
  temperature = 0.7,
  presencePenalty = 0,
  frequencyPenalty = 0,
  maxTokens = 1200,
  signal,
  prefix = DEFAULT_TOOL_PREFIX,
  maxToolResultChars = DEFAULT_MAX_TOOL_RESULT_CHARS,
  priming = '',
  onStep,
} = {}) {
  if (typeof system !== 'string' || system.trim() === '') throw new Error('runTurn 需要非空 system');
  if (typeof user !== 'string' || user.trim() === '') throw new Error('runTurn 需要非空 user');
  if (!Number.isInteger(maxSteps) || maxSteps < 1) throw new Error('maxSteps 必须是 >=1 的整数');

  const normalized = normalizeToolList(tools, { prefix });
  if (!callTool && !client && normalized.some((tool) => !tool.impl)) {
    throw new Error('runTurn 需要 callTool 或 client（tools[].call 只覆盖内置实现）');
  }
  const byPublicName = new Map(normalized.map((tool) => [tool.publicName, tool]));
  const openaiTools = normalized.map((tool) => tool.openai);
  const messages = [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
  // SCENE_PRIME：最后一条 assistant 停在未完成处，锁死第三人称视角与语域
  if (typeof priming === 'string' && priming.trim() !== '') {
    messages.push({ role: 'assistant', content: priming, prefix: true });
  }
  const toolLog = [];
  const usage = {};
  let text = '';
  let steps = 0;

  for (let step = 1; step <= maxSteps; step += 1) {
    steps = step;
    const response = await chatDirect({
      messages,
      model,
      temperature,
      presencePenalty,
      frequencyPenalty,
      maxTokens,
      signal,
      ...(openaiTools.length > 0 ? { tools: openaiTools } : {}),
    });
    addUsage(usage, response.usage);
    text = response.text;
    const calls = Array.isArray(response.toolCalls) ? response.toolCalls : [];

    if (calls.length === 0) {
      await onStep?.({ step, text, toolCalls: [], results: [] });
      break;
    }

    // 回填 assistant(tool_calls)，保持 id/name/arguments 原样，模型下一轮才对得上。
    messages.push({
      role: 'assistant',
      content: response.text || '',
      tool_calls: calls.map((call) => ({
        id: call.id,
        type: 'function',
        function: {
          name: call.function?.name,
          arguments: call.function?.arguments ?? '{}',
        },
      })),
    });

    const results = [];
    for (const call of calls) {
      const publicName = String(call.function?.name ?? '').trim();
      const entry = byPublicName.get(publicName);
      const parsed = parseToolArguments(call.function?.arguments);
      let outcome;
      let loggedArgs = null;

      if (!entry) {
        outcome = {
          name: publicName,
          mcpName: publicName,
          ok: false,
          ms: 0,
          text: `模型请求了未暴露的工具：${publicName || '(空)'}`,
        };
      } else if (!parsed.ok) {
        outcome = {
          name: publicName,
          mcpName: entry.rawName,
          ok: false,
          ms: 0,
          text: `工具参数不是合法 JSON：${parsed.error}；原始参数：${String(call.function?.arguments ?? '').slice(0, 200)}`,
        };
      } else {
        loggedArgs = parsed.value;
        outcome = await executeToolCall({
          entry,
          publicName,
          args: parsed.value,
          callTool,
          client,
          maxChars: maxToolResultChars,
        });
      }

      toolLog.push({
        name: outcome.name,
        args: loggedArgs,
        ok: outcome.ok,
        ms: outcome.ms,
        ...(outcome.ok ? {} : { error: outcome.text.slice(0, 300) }),
      });

      // role:'tool' 必须带 tool_call_id；没有 id 的异常响应不能回填，直接终止更安全。
      if (!call.id) {
        text = `模型返回的 tool_call 缺少 id，无法回填工具结果（${publicName}）`;
        results.push(outcome);
        await onStep?.({ step, text: '', toolCalls: calls, results });
        return { text, steps, toolLog, usage, messages };
      }

      messages.push({
        role: 'tool',
        tool_call_id: String(call.id),
        content: outcome.text,
      });
      results.push(outcome);
    }

    // STOP_AFTER_SEND：消息已经发出去了就不必再请求模型，剩下几步全是白花钱，
    // 而且她会在等待回复里自己找话说（曾因此连发/复读）。
    if (typeof shouldStop === 'function' && shouldStop()) {
      await onStep?.({
        step,
        text: response.text,
        toolCalls: calls.map((call) => ({ id: call.id, name: call.function?.name, arguments: call.function?.arguments })),
        results,
      });
      return { text: response.text || '', steps, toolLog, usage, messages, stopped: true };
    }

    await onStep?.({
      step,
      text: response.text,
      toolCalls: calls.map((call) => ({
        id: call.id,
        name: call.function?.name,
        arguments: call.function?.arguments,
      })),
      results,
    });
  }

  if (!text.trim()) {
    text = steps >= maxSteps
      ? '（已达到最大步数，模型仍在请求工具，未生成最终回复）'
      : '（模型没有返回文本）';
  }

  return { text, steps, toolLog, usage, messages };
}
