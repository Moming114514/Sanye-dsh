# 三叶项目 · 唯一事实源（SANYE.md）

## 0. 唯一入口（清单不分散）

**改任何东西之前先看这一节；要写新清单，先想能不能塞进下面已有的文件里。** 不许再散出第 8 个 .md。

| 文件 | 是什么 | 什么时候看 |
|---|---|---|
| `/home/dsh/SANYE.md`（本节） | **唯一事实源**：架构、路径、配置、待办、坑 | 每次接手先读 |
| `/home/dsh/AGENTS.md` | 给任何会话的硬规则（动手前/后三件、五条禁止） | 动手前 |
| `/home/dsh/apps/surfcore/LEDGER.md` + `state/change-ledger.jsonl` | 变更台账（人读 + 机读，`scripts/ledger.mjs` 写） | 改完必写；查"谁改的/怎么回退" |
| `/home/dsh/apps/surfcore/docs/FEATURES.md` | **面板与命令的功能清单**（含被删页记录） | 优化导航前必对照 |
| `/home/dsh/apps/surfcore/docs/INDEX.md` | 自动生成：扩展 46 / 路由 152 / 命令 50 / 脚本 232 | 查"有没有现成实现" |
| `/home/dsh/apps/surfcore/docs/UPGRADE.md` `OPERATIONS.md` `CHANNEL-COMPAT.md` | 升级/运维/换通道 | 升级或换通道时 |
| `D:\AI\sanye-memo\LoRA清单.md` `MOSS-LoRA清单.md` | 本机 LoRA（248 个，含触发词） | 出图/训练时 |
| `D:\AI\sanye-memo\底线矩阵-报告-20261123.md` `亲密度交接-20261123.md` | 亲密轮测试结论与交接 | 调亲密轮时 |

规则：新增文件后**必须回到本表登记一行**，否则下次没人找得到。


> 任何人/任何 AI 接手这个项目，**只需读这一个文件**。
> 每次会话结束前，更新 §0「当前状态」和 §10「待办」。其余小节只在事实变化时改。
> 最后更新：2026-11-21 20:45

---

## §0 当前状态（每次会话必看，必更新）

| 项 | 值 |
|---|---|
| 时间 | 2026-11-21 20:45 |
| 她在哪 | 阿里云 `101.37.87.107`，桥接 `surfcore-bridge` active |
| 私聊链路 | **直连**（`config.llm.mode=direct`，scope `private:3160624852` + `private:*`） |
| 群聊链路 | DSH（未切直连；用户明确「先别开群聊试点」） |
| 记忆卡 | 623 条，pinned 4；向量索引 627 条 / 2048 维 |
| 记忆改造 | **基线已建**：`scripts/mem-bench.mjs` 20 题，topic 14/20、context 13/20；下一步搬 mem0 抽取（`mem-decide.js`） |
| 花费（今日） | 约 ¥1.5~2.5（含改代码重启的缓存重建） |
| LoRA 训练 | **V3 完成**（20:27:58）：末版 `D:\AI\PaintDeckData\trainer\work\out\sanye-v3\sanye-v3.safetensors`（1000 步；trainer 不写 `_000001000` 名）；0.7/1.0/1.3/1.15 已出图，**用户拍板选 1.3**（整体更稳；耳朵靠 prompt 修，见 §6） |
| 出图 | 本地 PaintDeck(8190) + ComfyUI(8188) + gate(8189) + SSH 反向隧道(18188)；云端档 fast/hd/best 均可用；`sanye-v3.safetensors` 已放 ComfyUI `models/loras/`（仅手动测试，未接 `qq_draw`） |
| 形象 | **唯一标准在 §6.1**（耳朵/尾巴/配色/参数/验收）；用户当前意见：LoRA 1.3 整体 OK，**耳朵还差点**，正在专攻 |
| 停用中 | dsh-purge（破甲插件）已移出 profile；群聊试点未开 |

---

## §1 这是什么

「三叶」是一个 QQ 上的聊天机器人（人设：鲸鱼娘，2006 年生，称呼主人为「你/哥哥」）。它不是一个插件，而是三块拼起来：

