// RULES：规则库（本地 jsonl，一条一行）。读失败/缺失一律返回空数组，绝不抛错。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export function rulesFile() {
  const dir = process.env.SURFCORE_STATE_DIR || path.join(os.homedir(), '.dsh', 'surfcore', 'state');
  return path.join(dir, 'rules.jsonl');
}

export function loadRules() {
  try {
    const raw = fs.readFileSync(rulesFile(), 'utf8');
    const out = [];
    for (const line of raw.split('\n')) {
      const s = line.trim();
      if (!s) continue;
      try {
        const r = JSON.parse(s);
        if (r && r.id && r.text) out.push(r);
      } catch { /* 坏行跳过 */ }
    }
    return out;
  } catch {
    return [];
  }
}

export function appendRule({ type = '通用', text, keys = [], examples = [] } = {}) {
  const t = String(text || '').trim();
  if (!t) return null;
  const rule = {
    id: 'r-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
    type: String(type || '通用'),
    text: t,
    keys: Array.isArray(keys) ? keys.map(String).filter(Boolean) : [],
    examples: Array.isArray(examples) ? examples.map(String).filter(Boolean) : [],
    hits: 0,
    lastAt: null,
    createdAt: Date.now(),
  };
  try {
    const file = rulesFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, JSON.stringify(rule) + '\n', 'utf8');
    return rule;
  } catch {
    return null;
  }
}

export function bumpHits(ids) {
  const set = new Set((ids || []).map(String));
  if (!set.size) return;
  try {
    const file = rulesFile();
    const all = loadRules();
    let dirty = false;
    const now = Date.now();
    for (const r of all) {
      if (set.has(String(r.id))) {
        r.hits = Number(r.hits || 0) + 1;
        r.lastAt = now;
        dirty = true;
      }
    }
    if (!dirty) return;
    const tmp = file + '.tmp-' + process.pid;
    fs.writeFileSync(tmp, all.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
    fs.renameSync(tmp, file);
  } catch { /* 静默 */ }
}
