
## 2026-11-19（直连 + 记忆）
- 语气卡扩到 15.8KB：默认热总则、括号动作、旁白【】双向、描述长度、照顾≠喊停、害羞不挡箭牌、床上话白名单、暗示识别
- persona.md 增「我长什么样」（她之前不知道自己长什么样，会说自己"只有代码"）
- 修复 `DeepSeek HTTP 400 unexpected end of hex escape`：请求前清洗孤立代理项（emoji 截断）
- 话题闸门放宽（睡觉 5 次/课表 3 次）；表情限速 30 分钟 5 张
- `scripts/daily-digest.mjs` + `surfcore-digest.timer`（18:00 当日摘要写卡）
- 向量记忆：`src/lib/memory-vectors.js`（embedding-3 / 2048 维 / 605 条）+ `surfcore-vec.timer`（04:40 增量）+ 直连 VECTOR_RECALL 注入
- `scripts/balance-snapshot.mjs` + `surfcore-balance.timer`（23:55 余额快照，用余额差校准面板）
- 谈心归档补兜底：最后 8 条无情绪词也取消息最多的一段（原来看不到情绪词就整天不产出）
- todo-watch 去噪：旁白/括号/引用/省略号不再进待办
- 面板：概览直连轮上限 400→3000（一天可能 500+ 轮，原来会截断）

## 2026-11-20 夜：本地画图接入 + 提示词缓存 + episodes 原始记忆层

- `qq_draw` 修通（三个 bug）：工具被 profile 摘出未回挂；`mcp-stdio` 默认 30s 超时不够本地出图（加 `SLOW_TOOL_TIMEOUTS`）；主人 key 回退取 `cfg.ownerQQ`。systemd 加 `Environment=SURFCORE_DRAW_ENABLED=1`。
- `POST /api/images/draw-local`：中文描述自动转 Danbooru tag（失败则退回锚点+原文），强制拼三叶锚点（关键项加权）+ 风格尾词 + 负面词；优先走 PaintDeck A1111（`anima-turbo`，16 步 dpmpp_2m+karras，1024×1536），PaintDeck 没开时退回自建 ComfyUI 8 步。
- 提示词缓存 `state/draw-cache.json`：画过的中文说法→tag 落盘（上限 200），相似度 ≥0.62 直接复用，省一次翻译且更稳定。
- 档位：`fast` 12 步 832×1216（16~25s）、`quality` 24 步 1024×1536（40~60s）、`best` 云端 Seedream。
- 发图后写 recent-chat `[我发了一张图：<原句>]`，`qq_draw` 返回文本带「画面是：…」并要求就图说一句。
- `dsh-cloud/comfy-gate.mjs` 增加 PaintDeck 代理（`/sdapi/*` → 127.0.0.1:8190）与 `/health.paint`；PC 侧 `draw-autostart.ps1` 注册到启动文件夹，开机自动拉起 gate + SSH 反向隧道。
- 新增 `src/ext/episodes.js`：原始对话层（`state/episodes/ep-YYYY-MM-DD.jsonl`，只追加不淘汰），命中「以前/上次/记得/之前」时 bigram 检索最多 3 条原文注入【往事原文】；回合结束自动落盘。
- `docs/CHANGELOG-bridge.md` 本条。
