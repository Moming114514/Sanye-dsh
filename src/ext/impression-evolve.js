// IMPRESSION_EVOLVE（2026-11-19）：他私聊里的「稳定偏好」→ 自动长成印象，攒到有把握才进记忆卡。
//
// 只做纯启发式，不调模型：
//   · 命中原话里的「我喜欢 / 我不喜欢 / 我习惯 / 我一般 / 我讨厌 / 我怕 / 我从来不 / 我总是」
//     → 取触发词所在分句（≤30 字）当候选。
//   · 与已有印象做二字 gram 相似度，>0.75 视为同一条（confidence += 0.1，上限 1，刷新 lastSeen）；
//     否则新建（confidence 0.4）。
//   · confidence >= 0.8 且记忆卡里没有 key=印象-<hash>.owner → 交给桥接写进记忆卡（importance 55）。
//   · 上限 50 条：先淘汰 confidence 最低且 30 天没再见的。
//
// 存储：<stateDir>/impressions-evolve.json（{items:[{id,hash,text,about,confidence,firstSeen,lastSeen}]}）。
// 为什么不直接写 impressions.json：那份库的 confidence 是 'sure'|'guess' 字符串（impressionsBlock 靠它决定
// 加不加「（觉得）」），写进数值会破坏另一处的语义。这里只**读**它做去重，自己的账单独记。
import fs from 'node:fs';
import path from 'node:path';

const STATE = process.env.SURFCORE_STATE_DIR || path.join(process.env.HOME || '/home/dsh', '.dsh', 'surfcore', 'state');
const FILE_NAME = 'impressions-evolve.json';
const MAX_ITEMS = 50;
const MAX_TEXT = 30;
const SIM_SAME = 0.75;
const PIN_AT = 0.8;
const BUMP = 0.1;
const STALE_MS = 30 * 24 * 3600 * 1000;

// 触发词：只认第一人称的稳定说法（「你喜欢…」这种是在说她，不算他的偏好）
const TRIGGER = /(我喜欢|我不喜欢|我习惯|我一般|我讨厌|我怕|我从来不|我总是)/;
const OTHER_SUBJECT = /(你|她|他|它)(喜欢|习惯|一般|讨厌|怕|总是|从来不)/;
const NOISE = /^(?:>|#|【)|旁白|^\[/;

function hashOf(s) {
  let x = 5381;
  for (const ch of String(s || '')) x = ((x * 33) ^ ch.codePointAt(0)) >>> 0;
  return x.toString(36);
}

function norm(s) {
  return String(s || '')
    .replace(/[\s，。、！？!?,.;:~…—\-"'“”‘’「」『』（）()【】\[\]]/g, '')
    .toLowerCase();
}

function grams(s) {
  const t = norm(s);
  const out = new Map();
  for (let i = 0; i < t.length - 1; i += 1) {
    const g = t.slice(i, i + 2);
    out.set(g, (out.get(g) || 0) + 1);
  }
  return out;
}

// 二字 gram 的 Dice 系数（0~1）。太短的串直接比全等，避免「我喜」这种噪声命中。
export function bigramSim(a, b) {
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.length < 2 || nb.length < 2) return 0;
  const A = grams(a);
  const B = grams(b);
  let inter = 0;
  let sa = 0;
  let sb = 0;
  for (const [, v] of A) sa += v;
  for (const [, v] of B) sb += v;
  for (const [g, v] of A) {
    const w = B.get(g);
    if (w) inter += Math.min(v, w);
  }
  if (!sa || !sb) return 0;
  return (2 * inter) / (sa + sb);
}

/** 从一段私聊文本里抽「他的稳定偏好」候选（纯启发式，没有就返回空数组）。 */
export function extractCandidates(text) {
  const raw = String(text || '').replace(/\r/g, '').trim();
  if (!raw || raw.length < 4) return [];
  if (NOISE.test(raw.slice(0, 4))) return [];
  const out = [];
  for (const sent of raw.split(/[。！？!?；;\n]+/)) {
    const s = String(sent || '').trim();
    if (!s || s.length < 3) continue;
    if (!TRIGGER.test(s)) continue;
    if (OTHER_SUBJECT.test(s)) continue;
    // 取触发词所在的分句（逗号/顿号切）
    const parts = s.split(/[，,、]/).map((x) => x.trim()).filter(Boolean);
    let pick = parts.find((p) => TRIGGER.test(p)) || s;
    pick = pick
      .replace(/^(?:那个|嗯+|诶+|唉+|对了|话说|然后|就是|其实)+/u, '')
      .replace(/^(?:他说|说是|我说|说)/, '')
      .trim();
    const cut = pick.slice(0, MAX_TEXT).trim();
    if (norm(cut).length < 3) continue;
    if (!TRIGGER.test(cut)) continue;
    if (out.some((x) => bigramSim(x, cut) > SIM_SAME)) continue;
    out.push(cut);
  }
  return out.slice(0, 3);
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJson(file, obj) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 1), { mode: 0o644 });
    fs.renameSync(tmp, file);
    return true;
  } catch { return false; }
}

function loadItems(dir) {
  const raw = readJson(path.join(dir, FILE_NAME), null);
  const items = Array.isArray(raw) ? raw : (Array.isArray(raw?.items) ? raw.items : []);
  return items.filter((x) => x && typeof x.text === 'string' && x.text.trim());
}

// 主印象库的文本：跨库去重，别把「我喜欢喝冰美式」在两边各存一份。
function loadKnownTexts(dir) {
  const raw = readJson(path.join(dir, 'impressions.json'), null);
  const items = Array.isArray(raw) ? raw : (Array.isArray(raw?.items) ? raw.items : []);
  return items.map((x) => String(x?.text || '')).filter(Boolean);
}

let ACTIVE = null;

