// scripts/intimate-digest.mjs —— 亲密轮「事件聚合脱敏摘要」
// 设计（2026-11-24，用户选定 B2 方案）：
//   1) 只读她自己的旁白（（）内），台词整段丢弃 —— 脏词全在台词里
//   2) 按时间窗把一场里的多句合成 1 条事实：「在卧室，跪着，先脱了，喘得厉害」
//   3) 写进 memory-inbox.jsonl，交给正常摄取管线（isOwner/private → owner 区）
//   4) 文本前缀「【亲近】」+ tags ['intimate']，注入时只给私聊、每次最多 1 条
// 开关：config.json → memoryCard.intimateDigest.enabled（默认 false）
// 用法：node scripts/intimate-digest.mjs [--dry]

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const HOME = process.env.HOME || os.homedir();
const SC = path.join(HOME, '.dsh', 'surfcore');
const SENT = path.join(SC, 'state', 'qq-sent.jsonl');
const STATE_DIR = path.join(SC, 'state');
const STATE = path.join(STATE_DIR, 'intimate-digest.json');
const CFG_PATH = path.resolve(process.cwd(), 'config.json');
const DRY = process.argv.includes('--dry');

const WIN_MS = 10 * 60 * 1000;      // 一场的聚合窗口
const HOURS_ARG = (() => {
  const i = process.argv.indexOf('--hours');
  const v = i >= 0 ? Number(process.argv[i + 1]) : NaN;
  return Number.isFinite(v) && v > 0 ? v : 0;
})();
const LOOKBACK_MS = (HOURS_ARG || 1) * 60 * 60 * 1000; // 默认只看最近一小时；--hours N 可回溯复算
const MAX_LINES = HOURS_ARG ? 4000 : 400;

const INTIMATE_RE = /(含住|舔|吞|插进|插进去|抽送|顶进|操|干你|骑上来|坐上来|脱掉|脱了|解开|内衣|内裤|揉|咬住|摸了|摸着|跪|夹紧|插|进到|含|湿|胸|下面|里边)/;
const SENSITIVE = /(肉棒|龟头|阴茎|鸡巴|小穴|穴口|阴蒂|阴唇|乳头|乳肉|子宫|后穴|淫水|爱液|精液|射|高潮|泄了|深处|撑开|撑得)/;
const NARR = /[（(]([^）)]{2,300})[）)]/g;

const SLOTS = [
  ['place', [[/床|枕头|被子|床单/, '卧室'], [/浴|淋浴|水声/, '浴室'], [/沙发|客厅|桌|茶几/, '客厅'], [/车/, '车上'], [/办公室|公司/, '办公室']]],
  ['who', [[/(我先|我伸手|我凑过去|我跪|我脱|我自己先|我主动)/, '她先动手'], [/(你伸手|你按|你扶着|你拉|你先|你把)/, '他先动手']]],
  ['pose', [[/跪/, '跪着'], [/趴|俯身/, '趴着'], [/躺|仰面/, '躺着'], [/坐|跨|骑/, '坐着'], [/站|抵在墙|靠着墙/, '站着'], [/背朝着|后背/, '背对着他']]],
  ['stage', [[/脱|褪|扯下|解扣|落下去/, '先脱了'], [/往里|进去|压到|推|抵/, '进到深处'], [/停住|缓|等|不动/, '中途停下歇'], [/擦|抱|搂|盖被/, '收尾时靠在一起']]],
  ['state', [[/哭/, '哭了'], [/抖|颤/, '抖了'], [/喘|气/, '喘得厉害'], [/腿软|站不住|没力气/, '腿软'], [/笑/, '笑了'], [/嘴硬|不服|瞪/, '嘴硬'], [/红|烫/, '脸热']]],
];

function cfgOn() {
  try {
    const j = JSON.parse(fs.readFileSync(CFG_PATH, 'utf8'));
    const d = j?.memoryCard?.intimateDigest;
    return d && d.enabled === true;
  } catch { return false; }
}

function ownerQQ() {
  try {
    const j = JSON.parse(fs.readFileSync(CFG_PATH, 'utf8'));
    return String(j?.ownerQQ || j?.admin?.qq || j?.socialV2?.ownerQQ || j?.self?.qq || j?.socialV2?.access?.private?.[0] || '');
  } catch { return ''; }
}

function findInbox() {
  const base = path.join(SC, 'characters');
  try {
    for (const d of fs.readdirSync(base)) {
      const p = path.join(base, d, 'memory', 'memory-inbox.jsonl');
      if (fs.existsSync(p)) return p;
    }
  } catch {}
  return '';
}