```
QQ 客户端 ── NapCat(OneBot v11) ──┬── surfcore 桥接（常驻，管消息/记忆/闸门/工具）
                                  └── DSH（DeepSeek Harness，管模型会话与插件）
                                          │
                ┌─────────────────────────┴──────────────────────┐
          直连模式（llm-direct）：桥接直接调 DeepSeek API       DSH 模式：桥接把 prompt 交给 DSH
          无框架 system prompt、无工具表污染，便宜且"不像 AI"    工具多、有插件生态，但重且贵
```

**为什么有直连**：DSH 的宿主 system prompt 会让她说「作为 AI…」的腔调；直连去掉这层，人格卡就是全部。直连的代价是工具面要手写白名单。

**省钱的读法**：接手时**只读本文件**，不要全盘 grep、不要 dump 日志、不要浏览 `node_modules`。需要细节时按 §11 的命令定点查。首轮贵、之后便宜，见 §1.1。

---

## §1.1 成本说明（新会话开会话花多少钱）

| 场景 | 大致花费 |
|---|---|
| 新会话第 1 轮（系统提示 + 工具表 + 读本文件 16KB ≈ 9k token，全部未命中缓存） | **¥0.03~0.06** |
| 第 2~3 轮（前缀已缓存，只算新增） | ¥0.01~0.02/轮 |
| 之后每轮（正常问答） | ¥0.005~0.015/轮 |
| 它自己去探索（grep 全盘、dump 大日志、读几百个文件） | 每万 token ¥0.01 起，容易失控 |

**所以**：开场白里写明「只读 SANYE.md，别全盘搜索」，能把它首轮控制在 6 分钱以内；放任探索可能一轮就 3~5 毛。这也是为什么要把坑、路径、命令都写进文件——**写文档的钱，比它乱撞的钱便宜 10 倍**。

（对照：她跟你聊一轮约 ¥0.014；你这边一个会话通常 5~20 轮，合计 ¥0.1~0.2。）

---

## §2 机器、路径、入口

### 服务器（她住的地方）
| 项 | 值 |
|---|---|
| 主机 | `root@101.37.87.107`，密钥 `C:\Users\31606\.ssh\dsh_cloud` |
| 系统 | Ubuntu 26.04，2C4G，Node v22.23.4（`/opt/node-v22.23.4`） |
| 桥接代码 | `/home/dsh/apps/surfcore`（`private:true`，不能当 npm 包装） |
| 桥接状态目录 | `/home/dsh/apps/surfcore/state/`（`recent-chat.json`/`qq-sent.jsonl`/`llm-direct.jsonl`/`draw-cache.json` 等） |
| 记忆目录 | `/home/dsh/.dsh/surfcore/characters/char-mvugwthv/memory/`（`memory-card.json`、`memory-inbox.jsonl`） |
| 人格卡 | `/home/dsh/.dsh/surfcore/characters/char-mvugwthv/persona.md` + `persona.tone.md`（**mtime 热加载，改完不用重启**） |
| 面板 | `/opt/her-console`，端口 7800，token 在 `/opt/her-console/token.txt`（`?t=<token>`） |
| 桥接控制台 | 端口 3100，token 在 `config.json` 顶层 `consoleToken` |
| NapCat | Docker，`127.0.0.1:6099`(WebUI) / 3000(HTTP) / 3001(WS)，Bearer 在 `/home/dsh/napcat/config/` |
| 日志 | `/var/log/surfcore-bridge.log`、`/var/log/surfcore-digest.log`、`/var/log/surfcore-vec.log` |

