#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v12：白名单命令（/名单 /允许 /禁止）
- /名单                看私聊与群白名单
- /允许 私聊 123456    加进私聊白名单（写 config.json，HOT_KEYS 热更新）
- /禁止 私聊 123456    移出
- /允许 群 123456      群同理
"""
import io, sys

BR = "src/bridge.js"
src = io.open(BR, encoding="utf-8").read()
orig = src

ANCHOR = "      // INTIMATE_SWITCH：/模式 看；/模式 开|关|自动"
CMD = '''      // ALLOW_CMD：/名单 看；/允许|/禁止 私聊|群 <id>
      if (lowerCmd === '/名单' || lowerCmd === '/白名单' || lowerCmd === '/allow') {
        const a = (cfg && cfg.allow) || {};
        const g = Array.isArray(a.groups) ? a.groups : [];
        const p = Array.isArray(a.private) ? a.private : [];
        await sendToQQ(key, '【白名单】\\n群：' + (g.length ? g.join('、') : '（空）') + '\\n私聊：' + (p.length ? p.join('、') : '（空）') + '\\n\\n加人：/允许 私聊 123456\\n踢人：/禁止 私聊 123456\\n加群：/允许 群 123456');
        return;
      }
      if (lowerCmd === '/允许' || lowerCmd === '/禁止' || lowerCmd === '/allow-add' || lowerCmd === '/allow-del') {
        const parts = cmdLine.trim().split(/\\s+/);
        const kindArg = String(parts[1] || '').toLowerCase();
        const idArg = String(parts[2] || '').replace(/\\D/g, '');
        const isGroup = (kindArg === '群' || kindArg === 'group' || kindArg === 'g');
        const isPrivate = (kindArg === '私聊' || kindArg === 'private' || kindArg === 'p');
        if (!idArg || (!isGroup && !isPrivate)) {
          await sendToQQ(key, '格式：/允许 私聊 123456 或 /允许 群 123456（也可以 /禁止）');
          return;
        }
        const add = lowerCmd === '/允许' || lowerCmd === '/allow-add';
        try {
          const cfgPath = path.join(process.env.SURFCORE_CONFIG_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), 'config.json');
          const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
          raw.allow = raw.allow || {};
          const arrKey = isGroup ? 'groups' : 'private';
          const cur = Array.isArray(raw.allow[arrKey]) ? raw.allow[arrKey].map(String) : [];
          const next = add ? Array.from(new Set([...cur, idArg])) : cur.filter((x) => x !== idArg);
          raw.allow[arrKey] = next;
          fs.writeFileSync(cfgPath, JSON.stringify(raw, null, 2));
          await sendToQQ(key, (add ? '已加入' : '已移出') + (isGroup ? '群' : '私聊') + '白名单：' + idArg + '\\n现在：' + (next.length ? next.join('、') : '（空）') + '\\n下一条消息就按新的走。');
        } catch (e) {
          await sendToQQ(key, '改不动：' + (e && e.message));
        }
        return;
      }
'''
if "ALLOW_CMD：/名单" not in src:
    i = src.find(ANCHOR)
    if i < 0:
        sys.exit("[ABORT] /模式 插入点未找到")
    src = src[:i] + CMD + src[i:]

io.open(BR, "w", encoding="utf-8", newline="\n").write(src)
print("[OK] v12 已写入（%d -> %d 行）" % (orig.count("\n")+1, src.count("\n")+1))
print("  check", "OK" if "ALLOW_CMD：/名单" in src else "MISS")