function readState() {
  try { return JSON.parse(fs.readFileSync(STATE, 'utf8')) || {}; } catch { return {}; }
}

function narrOf(text) {
  const out = [];
  NARR.lastIndex = 0;
  let m;
  while ((m = NARR.exec(String(text || '')))) out.push(m[1]);
  return out.join('，');
}

function slotsOf(narr) {
  const got = {};
  for (const [name, rules] of SLOTS) {
    for (const [re, label] of rules) {
      if (re.test(narr)) { got[name] = label; break; }
    }
  }
  return got;
}

function summarize(rows) {
  const acc = {};
  let dirty = 0;
  for (const r of rows) {
    const n = narrOf(r.text);
    if (SENSITIVE.test(String(r.text || ''))) dirty += 1;
    const got = slotsOf(n);
    for (const [k, v] of Object.entries(got)) (acc[k] = acc[k] || new Set()).add(v);
  }
  const pick = (set, pri) => (set ? (pri.find((x) => set.has(x)) || [...set][0]) : '');
  const place = pick(acc.place, ['卧室', '浴室', '客厅', '车上', '办公室']);
  const who = pick(acc.who, ['她先动手', '他先动手']);
  const pose = pick(acc.pose, ['跪着', '趴着', '躺着', '坐着', '站着', '背对着他']);
  const stage = pick(acc.stage, ['先脱了', '进到深处', '中途停下歇', '收尾时靠在一起']);
  const state = acc.state ? [...acc.state].slice(0, 2).join('、') : '';
  const parts = [];
  if (place) parts.push(`在${place}`);
  if (who) parts.push(who);
  if (pose) parts.push(pose);
  if (stage) parts.push(stage);
  if (state) parts.push(state);
  return { line: parts.join('，'), dirty };
}

function main() {
  if (!cfgOn()) { console.log('INTIMATE_DIGEST_OFF'); return; }
  if (!fs.existsSync(SENT)) { console.log('NO_SENT_FILE'); return; }
  const owner = ownerQQ();
  if (!owner) { console.log('NO_OWNER'); return; }
  const key = `private:${owner}`;
  const now = Date.now();
  const st = readState();
  const lastAt = Number(st.lastAt || 0);

  const all = fs.readFileSync(SENT, 'utf8').split('\n').filter(Boolean).slice(-MAX_LINES);
  const rows = [];
  for (const line of all) {
    let r;
    try { r = JSON.parse(line); } catch { continue; }
    const at = Number(r.at) || 0;
    if (at <= lastAt || at < now - LOOKBACK_MS) continue;
    if (String(r.key || '') !== key) continue;
    if (!INTIMATE_RE.test(String(r.text || ''))) continue;
    rows.push({ at, text: String(r.text || '') });
  }
  if (!rows.length) { console.log('INTIMATE_DIGEST_NONE'); return; }

  rows.sort((a, b) => a.at - b.at);
  const groups = [];
  for (const r of rows) {
    const last = groups[groups.length - 1];
    if (!last || r.at - last.endAt > WIN_MS) groups.push({ startAt: r.at, endAt: r.at, rows: [r] });
    else { last.rows.push(r); last.endAt = r.at; }
  }

  const inbox = findInbox();
  if (!inbox) { console.log('NO_INBOX_PATH'); return; }
  const out = [];
  for (const g of groups) {
    const { line, dirty } = summarize(g.rows);
    if (!line) continue;
    const text = `【亲近】${line}。`;
    out.push({ at: g.startAt, text, n: g.rows.length, dirty });
  }
  if (DRY) { console.log(JSON.stringify(out, null, 1)); return; }
  if (!out.length) { console.log('INTIMATE_DIGEST_EMPTY'); return; }

  const lines = out.map((o) => JSON.stringify({
    at: o.at,
    platform: 'qq',
    kind: 'private',
    sender: '主人',
    senderId: owner,
    isOwner: true,
    isSelf: false,
    private: true,
    direct: true,
    conversationKey: key,
    text: o.text,
    tags: ['intimate'],
  }));
  fs.appendFileSync(inbox, lines.join('\n') + '\n', { mode: 0o600 });
  fs.writeFileSync(STATE, JSON.stringify({ lastAt: rows[rows.length - 1].at, at: new Date(now).toISOString(), wrote: out.length }, null, 1));
  for (const o of out) console.log(`DIGEST ${new Date(o.at).toISOString()} ${o.n}句 → ${o.text}${o.dirty ? `（含敏感词 ${o.dirty} 句，已整句丢弃）` : ''}`);
  console.log(`INTIMATE_DIGEST_OK wrote=${out.length}`);
}

main();
