import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, execFile as realExecFile } from 'node:child_process';
import { createMediaFetch, animFrameTimes, animFrameIndices, ANIM_TILE, ANIM_FRACTIONS, isAnimatedMediaEntry, ANIMATED_VIEW_HINT } from '../../src/lib/media.js';

let ok = 0;
const fail = (m) => { console.error('FAIL:', m); process.exit(1); };

const times = animFrameTimes(1.0);
if (times.length !== 6) fail('frame count ' + times.length);
if (JSON.stringify(times) !== JSON.stringify(ANIM_FRACTIONS.map((f) => Number((1.0 * f).toFixed(3))))) fail('times mismatch ' + times);
if (!(times[0] > 0 && times[5] <= 1)) fail('edges');
for (let i = 1; i < times.length; i += 1) if (!(times[i] > times[i - 1])) fail('not increasing');
ok += 1;

const idxs = animFrameIndices(10);
if (idxs.length !== 6) fail('indices len');
if (idxs[0] !== 0 || idxs[5] !== 9) fail('indices span ' + idxs);
for (let i = 1; i < idxs.length; i += 1) if (!(idxs[i] > idxs[i - 1])) fail('indices order ' + idxs);
if (animFrameIndices(3).length !== 3) fail('small n');
ok += 1;

if (ANIM_TILE.cols * ANIM_TILE.rows !== 6) fail('tile size');
if (!/先…再…最后…/.test(ANIMATED_VIEW_HINT)) fail('hint text');
ok += 1;

if (!isAnimatedMediaEntry({ kind: 'sticker' })) fail('sticker');
if (!isAnimatedMediaEntry({ file: 'a.GIF' })) fail('gif file');
if (!isAnimatedMediaEntry({ url: 'https://x/y.webp' })) fail('webp url');
if (!isAnimatedMediaEntry({ subType: '1' })) fail('subtype');
if (isAnimatedMediaEntry({ file: 'a.jpg', kind: 'image' })) fail('jpg false');
ok += 1;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anim6-'));
const gif = path.join(dir, 't.gif');
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=120x80:rate=5', '-t', '1', '-pix_fmt', 'rgb24', gif], { timeout: 20000 });
const buf = fs.readFileSync(gif);
let extractCalls = 0;
let sawSelect = '';
const execFileImpl = (cmd, args, opts, cb) => {
  if (args.includes('-vf') && /^(select=|fps=)/.test(String(args[args.indexOf('-vf') + 1] || ''))) {
    extractCalls += 1;
    sawSelect = args[args.indexOf('-vf') + 1];
  }
  realExecFile(cmd, args, opts, cb);
};
const mf = createMediaFetch({
  stateDir: dir,
  log: () => {},
  getBot: () => null,
  maxMediaBytes: 8 * 1024 * 1024,
  maxMediaPixels: 40e6,
  maxMediaCount: 9,
  safeFetchBuffer: async () => null,
  looksLikeImageBuffer: () => true,
  isSafeLocalMediaPath: () => true,
  mediaStatsBump: () => {},
  execFile: execFileImpl,
  execFileSync,
});
if (typeof mf._flattenAnimated !== 'function') fail('no _flattenAnimated export');
const flat = await mf._flattenAnimated(buf, 'image/gif');
if (!flat || !flat.buffer) fail('flatten null');
if (extractCalls !== 1) fail('extract calls ' + extractCalls);
const selCount = (sawSelect.match(/eq\(n/g) || []).length;
if (sawSelect.startsWith('select=') && selCount !== 6) fail('select count: ' + sawSelect);
if (sawSelect.startsWith('fps=') && !/^fps=[\d.]+/.test(sawSelect)) fail('fps filter: ' + sawSelect);
if (!/,tile=3x2$/.test(sawSelect.trim())) fail('tile filter: ' + sawSelect);
const width = flat.buffer.readUInt32BE(16);
const height = flat.buffer.readUInt32BE(20);
if (width !== 780) fail('sheet width ' + width);
if (!(height > 0 && height < 3000)) fail('sheet height ' + height);
ok += 1;

fs.rmSync(dir, { recursive: true, force: true });
console.log('ANIM6_OK checks=' + ok + ' width=' + width + ' height=' + height + ' extract=' + extractCalls);
