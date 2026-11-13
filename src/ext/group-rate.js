// 群发言频率：count 只由「真的发出去」增加；wakeGate 只记 lastAt（尝试），不记次数。
import fs from 'node:fs';
import path from 'node:path';

const STATE = process.env.SURFCORE_STATE_DIR || path.join(process.env.HOME || '/home/dsh', '.dsh', 'surfcore', 'state');
const FILE = path.join(STATE, 'group-rate.json');

export const LEVELS = {
  quiet: { label: '保守', minGapMs: 15 * 60 * 1000, maxPerDay: 12, hint: '15 分钟最多接一次，一天 12 次' },
  normal: { label: '正常', minGapMs: 6 * 60 * 1000, maxPerDay: 40, hint: '6 分钟最多接一次，一天 40 次' },
  active: { label: '活跃', minGapMs: 2 * 60 * 1000, maxPerDay: 120, hint: '2 分钟最多接一次，一天 120 次' },
};

let cache = { sig: '', data: null };

// D-1：按东八区日期跨天（UTC 会在北京时间 08:00 才翻篇，导致上午还算昨天）
const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const hhmm = (ts) => { try { return new Date(Number(ts) || 0).toLocaleTimeString('zh-CN', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hour12: false }); } catch { return '--:--'; } };

const rec = (v = {}) => ({
  level: v.level || 'normal',
  count: Number(v.count || 0),
  lastAt: Number(v.lastAt || 0),
  lastSentAt: Number(v.lastSentAt || 0),
  custom: v.custom || null,
});
const blank = (v = {}) => ({ ...rec(v), count: 0, lastAt: 0, lastSentAt: 0 });

// 绕过缓存直接读盘：跨天重置必须拿磁盘上的最新版本，否则会覆盖面板刚写的 custom
function readDisk() {
  let data = { day: today(), groups: {} };
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    data = { day: String(raw?.day || today()), groups: raw?.groups && typeof raw.groups === 'object' ? raw.groups : {} };
  } catch {
    // 文件坏了当默认
  }
  return data;
}

function readAll() {
  let sig = '';
  try {
    const st = fs.statSync(FILE);
    sig = `${st.mtimeMs}:${st.size}`;
  } catch {
    cache = { sig: '', data: { day: today(), groups: {} } };
    return cache.data;
  }
  if (sig === cache.sig && cache.data) return cache.data;
  let data = readDisk();
  if (data.day !== today()) {
    // E-1：重置前强制重读磁盘，保留 level/custom，只清 count/lastAt/lastSentAt
    const fresh = readDisk();
    const groups = {};
    for (const [gid, v] of Object.entries(fresh.groups)) groups[gid] = blank(v);
    data = { day: today(), groups };
    try { writeAll(data); } catch {}
    try { const st2 = fs.statSync(FILE); sig = `${st2.mtimeMs}:${st2.size}`; } catch { sig = ''; }
    cache = { sig, data };
    return data;
  }
  cache = { sig, data };
  return data;
}

