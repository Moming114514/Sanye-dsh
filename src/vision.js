// src/vision.js —— 直连模式的「眼睛」：DeepSeek chat 不收图，所以用智谱 glm-4v-flash（免费档）把图转成一句话描述。
// 只在直连路径用；DSH 路径本来就有自己的视觉通道。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

const CACHE_LIMIT = 200;
const cache = new Map();
let cfgCache = null;

function loadKey() {
  if (cfgCache) return cfgCache;
  const dirs = [process.env.DSH_STATE_DIR, '/home/dsh/.dsh/surfcore/state', path.join(process.env.HOME || '', '.dsh/surfcore/state')].filter(Boolean);
  for (const dir of dirs) {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(dir, 'freeai.json'), 'utf8'));
      const key = String(raw?.apiKey || raw?.key || '').trim();
      if (key) { cfgCache = { key, baseUrl: raw.baseUrl || 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4v-flash' }; return cfgCache; }
    } catch { /* 下一个目录 */ }
  }
  cfgCache = { key: '', baseUrl: '', model: '' };
  return cfgCache;
}


/** GIF/WebP/大图 → 静态 JPEG 首帧（GLM 视觉接口不认动图，400/1210）。 */
async function toStaticJpeg(base64, mimeType) {
  const needConvert = /gif|webp/i.test(mimeType) || base64.length > 2_000_000;
  if (!needConvert) return { base64, mimeType: 'image/jpeg' };
  const tmp = path.join(os.tmpdir(), `vision-${process.pid}-${Date.now()}`);
  const inFile = `${tmp}.bin`;
  const outFile = `${tmp}.jpg`;
  fs.writeFileSync(inFile, Buffer.from(base64, 'base64'));
  await new Promise((resolve, reject) => {
    execFile('ffmpeg', ['-y', '-loglevel', 'error', '-i', inFile, '-frames:v', '1', '-vf', "scale='min(768,iw)':-2", outFile], { timeout: 20000 }, (err) => (err ? reject(err) : resolve()));
  }).catch(() => null);
  try {
    if (fs.existsSync(outFile)) return { base64: fs.readFileSync(outFile).toString('base64'), mimeType: 'image/jpeg' };
    return null;
  } finally {
    try { fs.unlinkSync(inFile); } catch { /* ignore */ }
    try { fs.unlinkSync(outFile); } catch { /* ignore */ }
  }
}

export const VISION_PROMPT = '用一句中文说清这张图（40 字内）：如果是表情包/梗图，说清表情、动作和它表达的情绪（无奈/嫌弃/自得等）；如果是截图，说清上面写了什么；如果是照片，说清画面里有什么。**认不出具体角色就只描述外表（颜色、发型、五官、姿态），绝对不要猜作品名或角色名**。不要打招呼、不要评论，直接给描述。';

export async function describeImage(base64, mimeType = 'image/png', { timeoutMs = 45000 } = {}) {
  const data = String(base64 || '');
  if (!data) return null;
  const hashKey = `${mimeType}:${data.slice(0, 64)}:${data.length}`;
  if (cache.has(hashKey)) return cache.get(hashKey);
  const { key, baseUrl, model } = loadKey();
  if (!key) return null;
  const prepared = await toStaticJpeg(data, mimeType);
  if (!prepared) return null;
  const body = {
    model,
    messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: `data:${prepared.mimeType};base64,${prepared.base64}` } }, { type: 'text', text: VISION_PROMPT }] }],
    temperature: 0.2,
    max_tokens: 200
  };
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ac.signal
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) return null;
    const text = String(json?.choices?.[0]?.message?.content || '').trim();
    if (!text) return null;
    const clean = text.slice(0, 160);
    cache.set(hashKey, clean);
    if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
    return clean;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
