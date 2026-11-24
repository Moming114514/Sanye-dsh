// ENTITY_AUTO_EXT：新记忆自动派生「实体事件」，写进 state/entities.json（A 档）
//
// 只做搬运：记忆卡里带 owner 标记的新记录 → 一条 {id, at, source:'memory', who, topic, summary, status}。
// 不调模型、不碰提示词、不写记忆卡，失败只记日志。
//
// 去重：state/entity-auto.json 记 {lastKeys, lastAt}，按 key 判断「自上次以来新增」。
// 首次运行（没有进度文件）只把最近 24 小时的记录当新增，免得把 700 条老记忆一次性灌进 entities.json。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';

const MAX_EVENTS = 400;
const MAX_PER_RUN = 60;
const MIN_TEXT_CHARS = 12;
const FIRST_RUN_LOOKBACK_MS = 24 * 3600 * 1000;
const OWNER_TAG = 'owner';

export const manifest = {
  id: 'entity-auto',
  title: '实体事件自动派生',
  kind: 'tool',
  layer: '记忆',
  enabledByDefault: true,
  hot: false,
  hooks: [],
  stateFiles: ['entity-auto.json'],
};

export function stateDir() {
  return process.env.DSH_STATE_DIR
    || process.env.SURFCORE_STATE_DIR
    || path.join(os.homedir(), '.dsh', 'surfcore', 'state');
}

export function hash(input, len = 10) {
  return createHash('sha1').update(String(input)).digest('hex').slice(0, len);
}

/** 去掉标点/空白，取前 n 个字当 topic。 */
export function topicOf(text, n = 14) {
  const clean = String(text || '').replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '');
  return clean.slice(0, n);
}

const FACT_KINDS = new Set(['event', 'promise', 'fact', 'diary']); // KIND_FILTER
function isOwnerRecord(r) {
  if (!r || typeof r !== 'object') return false;
  // KIND_FILTER（2026-11-18）：记忆卡里 96% 是原句（kind=owner），搬进档案全是废话；
  // 只有 event/promise/fact/diary 这类「已经压过的事实」才值得进档案。
  {
    const k = String(r.kind || '').toLowerCase();
    const src = String(r.source || '').toLowerCase();
    if (!FACT_KINDS.has(k) && src !== 'manual' && src !== 'talk-digest') return false;
  }
  const tags = Array.isArray(r.tags) ? r.tags.map((t) => String(t).toLowerCase()) : [];
  if (tags.includes(OWNER_TAG)) return true;
  const keys = [r.key, r.sourceId, r.source].map((x) => String(x || ''));
  return keys.some((k) => /(?:^|[._-])owner\b/i.test(k) || k === 'qq-owner');
}

function recordTime(r) {
  const v = r && (r.createdAt ?? r.lastSeenAt ?? r.at ?? r.updatedAt);
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) || fallback;
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

/**
 * @param {{records?: Array<object>, stateDir?: string, log?: Function, now?: number}} opts
 * @returns {{added:number, updated:number, scanned:number, total:number}}
 */
export function deriveEntities({ records = [], stateDir: dir, log = () => {}, now = Date.now() } = {}) {
  const baseDir = dir || stateDir();
  const progressFile = path.join(baseDir, 'entity-auto.json');
  const entityFile = path.join(baseDir, 'entities.json');
  const progress = readJson(progressFile, {});
  const known = new Set(Array.isArray(progress.lastKeys) ? progress.lastKeys.map(String) : []);
  const firstRun = known.size === 0;
  const since = firstRun ? Number(now) - FIRST_RUN_LOOKBACK_MS : Number(progress.lastAt || 0);

  const candidates = [];
  for (const r of Array.isArray(records) ? records : []) {
    if (!r || r.supersededBy) continue;
    if (!isOwnerRecord(r)) continue;
    const text = String(r.text || '').replace(/\s+/g, ' ').trim();
    if (text.length < MIN_TEXT_CHARS) continue;
    const key = String(r.key || '').trim() || 'text:' + hash(text, 12);
    if (known.has(key)) continue;
    const ts = recordTime(r) || Number(now);
    if (firstRun && ts < since) { known.add(key); continue; } // 老记忆只做基线，不灌事件
    candidates.push({ key, text, ts });
  }

  const result = { added: 0, updated: 0, scanned: candidates.length, total: 0 };
  if (!candidates.length) {
    result.total = Array.isArray(readJson(entityFile, {}).events) ? readJson(entityFile, {}).events.length : 0;
    // 进度照写：把本轮看到的 key 记下来，下次只算增量
    const seenKeys = Array.from(known).slice(-2000);
    if (seenKeys.length !== (Array.isArray(progress.lastKeys) ? progress.lastKeys.length : 0) || !progress.lastAt) {
      writeJson(progressFile, { lastKeys: seenKeys, lastAt: new Date(Number(now)).toISOString() });
    }
    return result;
  }

  const ent = readJson(entityFile, {});
  const events = Array.isArray(ent.events) ? ent.events : [];
  const byTopic = new Map();
  for (const ev of events) {
    const t = String((ev && ev.topic) || '');
    if (t) byTopic.set(t, ev);
  }

  const addedKeys = [];
  for (const c of candidates) {
    if (result.added >= MAX_PER_RUN) break;
    const topic = topicOf(c.text, 14) || '记忆';
    const prev = byTopic.get(topic);
    if (prev) {
      // 同一件事的后续记忆：不新增，把旧事件标成「已更新」
      if (prev.status !== '已更新') {
        prev.status = '已更新';
        prev.updatedAt = c.ts;
        result.updated += 1;
      }
      known.add(c.key);
      addedKeys.push(c.key);
      continue;
    }
    const ev = {
      id: 'm-' + hash(c.key + '|' + c.text),
      at: c.ts,
      source: 'memory',
      who: '他',
      topic,
      summary: c.text.slice(0, 120),
      status: '进行中',
    };
    events.push(ev);
    byTopic.set(topic, ev);
    known.add(c.key);
    addedKeys.push(c.key);
    result.added += 1;
  }

  ent.version = ent.version || 1;
  ent.events = events.slice(-MAX_EVENTS);
  writeJson(entityFile, ent);
  result.total = ent.events.length;

  const nextKeys = Array.from(known).slice(-2000);
  writeJson(progressFile, { lastKeys: nextKeys, lastAt: new Date(Number(now)).toISOString() });
  if (result.added || result.updated) {
    log(`[实体派生] 新增 ${result.added} 条 / 更新 ${result.updated} 条（entities 共 ${result.total} 条）`);
  }
  return result;
}

export default deriveEntities;
