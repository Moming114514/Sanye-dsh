// R: 记忆三要素 + 同键覆盖
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createEmptyCard, addMemoryRecord, renderMemoryCard, resolveMemoryCardPaths, autoMemoryKey
} from '../../src/memory-card.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'memkey-'));
const paths = resolveMemoryCardPaths(dir);
const CFG = { enabled: true, maxRecords: 600 };
const NOW = Date.UTC(2026, 10, 9, 12, 0, 0);

const card = createEmptyCard(NOW);

// 1) 同 key 二次写入：旧条目 supersededBy 生效，渲染不再出现旧条目
const first = addMemoryRecord(card, {
  source: 'manual', text: '主人最近开始晚睡，凌晨两点才关电脑', key: '主人.作息',
  why: '早上别打扰，晚间是聊天窗口', detail: '11-08 起连续三晚', createdAt: NOW, scope: 'qq'
}, CFG, NOW);
assert.equal(first.added, true);
assert.equal(first.record.key, '主人.作息');
assert.ok(Array.from(first.record.text).length <= 60, 'text 应 ≤60');
assert.equal(first.record.why, '早上别打扰，晚间是聊天窗口');
assert.equal(first.record.detail, '11-08 起连续三晚');

const second = addMemoryRecord(card, {
  source: 'manual', text: '主人的作息改回早睡了，十一点前上床', key: '主人.作息',
  why: '作息变了，别再默认他熬夜', createdAt: NOW + 86400000, scope: 'qq'
}, CFG, NOW + 86400000);
assert.equal(second.added, true);
const old = card.records.find((r) => r.id === first.record.id);
assert.equal(old.supersededBy, second.record.id);
assert.ok(old.supersededAt);
const rendered = renderMemoryCard(card, { platform: 'qq', config: CFG, now: NOW + 86400000 });
assert.ok(!rendered.includes('凌晨两点'), '旧条目不应进注入');
assert.ok(rendered.includes('早睡'), '新条目应在注入里');

// 2) 无 key 自动生成
const auto = addMemoryRecord(card, {
  source: 'qq-owner', text: '主人说他明天要去医院复查', tags: ['owner'], createdAt: NOW, scope: 'qq'
}, CFG, NOW);
assert.ok(auto.record.key.includes('.'), `自动 key 应含 .：${auto.record.key}`);
assert.equal(auto.record.key, autoMemoryKey('主人说他明天要去医院复查', auto.record.tags));

// 3) 缺 why 不影响写入（兼容旧调用）
const noWhy = addMemoryRecord(card, {
  source: 'qq-owner', text: '主人今天心情不错', createdAt: NOW, scope: 'qq'
}, CFG, NOW);
assert.equal(noWhy.added, true);
assert.equal(noWhy.record.why, '');

fs.rmSync(dir, { recursive: true, force: true });
console.log('MEMORY_KEY_OK');
