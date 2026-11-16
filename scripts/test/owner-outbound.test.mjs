import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTokenGuard } from '../../src/lib/tokens.js';
import { createToolLimiter, installToolGuard } from '../../src/lib/tool-guard.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'owner-outbound-'));
const OWNER = '1000';
const cfg = {
  ownerQQ: OWNER,
  socialV2: { tokenGuard: { maxOutboundPerTurn: 8, ownerMaxOutboundPerTurn: 30, ownerPrivateExempt: true } },
};

// 1) 主人私聊：连发 20 条不被拦
{
  const guard = createTokenGuard({ cfg, stateDir: dir, now: () => Date.now() });
  const st = {};
  for (let i = 0; i < 20; i++) {
    const blocked = guard.tokenGuardSendBlock(`private:${OWNER}`, st);
    assert.equal(blocked, null, `第 ${i + 1} 条不该被拦`);
  }
  assert.equal(st.tokenTurnSent, 20);
  // 30 条以后才拦
  for (let i = 0; i < 10; i++) assert.equal(guard.tokenGuardSendBlock(`private:${OWNER}`, st), null);
  const block = guard.tokenGuardSendBlock(`private:${OWNER}`, st);
  assert.ok(block && block.reason === 'outbound', '第 31 条应被拦');
}

// 2) 别人私聊：第 9 条被拦（默认 8）
{
  const guard = createTokenGuard({ cfg, stateDir: dir, now: () => Date.now() });
  const st = {};
  for (let i = 0; i < 8; i++) assert.equal(guard.tokenGuardSendBlock('private:2000', st), null);
  const block = guard.tokenGuardSendBlock('private:2000', st);
  assert.ok(block && block.reason === 'outbound', '第 9 条应被拦');
}

// 3) 主人私聊调工具：200 次 close 不触发日限额；别人第 101 次被拦
{
  const limiter = createToolLimiter({ stateDir: dir, getCfg: () => cfg, log: () => {} });
  const handlers = new Map();
  handlers.set('tools/call', async () => ({ content: [{ type: 'text', text: 'ok' }] }));
  const server = { server: { _requestHandlers: handlers } };
  const perm = async () => null;
  perm.resolveKey = async (token) => (token === 'OWNER' ? `private:${OWNER}` : token === 'OTHER' ? 'private:2000' : '');
  installToolGuard(server, { limit: limiter, perm });
  const handler = handlers.get('tools/call');

  for (let i = 0; i < 200; i++) {
    const r = await handler({ params: { name: 'qq_like_message', arguments: { token: 'OWNER' } } });
    assert.ok(!r?.isError, `主人第 ${i + 1} 次点赞不该被拦`);
  }
  let blockedAt = 0;
  for (let i = 1; i <= 31; i++) {
    const r = await handler({ params: { name: 'qq_like_message', arguments: { token: 'OTHER' } } });
    if (r?.isError) { blockedAt = i; break; }
  }
  assert.equal(blockedAt, 31, '别人第 31 次点赞应被日限额拦住');
}

fs.rmSync(dir, { recursive: true, force: true });
console.log('OWNER_OUTBOUND_OK');
