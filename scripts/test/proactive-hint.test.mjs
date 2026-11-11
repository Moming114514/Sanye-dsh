import fs from 'node:fs';
import { buildPurposePrompt } from '../../src/purpose-engine.js';

const LINE = '主动开口时只说观察到的具体事或问一句具体的，不要讲你的思考过程';
const fail = (m) => { console.error('FAIL:', m); process.exit(1); };

const p = buildPurposePrompt({ mode: 'reserved2', token: 't', now: Date.parse('2026-11-11T12:00:00+08:00') });
if (typeof p !== 'string' || !p.length) fail('purpose prompt empty');
if (!p.includes(LINE)) fail('purpose prompt missing line');

const bridge = fs.readFileSync(new URL('../../src/bridge.js', import.meta.url), 'utf8');
const count = bridge.split(LINE).length - 1;
if (count !== 1) fail('bridge occurrences ' + count);
const start = bridge.indexOf('function buildProactivePrompt');
const at = bridge.indexOf(LINE);
const end = bridge.indexOf('\n  }', start);
if (!(start > 0 && at > start && at < end)) fail('line not inside buildProactivePrompt');

console.log('PROACTIVE_HINT_OK');
