// todo-watch.js —— 他的待办：只从主人私聊里抓「还没做的事」，他说做完了就关掉。
// 与 loops（她说要做的/她答应的）分开：loops 是她的承诺，这里是他的事。
import fs from 'node:fs';
import path from 'node:path';

const STATE = process.env.SURFCORE_STATE_DIR || path.join(process.env.HOME || '/home/dsh', '.dsh', 'surfcore', 'state');
const FILE = path.join(STATE, 'todo.json');
const MAX_ITEMS = 20;
const MAX_INJECT = 3;

const OPEN_RE = /(?:我|咱)[^，。！？\n]{0,6}(?:还)?(?:没|没有)(?:去)?(?:做|写|交|弄|看|背|复习|洗|买|改|修|打印|预约|报|练)([^。！？\n]{0,20})/;
const PLAN_RE = /(?:明天|后天|今晚|待会|一会儿|下午|晚上|这周|周末)[^，。！？\n]{0,4}我?(?:要|得|准备|打算|得去)([^。！？\n]{0,20})/;
const DONE_RE = /(?:(?:做|写|交|弄|办|改|修|洗|买|背|复习)(?:完|好|掉了)|(?:做|写|交|弄|办)(?:了|上)|搞定|完成|去了|办妥|搞完|完事|拿了|取了|取到|收到|打完了|打印好了)/;

function load() {
  try { const j = JSON.parse(fs.readFileSync(FILE, 'utf8')); return Array.isArray(j?.items) ? j.items : []; } catch { return []; }
}
function save(items) {
  try { fs.mkdirSync(STATE, { recursive: true }); fs.writeFileSync(FILE + '.tmp', JSON.stringify({ items }, null, 1)); fs.renameSync(FILE + '.tmp', FILE); } catch {}
}
function grams(s) {
  const t = String(s || '').replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '');
  const out = new Set();
  for (let i = 0; i < t.length - 1; i += 1) out.add(t.slice(i, i + 2));
  return out;
}
function overlap(a, b) {
  const A = grams(a); const B = grams(b);
  let n = 0; for (const g of A) if (B.has(g)) n += 1;
  return n;
}
export function stateKey() {
  try { const st = fs.statSync(FILE); return `${st.mtimeMs}:${st.size}`; } catch { return '0'; }
}

export function promptBlock(cfg) {
  const c = cfg?.socialV2?.todoWatch ?? {};
  if (c.enabled === false) return '';
  const now = Date.now();
  const open = load().filter((x) => x && !x.done && now - Number(x.at || 0) < 14 * 864e5).sort((a, b) => b.at - a.at).slice(0, MAX_INJECT);
  if (!open.length) return '';
  const lines = open.map((x) => `- ${x.text}（${new Date(Number(x.at)).getMonth() + 1}-${new Date(Number(x.at)).getDate()} 说的）`);
  return `【他提过、还没说他做完的事】\n${lines.join('\n')}\n（只在他聊到相关的事、或他问起时才提；他没提就别主动催，也别一条一条念。他说做完了就把那条划掉。）\n\n`;
}

export function noteOwnerMessage(text, now = Date.now()) {
  const t = String(text || '').trim();
  if (!t || t.length < 2) return null;
  // TODO_NOISE：旁白/括号动作/引用/他自己的台词（例如「还没做：懂…（左手把三叶…」）都不是待办
  if (/[（）【】〈]|旁白|^>/.test(t)) return null;
  if (/…|。。。|\.\.\./.test(t)) return null;
  const items = load();
  if (DONE_RE.test(t)) {
    let best = null; let bestScore = 0;
    const STOP = new Set(['完了', '好了', '做了', '拿了', '搞定', '完成', '已经', '我去', '都完']);
    for (const it of items) {
      if (!it || it.done) continue;
      const s = overlap(t, it.text);
      const hitsName = [...grams(t)].some((g) => !STOP.has(g) && it.text.includes(g));
      const score = s + (hitsName ? 1 : 0);
      if (score > bestScore) { best = it; bestScore = score; }
    }
    if (bestScore >= 2) { /* matched below */ } else { best = null; }
    if (best) { best.done = true; best.doneAt = now; save(items); return { closed: best.text }; }
  }
  const m = OPEN_RE.exec(t) || PLAN_RE.exec(t);
  if (m) {
    const obj = String(m[1] || '').trim().replace(/^[，,、\s]+/, '');
    if (obj.length < 2 || /[（）【】〈]|…/.test(obj)) return null;
    const label = (OPEN_RE.test(t) ? '还没做：' : '要做：') + (obj || t.slice(0, 18));
    if (label.length >= 4) {
      const dup = items.find((x) => !x.done && overlap(x.text, label) >= 3);
      if (!dup) {
        items.push({ id: 't' + now.toString(36), text: label.slice(0, 40), at: now, done: false });
        save(items.slice(-MAX_ITEMS));
        return { added: label };
      }
    }
  }
  return null;
}

export function onPrivateMessage({ id, text, cfg, log = () => {} } = {}) {
  try {
    if (String(id) !== String(cfg?.ownerQQ || '')) return false;
    const r = noteOwnerMessage(text);
    if (r?.added) log('[待办] 记下 ' + r.added);
    if (r?.closed) log('[待办] 划掉 ' + r.closed);
  } catch (e) { log('[待办] 处理失败：' + String(e?.message || e)); }
  return false;
}

export default function createTodoWatch({ log = () => {} } = {}) {
  return {
    id: 'todo-watch',
    title: '他的待办',
    stateKey() { return stateKey(); },
    promptBlock(cfg) { return promptBlock(cfg); },
    onPrivateMessage(ctx) { return onPrivateMessage({ ...ctx, log }); },
  };
}

export const manifest = {
  id: 'todo-watch',
  title: '他的待办',
  kind: 'hook',
  layer: '记忆',
  enabledByDefault: true,
  hot: true,
  order: 178,
  hooks: ['promptBlock', 'onPrivateMessage', 'stateKey'],
  config: ['socialV2.todoWatch'],
  stateFiles: ['todo.json'],
};