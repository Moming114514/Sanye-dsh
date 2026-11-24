#!/usr/bin/env python3
# patch-intimate-digest.py —— 让「【亲近】」摘要只在私聊注入、每次最多 1 条
# 改动两个文件：
#   src/memory-card.js   sectionize 抽出亲密条 + renderMemoryCard 新段
#   src/ext/memory-scope.js  把会话类型传下去
# 幂等：已含 INTIMATE_DIGEST 标记则跳过。
import io
import re
import sys
import time
import shutil

ROOT = '/home/dsh/apps/surfcore'
MC = f'{ROOT}/src/memory-card.js'
MS = f'{ROOT}/src/ext/memory-scope.js'
STAMP = time.strftime('%Y%m%d-%H%M%S')

def backup(p):
    shutil.copyfile(p, f'{p}.bak-intdigest-{STAMP}')

def rd(p):
    return io.open(p, encoding='utf-8').read()

def wr(p, t):
    io.open(p, 'w', encoding='utf-8', newline='\n').write(t)

def fail(msg):
    print('FAIL', msg)
    sys.exit(1)

# ── memory-card.js ────────────────────────────────────────────────
t = rd(MC)
if 'INTIMATE_DIGEST' in t:
    print('SKIP memory-card.js（已打过）')
else:
    backup(MC)
    # 1) 工具函数
    anchor = 'function sectionize(card, {'
    if anchor not in t:
        fail('找不到 sectionize 定义')
    helper = (
        '// INTIMATE_DIGEST（2026-11-24）：亲密轮的脱敏摘要单独成段——只进私聊、每次最多 1 条。\n'
        '// 条目标记：text 以「【亲近】」开头，或 tags 含 intimate（脚本 scripts/intimate-digest.mjs 写入）。\n'
        'function isIntimateRecord(r) {\n'
        "  if (!r) return false;\n"
        "  if (String(r.text || '').startsWith('【亲近】')) return true;\n"
        "  return Array.isArray(r.tags) && r.tags.includes('intimate');\n"
        '}\n\n'
    )
    t = t.replace(anchor, helper + anchor, 1)

    # 2) sectionize：声明 intimate 容器
    decl = '  const owner = [];\n'
    if decl not in t:
        fail('找不到 owner 容器声明')
    t = t.replace(decl, decl + '  const intimate = []; // INTIMATE_DIGEST\n', 1)

    # 3) sectionize：owner 剔除亲密条 + 单独收集
    ownerline = ("  for (const record of visible.filter((item) => !item.pinned && item.platform !== 'pet' && item.tags.includes('owner') && !item.isInitial)) push(owner, record);")
    if ownerline not in t:
        fail('找不到 owner 收集行')
    newlines = (
        "  for (const record of visible.filter((item) => !item.pinned && item.platform !== 'pet' && item.tags.includes('owner') && !item.isInitial && !isIntimateRecord(item))) push(owner, record); // INTIMATE_DIGEST\n"
        "  for (const record of visible.filter((item) => !item.pinned && isIntimateRecord(item))) push(intimate, record); // INTIMATE_DIGEST\n"
    )
    t = t.replace(ownerline, newlines, 1)

    # 4) sectionize：返回里加 intimate
    retline = '    owner: owner.sort(byImportance),\n'
    if retline not in t:
        fail('找不到 sectionize 返回 owner 行')
    t = t.replace(retline, retline + '    intimate: intimate.sort(byRecent), // INTIMATE_DIGEST\n', 1)

    # 5) renderMemoryCard：读 channel
    fulline = '  const full = options.full === true;\n'
    if fulline not in t:
        fail('找不到 renderMemoryCard full 行')
    t = t.replace(fulline, fulline + "  const channel = options.channel === 'group' ? 'group' : (options.channel === 'private' ? 'private' : 'all'); // INTIMATE_DIGEST\n", 1)

    # 6) limits 加 intimate
    lim_full = '    ? { firstMet: 9999, anchors: 9999, initial: 9999, owner: 9999, recent: 9999, bili: 9999, qq: 9999, pet: 9999, fuzzy: 9999 }'
    if lim_full not in t:
        fail('找不到 limits full 行')
    t = t.replace(lim_full, '    ? { firstMet: 9999, anchors: 9999, initial: 9999, owner: 9999, recent: 9999, bili: 9999, qq: 9999, pet: 9999, fuzzy: 9999, intimate: 9999 } // INTIMATE_DIGEST', 1)
    lim_bili = '      ? { firstMet: 0, anchors: 4, initial: 0, owner: 0, recent: 6, bili: 8, qq: 0, pet: 0, fuzzy: 3 }'
    if lim_bili not in t:
        fail('找不到 limits bili 行')
    t = t.replace(lim_bili, '      ? { firstMet: 0, anchors: 4, initial: 0, owner: 0, recent: 6, bili: 8, qq: 0, pet: 0, fuzzy: 3, intimate: 0 } // INTIMATE_DIGEST', 1)
    lim_qq = '      : { firstMet: 1, anchors: 5, initial: 6, owner: 8, recent: 8, bili: 4, qq: 8, pet: 4, fuzzy: 4 });'
    if lim_qq not in t:
        fail('找不到 limits qq 行')
    t = t.replace(lim_qq, '      : { firstMet: 1, anchors: 5, initial: 6, owner: 8, recent: 8, bili: 4, qq: 8, pet: 4, fuzzy: 4, intimate: 1 }); // INTIMATE_DIGEST', 1)

    # 7) calls 加一段（放在 owner 之后）
    owner_call = "    { key: 'owner', title: '## 和他的记忆', priority: 40, lines: sections.owner.slice(0, limits.owner).map((record) => recordLine(record, { platform, full })) },\n"
    if owner_call not in t:
        fail('找不到 owner calls 行')
    inti_call = (
        "    { key: 'intimate', title: '## 和他亲近的时候', priority: 38, lines: (channel === 'group' ? [] : (sections.intimate ?? [])).slice(0, limits.intimate).map((record) => recordLine(record, { platform, full })) }, // INTIMATE_DIGEST\n"
    )
    t = t.replace(owner_call, owner_call + inti_call, 1)
    wr(MC, t)
    print('OK memory-card.js')

# ── memory-scope.js ───────────────────────────────────────────────
s = rd(MS)
if 'INTIMATE_DIGEST' in s:
    print('SKIP memory-scope.js（已打过）')
else:
    backup(MS)
    old = "renderMemoryCard(filtered, { platform: 'qq', config: cfgN, maxChars })"
    if old not in s:
        fail('找不到 renderMemoryCard 调用行')
    s = s.replace(old, "renderMemoryCard(filtered, { platform: 'qq', config: cfgN, maxChars, channel: mode }) // INTIMATE_DIGEST", 1)
    wr(MS, s)
    print('OK memory-scope.js')

print('PATCH_DONE')
