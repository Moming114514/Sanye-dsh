#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v13：冲突系统（翻译 Artemis conflict.py）
1) bridge：import
2) 每轮 stepConflict + 注入 conflictPromptFragment + 记 guard
3) sendToQQ 开头按 guard 削短
"""
import io, sys

BR = "src/bridge.js"
src = io.open(BR, encoding="utf-8").read()
orig = src
ok = []

# ---------- 1. import ----------
if "from './lib/conflict.js'" not in src:
    i = src.find("import { relationLine")
    if i < 0:
        i = src.find("\nimport ") + 1
    src = src[:i] + "import { readConflict, saveConflict, stepConflict, conflictPromptFragment, conflictReplyGuard } from './lib/conflict.js'; // CONFLICT\n" + src[i:]
ok.append("import")

# ---------- 2. 每轮 step + 注入 ----------
if "CONFLICT_STEP" not in src:
    A = "    // DIALOG_TAIL"
    i = src.find(A)
    if i < 0:
        sys.exit("[ABORT] DIALOG_TAIL 锚点未找到")
    CODE = """    // CONFLICT_STEP：先按这句话更新冲突状态，再把状态写进提示词
    try {
      const _cf = readConflict(DSH_STATE_DIR);
      const _step = stepConflict(_cf, String(userText || ''));
      if (_step.action !== 'none') {
        saveConflict(DSH_STATE_DIR, _step.state);
        log('[冲突] ' + _step.action + ' -> level ' + _step.state.level + (_step.state.reason ? ('（' + _step.state.reason + '）') : ''));
      }
      const _frag = conflictPromptFragment(_step.state);
      if (_frag) promptText = _frag + '\\n' + promptText;
      const _guard = conflictReplyGuard(_step.state);
      if (_guard.maxChars > 0) pendingConflictGuard = _guard;
    } catch (e) {
      log('[冲突] 处理失败：' + (e && e.message));
    }
"""
    src = src[:i] + CODE + src[i:]
    ok.append("CONFLICT_STEP")

# ---------- 3. guard 变量声明（sendToQQ 之前） ----------
if "let pendingConflictGuard" not in src:
    A = "  function sendToQQ(key, msg) {"
    i = src.find(A)
    if i < 0:
        sys.exit("[ABORT] sendToQQ 未找到")
    src = src[:i] + "  let pendingConflictGuard = null; // CONFLICT_GUARD\n" + src[i:]
    ok.append("CONFLICT_GUARD")

# ---------- 4. sendToQQ 内削短 ----------
if "CONFLICT_SEND" not in src:
    A = "  function sendToQQ(key, msg) {"
    i = src.find(A)
    j = src.find("\n", i) + 1
    CODE = """    // CONFLICT_SEND：冷处理期把话削短
    if (pendingConflictGuard && pendingConflictGuard.maxChars > 0) {
      const cap = Number(pendingConflictGuard.maxChars) || 0;
      if (cap > 0 && String(msg).length > cap) {
        const cut = String(msg).slice(0, cap);
        const dot = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('…'), cut.lastIndexOf('！'));
        msg = dot > cap * 0.5 ? cut.slice(0, dot + 1) : cut;
        log('[冲突] 冷处理限长 ' + cap + ' 字');
      }
      pendingConflictGuard = null;
    }
"""
    src = src[:j] + CODE + src[j:]
    ok.append("CONFLICT_SEND")

io.open(BR, "w", encoding="utf-8", newline="\n").write(src)
print("[OK] v13 写入（%d -> %d 行）插入：%s" % (orig.count("\n")+1, src.count("\n")+1, ",".join(ok)))
