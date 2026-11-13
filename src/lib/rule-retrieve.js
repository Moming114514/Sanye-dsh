// RULE-RETRIEVE：从本地规则库挑「这一刻适用」的规则，零模型调用。
import { loadRules, bumpHits } from './rule-store.js';

const TYPE_PATTERNS = [
  { type: '安慰', re: /难过|怕|没了|走了|哭/ },
  { type: '被纠正', re: /别这样|不是这样|应该|不要说/ },
  { type: '工具报错', re: /失败|报错|错误|没成功/ },
];

const HEADER = '【这一刻适用的规矩】\n';
const MAX_CHARS = 300;
const MAX_ITEMS = 4;
const TOP_N = 3;

function cjkGrams(s) {
  const chars = String(s || '').replace(/[^\u4e00-\u9fa5]+/g, ' ').split(/\s+/).filter(Boolean);
  const out = new Set();
  for (const seg of chars) {
    for (let i = 0; i < seg.length - 1; i += 1) out.add(seg.slice(i, i + 2));
  }
  return out;
}

function detectType(text) {
  for (const t of TYPE_PATTERNS) if (t.re.test(String(text || ''))) return t.type;
  return '';
}

function scoreRule(rule, text, grams, type) {
  let score = 0;
  const keys = Array.isArray(rule.keys) ? rule.keys : [];
  for (const k of keys) {
    if (k && String(text).includes(String(k))) score += 2;
  }
  for (const ex of Array.isArray(rule.examples) ? rule.examples : []) {
    const eg = cjkGrams(ex);
    let overlap = 0;
    for (const g of eg) if (grams.has(g)) overlap += 1;
    score += overlap;
  }
  if (type && rule.type === type) score += 1;
  return score;
}

export function ruleRetrieve({ text = '', cfg } = {}) {
  if (cfg?.socialV2?.rules?.enabled === false) return '';
  const rules = loadRules();
  if (!rules.length) return '';
  const t = String(text || '');
  const grams = cjkGrams(t);
  const type = detectType(t);
  const scored = rules
    .map((r) => ({ rule: r, score: scoreRule(r, t, grams, type) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || (Number(b.rule.lastAt || 0) - Number(a.rule.lastAt || 0)));
  if (!scored.length) return '';

  const chosen = [];
  const seen = new Set();
  for (const x of scored) {
    if (chosen.length >= TOP_N) break;
    if (seen.has(x.rule.id)) continue;
    chosen.push(x);
    seen.add(x.rule.id);
  }
  if (type) {
    const extra = scored.find((x) => x.rule.type === type && !seen.has(x.rule.id));
    if (extra) {
      chosen.push(extra);
      seen.add(extra.rule.id);
    }
  }

  // 超 300 字：从后往前丢整条，保证不截断单条规则
  let lines = chosen.map((x) => `- ${String(x.rule.text).trim()}`);
  let body = HEADER + lines.join('\n') + '\n';
  while (body.length > MAX_CHARS && lines.length > 1) {
    lines = lines.slice(0, -1);
    body = HEADER + lines.join('\n') + '\n';
  }
  if (body.length > MAX_CHARS) {
    const room = Math.max(0, MAX_CHARS - HEADER.length - 4);
    const cut = String(chosen[0]?.rule?.text || '').trim().slice(0, room);
    if (!cut) return '';
    body = HEADER + '- ' + cut + '\n';
    lines = ['- ' + cut];
  }

  const used = lines.length;
  const ids = chosen.slice(0, used).map((x) => x.rule.id);
  try { bumpHits(ids); } catch { /* 静默 */ }
  return body;
}

export { cjkGrams, detectType, MAX_CHARS, MAX_ITEMS };
