// FOLLOW_UP（2026-11-19）：他提过但一直没划掉的事，隔天主动回访一句。
//
// 数据：<stateDir>/todo.json —— {items:[{id,text,at,done,doneAt}]}（at 是 epoch 毫秒，todo-watch 写的）
// 规则：at 超过 20 小时还没 done 的，挑一条最老的，生成唤醒提示词投给主人私聊；
//       每 24 小时最多投 1 条（记在 <stateDir>/follow-up.json 的 lastAt/lastId）。
// 提示词：`【他之前说过的】<text>。可以随口问一句进展，不要追问，不要在群里提。`
//
// 只投私聊（private:<ownerQQ>），不碰群。投递函数由桥接注入（deliverPrompt 同款签名）。
import fs from 'node:fs';
import path from 'node:path';

const STATE = process.env.SURFCORE_STATE_DIR || path.join(process.env.HOME || '/home/dsh', '.dsh', 'surfcore', 'state');
const TODO_NAME = 'todo.json';
const LEDGER_NAME = 'follow-up.json';
const DUE_MS = 20 * 3600 * 1000;
const GAP_MS = 24 * 3600 * 1000;
const MAX_TEXT = 60;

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

let ACTIVE = null;

export function activeFollowUp() {
  return ACTIVE;
}

export default function createFollowUp({
  getCfg = () => ({}),
  log = () => {},
  stateDir = STATE,
  deliverPrompt = null,
  now = () => Date.now(),
} = {}) {
  const dir = stateDir || STATE;
  let deliver = typeof deliverPrompt === 'function' ? deliverPrompt : null;
  let ticking = false;

  function pickDue(at) {
    const raw = readJson(path.join(dir, TODO_NAME), { items: [] });
    const items = Array.isArray(raw) ? raw : (Array.isArray(raw?.items) ? raw.items : []);
    const due = items
      .filter((x) => x && !x.done && String(x.text || '').trim())
      .map((x) => ({ id: String(x.id || x.text), text: String(x.text).trim(), at: Number(x.at) || 0 }))
      .filter((x) => x.at > 0 && at - x.at >= DUE_MS)
      .sort((a, b) => a.at - b.at);
    return due;
  }

  async function tick() {
    if (ticking) return { ok: true, skipped: 'running' };
    ticking = true;
    try {
      const cfgNow = getCfg() || {};
      if (cfgNow?.socialV2?.followUp === false) return { ok: true, skipped: 'off' };
      const at = Number(now()) || Date.now();
      const ledgerFile = path.join(dir, LEDGER_NAME);
      const ledger = readJson(ledgerFile, {}) || {};
      const lastAt = Number(ledger.lastAt) || 0;
      if (lastAt && at - lastAt < GAP_MS) {
        return { ok: true, skipped: 'throttle', nextInMin: Math.ceil((GAP_MS - (at - lastAt)) / 60000) };
      }
      const due = pickDue(at);
      if (!due.length) return { ok: true, skipped: 'nothing' };
      // 上次问过的那条放到最后，先问别的
      const pool = due.filter((x) => x.id !== String(ledger.lastId || ''));
      const pick = (pool.length ? pool : due)[0];
      const owner = String(cfgNow?.ownerQQ || '');
      if (!owner) return { ok: true, skipped: 'no-owner' };
      if (!deliver) return { ok: true, skipped: 'no-deliver' };
      const hours = Math.max(1, Math.floor((at - pick.at) / 3600000));
      const text = pick.text.slice(0, MAX_TEXT);
      const prompt = `【他之前说过的】${text}。可以随口问一句进展，不要追问，不要在群里提。`;
      await deliver(`private:${owner}`, prompt, 'followUp');
      writeJson(ledgerFile, { at, lastAt: at, lastId: pick.id, lastText: text, hoursAgo: hours });
      log(`[回访] 过了 ${hours} 小时还没划掉，问一句进展：${text}`);
      return { ok: true, id: pick.id, hours, text };
    } catch (e) {
      log('[回访] 出错：' + String(e?.message || e));
      return { ok: false, error: String(e?.message || e) };
    } finally {
      ticking = false;
    }
  }

  const api = {
    id: 'follow-up',
    title: '主动回访',
    /** 桥接注入投递函数：(key, promptText, reason) => Promise */
    attachDeliverPrompt(fn) {
      deliver = typeof fn === 'function' ? fn : null;
      return Boolean(deliver);
    },
    pending() {
      const at = Number(now()) || Date.now();
      return pickDue(at).map((x) => ({ ...x, hours: Math.floor((at - x.at) / 3600000) }));
    },
    tick,
  };
  ACTIVE = api;
  return api;
}

export const manifest = {
  id: 'follow-up',
  title: '主动回访',
  kind: 'hook',
  layer: '记忆',
  enabledByDefault: true,
  hot: true,
  // 221：不参与提示词注入（没有 promptBlock），只是占一个未被使用的槽位，
  // 否则 EXTRA 的兜底顺序 (下标+1)×10 会和 qzone-post 的 220 撞车。
  order: 221,
  hooks: [],
  config: ['socialV2.followUp'],
  stateFiles: [LEDGER_NAME],
};
