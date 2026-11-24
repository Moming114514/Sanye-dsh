// src/mcp-stdio.js —— P2「半脱壳」：极简 MCP stdio 客户端（零依赖，只用内置 child_process）
//
// 只实现桥接自跑工具循环所需的最小子集：
//   initialize → notifications/initialized → tools/list → tools/call
// 传输：MCP stdio（逐行 JSON-RPC 2.0，一条消息一行）。
//
// 设计约束（P2）：
// - spawn 用 node 绝对路径（默认 process.execPath，即当前 /opt/node-v22.23.4/bin/node）；
// - 每次 tools/call 默认 30s 超时；超时只 reject 该请求，不拖垮进程；
// - 子进程退出 / 启动失败时，reject 所有在途请求（不会留下永远 pending 的 Promise）；
// - close() 先关 stdin，2s 不退再 SIGTERM，1s 不退再 SIGKILL；
// - stderr 只保留末尾 4KB 供报错展示（MCP server 的启动日志走 stderr，不属于协议）。
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');

export const MCP_PROTOCOL_VERSION = '2024-11-05';
export const DEFAULT_CALL_TIMEOUT_MS = 30_000;
export const DEFAULT_CONNECT_TIMEOUT_MS = 20_000;
const STDERR_TAIL_CHARS = 4096;
const DEFAULT_MAX_BUFFER_BYTES = 32 * 1024 * 1024;

export class McpStdioError extends Error {
  constructor(message, code = 'MCP_STDIO_ERROR') {
    super(message);
    this.name = 'McpStdioError';
    this.code = code;
  }
}

/** 相对路径按仓库根解析（src/ 的上一级），与 DSH 用绝对路径 spawn 的行为一致。 */
export function resolveServerScript(script) {
  const value = String(script ?? '').trim();
  if (!value) throw new McpStdioError('缺少 MCP server 脚本路径', 'MCP_BAD_SCRIPT');
  return path.isAbsolute(value) ? value : path.resolve(PROJECT_ROOT, value);
}

/** 把 tools/call 的 result 归一成「一段文本 + isError」，图片/资源只留占位符。 */
export function formatToolResult(name, result) {
  const content = Array.isArray(result?.content) ? result.content : [];
  const parts = [];
  const images = [];
  for (const block of content) {
    if (!block || typeof block !== 'object') continue;
    if (block.type === 'text') {
      const text = String(block.text ?? '');
      if (text) parts.push(text);
    } else if (block.type === 'image') {
      // VISION_PASSTHROUGH：图片给上层（直连由 vision.js 描述，DSH 本来自己会看）
      if (block.data) images.push({ mimeType: String(block.mimeType || 'image/png'), data: String(block.data) });
      parts.push(`[image ${block.mimeType ?? 'unknown'}]`);
    } else if (block.type === 'resource') {
      parts.push(`[resource ${block.resource?.uri ?? ''}]`);
    } else {
      parts.push(`[${block.type ?? 'unknown'}]`);
    }
  }
  return {
    name,
    images,
    text: parts.join('\n'),
    isError: result?.isError === true,
    content,
    structuredContent: result?.structuredContent ?? null,
  };
}

function waitForExit(child, timeoutMs) {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve(true);
      return;
    }
    let settled = false;
    const onExit = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(true);
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.off('exit', onExit);
      resolve(false);
    }, timeoutMs);
    if (typeof timer.unref === 'function') timer.unref();
    child.once('exit', onExit);
  });
}

/**
 * 一个 MCP stdio 客户端 = 一个子进程 + 一张在途请求表。
 * 同一个实例不要并发 connect()，但 tools/list、tools/call 可以并发（按 id 配对）。
 */
export class McpStdioClient {
  constructor({
    script,
    nodePath = process.execPath,
    cwd = PROJECT_ROOT,
    env,
    clientInfo,
    callTimeoutMs = DEFAULT_CALL_TIMEOUT_MS,
    connectTimeoutMs = DEFAULT_CONNECT_TIMEOUT_MS,
    maxBufferBytes = DEFAULT_MAX_BUFFER_BYTES,
  } = {}) {
    this.script = resolveServerScript(script);
    if (!path.isAbsolute(String(nodePath))) {
      throw new McpStdioError(`nodePath 必须是绝对路径：${nodePath}`, 'MCP_BAD_NODE');
    }
    this.nodePath = String(nodePath);
    this.cwd = cwd;
    this.env = { ...process.env, ...(env ?? {}) };
    this.clientInfo = { name: 'surfcore-direct-agent', version: '0.1.0', ...(clientInfo ?? {}) };
    this.callTimeoutMs = callTimeoutMs;
    this.connectTimeoutMs = connectTimeoutMs;
    this.maxBufferBytes = maxBufferBytes;

    this.child = null;
    this.buffer = '';
    this.stderrTail = '';
    this.pending = new Map();
    this.nextId = 0;
    this.protocolWarnings = [];
    this.connected = false;
    this.connectPromise = null;
    this.closing = false;
    this.closed = false;
    this.exitInfo = null;
    this.serverInfo = null;
    this.capabilities = {};
    this.toolsCache = null;
  }