/** 抓当前活着的实例（桥接用它注入「写记忆卡」的能力）。 */
export function activeImpressionEvolve() {
  return ACTIVE;
}

export default function createImpressionEvolve({
  getCfg = () => ({}),
  log = () => {},
  stateDir = STATE,
  addManualMemory = null,
} = {}) {
  const dir = stateDir || STATE;
  let writer = typeof addManualMemory === 'function' ? addManualMemory : null;
  const pinned = new Set();

  function pinIfConfident(item) {
    if (Number(item?.confidence || 0) < PIN_AT) return false;
    const h = String(item.hash || hashOf(norm(item.text)));
    if (pinned.has(h)) return false;
    if (!writer) return false;
    const key = `印象-${h}.owner`;
    try {
      const wrote = writer({
        text: String(item.text),
        title: '印象',
        key,
        importance: 55,
        tags: ['impression'],
        why: '他自己说过的稳定偏好，攒了不止一次。',
      });
      if (wrote) {
        pinned.add(h);
        log(`[印象] 有把握了，写进记忆卡：${key}「${item.text}」`);
        return true;
      }
      if (wrote === false) pinned.add(h); // 记忆卡里已经有了，别每轮再试
    } catch (e) {
      log('[印象] 写记忆卡失败：' + String(e?.message || e));
    }
    return false;
  }

  function learn(text, cfgNow) {
    const cfg = cfgNow || getCfg() || {};
    if (cfg?.socialV2?.impressionEvolve === false) return [];
    const cands = extractCandidates(text);
    if (!cands.length) return [];
    const now = Date.now();
    const items = loadItems(dir);
    const known = loadKnownTexts(dir);
    const acts = [];
    for (const cand of cands) {
      const h = hashOf(norm(cand));
      const same = items.find((x) => bigramSim(x.text, cand) > SIM_SAME);
      if (same) {
        same.confidence = Math.min(1, Number(same.confidence || 0.4) + BUMP);
        same.lastSeen = now;
        same.hash = same.hash || hashOf(norm(same.text));
        same.about = 'he';
        if (String(cand).length > String(same.text).length) same.text = cand;
        acts.push({ act: 'bump', id: same.id, confidence: same.confidence, text: same.text });
        pinIfConfident(same);
        continue;
      }
      if (known.some((t) => bigramSim(t, cand) > SIM_SAME)) {
        acts.push({ act: 'known', text: cand });
        continue;
      }
      const item = { id: `imp-${h}`, hash: h, text: cand, about: 'he', confidence: 0.4, firstSeen: now, lastSeen: now };
      items.push(item);
      acts.push({ act: 'new', id: item.id, confidence: item.confidence, text: cand });
      pinIfConfident(item);
    }
    // 上限 50：先淘汰 confidence 最低且 30 天未见的；都不够老就淘汰最没把握的
    while (items.length > MAX_ITEMS) {
      let idx = -1;
      let worst = Infinity;
      for (let i = 0; i < items.length; i += 1) {
        const it = items[i];
        if (now - Number(it.lastSeen || 0) < STALE_MS) continue;
        const c = Number(it.confidence || 0);
        if (c < worst) { worst = c; idx = i; }
      }
      if (idx < 0) {
        idx = 0;
        for (let i = 1; i < items.length; i += 1) {
          if (Number(items[i].confidence || 0) < Number(items[idx].confidence || 0)) idx = i;
        }
      }
      const [gone] = items.splice(idx, 1);
      acts.push({ act: 'evict', id: gone?.id });
    }
    writeJson(path.join(dir, FILE_NAME), { at: now, items });
    const real = acts.filter((a) => a.act === 'new' || a.act === 'bump');
    if (real.length) {
      log(`[印象] ${real.map((a) => `${a.act}:${a.text}(${Number(a.confidence).toFixed(1)})`).join(' | ')}`);
    } else if (acts.length) {
      log(`[印象] 跳过（已有印象库）: ${acts.map((a) => a.text).join(' | ')}`);
    }
    return acts;
  }

  const api = {
    id: 'impression-evolve',
    title: '印象演化',
    /** 桥接注入：{text,title,key,importance,tags,why} => true 新写入 / false 已存在 / undefined 失败 */
    setMemoryWriter(fn) {
      writer = typeof fn === 'function' ? fn : null;
      return Boolean(writer);
    },
    learn,
    stats() {
      const items = loadItems(dir);
      return { total: items.length, pinned: [...pinned], top: items.slice(-5).map((x) => `${x.text}(${x.confidence})`) };
    },
    onPrivateMessage(ctx = {}) {
      // 只认主人私聊；返回 false —— 绝不吞消息（后面还要走唤醒/回复）。
      try {
        const cfgNow = ctx.cfg || getCfg() || {};
        const owner = String(cfgNow?.ownerQQ || '');
        const from = String(ctx.id ?? ctx.userId ?? '');
        if (!owner || !from || from !== owner) return false;
        learn(String(ctx.text || ''), cfgNow);
      } catch (e) {
        log('[印象] 处理出错：' + String(e?.message || e));
      }
      return false;
    },
  };
  ACTIVE = api;
  return api;
}

// manifest 契约（docs/EXT-MANIFEST.md）：声明的钩子必须有同名导出，否则 dump-manifests 报错。
export function onPrivateMessage(ctx = {}) {
  if (!ACTIVE) return false;
  return ACTIVE.onPrivateMessage(ctx);
}

export const manifest = {
  id: 'impression-evolve',
  title: '印象演化',
  kind: 'hook',
  layer: '记忆',
  enabledByDefault: true,
  hot: true,
  order: 179,
  hooks: ['onPrivateMessage'],
  config: ['socialV2.impressionEvolve'],
  stateFiles: [FILE_NAME],
};
