// 私聊策略库：按最后一句命中 when 关键词挑一套语气参考，只给例子、不照抄。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const STATE_DIR = process.env.DSH_STATE_DIR || process.env.SURFCORE_STATE_DIR
  || path.join(os.homedir(), '.dsh', 'surfcore', 'state');
const FILE = process.env.STYLE_BANK_FILE || path.join(STATE_DIR, 'styles.jsonl');
const MAX_CHARS = 90;

let cache = { mtimeMs: 0, rows: [] };

function load() {
  try {
    const st = fs.statSync(FILE);
    if (st.mtimeMs === cache.mtimeMs) return cache.rows;
    const rows = [];
    for (const line of fs.readFileSync(FILE, 'utf8').split('\n')) {
      const t = line.trim();
      if (!t) continue;
      try {
        const o = JSON.parse(t);
        if (o && o.id) rows.push(o);
      } catch {}
    }
    cache = { mtimeMs: st.mtimeMs, rows };
    return rows;
  } catch {
    return cache.rows || [];
  }
}

function score(row, text) {
  let n = 0;
  for (const k of Array.isArray(row.when) ? row.when : []) {
    const kw = String(k || '').trim();
    if (kw && text.includes(kw)) n += 1;
  }
  return n;
}

export function pickStyle(text, cfg = {}) {
  if (cfg?.socialV2?.styleBank?.enabled === false) return '';
  const t = String(text || '').trim();
  if (!t) return '';
  let best = null;
  let bestScore = 0;
  for (const row of load()) {
    const s = score(row, t);
    if (s > bestScore) { bestScore = s; best = row; } // 并列取靠前的
  }
  if (!best) return '';
  const examples = (Array.isArray(best.examples) ? best.examples : [])
    .map((x) => String(x || '').trim()).filter(Boolean).slice(0, 2);
  if (!examples.length) return '';
  const head = '【这句的语气参考】（别照抄）';
  let out = `${head}\n- ${examples[0]}`;
  if (examples[1]) out += `\n- ${examples[1]}`;
  if (out.length > MAX_CHARS) out = `${head}\n- ${examples[0]}`;
  if (out.length > MAX_CHARS) out = out.slice(0, MAX_CHARS - 1) + '…';
  return out;
}

export default pickStyle;