  get pid() {
    return this.child?.pid ?? null;
  }

  isAlive() {
    return Boolean(this.child && !this.exitInfo && this.child.exitCode === null);
  }

  _spawn() {
    const child = spawn(this.nodePath, [this.script], {
      cwd: this.cwd,
      env: this.env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.child = child;
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => this._onStdout(chunk));
    child.stderr.on('data', (chunk) => {
      this.stderrTail = (this.stderrTail + chunk).slice(-STDERR_TAIL_CHARS);
    });
    // EPIPE：子进程已退出时 exit 事件会统一 reject；这里只记录，避免未捕获异常。
    child.stdin.on('error', (error) => {
      this.stderrTail = (this.stderrTail + `\n[stdin] ${error?.message ?? error}`).slice(-STDERR_TAIL_CHARS);
    });
    child.on('error', (error) => {
      this.exitInfo = { code: null, signal: null, error };
      this._rejectAll(new McpStdioError(`MCP 进程启动失败：${error?.message ?? error}`, 'MCP_SPAWN_FAILED'));
    });
    child.on('exit', (code, signal) => {
      this.exitInfo = { code, signal };
      const tail = this.stderrTail.trim();
      const suffix = tail ? `；stderr 末尾：${tail.slice(-600)}` : '';
      this._rejectAll(new McpStdioError(
        this.closing
          ? `MCP 进程已关闭（code=${code}, signal=${signal ?? 'none'}）`
          : `MCP 进程退出（code=${code}, signal=${signal ?? 'none'}）${suffix}`,
        this.closing ? 'MCP_CLOSED' : 'MCP_EXITED',
      ));
    });
  }

  _onStdout(chunk) {
    this.buffer += chunk;
    if (Buffer.byteLength(this.buffer, 'utf8') > this.maxBufferBytes) {
      const error = new McpStdioError(
        `MCP 响应缓冲区超过 ${this.maxBufferBytes} 字节，已终止进程`,
        'MCP_BUFFER_OVERFLOW',
      );
      this.buffer = '';
      try { this.child?.kill('SIGKILL'); } catch {}
      this._rejectAll(error);
      return;
    }
    let newline;
    while ((newline = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, newline).replace(/\r$/, '');
      this.buffer = this.buffer.slice(newline + 1);
      if (line.trim()) this._onLine(line);
    }
  }

  _onLine(line) {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      // 有的 server 会往 stdout 打日志；协议消息必须能解析，解析不了的只留痕。
      this.protocolWarnings.push(`非 JSON 行：${line.slice(0, 160)}`);
      if (this.protocolWarnings.length > 5) this.protocolWarnings.shift();
      return;
    }
    if (!message || typeof message !== 'object') return;

    const hasId = message.id !== undefined && message.id !== null;
    if (hasId && message.method) { // server → client 请求（ping / roots / sampling）
      this._answerServerRequest(message);
      return;
    }
    if (!hasId) return; // server → client 通知：本客户端不需要处理

    const pending = this.pending.get(message.id);
    if (!pending) return;
    this.pending.delete(message.id);
    clearTimeout(pending.timer);
    if (message.error) {
      pending.reject(new McpStdioError(
        `MCP ${pending.label} 失败：${message.error.message ?? JSON.stringify(message.error)}（code=${message.error.code ?? 'unknown'}）`,
        'MCP_RPC_ERROR',
      ));
      return;
    }
    pending.resolve(message.result ?? {});
  }

  _answerServerRequest(message) {
    const reply = (payload) => {
      try { this._write({ jsonrpc: '2.0', id: message.id, ...payload }); } catch {}
    };
    if (message.method === 'ping') {
      reply({ result: {} });
      return;
    }
    if (message.method === 'roots/list') {
      reply({ result: { roots: [] } });
      return;
    }
    reply({ error: { code: -32601, message: `客户端不支持 ${message.method}` } });
  }

  _write(obj) {
    if (!this.child?.stdin || this.child.stdin.destroyed) {
      throw new McpStdioError('MCP stdin 已关闭', 'MCP_STDIN_CLOSED');
    }
    this.child.stdin.write(JSON.stringify(obj) + '\n');
  }

  _notify(method, params) {
    try {
      this._write({ jsonrpc: '2.0', method, ...(params ? { params } : {}) });
    } catch (error) {
      if (!this.closing) throw error;
    }
  }

