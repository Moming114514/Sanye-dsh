#!/usr/bin/env node
// 试验舱开关：node scripts/probe.mjs on|off|status|discard [keys...]
import fs from 'node:fs';
import path from 'node:path';
import { readProbe, probePath, probeStatus } from '../src/lib/probe-mode.js';

const STATE = process.env.DSH_STATE_DIR || path.join(process.env.HOME || '', '.dsh', 'surfcore', 'state');

function write(cfg) {
  fs.mkdirSync(path.dirname(probePath()), { recursive: true });
  fs.writeFileSync(probePath(), JSON.stringify(cfg, null, 2), 'utf8');
  console.log('[probe]', JSON.stringify(cfg));
}

const cmd = process.argv[2] || 'status';
const keys = process.argv.slice(3);

if (cmd === 'on') {
  const cur = readProbe();
  write({ on: true, keys: keys.length ? keys : cur.keys, since: Date.now(), tag: 'probe' });
  console.log('试验舱已开。这段时间的对话不会写进记忆卡 / episodes / 场景状态，只落 probe-log。');
} else if (cmd === 'off') {
  const cur = readProbe();
  write({ on: false, keys: cur.keys, since: cur.since, tag: 'probe' });
  console.log('试验舱已关，恢复正常记忆。');
} else if (cmd === 'status') {
  console.log(JSON.stringify(probeStatus(), null, 2));
} else if (cmd === 'discard') {
  const dir = path.join(STATE, 'probe-log');
  let removed = 0;
  try {
    for (const f of fs.readdirSync(dir)) {
      if (f.endsWith('.jsonl')) { fs.unlinkSync(path.join(dir, f)); removed++; }
    }
  } catch {}
  for (const p of ['probe-mode.json', 'scene-state.json']) {
    try { fs.unlinkSync(path.join(STATE, p)); } catch {}
  }
  console.log(`[probe] 已删除 ${removed} 个日志文件，并清掉场景状态与开关。`);
} else {
  console.log('用法: node scripts/probe.mjs on|off|status|discard [key...]');
}
