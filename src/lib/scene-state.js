// scene-state.js —— 「此刻在哪、穿什么、什么姿势」的权威一行
// 目的：解决「一会裹外套一会被子」这类场景自相矛盾（每轮都重写场景 → 看起来像失忆）
// 设计：只存一行（≤60 字），只在出现明确信号时更新；没有信号就一直沿用。
import fs from 'node:fs';
import path from 'node:path';

const FILE_NAME = 'scene-state.json';

function fileOf(stateDir) {
  return path.join(stateDir || '.', FILE_NAME);
}

function readAll(stateDir) {
  try {
    const raw = fs.readFileSync(fileOf(stateDir), 'utf8');
    const o = JSON.parse(raw);
    return o && typeof o === 'object' ? o : {};
  } catch {
    return {};
  }
}

function writeAll(stateDir, all) {
  try {
    fs.mkdirSync(path.dirname(fileOf(stateDir)), { recursive: true });
    fs.writeFileSync(fileOf(stateDir), JSON.stringify(all, null, 2), { mode: 0o600 });
  } catch { /* 忽略写失败，不能影响聊天 */ }
}

const PLACE = ['卧室', '客厅', '教室', '厨房', '浴室', '卫生间', '阳台', '床上', '沙发', '地板', '窗边', '门口',
  '走廊', '图书馆', '咖啡馆', '地铁', '车里', '公园', '海边', '天台', '宿舍', '办公室', '外面', '店里', '被窝里'];
const WEAR = ['白衬衫', '短裤', '睡衣', '外套', '裙子', '牛仔裤', '毛衣', '校服', '浴巾', '内裤', '吊带', '卫衣',
  '连衣裙', '袜子', '光着', '裸', '什么都没穿', '衣服'];
const POSE = ['坐着', '躺着', '趴着', '跪着', '站着', '靠着', '抱膝', '蜷在', '半躺', '坐起来', '躺下', '坐下', '趴下'];

const SWITCH = /(去|来|换|穿|脱|回|进|到|搬)/;
const SELF_SWITCH = /(我(先)?(去|来|换|穿|脱|坐|躺|趴|跪|站|靠|钻|缩|挪)|把(衣服|外套|被子).{0,6}(脱|换|盖))/;

function pick(text, list) {
  const hits = [];
  for (const w of list) if (String(text || '').includes(w)) hits.push(w);
  return hits;
}

/**
 * 观察一轮对话，必要时更新状态。
 * @param {object} o {stateDir, key, userText, selfText, log}
 * @returns {object|null} 更新后的状态
 */
export function observeScene(o = {}) {
  const { stateDir, key, userText, selfText } = o;
  if (!stateDir || !key) return null;
  const all = readAll(stateDir);
  const cur = all[key] && typeof all[key] === 'object' ? { ...all[key] } : {};
  const u = String(userText || '').slice(0, 400);
  const s = String(selfText || '').slice(0, 600);
  let changed = false;

  // 他换地方/换衣服：只有出现「去/来/换/穿/脱…」+ 具体词才认
  if (SWITCH.test(u)) {
    const p = pick(u, PLACE);
    if (p.length) { cur.where = p[p.length - 1]; changed = true; }
    const w = pick(u, WEAR);
    if (w.length && /(穿|换|脱|外套|睡衣|衬衫|裙子)/.test(u)) {
      const last = w[w.length - 1];
      cur.wearing = /脱/.test(u) && !/(穿上|换上|披上)/.test(u) ? `没穿${last}` : last; // 脱 ≠ 穿
      changed = true;
    }
  }
  // 她自己动：只用「我…」开头的自述
  if (SELF_SWITCH.test(s)) {
    const p = pick(s, PLACE);
    if (p.length) { cur.where = p[p.length - 1]; changed = true; }
    const w = pick(s, WEAR);
    if (w.length && /(穿|换|脱|裹|钻)/.test(s)) {
      const last = w[w.length - 1];
      cur.wearing = /脱/.test(s) && !/(穿上|换上|披上)/.test(s) ? `没穿${last}` : last;
      changed = true;
    }
    const po = pick(s, POSE);
    if (po.length) { cur.pose = po[po.length - 1]; changed = true; }
  }

  if (!cur.where && !cur.wearing && !cur.pose) return null;
  if (changed || !cur.at) {
    cur.at = Date.now();
    all[key] = cur;
    writeAll(stateDir, all);
    try { o.log?.(`[场景] ${key} → ${describe(cur)}`); } catch { /* ignore */ }
  }
  return cur;
}

function describe(st) {
  const parts = [];
  if (st.where) parts.push(`在${st.where}`);
  if (st.wearing) {
    if (/^没穿/.test(st.wearing)) parts.push(st.wearing);
    else if (st.wearing === '裸' || st.wearing === '光着' || st.wearing === '什么都没穿') parts.push('没穿衣服');
    else parts.push(`穿着${st.wearing}`);
  }
  if (st.pose) parts.push(st.pose);
  return parts.join('，') || '（未记录）';
}

/** 生成注入用的那一行；没有状态时返回空串（不占预算）。 */
export function sceneLine(o = {}) {
  const { stateDir, key } = o;
  if (!stateDir || !key) return '';
  const all = readAll(stateDir);
  const st = all[key];
  if (!st || typeof st !== 'object') return '';
  const age = Date.now() - Number(st.at || 0);
  if (!Number.isFinite(age) || age > 12 * 3600 * 1000) return ''; // 超过 12 小时视为过期，别硬套
  const body = describe(st);
  if (!body || body === '（未记录）') return '';
  return `【此刻：${body}】（这是你现在的实际位置和穿着，别和它矛盾；他让你换地方/换衣服时自然跟上，不用说「我记录一下」）\n`;
}