  _request(method, params = {}, { timeoutMs = this.callTimeoutMs, label = method } = {}) {
    if (this.closed) throw new McpStdioError('MCP 客户端已关闭', 'MCP_CLOSED');
    if (this.exitInfo) {
      throw new McpStdioError(
        `MCP 进程不可用（code=${this.exitInfo.code}, signal=${this.exitInfo.signal ?? 'none'}）`,
        'MCP_EXITED',
      );
    }
    if (!this.child) throw new McpStdioError('MCP 客户端尚未 spawn，请先 connect()', 'MCP_NOT_STARTED');

    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new McpStdioError(`MCP ${label} 超时（${timeoutMs}ms）`, 'MCP_TIMEOUT'));
      }, timeoutMs);
      if (typeof timer.unref === 'function') timer.unref();
      this.pending.set(id, { resolve, reject, timer, label });
      try {
        this._write({ jsonrpc: '2.0', id, method, params });
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  _rejectAll(error) {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      this.pending.delete(id);
      pending.reject(error);
    }
  }

  async connect() {
    if (this.connected) return this;
    if (this.closed) throw new McpStdioError('MCP 客户端已关闭，不能重新 connect()', 'MCP_CLOSED');
    if (!this.connectPromise) {
      this.connectPromise = (async () => {
        this._spawn();
        const result = await this._request('initialize', {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: {},
          clientInfo: this.clientInfo,
        }, { timeoutMs: this.connectTimeoutMs, label: 'initialize' });
        this.serverInfo = result?.serverInfo ?? null;
        this.capabilities = result?.capabilities ?? {};
        this._notify('notifications/initialized');
        this.connected = true;
        return this;
      })();
      // 连接失败时把子进程收掉；错误本身交给调用方。
      this.connectPromise.catch(() => {
        try { this.child?.kill('SIGTERM'); } catch {}
      });
    }
    return this.connectPromise;
  }

  /** 返回 [{ name, description, inputSchema }]，首次调用后缓存。 */
  async listTools({ refresh = false, timeoutMs = this.callTimeoutMs } = {}) {
    if (this.toolsCache && !refresh) return this.toolsCache;
    const result = await this._request('tools/list', {}, { timeoutMs, label: 'tools/list' });
    const tools = (Array.isArray(result?.tools) ? result.tools : [])
      .map((tool) => ({
        name: String(tool?.name ?? ''),
        description: String(tool?.description ?? ''),
        inputSchema: tool?.inputSchema ?? { type: 'object', properties: {} },
      }))
      .filter((tool) => tool.name);
    this.toolsCache = tools;
    return tools;
  }

  /** 执行一个 MCP 工具，返回 { name, text, isError, content }。默认 30s 超时。 */
  async callTool(name, args = {}, { timeoutMs = this.callTimeoutMs } = {}) {
    // SLOW_TOOLS：本地画图/视频抽帧这类工具天然超过默认 30s，按工具放宽
    const SLOW_TOOL_TIMEOUTS = { qq_draw: 300000, video_storyboard: 300000, video_probe: 120000, video_zoom: 120000, qq_get_self_image: 120000 };
    if (timeoutMs === this.callTimeoutMs && SLOW_TOOL_TIMEOUTS[name]) timeoutMs = SLOW_TOOL_TIMEOUTS[name];
    const toolName = String(name ?? '').trim();
    if (!toolName) throw new McpStdioError('tools/call 需要工具名', 'MCP_BAD_TOOL');
    if (args !== undefined && args !== null && typeof args !== 'object') {
      throw new McpStdioError('tools/call 的 arguments 必须是对象', 'MCP_BAD_ARGS');
    }
    const result = await this._request(
      'tools/call',
      { name: toolName, arguments: args ?? {} },
      { timeoutMs, label: `tools/call ${toolName}` },
    );
    return formatToolResult(toolName, result);
  }

  /** 关闭：先关 stdin，超时再 SIGTERM / SIGKILL；所有在途请求以 MCP_CLOSED reject。 */
  async close({ graceMs = 2000, termMs = 1000 } = {}) {
    if (this.closed) return;
    this.closing = true;
    this._rejectAll(new McpStdioError('MCP 连接已关闭', 'MCP_CLOSED'));
    const child = this.child;
    if (!child || this.exitInfo) {
      this.closed = true;
      return;
    }
    const exited = waitForExit(child, graceMs);
    try { child.stdin.end(); } catch {}
    if (!(await exited)) {
      try { child.kill('SIGTERM'); } catch {}
      if (!(await waitForExit(child, termMs))) {
        try { child.kill('SIGKILL'); } catch {}
        await waitForExit(child, 500);
      }
    }
    this.closed = true;
  }
}

/** 便捷工厂：new + connect 一步到位。 */
export async function openMcpStdio(options = {}) {
  const client = new McpStdioClient(options);
  await client.connect();
  return client;
}
