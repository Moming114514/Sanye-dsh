// 记忆向量检索：智谱 embedding-3（2048 维），索引以 base64 Float32 存盘。
// 用途：给「相关记忆」加一路语义召回，补 bigram 相似度的短板。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const DIM = 2048;
const BATCH = 32;
const API = 'https://open.bigmodel.cn/api/paas/v4/embeddings';

function home() { return process.env.DSH_HOME || path.join(os.homedir(), '.dsh'); }

export function vectorsPath(stateDir) {
  return path.join(stateDir || path.join(home(), 'surfcore', 'state'), 'memory-vectors.json');
}

function readKey() {
  const p = path.join(home(), 'surfcore', 'state', 'freeai.json');
  try {
    const cfg = JSON.parse(fs.readFileSync(p, 'utf8'));
    return cfg.apiKey || cfg.key || '';
  } catch { return ''; }
}

export async function embedTexts(texts, { apiKey, signal } = {}) {
  const key = apiKey || readKey();
  if (!key) throw new Error('没有智谱 apiKey（freeai.json）');
  const out = [];
  for (let i = 0; i < texts.length; i += BATCH) {
    const batch = texts.slice(i, i + BATCH).map((t) => String(t || '').slice(0, 512));
    const res = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: 'embedding-3', input: batch }),
      signal: signal || AbortSignal.timeout(30000),
    });
    const j = await res.json();
    if (!res.ok || j.error) throw new Error(`embedding 失败：${JSON.stringify(j.error || j).slice(0, 160)}`);
    for (const item of j.data) out.push(Float32Array.from(item.embedding));
  }
  return out;
}

function b64(vec) {
  return Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength).toString('base64');
}
function unb64(s) {
  const buf = Buffer.from(s, 'base64');
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
}

export function loadIndex(file) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { dim: j.dim || DIM, items: j.items || [] };
  } catch { return { dim: DIM, items: [] }; }
}

export function saveIndex(file, index) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(index), 'utf8');
  fs.renameSync(tmp, file);
}

export function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  if (!na || !nb) return 0;
  return dot / Math.sqrt(na * nb);
}

export function search(index, queryVec, k = 5) {
  const scored = [];
  for (const item of index.items) {
    const v = unb64(item.v);
    scored.push({ id: item.id, text: item.t, at: item.at, score: cosine(queryVec, v) });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, k);
}

export async function queryTop(text, { stateDir, k = 5, threshold = 0.35, apiKey } = {}) {
  const file = vectorsPath(stateDir);
  const index = loadIndex(file);
  if (!index.items.length) return [];
  const [vec] = await embedTexts([text], { apiKey });
  return search(index, vec, k).filter((x) => x.score >= threshold);
}

// 增量重建：只嵌入新条目
export async function rebuild(records, { stateDir, log = () => {}, apiKey, maxAgeDays = 0 } = {}) {
  const file = vectorsPath(stateDir);
  const index = loadIndex(file);
  const have = new Map(index.items.map((it) => [it.id, it]));
  const fresh = [];
  for (const r of records) {
    const id = String(r.id || r.key || '');
    const text = String(r.text || r.title || '').replace(/\s+/g, ' ').trim();
    if (!id || !text) continue;
    if (have.has(id)) continue;
    fresh.push({ id, t: text.slice(0, 220), at: r.at || r.createdAt || '' });
  }
  log(`[向量] 已有 ${index.items.length}，待嵌入 ${fresh.length}`);
  const vecs = await embedTexts(fresh.map((f) => f.t), { apiKey });
  fresh.forEach((f, i) => { f.v = b64(vecs[i]); index.items.push(f); });
  index.dim = DIM;
  saveIndex(file, index);
  log(`[向量] 完成，总 ${index.items.length}`);
  return index.items.length;
}

export { DIM };
