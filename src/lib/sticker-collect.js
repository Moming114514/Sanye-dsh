// 收藏表情后反查编号：add_custom_face 有些 NapCat 不返回 emoji_id，
// 收完立刻拉一次 fetch_custom_face_detail，按 url → md5/文件名 → 尾部兜底匹配。
import crypto from 'node:crypto';

// url 只保留「主机 + 路径」：QQ 表情 CDN 带签名 query，每次都不一样。
export function faceUrlKey(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return `${url.host.toLowerCase()}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return '';
  }
}

export function fileMd5(buffer) {
  if (!buffer || typeof buffer.length !== 'number' || !buffer.length) return '';
  return crypto.createHash('md5').update(buffer).digest('hex').toUpperCase();
}

function idOf(item) {
  return String(item?.emoji_id || item?.resId || item?.id || '').trim();
}

// 表情 CDN 的文件名里常带 32 位 md5（f9-<md5>.gif）；从 url 或 file 字段里抠出来。
function md5FromItem(item) {
  const given = String(item?.md5 || '').trim().toUpperCase();
  if (/^[0-9A-F]{32}$/.test(given)) return given;
  const sources = [item?.url, item?.file, item?.path].map((v) => String(v || ''));
  for (const src of sources) {
    const m = /([0-9A-Fa-f]{32})/.exec(src);
    if (m) return m[1].toUpperCase();
  }
  return '';
}

/**
 * mock 友好：bot.request 由调用方注入（真实是 SnowLuma client）。
 * 失败/异常一律返回 []，收藏本身已经成功，不能因为查编号失败而报错。
 */
export async function fetchCollectedFaceList(bot, { count = 100 } = {}) {
  try {
    const res = await bot.request('fetch_custom_face_detail', { count });
    if (!res || res.status !== 'ok' || res.retcode !== 0) return [];
    return Array.isArray(res.data) ? res.data : [];
  } catch {
    return [];
  }
}

/**
 * 匹配刚收的那张。
 * 顺序：add 返回的 id → url → md5/文件名 → 列表尾部兜底（matched='fallback'）→ 未匹配。
 * index 是列表里的 1-based 位置（拿不到就是 0）。
 */
export function matchCollectedFace({ fetched, addEmojiId = '', urlHint = '', md5 = '', fileName = '' } = {}) {
  const list = (Array.isArray(fetched) ? fetched : []).filter((it) => it && idOf(it));
  const wantId = String(addEmojiId || '').trim();
  if (!list.length) {
    return { emojiId: wantId, index: 0, matched: wantId ? 'add' : 'none' };
  }
  const at = (i) => ({ emojiId: idOf(list[i]), index: i + 1, matched: '' });

  if (wantId) {
    const i = list.findIndex((it) => idOf(it) === wantId);
    return { emojiId: wantId, index: i >= 0 ? i + 1 : 0, matched: 'add' };
  }

  const wantUrl = faceUrlKey(urlHint);
  if (wantUrl) {
    const i = list.findIndex((it) => [it.url, it.file, it.path].some((v) => faceUrlKey(v) === wantUrl));
    if (i >= 0) return { ...at(i), matched: 'url' };
  }

  const wantMd5 = String(md5 || '').trim().toUpperCase();
  if (wantMd5) {
    const i = list.findIndex((it) => md5FromItem(it) === wantMd5);
    if (i >= 0) return { ...at(i), matched: 'md5' };
  }

  const wantName = String(fileName || '').trim().split(/[\\/]/).pop().toLowerCase();
  if (wantName) {
    const i = list.findIndex((it) => String(it?.file || '').trim().split(/[\\/]/).pop().toLowerCase() === wantName);
    if (i >= 0) return { ...at(i), matched: 'name' };
  }

  // 都不匹配：QQ 收藏列表按追加顺序返回，最后一条就是刚收的。
  return { ...at(list.length - 1), matched: 'fallback' };
}
