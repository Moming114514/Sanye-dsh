// 撤回记录（2026-11-10）：把群里被撤回的消息原文留档，方便事后查。
//  - state/recall-log.jsonl：每次撤回一行 { at, gid, userId, operatorId, msgId, text }
//  - state/msg-cache.jsonl：最近群消息缓存，每组最多 maxPerGroup 条，按 msgId 去重
// 契约：写失败只记日志，绝不抛错（不能影响收发）。
import fs from 'node:fs';
import path from 'node:path';

export const RECALL_LOG_FILE = 'recall-log.jsonl';
export const MSG_CACHE_FILE = 'msg-cache.jsonl';
export const RECALL_LOG_MAX_BYTES = 20 * 1024 * 1024;
export const RECALL_LOG_KEEP = 2;
export const MSG_CACHE_MAX_PER_GROUP = 1000;

function daySafe(v) { return String(v ?? ''); }

export function createRecallLog({
  stateDir,
  log = () => {},
  maxBytes = RECALL_LOG_MAX_BYTES,
  keep = RECALL_LOG_KEEP,
  maxPerGroup = MSG_CACHE_MAX_PER_GROUP,
  compactEvery = 200,
} = {}) {
  const dir = String(stateDir || '');
  const recallFile = path.join(dir, RECALL_LOG_FILE);
  const cacheFile = path.join(dir, MSG_CACHE_FILE);
  /** @type {Map<string, Map<string, object>>} */
  const cache = new Map();
  let loaded = false;
  let writes = 0;

  function loadCache() {
    if (loaded) return;
    loaded = true;
    try {
      const lines = fs.readFileSync(cacheFile, 'utf8').split('\n');
      for (const line of lines) {
        if (!line) continue;
        try {
          const row = JSON.parse(line);
          const gid = daySafe(row?.gid);
          const msgId = daySafe(row?.msgId);
          if (!gid || !msgId) continue;
          if (!cache.has(gid)) cache.set(gid, new Map());
          const bucket = cache.get(gid);
          bucket.delete(msgId);
          bucket.set(msgId, row);
          while (bucket.size > maxPerGroup) bucket.delete(bucket.keys().next().value);
        } catch {}
      }
    } catch {}
  }

  function compactCache() {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const all = [];
      for (const bucket of cache.values()) for (const row of bucket.values()) all.push(JSON.stringify(row));
      const tmp = `${cacheFile}.tmp-${process.pid}`;
      fs.writeFileSync(tmp, all.length ? `${all.join('\n')}\n` : '');
      fs.renameSync(tmp, cacheFile);
      writes = 0;
    } catch (error) {
      try { log(`[撤回] 缓存压缩失败：${error?.message ?? error}`); } catch {}
    }
  }

  function cacheMessage({ gid, msgId, userId, name, text, at } = {}) {
    try {
      const g = daySafe(gid);
      const m = daySafe(msgId);
      if (!g || !m) return false;
      loadCache();
      if (!cache.has(g)) cache.set(g, new Map());
      const bucket = cache.get(g);
      const row = {
        gid: g,
        msgId: m,
        userId: daySafe(userId),
        name: daySafe(name),
        text: String(text ?? ''),
        at: Number(at) || Date.now(),
      };
      const existed = bucket.has(m);
      bucket.delete(m);
      bucket.set(m, row);
      while (bucket.size > maxPerGroup) bucket.delete(bucket.keys().next().value);
      fs.mkdirSync(dir, { recursive: true });
      if (!existed) fs.appendFileSync(cacheFile, `${JSON.stringify(row)}\n`, 'utf8');
      writes += 1;
      if (writes >= compactEvery) compactCache();
      return true;
    } catch (error) {
      try { log(`[撤回] 缓存写入失败：${error?.message ?? error}`); } catch {}
      return false;
    }
  }

  function findMessage(gid, msgId) {
    loadCache();
    const bucket = cache.get(daySafe(gid));
    if (!bucket) return null;
    return bucket.get(daySafe(msgId)) || null;
  }

  function rotateIfNeeded() {
    let size = 0;
    try { size = fs.statSync(recallFile).size; } catch { return; }
    if (size < maxBytes) return;
    try {
      if (keep > 0) {
        fs.rmSync(`${recallFile}.${keep}`, { force: true });
        for (let i = keep - 1; i >= 1; i -= 1) {
          const src = `${recallFile}.${i}`;
          if (!fs.existsSync(src)) continue;
          fs.renameSync(src, `${recallFile}.${i + 1}`);
        }
      }
      fs.renameSync(recallFile, `${recallFile}.1`);
    } catch (error) {
      try { log(`[撤回] 记录轮转失败：${error?.message ?? error}`); } catch {}
    }
  }

  function appendRecall({ at, gid, userId, operatorId, msgId, text } = {}) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      rotateIfNeeded();
      const row = {
        at: Number(at) || Date.now(),
        gid: daySafe(gid),
        userId: daySafe(userId),
        operatorId: daySafe(operatorId),
        msgId: daySafe(msgId),
        text: text === null || text === undefined ? null : String(text),
      };
      fs.appendFileSync(recallFile, `${JSON.stringify(row)}\n`, 'utf8');
      return true;
    } catch (error) {
      try { log(`[撤回] 记录写入失败：${error?.message ?? error}`); } catch {}
      return false;
    }
  }

  function readRecalls(limit = 50) {
    try {
      const n = Math.max(1, Math.min(500, Math.round(Number(limit) || 50)));
      const lines = fs.readFileSync(recallFile, 'utf8').split('\n').filter(Boolean);
      return lines.slice(-n).map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean).reverse();
    } catch { return []; }
  }

  return { cacheMessage, findMessage, appendRecall, readRecalls, compactCache, recallFile, cacheFile };
}
