// EPISODES：原始对话层，只追加、不淘汰；检索按 bigram + 时间
import fs from 'node:fs';
import path from 'node:path';

const DAY_MS = 86400000;

function fileOf(dir, ts) {
  const d = new Date(ts);
  const day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  return path.join(dir, 'episodes', 'ep-' + day + '.jsonl');
}

export function appendEpisode({ dir, key, user, assistant, at = Date.now(), reason = '' }) {
  if (!dir || (!user && !assistant)) return false;
  try {
    const f = fileOf(dir, at);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const line = JSON.stringify({ at, key: String(key || ''), reason, u: String(user || '').slice(0, 1200), a: String(assistant || '').slice(0, 1600) });
    fs.appendFileSync(f, line + '\n');
    return true;
  } catch { return false; }
}

function bigrams(s) {
  const x = String(s || '').replace(/\s+/g, '').toLowerCase();
  const out = [];
  for (let i = 0; i < x.length - 1; i += 1) out.push(x.slice(i, i + 2));
  return out;
}

export function searchEpisodes({ dir, query, k = 3, days = 60, now = Date.now() }) {
  try {
    const q = bigrams(query);
    if (q.length < 2) return [];
    const qset = new Set(q);
    const base = path.join(dir, 'episodes');
    if (!fs.existsSync(base)) return [];
    const files = fs.readdirSync(base).filter((f) => f.startsWith('ep-') && f.endsWith('.jsonl')).sort().slice(-Math.max(1, Math.ceil(days)));
    const hits = [];
    for (const f of files) {
      const all = fs.readFileSync(path.join(base, f), 'utf8').split('\n').filter(Boolean);
      for (const ln of all) {
        let r; try { r = JSON.parse(ln); } catch { continue; }
        const text = (r.u || '') + ' ' + (r.a || '');
        const b = bigrams(text);
        if (!b.length) continue;
        let hit = 0;
        for (const g of b) if (qset.has(g)) hit += 1;
        const score = hit / Math.max(q.length, 8);
        if (score >= 0.25) hits.push({ score, at: r.at, key: r.key, u: r.u, a: r.a });
      }
    }
    hits.sort((x, y) => (y.score - x.score) || (y.at - x.at));
    const out = [];
    const seen = new Set();
    for (const h of hits) {
      const sig = String(h.u).slice(0, 24);
      if (seen.has(sig)) continue;
      seen.add(sig);
      out.push(h);
      if (out.length >= k) break;
    }
    return out;
  } catch { return []; }
}

export function episodesBlock(hits = []) {
  if (!hits.length) return '';
  const lines = hits.map((h) => {
    const d = new Date(h.at);
    const t = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    const u = String(h.u || '').replace(/\s+/g, ' ').slice(0, 90);
    const a = String(h.a || '').replace(/\s+/g, ' ').slice(0, 70);
    return '- ' + t + ' 他：' + u + (a ? ' ／ 你：' + a : '');
  });
  return '【以前真实说过的话（只当背景，用你自己的话说成事实；不要一条条念、不要加引号罗列）】\n' + lines.join('\n');
}
