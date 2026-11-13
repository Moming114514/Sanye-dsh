// TALK_DIGEST_EXT：每天 23:50 把「谈心」片段压成 3 行写进记忆卡。
// 只读 social-v2.json 的 recentMessages；摘要走免费模型，失败用本地 3 行兜底。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { summarize } from '../lib/freeai.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const EMOTION = /害怕|难受|撑不住|想哭|理想|梦想|从前|以后|走了|住院|焦虑|压力|迷茫|委屈|想家|不甘心/;
const LOOKBACK = 8;
const MAX_SEG_CHARS = 3000;

export const manifest = {
  id: 'talk-digest',
  title: '谈心归档',
  kind: 'tool',
  layer: '记忆',
  enabledByDefault: true,
  hot: true,
  order: 175,
  hooks: [],
  config: ['socialV2.talkDigest'],
  stateFiles: ['talk-digest.json'],
};

export function stateDir() {
  return process.env.DSH_STATE_DIR || path.join(os.homedir(), '.dsh', 'surfcore', 'state');
}

export function socialV2File() {
  return path.join(process.env.SURFCORE_STATE_DIR || path.join(ROOT, 'state'), 'social-v2.json');
}

function east8Day(ts) {
  return new Date(Number(ts) + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

function msgAt(m) {
  const t = Number(m.at || m.time || m.timestamp || 0);
  if (t) return t;
  try { return new Date(m.createdAt || 0).getTime() || 0; } catch { return 0; }
}

function msgText(m) {
  return String(m.plain || m.text || '').trim();
}

export function pickSegments(conversations, { maxSegments = 4, minMessages = 6 } = {}) {
  const picks = [];
  for (const [key, conv] of Object.entries(conversations || {})) {
    if (!String(key).startsWith('private:')) continue;
    const msgs = (Array.isArray(conv && conv.recentMessages) ? conv.recentMessages : [])
      .map((m) => ({ at: msgAt(m), text: msgText(m) }))
      .filter((x) => x.at > 0 && x.text);
    if (msgs.length < minMessages) continue;
    const tail = msgs.slice(-LOOKBACK);
    if (!EMOTION.test(tail.map((x) => x.text).join('\n'))) continue;
    let text = msgs.map((x) => x.text).join('\n');
    if (text.length > MAX_SEG_CHARS) text = text.slice(-MAX_SEG_CHARS);
    picks.push({ key, text, lastAt: msgs[msgs.length - 1].at });
  }
  picks.sort((a, b) => b.lastAt - a.lastAt);
  return picks.slice(0, Math.max(0, Number(maxSegments) || 0));
}

export function fallbackSummary(text) {
  const lines = String(text || '').split('\n').filter(Boolean);
  const first = lines[0] || '';
  const last = lines[lines.length - 1] || '';
  return [
    '他讲了：' + first.slice(0, 20),
    '状态：情绪比较重',
    '她接：' + last.slice(0, 20),
  ].join('\n');
}

export function createTalkDigest({ cfg = {}, log = () => {}, memory, save, getCard, now = Date.now } = {}) {
  const conf = () => ({
    enabled: true,
    hour: 23,
    minute: 50,
    maxSegments: 4,
    minMessages: 6,
    ...(cfg.socialV2 && cfg.socialV2.talkDigest ? cfg.socialV2.talkDigest : {}),
  });

  function progressFile() {
    return path.join(stateDir(), 'talk-digest.json');
  }

  function readProgress() {
    try { return JSON.parse(fs.readFileSync(progressFile(), 'utf8')) || {}; } catch { return {}; }
  }

  function writeProgress(p) {
    try {
      fs.mkdirSync(stateDir(), { recursive: true });
      fs.writeFileSync(progressFile(), JSON.stringify(p, null, 2));
    } catch (e) {
      log('[谈心归档] 进度写入失败：' + (e && e.message ? e.message : e));
    }
  }

  async function runOnce() {
    const c = conf();
    const t = now();
    const day = east8Day(t);
    const card = typeof getCard === 'function' ? getCard() : null;
    if (!card) return { archived: 0, failed: 0, keys: [] };
    let social = {};
    try { social = JSON.parse(fs.readFileSync(socialV2File(), 'utf8')); } catch (e) {
      log('[谈心归档] 读会话失败：' + (e && e.message ? e.message : e));
      return { archived: 0, failed: 0, keys: [] };
    }
    const segs = pickSegments(social.conversations || {}, c);
    const existing = new Set((card.records || []).map((r) => String(r.key || '')));
    let seq = 0;
    for (const k of existing) {
      const m = k.match(new RegExp('^谈心-' + day + '-(\\d+)$'));
      if (m) seq = Math.max(seq, Number(m[1]));
    }
    let archived = 0;
    let failed = 0;
    const keys = [];
    for (const seg of segs) {
      seq += 1;
      const key = '谈心-' + day + '-' + seq;
      if (existing.has(key)) continue;
      let detail = null;
      try { detail = await summarize({ text: seg.text, maxTokens: 300 }); } catch (e) {
        log('[谈心归档] 摘要调用失败：' + (e && e.message ? e.message : e));
      }
      if (!detail) detail = fallbackSummary(seg.text);
      const r = memory && typeof memory.addMemoryRecord === 'function'
        ? memory.addMemoryRecord(card, {
          source: 'talk-digest',
          sourceId: 'talk-digest:' + key,
          text: '和主人的一次谈心 ' + day + '（' + seg.key + '）',
          title: '谈心 ' + day + ' #' + seq,
          detail,
          key,
          conversationKey: seg.key,
          direct: true,
          manualImportance: 80,
          scope: 'qq',
          platform: 'qq',
          tags: ['谈心', 'talk-digest', seg.key],
          createdAt: seg.lastAt || t,
          lastSeenAt: seg.lastAt || t,
        }, cfg.memoryCard || {}, t)
        : null;
      if (!r || !r.added) { failed += 1; continue; }
      existing.add(key);
      keys.push(key);
      archived += 1;
    }
    if (archived && typeof save === 'function') save(card);
    writeProgress({ lastRunDay: day, lastRunAt: new Date(t).toISOString(), lastKeys: keys });
    log('[谈心归档] 归档 ' + archived + ' 段 / 失败 ' + failed + ' 段');
    return { archived, failed, keys };
  }

  async function tick() {
    const c = conf();
    if (c.enabled === false) return null;
    const t = now();
    const d = new Date(t);
    if (d.getHours() !== Number(c.hour) || d.getMinutes() !== Number(c.minute)) return null;
    const day = east8Day(t);
    if (readProgress().lastRunDay === day) return null;
    return runOnce();
  }

  return { id: manifest.id, manifest, tick, runOnce };
}

export default createTalkDigest;
