// 收藏后反查编号：mock bot.request，三种匹配 + 未匹配，全程无网络。
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  faceUrlKey, fileMd5, fetchCollectedFaceList, matchCollectedFace,
} from '../../src/lib/sticker-collect.js';

const buf = Buffer.from('fake-sticker-bytes');
const md5 = crypto.createHash('md5').update(buf).digest('hex').toUpperCase();
assert.equal(fileMd5(buf), md5, '本地 md5 计算');

// 0) url key 忽略协议与 query
assert.equal(faceUrlKey('https://p.qpic.cn/a/b.png?sig=1'), faceUrlKey('http://p.qpic.cn/a/b.png?x=2'));

const botOf = (data) => ({
  calls: [],
  async request(action, params) {
    this.calls.push([action, params]);
    if (action !== 'fetch_custom_face_detail') return { status: 'failed' };
    return { status: 'ok', retcode: 0, data };
  },
});

// 1) URL 命中
{
  const bot = botOf([
    { emoji_id: 'A1', url: 'https://p.qpic.cn/x/one/0?sig=old' },
    { emoji_id: 'A2', url: 'https://p.qpic.cn/x/two/0?sig=old' },
  ]);
  const fetched = await fetchCollectedFaceList(bot, { count: 100 });
  const m = matchCollectedFace({ fetched, urlHint: 'https://p.qpic.cn/x/two/0?sig=new' });
  assert.equal(m.emojiId, 'A2');
  assert.equal(m.index, 2);
  assert.equal(m.matched, 'url');
  assert.equal(bot.calls[0][0], 'fetch_custom_face_detail', '应调用 fetch_custom_face_detail');
}

// 2) md5 命中（列表项带 md5 字段，或 url 里嵌 md5）
{
  const bot = botOf([
    { emoji_id: 'B1', url: 'https://p.qpic.cn/e/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/0' },
    { emoji_id: 'B2', md5 },
  ]);
  const fetched = await fetchCollectedFaceList(bot);
  const m = matchCollectedFace({ fetched, md5, fileName: '/tmp/whatever.jpg' });
  assert.equal(m.emojiId, 'B2');
  assert.equal(m.matched, 'md5');

  const m2 = matchCollectedFace({ fetched: fetched.slice(0, 1), md5 });
  assert.equal(m2.emojiId, 'B1', 'url 里嵌的 md5 也应命中');
}

// 3) 都不匹配 → 列表尾部兜底
{
  const bot = botOf([
    { emoji_id: 'C1', url: 'https://p.qpic.cn/x/one/0' },
    { emoji_id: 'C2', url: 'https://p.qpic.cn/x/two/0' },
  ]);
  const fetched = await fetchCollectedFaceList(bot);
  const m = matchCollectedFace({ fetched, md5: 'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF', fileName: 'none.gif' });
  assert.equal(m.emojiId, 'C2');
  assert.equal(m.index, 2);
  assert.equal(m.matched, 'fallback');
}

// 4) 列表为空 → 未匹配（不报错，交给上层说「暂未取到」）
{
  const bot = { async request() { return { status: 'ok', retcode: 0, data: [] }; } };
  const fetched = await fetchCollectedFaceList(bot);
  const m = matchCollectedFace({ fetched, md5 });
  assert.equal(m.emojiId, '');
  assert.equal(m.matched, 'none');
}

// 5) add_custom_face 直接给了 id → matched='add'，位置能对上就用列表里的
{
  const m = matchCollectedFace({ fetched: [{ emoji_id: 'D1' }, { emoji_id: 'D2' }], addEmojiId: 'D2' });
  assert.deepEqual([m.emojiId, m.index, m.matched], ['D2', 2, 'add']);
}

// 6) fetch 失败/异常 → 返回 []，不抛
{
  const bot = { async request() { throw new Error('ws timeout'); } };
  assert.deepEqual(await fetchCollectedFaceList(bot), []);
  const bad = { async request() { return { status: 'failed', retcode: 100 }; } };
  assert.deepEqual(await fetchCollectedFaceList(bad), []);
}

console.log('STICKER_COLLECT_ID_OK', md5.slice(0, 8));
