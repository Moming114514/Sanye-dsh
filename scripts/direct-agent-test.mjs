#!/usr/bin/env node
// scripts/direct-agent-test.mjs —— P2 离线验收：不经 DSH，自己跑一轮「模型 + MCP 工具」循环
//
//   /opt/node-v22.23.4/bin/node scripts/direct-agent-test.mjs \
//     --tool snowluma__qq_list_groups --args '{}' --user "看看我在哪些群"
//
//   node scripts/direct-agent-test.mjs --list                  # 只列工具
//   node scripts/direct-agent-test.mjs --probe --tool snowluma__qq_list_groups   # 只调工具、不调模型
//
// 安全：默认只暴露 READONLY 白名单；--tool 指定白名单外（发消息/改资料/删东西）会被拒绝。
// 不打印 API key；不经过 bridge.js / sendWakePromptV2 / DSH 唤醒路径。
import { openMcpStdio } from '../src/mcp-stdio.js';
import { runTurn, toMcpToolName } from '../src/direct-agent.js';

const SERVERS = {
  snowluma: {
    script: 'src/mcp-snowluma-safe.js',
    prefix: 'snowluma__',
    readonly: new Set([
      'qq_list_groups',
      'qq_status',
      'qq_get_prompt',
      'qq_memory_query',
      'qq_list_stickers',
      'qq_read_group_recent',
      'qq_get_message_detail',
      'qq_get_forward_msg',
      'qq_get_unread_messages',
      'qq_get_context_snapshot',
    ]),
  },
  'snowluma-host': {
    script: 'src/mcp-host-server.js',
    prefix: 'snowluma-host__',
    readonly: new Set(['snowluma_status']),
  },
  'web-search-safe': {
    script: 'src/mcp-web-search-safe.js',
    prefix: 'web-search-safe__',
    readonly: new Set(['web_search', 'web_fetch']),
  },
};

// 双保险：即使白名单写错，也不放行这些写操作。
const MUTATING_RE = /(^|_)(send|reply|poke|collect|close|mark_read|pin|diary|impression|set|delete|clear|upload|download|qzone|profile|avatar|learn|append|loop)(_|$)/i;

const DEFAULT_SYSTEM = [
  '你是「三叶」，现在在做一次离线的工具循环自检。',
  '规则：',
  '1) 只使用提供的只读工具；能用工具确认的事实必须先调用工具，不要凭记忆或编造。',
  '2) 工具失败就如实说失败原因，不要假装成功。',
  '3) 最终用中文简短回答。',
].join('\n');

const HELP = `用法：node scripts/direct-agent-test.mjs [选项]

  --tool <name>        只暴露这个工具，可重复；名字可写 snowluma__qq_list_groups 或 qq_list_groups
  --args <json>        工具参数提示（--probe 时直接使用；循环模式下作为调用提示）
  --user <text>        用户输入（默认「看看我在哪些群」）
  --system <text>      覆盖 system prompt
  --max-steps <n>      最多模型轮数（默认 6）
  --model <name>       模型（默认 deepseek-chat）
  --temperature <n>    默认 0.2
  --max-tokens <n>     单轮上限（默认 1200）
  --server <name>      snowluma | snowluma-host | web-search-safe（默认 snowluma）
  --timeout <ms>       MCP 单次调用超时（默认 30000）
  --list               只列工具后退出
  --probe              只调用工具、不调用模型（需 --tool）
  --allow-mutating     允许非只读工具（默认拒绝）
  --no-require-tool    循环没有 tool_call 也算成功（默认指定 --tool 时要求至少一次调用）
  -h, --help           显示本帮助
`;

function fail(message) {
  throw new Error(message);
}

function parseArgv(argv) {
  const options = {
    tools: [],
    args: null,
    user: '看看我在哪些群',
    system: '',
    maxSteps: 6,
    model: 'deepseek-chat',
    temperature: 0.2,
    maxTokens: 1200,
    server: 'snowluma',
    timeout: 30_000,
    list: false,
    probe: false,
    allowMutating: false,
    requireTool: true,
  };

  const valueOf = (index) => {
    if (index + 1 >= argv.length) fail(`参数 ${argv[index]} 缺少值`);
    return argv[index + 1];
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const numeric = (raw, label) => {
      const value = Number(raw);
      if (!Number.isFinite(value)) fail(`${label} 必须是数字：${raw}`);
      return value;
    };
    switch (arg) {
      case '--tool': options.tools.push(valueOf(i)); i += 1; break;
      case '--args': options.args = valueOf(i); i += 1; break;
      case '--user': options.user = valueOf(i); i += 1; break;
      case '--system': options.system = valueOf(i); i += 1; break;
      case '--max-steps': options.maxSteps = numeric(valueOf(i), '--max-steps'); i += 1; break;
      case '--model': options.model = valueOf(i); i += 1; break;
      case '--temperature': options.temperature = numeric(valueOf(i), '--temperature'); i += 1; break;
      case '--max-tokens': options.maxTokens = numeric(valueOf(i), '--max-tokens'); i += 1; break;
      case '--server': options.server = valueOf(i); i += 1; break;
      case '--timeout': options.timeout = numeric(valueOf(i), '--timeout'); i += 1; break;
      case '--list': options.list = true; break;
      case '--probe': options.probe = true; break;
      case '--allow-mutating': options.allowMutating = true; break;
      case '--no-require-tool': options.requireTool = false; break;
      case '-h':
      case '--help': console.log(HELP); process.exit(0); break;
      default: fail(`未知参数：${arg}\n\n${HELP}`);
    }
  }

  if (!Number.isInteger(options.maxSteps) || options.maxSteps < 1) fail('--max-steps 必须是 >=1 的整数');
  if (options.args !== null) {
    try {
      const parsed = JSON.parse(options.args);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) fail('--args 必须是 JSON 对象');
      options.args = parsed;
    } catch (error) {
      fail(`--args 不是合法 JSON：${error?.message ?? error}`);
    }
  }
  return options;
}

