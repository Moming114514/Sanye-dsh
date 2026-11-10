// 她发出的消息落盘（只追加，不参与任何判断）。
// 目的：事后能查「她到底发了什么、这条是哪种唤醒、走的哪条发送路径」。
// 契约：写失败只记日志，绝不抛错——发消息永远不能被记录拖垮。
import fs from 'node:fs';
import path from 'node:path';

export const SENT_LOG_FILE = 'qq-sent.jsonl';
export const SENT_LOG_MAX_BYTES = 20 * 1024 * 1024;
export const SENT_LOG_KEEP = 2;

/**
 * @param {{ stateDir: string, log?: Function, maxBytes?: number, keep?: number }} opts
 */
export function createSentLog({ stateDir, log = () => {}, maxBytes = SENT_LOG_MAX_BYTES, keep = SENT_LOG_KEEP } = {}) {
  const file = path.join(String(stateDir || ''), SENT_LOG_FILE);

  function rotateIfNeeded() {
    let size = 0;
    try { size = fs.statSync(file).size; } catch { return; }
    if (size < maxBytes) return;
    // 保留 keep 份：qq-sent.1.jsonl … qq-sent.<keep>.jsonl，最旧一份先删。
    try {
      if (keep > 0) {
        fs.rmSync(`${file}.${keep}`, { force: true });
        for (let i = keep - 1; i >= 1; i -= 1) {
          const src = `${file}.${i}`;
          if (!fs.existsSync(src)) continue;
          fs.renameSync(src, `${file}.${i + 1}`);
        }
      }
      fs.renameSync(file, `${file}.1`);
    } catch (error) {
      try { log(`[sent-log] 轮转失败：${error?.message ?? error}`); } catch {}
    }
  }

  function append(entry = {}) {
    try {
      fs.mkdirSync(String(stateDir || ''), { recursive: true });
      rotateIfNeeded();
      const row = {
        at: Number(entry.at) || Date.now(),
        key: String(entry.key || ''),
        reason: String(entry.reason || ''),
        text: String(entry.text || ''),
        via: String(entry.via || 'send')
      };
      fs.appendFileSync(file, `${JSON.stringify(row)}\n`, 'utf8');
      return true;
    } catch (error) {
      try { log(`[sent-log] 写入失败：${error?.message ?? error}`); } catch {}
      return false;
    }
  }

  return { append, rotateIfNeeded, file };
}

/** 一次性写法（内部每次建对象，适合测试/脚本；bridge 里用 createSentLog 复用实例）。 */
export function appendSent(entry = {}, opts = {}) {
  return createSentLog(opts).append(entry);
}
