// TALK_DIGEST_EXT：每天 23:50 把「谈心」片段压成 3 行写进记忆卡。
// 只读 social-v2.json 的 recentMessages；摘要走免费模型，失败用本地 3 行兜底。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { summarize } from '../lib/freeai.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const EMOTION = /害怕|难受|撑不住|想哭|理想|梦想|从前|以后|走了|住院|焦虑|压力|迷茫|委屈|想家|不甘心|累了|撑不|喜欢|想你|谢谢你|陪着|约定|对不起|孤单|睡不着|开心|难过|紧张|高考|考研/;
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

export function recentTalkEntries(file, nowTs = Date.now(), { max = 2, days = 7 } = {}) {
  try {
    if (!fs.existsSync(file)) return [];
    const out = [];
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      const t = line.trim();
      if (!t) continue;
      try {
        const o = JSON.parse(t);
        if (o && o.summary && nowTs - Number(o.at || 0) < days * 864e5) out.push(o);
      } catch {}
    }
    return out.slice(-max);
  } catch { return []; }
}

export function pickSegments(conversations, { maxSegments = 4, minMessages = 4, testAll = false } = {}) {
  const picks = [];
  const lastResort = [];
  for (const [key, conv] of Object.entries(conversations || {})) {
    if (!String(key).startsWith('private:')) continue;
    const msgs = (Array.isArray(conv && conv.recentMessages) ? conv.recentMessages : [])
      .map((m) => ({ at: msgAt(m), text: msgText(m) }))
      .filter((x) => x.at > 0 && x.text);
    if (msgs.length < minMessages) continue;
    const tail = msgs.slice(-LOOKBACK);
    // TALK_FALLBACK：最后 8 条没有情绪词也别整段丢掉——先把候选收集起来，兜底时按条数取最多的那段
    const emotional = testAll || EMOTION.test(tail.map((x) => x.text).join('\n'));
    if (!emotional) { lastResort.push({ key, msgs }); continue; }
    let text = msgs.map((x) => x.text).join('\n');
    if (text.length > MAX_SEG_CHARS) text = text.slice(-MAX_SEG_CHARS);
    picks.push({ key, text, lastAt: msgs[msgs.length - 1].at });
  }
  picks.sort((a, b) => b.lastAt - a.lastAt);
  if (!picks.length && lastResort.length) {
    // 兜底：当天确实聊了很多，但没有情绪词命中——取消息最多的那段，仍记一条
    lastResort.sort((a, b) => b.msgs.length - a.msgs.length);
    const cand = lastResort[0];
    let text = cand.msgs.map((x) => x.text).join('\n');
    if (text.length > MAX_SEG_CHARS) text = text.slice(-MAX_SEG_CHARS);
    picks.push({ key: cand.key, text, lastAt: cand.msgs[cand.msgs.length - 1].at });
  }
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

  function talkFile() {
    return path.join(stateDir(), 'talk-digests.jsonl');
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
    try {
      for (const line of fs.readFileSync(talkFile(), 'utf8').split('\n')) {
        const t2 = line.trim();
        if (!t2) continue;
        try { const o = JSON.parse(t2); if (o && o.key) existing.add(String(o.key)); } catch {}
      }
    } catch {}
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
      // PLAN_B：不写记忆卡（会被 bridge 的整卡保存覆盖），改追加到独立 jsonl
      let wrote = false;
      try {
        const line = JSON.stringify({ day, key, at: seg.lastAt || t, seg: seg.key, summary: detail }) + '\n';
        fs.appendFileSync(talkFile(), line, 'utf8');
        wrote = true;
      } catch (e) {
        log('[谈心归档] 写入 jsonl 失败：' + String((e && e.message) || e));
      }
      if (wrote) {
        // ENTITY_FROM_TALK：长谈归档同时追加一条实体档案事件（人+事+时间），供以后按人/事查询
        try {
          const entFile = path.join(stateDir(), 'entities.json');
          let ent = {};
          try { ent = JSON.parse(fs.readFileSync(entFile, 'utf8')) || {}; } catch {}
          const events = Array.isArray(ent.events) ? ent.events : [];
          const oneLine = String(detail).split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 2).join(' / ').slice(0, 120);
          events.push({ id: 'talk-' + key, at: seg.lastAt || t, source: 'talk', who: '他', topic: '谈心', summary: oneLine, status: '聊天' });
          ent.events = events.slice(-400);
          fs.writeFileSync(entFile, JSON.stringify(ent, null, 2));
        } catch (e) {
          log('[谈心归档] 写实体档案失败：' + String((e && e.message) || e));
        }
      }
      const r = wrote ? { added: true, key } : null;
      if (!r || !r.added) { failed += 1; continue; }
      existing.add(key);
      keys.push(key);
      archived += 1;
    }
    writeProgress({ lastRunDay: day, lastRunAt: new Date(t).toISOString(), lastKeys: keys });
    log('[谈心归档] 归档 ' + archived + ' 段 / 失败 ' + failed + ' 段');
    return { archived, failed, keys };
  }


  // HEAL_TALK：写入后被其他组件（inbox 摄入）用旧卡覆盖时，自动补写
  function healCheck(reason) {
    return null; // PLAN_B：不再需要补写
    try {
      const p = readProgress();
      const keys = Array.isArray(p.lastKeys) ? p.lastKeys : [];
      if (!keys.length) return null;
      const card = typeof getCard === 'function' ? getCard() : null;
      if (!card) return null;
      const have = new Set((card.records || []).map((r) => String(r.key || '')));
      const missing = keys.filter((k) => !have.has(k));
      if (!missing.length) return null;
      log('[谈心归档] 检测到 ' + missing.length + ' 条被覆盖，补写一次（' + reason + '）');
      return runOnce();
    } catch (e) {
      log('[谈心归档] 补写失败：' + String((e && e.message) || e));
      return null;
    }
  }

  async function tick() {
    const c = conf();
    if (c.enabled === false) return null;
    const t = now();
    const d = new Date(t);
    // TALK_CATCHUP：过了 23:50 当天还没跑就补跑（原先要求分钟严格等于 50，桥一重启就整天错过）
    const _dueMin = Number(c.hour) * 60 + Number(c.minute);
    if (d.getHours() * 60 + d.getMinutes() < _dueMin) return null;
    const day = east8Day(t);
    if (readProgress().lastRunDay === day) return null;
    const out = await runOnce();
    // HEAL_LOOP: 被覆盖就每 30 秒补一次, 最多 20 次
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      try { void healCheck('loop' + tries); } catch {}
      try {
        const p2 = readProgress();
        const ks = Array.isArray(p2.lastKeys) ? p2.lastKeys : [];
        const c2 = typeof getCard === 'function' ? getCard() : null;
        const have = new Set(((c2 && c2.records) || []).map((r) => String(r.key || '')));
        if (!ks.length || ks.every((k) => have.has(k)) || tries >= 20) clearInterval(timer);
      } catch { if (tries >= 20) clearInterval(timer); }
    }, 30 * 1000);
    try { timer.unref && timer.unref(); } catch {}
    return out;
  }

  return { id: manifest.id, manifest, tick, runOnce };
}

export default createTalkDigest;