function redact(value) {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(redact);
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = /token|key|secret|authorization/i.test(key) ? '***' : redact(item);
  }
  return out;
}

function oneLine(text, maxChars = 400) {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim();
  return value.length > maxChars ? `${value.slice(0, maxChars)}…` : value;
}

function selectTools(allTools, server, options) {
  const byRawName = new Map(allTools.map((tool) => [tool.name, tool]));
  if (options.tools.length === 0) {
    return allTools.filter((tool) => server.readonly.has(tool.name));
  }

  const selected = [];
  for (const spec of options.tools) {
    const rawName = toMcpToolName(spec, server.prefix);
    const tool = byRawName.get(rawName) ?? byRawName.get(spec);
    if (!tool) {
      fail(`工具不存在：${spec}（${options.server} 可用：${[...byRawName.keys()].join(', ')}）`);
    }
    if (!options.allowMutating) {
      if (!server.readonly.has(tool.name)) {
        fail(`拒绝调用非只读工具：${tool.name}（只允许：${[...server.readonly].join(', ')}；确实要调用请显式加 --allow-mutating）`);
      }
      if (MUTATING_RE.test(tool.name)) fail(`拒绝调用疑似写操作工具：${tool.name}`);
    }
    selected.push(tool);
  }
  return selected;
}

async function main() {
  const options = parseArgv(process.argv.slice(2));
  const server = SERVERS[options.server];
  if (!server) fail(`未知 server：${options.server}（可选：${Object.keys(SERVERS).join(' | ')}）`);
  if (options.probe && options.tools.length === 0) fail('--probe 需要 --tool');

  const client = await openMcpStdio({ script: server.script, callTimeoutMs: options.timeout });
  try {
    const allTools = await client.listTools();
    const selected = selectTools(allTools, server, options);

    if (options.list) {
      console.log(`[mcp] ${options.server}：${allTools.length} 个工具，只读白名单 ${selected.length} 个`);
      for (const tool of selected) {
        console.log(`- ${server.prefix}${tool.name}  ${oneLine(tool.description, 90)}`);
      }
      return 0;
    }

    if (options.probe) {
      const tool = selected[0];
      const startedAt = Date.now();
      console.log(`[probe] ${tool.name} ${JSON.stringify(options.args ?? {})}`);
      const result = await client.callTool(tool.name, options.args ?? {});
      console.log(`[probe] isError=${result.isError} elapsed=${Date.now() - startedAt}ms`);
      console.log(result.text);
      return result.isError ? 1 : 0;
    }

    const prefix = server.prefix;
    const system = options.system || DEFAULT_SYSTEM;
    const argsHint = options.args && Object.keys(options.args).length > 0
      ? `\n调用工具时的参数请使用：${JSON.stringify(options.args)}`
      : '';

    console.log(`[loop] server=${options.server} script=${server.script} node=${process.execPath}`);
    console.log(`[loop] model=${options.model} maxSteps=${options.maxSteps} tools=${selected.length}`);
    console.log('\n--- system ---');
    console.log(system);
    console.log('\n--- user ---');
    console.log(options.user);

    const startedAt = Date.now();
    const result = await runTurn({
      system: system + argsHint,
      user: options.user,
      tools: selected,
      client,
      maxSteps: options.maxSteps,
      model: options.model,
      temperature: options.temperature,
      maxTokens: options.maxTokens,
      prefix,
      onStep: ({ step, text, toolCalls, results }) => {
        console.log(`\n--- step ${step} ---`);
        if (toolCalls.length === 0) {
          console.log('assistant: 无 tool_calls');
          console.log(text);
          return;
        }
        console.log(`assistant: 请求 ${toolCalls.length} 个工具（文本 ${JSON.stringify(oneLine(text, 80))}）`);
        for (const call of toolCalls) {
          console.log(`  -> ${call.name} ${oneLine(JSON.stringify(redact(call.arguments)), 200)}`);
        }
        for (const item of results) {
          console.log(`  <- ${item.ok ? 'ok' : 'ERR'} ${item.ms}ms  ${oneLine(item.text, 400)}`);
        }
      },
    });

    console.log('\n--- final text ---');
    console.log(result.text);
    console.log('\n--- toolLog ---');
    console.log(JSON.stringify(result.toolLog, null, 2));
    console.log('\n--- usage ---');
    console.log(JSON.stringify(result.usage, null, 2));
    console.log(`\n--- timing ---\nsteps=${result.steps} elapsed=${Date.now() - startedAt}ms`);

    if (options.requireTool && options.tools.length > 0 && result.toolLog.length === 0) {
      console.error('\n❌ 本轮没有发生任何 tool_call（加 --no-require-tool 可放宽）');
      return 1;
    }
    return 0;
  } finally {
    await client.close();
  }
}

main()
  .then((code) => { process.exitCode = code ?? 0; })
  .catch((error) => {
    console.error(`❌ ${error?.message ?? error}`);
    process.exitCode = 1;
  });
