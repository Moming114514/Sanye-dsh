// @ 点名 / 拍一拍不占群频率额度（满额也放行，且不 bump）
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const cnDay = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'group-rate-'));
const GID = '680787260';
const file = path.join(dir, 'group-rate.json');
fs.writeFileSync(file, JSON.stringify({
  day: cnDay(),
  groups: { [GID]: { level: 'active', count: 150, lastAt: Date.now() - 60_000, custom: { minGapMin: 2, perDay: 150 } } },
}, null, 2));
process.env.SURFCORE_STATE_DIR = dir;
const rate = (await import(`file://${path.resolve('src/ext/group-rate.js')}?t=${Date.now()}`)).default;

const allow = (r) => r === true || (r && r.allow === true);
const deny = (r) => r === false || (r && r.allow === false);

// 1) 满额 + atMention → 放行，且 count 不变
{
  const r = rate.wakeGate({ key: `group:${GID}`, reason: 'atMention', isOwner: false });
  assert.ok(allow(r), '被 @ 点名即使满额也应放行');
  assert.match(String(r.reason || ''), /被 @ 点名，跳过限制/);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(saved.groups[GID].count, 150, '@ 豁免不应消耗额度');
}

// 2) 满额 + poke → 放行，count 不变
{
  const r = rate.wakeGate({ key: `group:${GID}`, reason: 'poke', isOwner: false });
  assert.ok(allow(r), '被拍一拍即使满额也应放行');
  assert.match(String(r.reason || ''), /被 拍一拍，跳过限制/);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).groups[GID].count, 150);
}

// 3) 满额 + 普通 anyMessage → 仍被拦
{
  const r = rate.wakeGate({ key: `group:${GID}`, reason: 'anyMessage', isOwner: false });
  assert.ok(deny(r), '普通消息满额应仍被拦');
  assert.match(String(r.reason || ''), /今天已 150\/150 次/);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).groups[GID].count, 150);
}

fs.rmSync(dir, { recursive: true, force: true });
console.log('GROUP_RATE_AT_EXEMPT_OK');
