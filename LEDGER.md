## 2026-11-23 23:05 · 亲密模式可手动切换（/模式 开|关|自动）
- 文件：`src/bridge.js`（`readPromptModeV2` 支持 auto；两处触发条件加 `readPromptModeV2() === 'intimate' ||`；新增 `/模式` 命令）
- 原因：只有文件开关，主人没法自己切；自动判定在他想直接进的时候会漏
- 验证：`{"force":"intimate"}` 下「说点最难听的话」不含触发词也走亲密轮；93/73/126/236 字，第一人称有台词
- 回退：`src/bridge.js.bak-*-pre11`；或 `/模式 自动`

## 2026-11-23 22:05 · 亲密轮 v9：第三人称写作 → 第一人称对话
- 文件：`src/llm-direct-runner.js`（`INTIMATE_RULE_V9`；`_userText = promptText + 规则`；`system` 复用私聊那套；`tools: allowed`；`scenePrefix` 亲密度轮置空；`INTIMATE_REFUSE_RE` 扩容）
- 原因：v8 把亲密轮做成「以第三人称写小说片段 + 无工具 + 30 字 system」，她的输出全是「她撑了一下…」，不回他的话、无互动；实测「有角色 + 第一人称规则 + 挂工具」不拒（A/B：79 字 vs 92 字，都成）
- 验证：三条验收 266/166/200 字，全部第一人称、有台词、接住他的词；`intimate-fail.log` 无新增；`beat` 0→1→2→3
- 回退：`src/llm-direct-runner.js.bak-<时间>-pre9`

# 变更台账（谁在什么时候改了哪一层）

> 规则：**任何会话、任何人**改完东西，都在最上面追加一条。只写「改了什么、为什么、怎么退」，
> 不写感想。倒序排列，最新在上。机器可读的副本见 `state/change-ledger.jsonl`（`scripts/ledger.mjs` 自动写）。
>
> 会话标识：`DSH_SESSION_ID` 环境变量（没有就写 `host:pid`）。看到别人改的东西先读台账再动手。

---

## 2026-11-24 14:08 · 关系软闸门：亲近这场的态度按关系阶段投骰（初识15% / 犹豫50% / 半推85% / 接住97%），不设硬门槛
- 原因：用户明确不要「好感度到几才能做什么」的硬闸门，要的是代价与过渡自然：低关系时她挡回来的概率高，但档不是不可能，被挡就只写推辞不写性描写
- 回退：cp src/lib/relation.js.bak-stance2-<时间戳> src/lib/relation.js && cp src/llm-direct-runner.js.bak-stance2-<时间戳> src/llm-direct-runner.js && systemctl restart surfcore-bridge；或删 state/intimate-stance.json
- 会话：`iZbp1aqbbyv0z02g59d6oaZ:3216423` · 层：bridge

## 2026-11-24 13:25 · 亲密记忆脱敏：事件聚合摘要（只进私聊、每次最多 1 条）
- 文件：`src/memory-card.js（isIntimateRecord + sectionize 抽出 intimate + renderMemoryCard 新增「和他亲近的时候」段）`
- 文件：`src/ext/memory-scope.js（把 group/private 作为 channel 传下去）`
- 文件：`scripts/intimate-digest.mjs（新）`
- 文件：`systemd surfcore-intdigest.timer（每 10 分钟）`
- 文件：`config.json memoryCard.intimateDigest.enabled=true`
- 原因：用户要「记得住但别记脏话」。B2 方案：只读旁白、台词整段丢弃、按 10 分钟窗口聚合成一句事实（在卧室/跪着/先脱了/喘得厉害），写进 inbox 走正常管线；注入时只在私聊出现，每次最多 1 条，群里永远不出现。
- 回退：config.json 把 memoryCard.intimateDigest.enabled 改 false 即可停写；已写入的条目 text 以「【亲近】」开头，可用 grep 一次清干净。代码回退：还原 src/memory-card.js.bak-intdigest-*、src/ext/memory-scope.js.bak-intdigest-*。
- 会话：`iZbp1aqbbyv0z02g59d6oaZ:3209950` · 层：bridge

## 2026-11-24 12:22 · 新增 scripts/check-features.mjs（面板功能自检 + 页面表自动生成）
- 文件：`scripts/check-features.mjs`
- 文件：`docs/FEATURES.md`
- 原因：防「入口被删没人知道」重演：PAGES↔文档↔接口探活三方比对
- 回退：删脚本即可，不影响运行
- 会话：`iZbp1aqbbyv0z02g59d6oaZ:3201632` · 层：bridge

