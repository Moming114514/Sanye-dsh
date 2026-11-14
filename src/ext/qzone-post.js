// QZONE_POST：受控发说说（六闸门）。只读状态文件，不直接发 QQ。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const E8 = 8 * 3600 * 1000;

export const manifest = {
  id: 'qzone-post',
  title: '说说',
  kind: 'tool',
  layer: '表达',
  enabledByDefault: true,
  hot: true,
  order: 220,
  hooks: [],
  config: ['socialV2.qzonePost'],
  stateFiles: ['qzone-post.json'],
};

export function stateDir() {
  return process.env.DSH_STATE_DIR || path.join(os.homedir(), '.dsh', 'surfcore', 'state');
}

export function east8(ts) {
  return new Date(Number(ts) + E8);
}

export function east8Day(ts) {
  return east8(ts).toISOString().slice(0, 10);
}

export function inWindow(ts = Date.now()) {
  const h = east8(ts).getUTCHours();
  return h >= 20 && h < 22;
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(value, null, 1), { mode: 0o600 });
    return true;
  } catch {
    return false;
  }
}

/** 素材：当天 tech-notes 新增条目，否则当天最近 20 条非 self 消息里最长的一条（≤300 字）。 */
export function pickMaterial({ techNotes, conversations, day, limit = 20, maxChars = 300, nowTs = Date.now() }) {
  const items = Array.isArray(techNotes) ? techNotes : techNotes?.items || [];
  const fresh = items
    .map((x) => ({ at: Number(x?.at || x?.createdAt || 0), text: String(x?.title || x?.summary || '').trim() }))
    .filter((x) => x.text && (!x.at || east8Day(x.at) === day));
  if (fresh.length) {
    fresh.sort((a, b) => b.text.length - a.text.length);
    return { text: fresh[0].text.slice(0, maxChars), source: 'tech-notes' };
  }
  const rows = [];
  for (const conv of Object.values(conversations || {})) {
    const list = Array.isArray(conv?.recentMessages) ? conv.recentMessages : [];
    for (const m of list) {
      if (m?.isSelf) continue;
      const at = Number(m?.time || m?.at || m?.timestamp || 0);
      const text = String(m?.plain || m?.text || '').trim();
      if (!at || !text) continue;
      if (east8Day(at) !== day) continue;
      rows.push({ at, text });
    }
  }
  if (!rows.length) return null;
  rows.sort((a, b) => b.at - a.at);
  const recent = rows.slice(0, limit).filter((x) => x.text.length <= maxChars);
  if (!recent.length) return null;
  recent.sort((a, b) => b.text.length - a.text.length);
  return { text: recent[0].text, source: 'chat' };
}

function moodLift(getMood) {
  try {
    let st = null;
    if (typeof getMood === 'function') st = getMood();
    else st = readJson(path.join(stateDir(), 'mood.json'), null);
    const v = st?.values || st || {};
    return Math.max(Number(v.happy) || 0, Number(v.excited) || 0);
  } catch {
    return 0;
  }
}

export default function createQzonePost({
  cfg = {},
  log = () => {},
  deliverPrompt = null,
  stateDir: dirOverride = null,
  now = null,
  getMood = null,
  techNotesFile = null,
  socialV2File = null,
} = {}) {
  const dir = dirOverride || stateDir();
  const file = path.join(dir, 'qzone-post.json');
  const q = cfg?.socialV2?.qzonePost || {};
  const enabled = q.enabled !== false;
  const moodMin = Number(q.moodMin ?? 60);
  const clock = () => (typeof now === 'function' ? Number(now()) : Date.now());

  function readState() {
    const st = readJson(file, {}) || {};
    const day = east8Day(clock());
    if (st.day !== day) return { day, count: 0, lastAt: 0 };
    return { day, count: Number(st.count) || 0, lastAt: Number(st.lastAt) || 0 };
  }

  function runOnce() {
    if (!enabled) return { ok: false, reason: 'disabled' };
    const at = clock();
    if (!inWindow(at)) return { ok: false, reason: 'window' };
    const st = readState();
    if (st.count >= 1) return { ok: false, reason: 'done' };
    const lift = moodLift(getMood);
    if (lift < moodMin) return { ok: false, reason: 'mood', lift };
    const day = st.day;
    const tech = readJson(techNotesFile || path.join(dir, 'tech-notes.json'), { items: [] });
    const social = readJson(socialV2File || path.join(ROOT, 'state', 'social-v2.json'), {});
    const material = pickMaterial({ techNotes: tech, conversations: social.conversations || social, day, nowTs: at });
    if (!material) {
      log('[说说] 今日无素材，跳过');
      return { ok: false, reason: 'no-material' };
    }
    const owner = String(cfg?.ownerQQ || '').trim();
    if (!owner) {
      log('[说说] 没配 ownerQQ，跳过');
      return { ok: false, reason: 'no-owner' };
    }
    if (typeof deliverPrompt !== 'function') {
      log('[说说] 未接线 deliverPrompt，跳过');
      return { ok: false, reason: 'no-deliver' };
    }
    const prompt =
      `今天有值得记的事：${material.text}。想发就说一条说说（默认仅自己可见 ugcRight=64，` +
      '不复述聊天内容、不写"在等你/想你"、不提服务器）；不想发就只回 [SKIP]，别解释。';
    try {
      const r = deliverPrompt(`private:${owner}`, prompt, { reason: 'qzone-post' });
      if (r && r.ok === false) {
        log(`[说说] 机会没给出去：${r.error || '未知原因'}`);
        return { ok: false, reason: 'deliver-failed' };
      }
    } catch (error) {
      log(`[说说] 机会没给出去：${String(error?.message || error)}`);
      return { ok: false, reason: 'deliver-failed' };
    }
    const next = { day, count: st.count + 1, lastAt: at };
    writeJson(file, next);
    log(`[说说] 今日机会已给（第 ${next.count} 次）`);
    return { ok: true, reason: 'sent', day, count: next.count };
  }

  function tick() {
    try {
      return runOnce();
    } catch (error) {
      log(`[说说] 检查失败：${String(error?.message || error)}`);
      return { ok: false, reason: 'error' };
    }
  }

  return { id: 'qzone-post', manifest, tick, runOnce, file };
}

