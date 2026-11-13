#!/usr/bin/env node
// RULES-MIGRATE：把 persona.learned.md 与 owner-teach.json 转进 state/rules.jsonl（幂等）。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { loadRules, appendRule } from '../src/lib/rule-store.js';

const DRY = process.argv.includes('--dry-run');
const stateDir = process.env.SURFCORE_STATE_DIR || path.join(os.homedir(), '.dsh', 'surfcore', 'state');
const rootDir = path.dirname(stateDir);
const charsDir = path.join(rootDir, 'characters');

function findLearned() {
  try {
    for (const d of fs.readdirSync(charsDir)) {
      const p = path.join(charsDir, d, 'persona.learned.md');
      if (fs.existsSync(p)) return p;
    }
  } catch { /* ignore */ }
  return '';
}

function parseLearned(file) {
  if (!file) return [];
  try {
    return fs.readFileSync(file, 'utf8')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => /^-\s+/.test(l))
      .map((l) => l.replace(/^-\s+/, '').trim())
      .filter(Boolean);
  } catch { return []; }
}

function parseTeach(file) {
  if (!fs.existsSync(file)) return [];
  try {
    const d = JSON.parse(fs.readFileSync(file, 'utf8'));
    const items = Array.isArray(d) ? d : (Array.isArray(d.items) ? d.items : []);
    return items
      .map((it) => ({
        text: String(it.better || it.why || it.text || '').trim(),
        wrong: String(it.wrong || it.example || '').trim(),
      }))
      .filter((x) => x.text);
  } catch { return []; }
}

const existing = new Set(loadRules().map((r) => String(r.text).trim()));
const learned = parseLearned(findLearned());
const taught = parseTeach(path.join(stateDir, 'owner-teach.json'));
const plan = [
  ...learned.map((text) => ({ type: '通用', text, keys: [], examples: [] })),
  ...taught.map((x) => ({ type: '被纠正', text: x.text, keys: [], examples: x.wrong ? [x.wrong] : [] })),
];

let added = 0;
let skipped = 0;
for (const item of plan) {
  const t = String(item.text).trim();
  if (!t || existing.has(t)) { skipped += 1; continue; }
  if (!DRY) {
    const r = appendRule(item);
    if (!r) { skipped += 1; continue; }
  }
  existing.add(t);
  added += 1;
}

console.log((DRY ? '将迁移 ' : '迁移 ') + added + ' 条，跳过 ' + skipped + ' 条');