function writeAll(data) {
  fs.mkdirSync(STATE, { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  fs.renameSync(tmp, FILE);
  cache = { sig: '', data: null };
}

export function groupLevel(gid) {
  const g = readAll().groups[String(gid).replace(/\D/g, '')];
  const lv = String(g?.level || 'normal');
  return LEVELS[lv] ? lv : 'normal';
}

export function groupRates() {
  const d = readAll();
  return Object.entries(d.groups).map(([gid, v]) => {
    const lv = LEVELS[v?.level] ? v.level : 'normal';
    const base = LEVELS[lv];
    const cu = v?.custom || null;
    // D-1：面板展示的是「真正生效」的上限，自定义优先
    return {
      gid,
      level: lv,
      count: Number(v?.count || 0),
      lastAt: Number(v?.lastAt || 0),
      lastSentAt: Number(v?.lastSentAt || 0),
      ...base,
      maxPerDay: cu?.perDay ? Number(cu.perDay) : base.maxPerDay,
      minGapMs: cu?.minGapMin ? Number(cu.minGapMin) * 60000 : base.minGapMs,
      custom: cu,
    };
  });
}

export function setGroupCustom(gid, patch) { // CUSTOM_RATE：每群可单独设最小间隔/每日上限
  const id = String(gid || '').replace(/\D/g, '');
  if (!id) throw new Error('群号不对');
  const d = readAll();
  const cur = d.groups[id] || rec();
  const minGapMin = Math.max(0, Math.round(Number(patch?.minGapMin ?? cur.custom?.minGapMin ?? 0)));
  const perDay = Math.max(1, Math.round(Number(patch?.perDay ?? cur.custom?.perDay ?? 40)));
  cur.custom = { minGapMin, perDay };
  d.groups[id] = cur;
  writeAll(d);
  return cur;
}

export function setGroupLevel(gid, level) {
  const id = String(gid || '').replace(/\D/g, '');
  if (!id) throw new Error('群号不对');
  if (!LEVELS[level]) throw new Error('档位只能是 quiet / normal / active');
  const d = readAll();
  d.groups[id] = { ...rec(d.groups[id] || {}), level };
  writeAll(d);
  return d.groups[id];
}

// 只记「尝试唤醒」的时间：用于 minGap，不增加次数
function markAttempt(gid, now) {
  const d = readAll();
  const id = String(gid);
  const cur = { ...rec(d.groups[id] || {}) };
  cur.lastAt = Number(now) || Date.now();
  d.groups[id] = cur;
  writeAll(d);
}

// 真的发出去一条才 +1（bridge 在 qq-sent 落盘的同一处调用）
export function noteSent(gid, nowArg) {
  const id = String(gid || '').replace(/\D/g, '');
  if (!id) throw new Error('群号不对');
  const d = readAll(); // 先过跨天重置
  const cur = { ...rec(d.groups[id] || {}) };
  cur.count = Number(cur.count || 0) + 1;
  cur.lastSentAt = Number(nowArg) || Date.now();
  d.groups[id] = cur;
  writeAll(d);
  return cur.count;
}

export default {
  id: 'group-rate',
  title: '群发言频率',
  stateKey() {
    try {
      const st = fs.statSync(FILE);
      return `rate:${st.mtimeMs}:${st.size}`;
    } catch {
      return 'rate:none';
    }
  },
  wakeGate({ key, reason, isOwner, now: nowArg }) {
    const k = String(key || '');
    if (!k.startsWith('group:')) return true;
    const why = String(reason || '');
    const now = Number(nowArg) || Date.now();
    // 这些不占群额度
    if (why === 'manual' || why === 'admin' || /style-learn/.test(why)) return true;
    // 主人直呼不占群额度（2026-11-06：主人的话被群频率挡了）
    if (why === 'ownerMention' || (isOwner && /^(atMention|nameMention|ownerMention)$/.test(why))) {
      return { allow: true, reason: `[频繁度] 主人消息，跳过限制 ${k}（${why}）` };
    }
    // AT_EXEMPT：被 @ 点名或被拍，不占群频率额度
    if (why === 'atMention' || why === 'poke') {
      return { allow: true, reason: `[频繁度] 被 ${why === 'poke' ? '拍一拍' : '@ 点名'}，跳过限制 ${k}` };
    }
    const gid = k.slice('group:'.length).replace(/\D/g, '');
    const lv = groupLevel(gid);
    const cfg = LEVELS[lv];
    const st = readAll().groups[gid] || {};
    const count = Number(st.count || 0);
    const lastAt = Number(st.lastAt || 0);
    const cu = st.custom || null; // CUSTOM_RATE
    const maxPerDay = cu?.perDay ? Number(cu.perDay) : cfg.maxPerDay;
    const minGapMs = cu?.minGapMin ? Number(cu.minGapMin) * 60000 : cfg.minGapMs;
    if (count >= maxPerDay) {
      // D-1：被拦时把「当前 count / 上限 / 最近一次」都写出来，面板和日志能对上
      return { allow: false, reason: `[频繁度] 跳过唤醒 ${k}（${why}）：今天已 ${count}/${maxPerDay} 句，最近一次 ${lastAt ? hhmm(lastAt) : '无'}，明天 0 点重置` };
    }
    if (lastAt && now - lastAt < minGapMs) {
      const waitMin = Math.ceil((minGapMs - (now - lastAt)) / 60000);
      const gapMin = Math.max(1, Math.round(minGapMs / 60000));
      return { allow: false, reason: `[频繁度] 跳过唤醒 ${k}（${why}）：今天已 ${count}/${maxPerDay} 句，最近一次 ${hhmm(lastAt)}，最小间隔 ${gapMin} 分钟，还要等 ${waitMin} 分钟` };
    }
    markAttempt(gid, now);
    return true;
  },
  routes: [
    {
      path: '/api/socialV2/grouprate',
      async handle({ body, log, sendJson }) {
        const action = String(body?.action || 'list');
        if (action === 'list') {
          sendJson({ ok: true, levels: LEVELS, rates: groupRates() });
          return;
        }
        const gid = String(body?.group || '').replace(/\D/g, '');
        if (action === 'set') {
          try {
            const r = setGroupLevel(gid, String(body?.level || ''));
            log(`[频繁度] 群 ${gid} → ${LEVELS[r.level].label}`);
            sendJson({ ok: true, rate: r, rates: groupRates() });
          } catch (e) {
            sendJson({ ok: false, error: String(e?.message || e) }, 400);
          }
          return;
        }
        if (action === 'custom') {
          try {
            const r = setGroupCustom(gid, body || {});
            log(`[频繁度] 群 ${gid} 自定义：${r.custom.minGapMin} 分钟 / 每天 ${r.custom.perDay} 次`);
            sendJson({ ok: true, rate: r, rates: groupRates() });
          } catch (e) {
            sendJson({ ok: false, error: String(e?.message || e) }, 400);
          }
          return;
        }
        sendJson({ ok: false, error: 'action 只能是 list / set / custom' }, 400);
      },
    },
  ],
};

// manifest：见 docs/EXT-MANIFEST.md（声明用，不改变任何调用路径）
export const manifest = {
  id: 'group-rate', layer: '判断',
  title: '群聊频率',
  kind: 'hook',
  enabledByDefault: true,
  hot: true,
  order: 50,
  hooks: ['wakeGate', 'routes', 'stateKey'],
  config: [],
  stateFiles: ['group-rate.json'],
};