### 本机（出图 + 开发）
| 项 | 值 |
|---|---|
| ComfyUI | `D:\AI\ComfyUI`，`127.0.0.1:8188`，启动参数必须带 `--disable-async-offload`（否则 8GB 卡 110 秒/张，带上后 8 秒） |
| 底模 | `D:\AI\ComfyUI\models\checkpoints\animagine-xl-3.1.safetensors` |
| LoRA | `D:\AI\ComfyUI\models\loras\sanye-v3-*.safetensors`；画风库在 `models\loras\sanye-style\`（20 个，见 README） |
| PaintDeck（繪匣） | `C:\Users\31606\AppData\Local\繪匣 PaintDeck`，`anima-server` 监听 8190；数据 `D:\AI\PaintDeckData` |
| 画图网关 | `dsh-cloud\comfy-gate.mjs` → 8189（显卡让路 + 自动拉起 + 代理 PaintDeck）；开机自启 `三叶画图自启.vbs` |
| 隧道 | `ssh -N -R 18188:127.0.0.1:8189 root@101.37.87.107`（**必须等号形式** `-oServerAliveInterval=15`） |
| 训练器 | `D:\AI\PaintDeckData\trainer\ai-toolkit\.venv\Scripts\python.exe`（torch 2.13.0+cu130） |
| 数据集 | `D:\AI\PaintDeckData\trainer\work\data`（56 张 832×1216 + 同名 txt） |
| 输出 | `D:\AI\PaintDeckData\trainer\work\out\sanye-v3\`（每 200 步一个 safetensors） |
| 出图脚本 | `dsh-cloud\sanye-draw.mjs`（15 场景）、`lora-test.mjs`（LoRA 对照）、桌面 `三叶画图.cmd` |

### 本机 DSH
- 安装目录 `D:\AIxiangguan\DSH`；profile `C:\Users\31606\.dsh\profiles\desktop`。
- 启动崩溃历史：`dsh-auth-*` cookie 累积超过 Node 16KB 头限制 → 用 `D:\AI\修复-启动DSH.ps1`（先退出 DSH，再清 cookie 表，再启动）。

---

## §3 消息流转（她收到一条私聊会发生什么）

1. NapCat 推送到桥接（3001/3000）；
2. `handleIncoming` 记 `recentMessages`、`recordRecentChat`（含旁白转换 `【】→〈旁白：〉`、`[]→〈他：〉`）；
3. 七道闸门：owner-only → mute → learnmode → economy → group-rate → attention → safe-talk；
4. `buildWakePromptV2` 组 prompt（人格分层 + 记忆卡 + 主题记忆 + 向量 + 往事 + 节奏 + 时间 + 群里最近）；
5. 若 `llm.mode=direct`：`runDirectWakeV2` → `runDirectTurn`（工具循环，最多 5~7 步）；
6. 发送走 `sendMessagesV2`（90 秒防复读 + 表情限速 + 正文清洗）；
7. 回合结束：`recordRecentChat`、`appendEpisode`（落 episodes）、`queueMemoryMaintenanceV2`（增量写卡）。

---

## §4 关键配置（`/home/dsh/apps/surfcore/config.json`）

```jsonc
{
  "consoleToken": "…",                    // 桥接 3100 与部分内部调用
  "llm": {
    "mode": "direct",                     // direct | dsh
    "model": "deepseek-chat",
    "directScopes": ["private:3160624852", "private:*"],
    "temperature": 1.15, "presencePenalty": 0.4, "frequencyPenalty": 0.2, "maxTokens": 1500
  },
  "socialV2": {
    "tokenGuard": { "maxDailyCostCNY": 8, "downgradeAtRatio": 0.5, "downgradeGroupNotice": false,
                    "ownerPrivateExempt": true, "ownerMaxOutboundPerTurn": 30 },
    "send": { "maxSendPerMinute": 8, "maxSendPerHour": 60 },
    "styleLearn": { "enabled": true, "targetQQ": "2775128622", "group": "680787260" }
  },
  "memoryCard": { "maxRecords": 1500, "injectMaxChars": { "qq": 2600 } },
  "chat": { "privateContextMessages": 40, "privateSceneContextMessages": 8 }
}
```

**改配置的铁律**：`wakeConfig` 是「平铺 + 嵌套 triggers」双写，两处都要改；`groupPolicyFile.enabled=true` 时群档位以 `group-policy.json` 为准；面板改完会回读比对。

---

## §5 记忆系统（现状 + 目标）

### 现在有哪些层
1. **会话窗口**：`recent-chat.json`，40 条（含她自己说的话）；场景模式自动降到 8 条；
2. **记忆卡** `memory-card.json`：622 条，字段 `createdAt/key/text/title/importance/clarity/pinned/supersededBy`；7 天清晰、60 天遗忘，命中 +2；
3. **检索**：中文 bigram 相关（`topicMemoryBlock`，骨架 3 + 相关 5，≤800 字）+ 向量（智谱 `embedding-3`，2048 维，top5，阈值 0.42）+ 往事原文（`episodes`，触发词「以前/上次/还记得」）；
4. **摘要**：18:00 日摘要（`scripts/daily-digest.mjs`，写卡 + 写 `entities.json`）；23:50 谈心归档；
5. **实体档案** `entities.json`：36~40 条，`{id, at, who, topic, summary, status, source(self|memory|talk|digest|backfill)}`。

### 目标（5 层，已和用户对齐，未实施）
```
L0 原文层  episodes/YYYY-MM-DD.jsonl   只追加、永不删
L1 事实层  memory-card.json            加 valid_at/invalid_at（旧事实只失效不删）
L2 人物层  people.json + relation.json 谁是谁、关系、亲密度
L3 检索层  bigram + 向量 + 时间衰减    融合打分 = 0.4 关键词 + 0.4 向量 + 0.2 时间
L4 摘要层  日/周摘要                   输出强制回写 L1
```
**不做的**：图数据库、mem0/Zep 中间件接管、多轮反思 agent、第二个嵌入模型。

### 要搬的算法（用户已批）
| 来源 | 搬什么 | 落地 |
|---|---|---|
| mem0 | 抽取提示词 + `ADD/UPDATE/DELETE/NOOP` 四选一 | `src/lib/mem-decide.js` |
| Graphiti/Zep | 双时间轴 + 旧事实失效 | `memory-card.js` 记录结构 + `src/lib/mem-time.js` |
| mem0 | 混合检索打分 | `src/lib/mem-rank.js` |
| Generative Agents | 反思摘要回写事实层 | `scripts/daily-digest.mjs`（已有雏形） |

**必须配套**：先建基线 `scripts/mem-bench.mjs`（20 个固定问题 + 标准答案，只读不花钱），每搬一块跑一次，分数不涨就回滚。

---

## §5.1 记忆优化：讨论结论（2026-11-21 已定，未实施）

### 结论一：要搬算法，不是抄概念
之前只借鉴了「分层/检索/衰减」这些概念，自己写的实现，结果出的问题都是边界情况没处理。查出来的对应关系：

| 出的问题 | 根因 | 成熟方案怎么处理 |
|---|---|---|
| 他的提问被当事实写卡（`和主人：你还记得星期三吗`） | 我的 `ingestInboxLines` 只按"谁说的"判断，没判断是不是陈述句 | 抽取阶段做「事实/提问/闲聊」三分类，只有事实入库 |
| 冲突消解一次误杀 72 条 | 用 bigram 关键词硬判 | Graphiti：实体+关系双匹配才失效，且保留旧边 |
| 「说好了但还按旧的说」 | 事实没有有效期 | `valid_at / invalid_at` 双时间轴 |
| 问「上次」召回半年前句子 | 检索没时间维度 | 检索按时间衰减加权 |
| 摘要写进 jsonl 但不进卡 | 链路是我自己拼的 | 摘要层是独立一层，输出强制回写事实层 |

### 结论二：不引中间件，只搬算法（原因）
- mem0/Zep 都假设「单 agent + 可控 prompt + 自建 embedding 服务」；我们是双链路（直连 + DSH）+ 中文 + 桥接。
- 引中间件 = 让它接管记忆写入与检索 = 记忆层重构，1~2 天，且期间她表现会更差。
- 所以：搬算法（Apache-2.0，改完注明来源），不搬服务。约 400 行，零新依赖。

### 结论三：执行顺序（每步都要跑基线）
1. `scripts/mem-bench.mjs`：20 个固定问题 + 标准答案（只读、不花钱）→ 记录当前得分 **作为基线**。
2. mem0 抽取 + 四选一决策 → `src/lib/mem-decide.js`，替换 `ingestInboxLines` 的启发式。
3. Graphiti 双时间轴 → `memory-card.js` 记录加 `valid_at/invalid_at` + `src/lib/mem-time.js`。
4. 检索融合 → `src/lib/mem-rank.js`：`0.4 关键词 + 0.4 向量 + 0.2 时间`，替换 `topicMemoryBlock` 拼接。
5. 摘要回写事实层 → 改 `scripts/daily-digest.mjs`（已有雏形）。
6. 每日记忆卡快照（防丢）→ `state/mem-snapshots/YYYY-MM-DD.json`。

**验收**：基线分数上涨；专门验证 3 条 —— ①问"我感冒好了吗"答"好了"；②问"上次吃麦当劳"能答出 11-17；③问"我明天的课"答"只有晚上一节"。

### 结论四：风险与成本（已告知用户）
- 抽取用模型（`glm-4.7-flash` 免费档）→ 会引入错误事实，保留 pin 与人工纠正入口；
- 写卡量 622 → 可能 900+，必须配衰减去重，否则检索变吵；
- 成本：每天 +¥0.1~0.3；改提示词会击穿缓存（每轮 +¥0.05，仅重启后首轮）。

### 明确不做
图数据库（Zep 的 Neo4j 太重，600~900 条 JSON 足够）、第三方记忆中间件接管、多轮反思 agent（贵且自我强化偏见）、第二个嵌入模型。

### 基线（2026-11-21 20:15，`node scripts/mem-bench.mjs`）
- **topic 14/20，context（卡 + 按句召回）13/20**；审计：623 卡、pinned 4、superseded 2、提问式记录 45 条（其中 2 条已进 QQ 卡）。
- 失败集中在五处：
  1. `minHits=2` 对短查询太严：`薯条的事你还记得吗` 只命中 `薯条` 一个 bigram，整条被丢；`我找七姐修什么` 零候选。
  2. 向量索引 627 条已建，但**代码里没人调用**（`queryTop` 在 `src` 里只有定义，没有调用点）；"昨天干了什么/下午说过什么"这类语义召回拿不到。
  3. 提问卡（`你还记得星期三…`）仍被召回，且带着她"没翻到"的回话一起进上下文。
  4. topic 行不带日期，"上次/明天"类问题没法判时效。
  5. 高重要度旧卡挤掉刚发生的事：`明天晚上上晚课` 同分排第 6，被 `maxItems=5` 截掉。
- 结果快照：`state/mem-bench-last.json`；重跑命令 `cd /home/dsh/apps/surfcore && node scripts/mem-bench.mjs`。

### 当前状态
**基线已建，代码未改**（2026-11-21 20:15）。用户已于 18:3x 批准"搬算法"，顺序按结论三执行；下一步 `src/lib/mem-decide.js`（抽取 + ADD/UPDATE/DELETE/NOOP）。

---

## §6 出图链路

三档，`qq_draw` 的 `quality` 决定：
| 档 | 引擎 | 耗时 | 钱 |
|---|---|---|---|
| `local` / `local-quality` | 本机 PaintDeck → ComfyUI（走 gate + 隧道） | 12~25s / 40~60s | 0 |
| `fast` | 智谱 CogView-3-Flash（云端） | 8~15s | 0 |
| `best` | 豆包 Seedream 5.5 | 20~40s | ¥0.23/张 |

- 中文描述会先转 Danbooru tag 再拼**固定锚点**（蓝发渐变/呆毛/鳍耳/贝雷帽/牛仔装/鲸鱼尾），转过的说法缓存在 `state/draw-cache.json`（上限 200，相似度 ≥0.62 直接复用）。
- 图片生成后必须「同轮发出」，发不出去就直说「现在画不了」，不许空头承诺。
- 锚点、场景、参数：`C:\Users\31606\Desktop\三叶-画图提示词.md`；PaintDeck 里有 14 个「三叶·X」预设 + 角色卡（id=1，locked）。
- **LoRA 导入 PaintDeck**：PaintDeck 与 ComfyUI 共用 `D:\AI\ComfyUI\models\loras`（Roaming `local.anima.studio\config.json` 的 `comfy_dir`）；文件丢进去 → 左侧「LoRA」页右上「重新整理」即可，子目录按相对路径显示。`sanye-v3.safetensors` 已被扫到（当前 29 个普通 LoRA + 1 个 turbo 槽），但还没填标题/触发词/默认强度；建议标题「三叶 V3」、触发词 `sanye`、强度 1.3、分类 character。`anima-turbo-lora-v0.2` 在 turbo 槽，`sdxl_lightning_8step_lora` 在普通列表。
- **耳朵 prompt（⚠️ 下面这条是 11-20 的中间实验，已作废，见 §6.1）**：裸 `fin ears` 容易出成精灵耳；`large blue fin ears, sharp fin edges, glossy` 出小而有边缘的鳍，`translucent fin ears, detailed fin ears` 出层叠半透明鳍（1.3 实测最好）。

---

## §6.1 形象标准（用户口径，唯一标准；与此冲突的旧笔记一律作废）

定稿图（视觉基准）：`D:\AI\refs\sanye\` 8 张（`01-front` / `02-back` / `03-classroom` / `04-pout` / `05-laugh` / `06-three-quarter` / `07-laugh` / `00-reference-D3solid`）+ `README.md`。
训练素材：`D:\AI\refs\sanye-lora`（36）、`sanye-lora2`（24）、`sanye-train`（56 张 832×1216 + 同名 txt，**caption 已去掉身份词**）。

### 耳朵（最容易被模型画错，必须按这个组合写）
- 用户口径：像「**耷拉下来的兽耳**」形状的**鳍**，**实色不透明**、浅蓝、与发色同系；内侧有**白色蕾丝边 + 波浪纹**；**不要半透明、不要横向支棱、不要精灵尖耳、不要两对**。
- 稳定出「单对耳朵」的组合：`floppy cat ears` + `opaque light blue fin ears` + `white frilled inner edge` + `wavy pattern inside ears`。
- 负面词必须含：`extra ears, multiple ears, duplicate ears, translucent ears, pointy elf ears, furry ears`。
- 已验证的失败方向（别再试）：只留 `fin ears` → 精灵耳；`large fin ears, sharp edges, glossy` → 横指小鳍；只留 `cat ears` → 毛茸茸猫耳、丢鳍感；`drooping fin ears` → 与 `fin ears` 几乎无差别（形容词被当噪声）。

### 尾巴
- **一条**，从腰后偏下伸出，浅蓝渐变与发色同系，**实色不透明**，末端一个分叉尾鳍；不要额外鳍片/飘带，不要星空点（用户否过），不要半透明。

### 其余固定项
蓝渐变长卷发及腰 + 呆毛 + 齐刘海；蓝瞳；白色贝雷帽；藏青牛仔外套 + 白衬衫 + 牛仔短裤 + 白长袜 + 黑乐福鞋；细金链圆吊坠；少女体型。

### 出图参数（定妆/正式图）
1024×1536、24 步、`dpmpp_2m`/`karras`、CFG 1、seed 98765、LoRA `sanye-v3.safetensors` 强度 **1.3**。

### 验收
单对耳朵 + 实色尾 + 帽/发/配色正确 = 合格；出现**两对耳朵、半透明、尾巴多条** → 直接作废重出，不要拿去当定妆。

### 待解决（2026-11-21 晚）
用户认为 **LoRA 1.3 整体可以，但耳朵仍「差点意思」**：形状对了，但不够像参考图那种「耷拉兽耳 + 蕾丝内边 + 内波浪」的层次。下一步是**在 1.3 + 锚点基础上专攻耳朵**：可试 ①局部重绘只重画耳朵区；②提高耳朵相关 tag 权重 `(opaque light blue fin ears:1.3)` 并把体型/服装词降权；③若仍不行，补 20~30 张「耳朵特写」素材再训一个耳朵专用 LoRA。

---

## §7 运维命令（复制即用）

```bash
# 状态
systemctl is-active surfcore-bridge her-console asr-shim
tail -n 50 /var/log/surfcore-bridge.log

