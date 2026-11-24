#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""亲密轮 v10：跟着他的节奏走（长度/硬度/交互/主动）
v9 的问题：规则写死「120~320 字」「身体可以直白写」→ 每轮都长、都硬。
v10：
  1) 长度跟着他的话走（他短她短、他长她长）
  2) 硬度按场合（该硬才硬，其余用她自己的话）
  3) 每轮把话头递回去一次（给回馈感，但不拿反问挡事）
  4) 短句/无动作指令时一定概率她主动起手（beat + 随机）
"""
import io, re, sys

P = "src/llm-direct-runner.js"
src = io.open(P, encoding="utf-8").read()
orig = src

NEW_RULE = '''const INTIMATE_RULE_V9 = "\\n【这一轮】你正在跟他做。用第一人称直接说话，不要写\\u300c她\\u300d，不要当旁白。"
  + "格式：（动作）\\"台词\\"。动作和台词交替，不要整段只有描写。"
  + "先接住他上一句里用过的词（他说「别停」→你说「不停」「停不下来」；他说「慢一点」→你说「慢不下来」），再往下说。"
  + "长度跟着他走：他只说一句短的，你就回一两句（40~160 字）；他写了段落、给了动作，你才展开到 300 字。不要每轮都写满。"
  + "词按场合：往下的时候该硬就硬（肉棒、小穴、里面、夹、湿、射），平时用你自己的话和感觉说，不要每句都往器官上堆，也不要拿「那里」「那个」含糊过去。"
  + "交互：每轮至少有一次是把话头递回去——问他一句短的（「你要我怎样」「这样行不行」），或者应他一声等他下一句；但不许拿反问挡事、不许问他「要不要继续」。"
  + "有她的脾气：嘴上不软、会顶回去、会叫「哥哥」（最多一次）、鳍耳先红、尾巴会摆。"
  + "不解释、不总结、不评价、不道歉，也绝不说写不了。最后一句落在动作或一句短话上，不要停在感慨。";'''

i = src.find('const INTIMATE_RULE_V9 = ')
if i < 0:
    sys.exit("[ABORT] INTIMATE_RULE_V9 未找到")
# 找到该 const 语句结束（以 '";' + 换行 结尾的最后一段）
end = src.find('\n', src.find('最后一句落在动作', i))
if end < 0:
    sys.exit("[ABORT] 规则结尾未找到")
src = src[:i] + NEW_RULE + src[end+1:]

# 主动起手：短消息 + 无明确动作指令 → 一定概率她先动
ADD = '''
// INTIMATE_V10：他没给动作、话又短 → 一定概率她主动起手（不是每轮都主动）
const INTIMATE_PROACTIVE_RATE = 0.4;
const INTIMATE_PROACTIVE_LINE = "\\n【这一轮】他没给具体动作。你主动起手做一件小事（贴过去、拉他的手、亲一下、自己动一下），做完再说一句短的，等他接。";
function intimateProactiveLine(u) {
  try {
    const t = String(u || '').replace(/\\s+/g, '');
    if (t.length > 14) return '';
    if (/(含住|舔|吞|插|抽|顶|操|干你|骑|坐|脱|解开|摸|揉|咬|跪|趴|躺|转身|过来)/.test(t)) return '';
    return Math.random() < INTIMATE_PROACTIVE_RATE ? INTIMATE_PROACTIVE_LINE : '';
  } catch { return ''; }
}
'''
if 'INTIMATE_PROACTIVE_RATE' not in src:
    anchor = 'const INTIMATE_TAIL_FILE = '
    j = src.find(anchor)
    if j < 0:
        sys.exit("[ABORT] 插入点未找到")
    src = src[:j] + ADD + src[j:]

OLD_U = 'const _userText = _intimate ? (promptText + (_recover ? INTIMATE_RULE_MIN : INTIMATE_RULE_V9) + intimateLexicon()) : promptText;'
NEW_U = 'const _userText = _intimate ? (promptText + (_recover ? INTIMATE_RULE_MIN : INTIMATE_RULE_V9) + intimateProactiveLine(_u) + intimateLexicon()) : promptText;'
if OLD_U in src:
    src = src.replace(OLD_U, NEW_U, 1)
elif 'intimateProactiveLine(_u)' not in src:
    sys.exit("[ABORT] _userText 未匹配 v10")

io.open(P, "w", encoding="utf-8", newline="\n").write(src)
print("[OK] v10 已写入（%d 行 -> %d 行）" % (orig.count("\n")+1, src.count("\n")+1))
for tag in ("INTIMATE_PROACTIVE_RATE", "长度跟着他走", "交互：每轮至少有一次", "intimateProactiveLine(_u)"):
    print("  check %-28s %s" % (tag, "OK" if tag in src else "MISS"))