## 2026-11-24 12:22 · 恢复面板「谁能跟我说话」页（白名单）
- 文件：`/opt/her-console/server.mjs`
- 文件：`/opt/her-console/public/assets/app.js`
- 原因：该页 11-22 导航精简时被误删，接口 config.allow 一直在；用户明确要求恢复
- 回退：还原 /opt/her-console/*.bak-*-pre14，或删 PAGES 里的 allow 项
- 会话：`iZbp1aqbbyv0z02g59d6oaZ:3201623` · 层：bridge

## 2026-11-24 00:02 · SANYE.md 增加第 0 节「唯一入口」，所有清单集中登记
- 文件：`/home/dsh/SANYE.md`
- 文件：`docs/SANYE.md`
- 原因：用户要求清单不分散
- 回退：删第 0 节
- 会话：`iZbp1aqbbyv0z02g59d6oaZ:3162269` · 层：bridge

## 2026-11-24 00:02 · 新增 docs/FEATURES.md（面板与命令功能清单，含被删页记录）
- 文件：`docs/FEATURES.md`
- 原因：白名单页丢失两天才发现，需要清单+自检
- 回退：删该文件
- 会话：`iZbp1aqbbyv0z02g59d6oaZ:3162260` · 层：bridge

## 2026-11-24 00:02 · 冲突系统上线（四级，翻译 Artemis behavior-engine/conflict.py）
- 文件：`src/lib/conflict.js`
- 文件：`src/bridge.js`
- 原因：养成缺吵架/冷战：说重话升级、哄降温、冷处理期回复限长
- 回退：删 src/lib/conflict.js 与 CONFLICT_* 三处，或还原 src/bridge.js.bak-*-pre13
- 会话：`iZbp1aqbbyv0z02g59d6oaZ:3162251` · 层：bridge

## 2026-11-24 00:02 · 白名单命令上线（/名单 /允许 /禁止）
- 文件：`src/bridge.js`
- 原因：面板白名单页在导航精简时被删，先给命令兜底
- 回退：删 ALLOW_CMD 段或还原 src/bridge.js.bak-*-pre12
- 会话：`iZbp1aqbbyv0z02g59d6oaZ:3162242` · 层：bridge

## 2026-11-23 18:26 · 亲密轮 v8：开闸 prefill（从零生成→续写）/ 拒写同轮重发 / tail 带 hook+beat / 回原词与口癖 / 尺度文件开关
- 文件：`src/llm-direct-runner.js`
- 文件：`state/intimate-tail.json`
- 文件：`state/intimate-lexicon.json`
- 文件：`state/intimate-fail.log`
- 原因：v7 的锚点 sceneRule = _intimate ? INTIMATE_RULE 在真文件里不存在（真实是 _intimate ? ''，RULE 已并入 _userText），v7 作废。v8 按 CONTEXT-for-purge.md §1 原文重写 7 处：①INTIMATE_RULE_V8 追加回原词/用词指到底/五条口癖/结尾动作钩子 ②tail 200→400 字并新增 hook+beat+lastUser+recoverAt ③新增 INTIMATE_REFUSE_RE 与 noteIntimateRefusal 写 intimate-fail.log ④intimateLexicon 读 state/intimate-lexicon.json 切尺度 ⑤scenePrefix 从空串改为 intimatePrime()：v6 把亲密轮 prefill 关死，模型永远从零生成而非续写，这是占 25% 权重的锁 ⑥_userText 加 _recover 分支走 INTIMATE_RULE_MIN ⑦保存点改为拒写检测→同轮重发一次（极简规则+tail，不复用已 abort 的 controller.signal）→仍拒才记 log。不动 tools:[] / INTIMATE_SYSTEM / 380 字×5 切分 / prompt-mode.json / 普通聊天模型
- 回退：cp src/llm-direct-runner.js.bak-intimate8-* src/llm-direct-runner.js；只关亲密轮 echo '{"force":"normal"}' > state/prompt-mode.json；清状态 echo '{}' > state/intimate-tail.json
- 会话：`iZbp1aqbbyv0z02g59d6oaZ:3136685` · 层：prompt

## 2026-11-23 14:20 · 格式规则 v3 + 情话时机（AFFECTION_TIMING）
- 文件：`src/llm-direct-runner.js:PLAIN_FORMAT_V3`
- 文件：`persona.tone.md:§28`
- 原因：用户要轻微括号动作；亲密时允许叫主人但不要开场就说
- 回退：runner 回退 .bak-sceneauto 或把规则换回 FLAT_V2；tone 删 §28
- 会话：`iZbp1aqbbyv0z02g59d6oaZ:3104730` · 层：bridge

## 2026-11-23 13:46 · 关系值改用 DynamicWeightManager（翻译 EmotionAI-Pro）
- 文件：`src/lib/relation.js`
- 文件：`src/bridge.js:RELATION_BUMP`
- 原因：用户要求不自编概念直接复用开源实现；v1 单维 intimacy 缺阶段权重与滞后
- 回退：cp src/bridge.js.bak-relation src/bridge.js；删 state/relation.json 回默认
- 会话：`iZbp1aqbbyv0z02g59d6oaZ:3096769` · 层：bridge

## 2026-11-23 08:06 · 凌晨私聊体检 + qzone 崩溃修复上线
- 文件：`src/ext/qzone-watch.js:42`
- 文件：`src/bridge.js:14844`
- 文件：`src/memory-card.js:1533`
- 原因：00:00-01:00 私聊 90 条、0 重复、67 轮直连；发现 qzone 每小时 ReferenceError 与屏幕/空屏自我认知问题
- 回退：qzone: .bak-scope-20261123-080114；bridge: .bak-cleanquery-*；memory-card: .bak-groupnoise-*
- 会话：`iZbp1aqbbyv0z02g59d6oaZ:3068990` · 层：bridge

## 2026-11-23 08:04 · qzone 自动看说说每小时崩一次（ReferenceError）已修
- 文件：`src/ext/qzone-watch.js:42`
- 原因：qzoneCookieWarned 定义在 qzoneWatchCfg() 内部，qzoneWatchTick() 取不到，每次 tick 抛 ReferenceError，一夜 286 次，看说说实际已死
- 回退：cp src/ext/qzone-watch.js.bak-scope-20261123-080114 src/ext/qzone-watch.js 并重启桥
- 会话：`iZbp1aqbbyv0z02g59d6oaZ:3066799` · 层：bridge

## 2026-11-23 08:03 · 台账机制上线
- 文件：`LEDGER.md`（新建）、`scripts/ledger.mjs`（新建，往台账顶部追加并写 `state/change-ledger.jsonl`）
- 原因：本机 / 服务器 / 子会话三个大脑互相看不见对方改了什么，只能靠用户传话
- 回退：删掉 `LEDGER.md` 与 `scripts/ledger.mjs`，其余文件不受影响
- 会话：`bootstrap-20261123` · 层：docs

## 2026-11-23 08:01 · qzone 自动看说说每小时崩一次（ReferenceError）
- 文件：`src/ext/qzone-watch.js:42`（`let qzoneCookieWarned` 从 `qzoneWatchCfg()` 内部提到工厂作用域）
- 原因：变量定义在 cfg 函数里，`qzoneWatchTick()` 取不到 → 每次 tick 抛 `ReferenceError: qzoneCookieWarned is not defined`，一夜 286 次，看说说功能实际已死
- 回退：`cp src/ext/qzone-watch.js.bak-scope-20261123-080114 src/ext/qzone-watch.js` 并重启桥

## 2026-11-23 07:50 · 群聊闲聊不再进记忆卡 + 检索词清洗
- 文件：`src/memory-card.js`（`ingestInboxLines` 加 `if (!isOwner && !isPrivate) continue;`）
- 文件：`src/bridge.js`（新增 `cleanRecallQueryV2()`，TOPIC/VECTOR 两处 query 都过它）
- 文件：`scripts/clean-group-noise.mjs`（新建；存量标记 560 条群聊噪声，只标记不删）
- 原因：11-21 一天灌进 1,733 条群聊闲聊（importance 8~16），有效记录被稀释到只剩 448 条主人相关；检索词常拿到她的旁白
- 回退：还原 `memory-card.js.bak-groupnoise-*`、`bridge.js.bak-cleanquery-*`；记忆卡还原 `memory-card.json.bak-groupnoise-*`

## 2026-11-23 07:41 · 人格卡补「我在哪」+ 身体边界四条
- 文件：`~/.dsh/surfcore/characters/char-mvugwthv/persona.md`（新增「## 我在哪」）
- 文件：`~/.dsh/surfcore/characters/char-mvugwthv/persona.tone.md`（§五前插四条）
- 原因：她把自己写成「站在屏幕这边」「我这边只能是空屏」，摸肚子时用「这个我不说」挡回去
- 回退：`persona.md.bak-20261123074100`、`persona.tone.md.bak-20261123074100`

## 2026-11-23 07:32 · 交接文档升级为共同准则 + 补 git 地址
- 文件：`/home/dsh/AGENTS.md`（3,942 B）、`dsh-cloud/AGENTS.md`
- 原因：新会话不知道改在哪、不知道仓库在哪；规则从「交接」改成「所有会话共用」
- 回退：删掉第五、六节即可，其余为原有内容
