#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v11：亲密模式可手动切换
- 三态：自动（默认，命中词才切）/ 关（永不切）/ 强开（不看词，一律按亲密轮）
- 主人命令：/模式 看当前；/模式 开|关|自动 切换（群里用 #模式）
- 落盘 state/prompt-mode.json {"force":"intimate|normal|auto"}
"""
import io, sys

BR = "src/bridge.js"
src = io.open(BR, encoding="utf-8").read()
orig = src

# 1) readPromptModeV2 支持 auto
OLD = """    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    return j && j.force ? String(j.force) : null;"""
NEW = """    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    const f = j && j.force ? String(j.force).toLowerCase() : '';
    if (!f || f === 'auto') return null; // INTIMATE_SWITCH：auto = 交给触发词判断
    return f;"""
if OLD in src:
    src = src.replace(OLD, NEW, 1)
elif 'INTIMATE_SWITCH' not in src:
    sys.exit("[ABORT] readPromptModeV2 未匹配")

# 2) 强开：跳过触发词判断（两处调用）
OLD_T = " && (/(含住|舔|吞|插进|插进去|抽|顶|操|干你|骑上来|坐上来|脱掉|脱了|解开|内衣|内裤|揉|咬|摸了|摸着)/.test(String(promptText || ''))"
NEW_T = " && (readPromptModeV2() === 'intimate' || /(含住|舔|吞|插进|插进去|抽|顶|操|干你|骑上来|坐上来|脱掉|脱了|解开|内衣|内裤|揉|咬|摸了|摸着)/.test(String(promptText || ''))"
n = src.count(OLD_T)
if n == 0:
    if "readPromptModeV2() === 'intimate' || /(含住" in src:
        pass
    else:
        sys.exit("[ABORT] 触发词条件未匹配")
else:
    src = src.replace(OLD_T, NEW_T)

# 3) 命令 /模式
ANCHOR = "      if (lowerCmd === '/花费' || lowerCmd === '/cost') {"
CMD = '''      // INTIMATE_SWITCH：/模式 看；/模式 开|关|自动
      if (lowerCmd === '/模式' || lowerCmd === '/mode') {
        const arg = String(cmdLine.trim().split(/\\s+/)[1] || '').toLowerCase();
        const pMode = path.join(DSH_STATE_DIR, 'prompt-mode.json');
        const cur = readPromptModeV2() || 'auto';
        const label = (v) => (v === 'intimate' ? '强开（不看词，一律按亲密轮）' : v === 'normal' ? '关（永不切亲密轮）' : '自动（命中词才切）');
        if (!arg) {
          await sendToQQ(key, '【亲密模式】现在：' + label(cur) + '\\n切换：/模式 开 · /模式 关 · /模式 自动');
          return;
        }
        const want = (arg === '开' || arg === 'on' || arg === 'intimate') ? 'intimate'
          : (arg === '关' || arg === 'off' || arg === 'normal') ? 'normal' : 'auto';
        try {
          fs.mkdirSync(path.dirname(pMode), { recursive: true });
          fs.writeFileSync(pMode, JSON.stringify({ force: want, at: Date.now() }));
        } catch (e) { await sendToQQ(key, '写不进去：' + (e && e.message)); return; }
        await sendToQQ(key, '好，亲密模式改成：' + label(want) + '。');
        return;
      }
'''
if "INTIMATE_SWITCH：/模式" not in src:
    i = src.find(ANCHOR)
    if i < 0:
        sys.exit("[ABORT] /花费 分支未找到")
    src = src[:i] + CMD + src[i:]

io.open(BR, "w", encoding="utf-8", newline="\n").write(src)
print("[OK] v11 已写入 %s（%d 行 -> %d 行）" % (BR, orig.count("\n")+1, src.count("\n")+1))
for tag in ("INTIMATE_SWITCH：auto", "readPromptModeV2() === 'intimate' || /(含住", "INTIMATE_SWITCH：/模式"):
    print("  check %-42s %s" % (tag, "OK" if tag in src else "MISS"))