# 重启桥接（必须按用户 dsh 起）
pkill -f '[b]ridge.js'; sleep 2; rm -f /home/dsh/apps/surfcore/state/bridge.lock
systemctl reset-failed surfcore-bridge; systemctl restart surfcore-bridge

# 验证
cd /home/dsh/apps/surfcore && npm run verify     # 必须 VERIFY_PASS
node scripts/mem-snapshot.mjs "你明天几点上课"    # 记忆自检
```

**改代码后必做**：`node --check <file>` → `npm run verify` → 重启 → 看日志有没有 `ReferenceError`。

---

## §8 硬规则（照做，别商量）

1. **COST GATE**：读图/全量扫描/重写 >500 行/>15 步 → 先报价等确认。
2. **TODO-FIRST**：跨一步以上，先给 3~6 条编号 TODO + 代价，收尾打勾。
3. **事实核查**：说"已完成/已修复"前必须跑命令验证，贴出证据。
4. **改文件前备份**：`cp x x.bak.$(date +%s)` 或 `/tmp` 留一份。
5. **关键不可删**：身份称呼/边界/记忆规则/群聊约束/纠错规则。
6. **不要主动 reset 她的会话**（会导致失忆，用户明令禁止）。
7. **重启桥接前先跟用户说**（有 10~20 秒空档会漏消息）。

---

## §9 坑清单（血泪，按需查）

1. **直连无状态**：每轮只带 40 条窗口；超了就忘，所以要记忆层。
2. **caption 必须去掉身份词**：否则 LoRA 学不到 `sanye` 这个 token（V1 失败根因）。
3. **UI 训练崩溃** `FakeTextEncoder has no attribute config` → `cache_text_embeddings: false`。
4. **NapCat 不能翻页**：`get_friend_msg_history` 只给最新 100 条，`message_seq` 被忽略。
5. **QQ 导出的 .bak 是加密 SQLite**，改表头也读不了；要 txt 导出。
6. **ComfyUI 必须 `--disable-async-offload`**；`--highvram` 会 OOM。
7. **PaintDeck 单实例锁**：anima-server 占着 8190 时双击图标会静默退出。
8. **PowerShell 5.1 读 UTF-8 无 BOM 会乱码**，写回要 `UTF8Encoding($true)`。
9. **`runuser -l dsh` 会重置 cwd**：脚本要 `cd /home/dsh/apps/surfcore && node …`。
10. **旧版镜像坑**：改 bridge 前先 `scp` 线上文件下来改，别拿本地旧镜像覆盖。
11. **群消息别用 `pkill -f 'node src/bridge.js'`**（匹配不到绝对路径），用 `[b]ridge.js` 加 pid。
12. **表情包占位符** `[表情包]` 无画面 → 已用 `STICKER_DESC` + 视觉兜底补描述；视觉提示词禁止猜作品名。
13. **`【】` 是导演提示**，`[]` 是他的动作（自动切场景模式），`〈他：…〉` 是内部标记。
14. **她说过的话在 `qq-sent.jsonl`**（`at` 是 epoch 毫秒），对话原文在 `memory-inbox.jsonl`。
15. **改提示词会击穿缓存**：每次重启后第一轮全量 miss ≈ ¥0.05。

---

## §10 待办（带验证方法）

| # | 事 | 怎么算做完 | 具体命令 |
|---|---|---|---|
| 1 | V3 训练跑完并挑版本（✅ 2026-11-21：末版 1000 步，用户选 1.3） | `sanye-v3.safetensors` 存在；`lora-test.mjs` 出 0.7/1.0/1.3 三张，其中一张「一眼是她」 | 见 §11.1 / §11.2 |
| 2 | LoRA 接进出图链路 | `qq_draw` local 档带 LoRA，发一张对比图到 QQ |
| 3 | 记忆 5 层改造 | `scripts/mem-bench.mjs` 基线 20 题，改后分数上涨 |
| 4 | 每日记忆卡快照 | `state/mem-snapshots/` 每天一份，能按日期回滚 |
| 5 | 群聊试点 | 挑 1 个群切直连 + 门卫收紧，观察 1 天无刷屏 |
| 6 | 夜鲸（NSFW 角色） | 40~60 张素材 + 独立 LoRA（用户暂缓） |
| 7 | 关系度 `relation.json` | 面板有曲线，私聊注入一行（用户暂缓） |

---

## §11 常用查询（复制即用）

### 11.1 训练进度
```powershell
Get-ChildItem "D:\AI\PaintDeckData\trainer\work\out\sanye-v3" -Filter "*.safetensors" | Select-Object Name,LastWriteTime
Get-Content "D:\AI\train-v3.log" -Tail 5
& nvidia-smi --query-gpu=memory.used,utilization.gpu --format=csv,noheader
(Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -like "*config-v3*" }).ProcessId
```
判读：有 `sanye-v3_000000XXX.safetensors` = 该步已存；训练正常结束会额外写末版 **`sanye-v3.safetensors`**（1000 步不叫 `_000001000`，别等错文件名）。`nvidia-smi` 显存 7~8GB + 利用率 90%+ = 在训；进程 id 为空 = 已结束（或崩了，看 `D:\AI\train-v3.err.log`）。

### 11.2 LoRA 对照出图（需要 ComfyUI 在跑）
```powershell
$node = "C:\Users\31606\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
# 先确认 ComfyUI：curl http://127.0.0.1:8188/system_stats
# 没起就启动（必须带 --disable-async-offload）：
Start-Process "D:\AI\ComfyUI\venv\Scripts\python.exe" -ArgumentList "-s","D:\AI\ComfyUI\main.py","--listen","127.0.0.1","--port","8188","--disable-async-offload" -WindowStyle Hidden
# 权重对照（0 / 0.7 / 1.3），可换 prompt 和 seed，输出在 D:\AI\ComfyUI\output\
& $node "C:\Users\31606\Documents\deepseek-harness\default-workspace\dsh-cloud\lora-test-v2.mjs" "sanye-v3.safetensors" "1.3" "v3-w13" "sanye, 1girl, solo, full body, side view, looking at viewer, smile, classroom, sunlight, large blue whale tail, large blue fin ears, sharp fin edges, glossy" 98765
```

### 11.3 记忆体检
```bash
cd /home/dsh/apps/surfcore
node scripts/mem-snapshot.mjs "你明天几点上课"
curl -s -H "x-her-token: $(cat /opt/her-console/token.txt)" http://127.0.0.1:7800/api/panel/memmech
```

### 11.4 花费
```bash
curl -s -H "x-her-token: $(cat /opt/her-console/token.txt)" "http://127.0.0.1:7800/api/cost"
```

### 11.5 桥接健康 + 最近对话
```bash
systemctl is-active surfcore-bridge
tail -n 30 /var/log/surfcore-bridge.log
tail -n 3 /home/dsh/apps/surfcore/state/llm-direct.jsonl
tail -n 10 /home/dsh/apps/surfcore/state/qq-sent.jsonl
```

### 11.6 画图链路健康
```powershell
curl.exe -s http://127.0.0.1:8189/health    # 本机 gate：comfy / paint / gpu.busy
ssh -i $env:USERPROFILE\.ssh\dsh_cloud root@101.37.87.107 "curl -s http://127.0.0.1:18188/health"
```

---

## §12 更新约定（给下一个 AI）
- 只写**事实、路径、决策理由**；不写“我当时在想”的过程。
- 每条待办必须带「怎么验证做完」。
- 改完代码/配置，回来改 §0 与相关小节；日期写清楚。
- 拿不准的先问用户，别自作主张改人格卡、记忆卡、闸门阈值。
- 用户是唯一决策人，安全操作（读/查/写文档）随便做，破坏性操作（重启、删数据、花钱 >¥1）必须说一声。
- **语言**：用中文汇报；思考过程、代码、命令、术语保持原样（英文不硬翻）。中文推理更费 token 且编程术语易失真，不必强求。

- [ ] **DSH-GO（手机用电脑的 DSH）**：待做。方案已定：Tailscale 优先（手机装 Tailscale + 电脑装，同虚拟内网访问）；公网隧道仅限只读面板，DSH 本体不暴露。dshgo 项目：`just-a-FA-for-name/DSHgo`（Android App + PC 插件，内置 Tailscale）、`xiazhi88/dshgo`、`Asuta/DSHgo`（Windows 启动器）。
