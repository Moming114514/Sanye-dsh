// PROBE_MODE（2026-11-23）：试验舱
// 打开的会话里，对话不写记忆卡、不写 episodes、不写场景状态，
// 只落 state/probe-log/YYYY-MM-DD.jsonl，方便测完一键丢弃。
import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_KEYS = ['private:3160624852'];

function stateDir() {
  return process.env.DSH_STATE_DIR || path.join(process.env.HOME || process.env.USERPROFILE || '.', '.dsh', 'surfcore', 'state');
}

export function probePath() {
  return path.join(stateDir(), 'probe-mode.json');
}

export function readProbe() {
  try {
    const raw = fs.readFileSync(probePath(), 'utf8');
    const j = JSON.parse(raw);
    return { on: !!j.on, keys: Array.isArray(j.keys) && j.keys.length ? j.keys : DEFAULT_KEYS, since: j.since || 0, tag: j.tag || 'probe' };
  } catch {
    return { on: false, keys: DEFAULT_KEYS, since: 0, tag: 'probe' };
  }
}

export function isProbeOn(key) {
  const p = readProbe();
  if (!p.on) return false;
  const k = String(key || '');
  return p.keys.some((pat) => (pat.endsWith('*') ? k.startsWith(pat.slice(0, -1)) : k === pat));
}

export function isProbeKey(key) {
  return isProbeOn(key);
}

export function probeLog(entry) {
  try {
    const dir = path.join(stateDir(), 'probe-log');
    fs.mkdirSync(dir, { recursive: true });
    const d = new Date();
    const name = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.jsonl`;
    fs.appendFileSync(path.join(dir, name), JSON.stringify({ at: Date.now(), ...entry }) + '\n', 'utf8');
    return true;
  } catch {
    return false;
  }
}

export function probeStatus() {
  const p = readProbe();
  let lines = 0;
  try {
    const dir = path.join(stateDir(), 'probe-log');
    for (const f of fs.readdirSync(dir)) {
      if (f.endsWith('.jsonl')) lines += fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean).length;
    }
  } catch {}
  return { ...p, logLines: lines };
}

export default { isProbeOn, isProbeKey, probeLog, probeStatus, readProbe };
