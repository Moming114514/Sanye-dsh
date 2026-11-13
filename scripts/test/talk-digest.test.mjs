// 谈心归档单测：脱敏 / 重试 4 次 / null 兜底 / key 递增 / 重复跳过。
import assert from 'node:assert/strict';
import { desensitize, summarize } from '../../src/lib/freeai.js';
import { archiveSegments, pickSegments, fallbackSummary } from '../digest-talks.mjs';
import { createEmptyCard } from '../../src/memory-card.js';

const DAY = Date.parse('2026-11-13T10:00:00+08:00');

// 1) 脱敏
assert.equal(desensitize('电话 13812345678，链接 https://a.b/c，Moming 和主人'), '电话 [数字]，链接 [链接]，他 和他');

// 2) 重试 4 次后 null（睡眠注入，不真等）
{
  let calls = 0;
  const out = await summarize({
    text: 'x',
    config: { baseUrl: 'http://fake', apiKey: '', model: 'm' },
    sleep: async () => {},
    fetchImpl: async () => { calls += 1; return { ok: true, json: async () => ({ choices: [] }) }; },
  });
  assert.equal(out, null);
  assert.equal(calls, 4);
}

// 3) null 兜底被调用
{
  let fell = 0;
  const card = createEmptyCard(Date.now());
  const r = await archiveSegments([{ key: 'private:1', text: '我难受\n想哭', lastAt: DAY }], {
    card,
    now: DAY,
    summarize: async () => null,
    fallback: () => { fell += 1; return 'a\nb\nc'; },
    save: () => {},
  });
  assert.equal(fell, 1);
  assert.equal(r.added, 1);
  assert.equal(card.records[0].key, '谈心-2026-11-13-1');
  assert.equal(card.records[0].source, 'talk-digest');
  assert.equal(card.records[0].importance, 8);
}

// 4) key 递增 + 重复跳过
{
  const card = createEmptyCard(Date.now());
  const segs = [
    { key: 'private:1', text: 'a', lastAt: DAY },
    { key: 'private:2', text: 'b', lastAt: DAY + 1000 },
  ];
  const r1 = await archiveSegments(segs, { card, now: DAY, summarize: async (x) => '关于 ' + x.text + '\ny\nz', save: () => {} });
  assert.deepEqual(r1.keys, ['谈心-2026-11-13-1', '谈心-2026-11-13-2']);
  const r2 = await archiveSegments(segs, { card, now: DAY, summarize: async (x) => '关于 ' + x.text + '\ny\nz', save: () => {} });
  assert.equal(r2.added, 0);
  assert.equal(r2.skipped, 2);
  const r3 = await archiveSegments([{ key: 'private:3', text: 'c', lastAt: DAY + 2000 }], { card, now: DAY, summarize: async (x) => '关于 ' + x.text + '\ny\nz', save: () => {} });
  assert.deepEqual(r3.keys, ['谈心-2026-11-13-3']);
}

// 5) 片段筛选：只挑 private、≥6 条、最后 8 条有情绪词
{
  const base = Array.from({ length: 7 }, (_, i) => ({ at: DAY + i, plain: '普通聊天 ' + i }));
  const convs = {
    'private:1': { recentMessages: base.map((m, i) => (i === 6 ? { ...m, plain: '我最近压力好大' } : m)) },
    'private:2': { recentMessages: base.slice(0, 5) },
    'group:9': { recentMessages: base.map((m) => ({ ...m, plain: '我难受' })) },
    'private:3': { recentMessages: base.map((m) => ({ ...m, plain: '今天吃了面' })) },
  };
  const picks = pickSegments(convs, { now: DAY });
  assert.equal(picks.length, 1);
  assert.equal(picks[0].key, 'private:1');
  assert.equal(fallbackSummary('甲\n乙').split('\n').length, 3);
}

console.log('TALK_DIGEST_OK');
