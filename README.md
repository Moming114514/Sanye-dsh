# sanye-dsh —— 把 QQ 机器人养得「更像人一点」

> SurfCore 的个人改造分支，不是新框架。上游负责「把模型接进 QQ / B 站 / 桌宠」，
> 我在这上面只做三件事：**像人、省心、能管住**。
> 上游：[Mieksido/surfcore](https://github.com/Mieksido/surfcore)（MIT）

**给谁用**：想自己搭一个长期在线的 QQ 机器人、又不想被它烦到的人。
**不是什么**：不是开箱即用的产品，不含任何真实群号 / QQ 号 / 令牌；要自己装 NapCat + DSH + Node 22，并手写 `config.json` 和人格卡。
**支持**：Linux 优先（Debian 12 实测）。Windows / SnowLuma 桌面版未逐一验证。

---

## 30 秒跑起来

```bash
git clone https://github.com/Moming114514/Sanye-dsh && cd Sanye-dsh
npm install
cp config.example.json config.json      # 只填 4 处：snowluma.*、ownerQQ、allow.*、consoleToken
node scripts/verify.mjs --no-api        # 先确认本地语法/单测没坏
npm start                               # 或 systemctl start surfcore-bridge
```

需要：**Node ≥ 22**、**NapCat（OneBot v11）**、**DSH**。装好 QQ 通道后，在群里 @ 她一次，
DSH 里出现对应会话、回复回到 QQ，就算跑通了。详细步骤见 [`docs/OPERATIONS.md`](docs/OPERATIONS.md)。

---

## 功能清单

**说话像人**
- **人格分层**：核心卡只给私聊，群里只装语气层——省 token，也不出戏。
- **场景状态**：从对话里抽「在哪、穿了什么、什么姿势」，一句话注入，避免她自相矛盾。
- **对话尾巴**：每轮直接读落盘的最近 N 条原文（他/你交替），而不是读一个经常是空的中间层。
- **学说话**：只学指定的一个人，样本分「候选 → 正式」，被多人复用才转正，14 天没人用就退休。
- **情绪 6 种**：平静 / 开心 / 好奇 / 专注 / 兴奋 / 得意，按内容加减，注入时只给一句语气提示。
- **关系值**：好感 × 亲密双维度、四个阶段、复合分带滞后判定（防抖），每轮注入一句「我们现在什么关系」的口吻提示。

**省心**
- **记忆按会话隔离**：群聊拿不到私聊记忆，多个人私聊也不串台；相关记忆自动挑几条注入。
- **记忆脱敏**：涉及私密内容的对话只记「事实骨架」（时间/地点/状态），台词整段不进记忆，且只在私聊注入。
- **唤醒闸门收口**：模式 / 静音 / 学习模式 / 分群频率 / 敏感话题，全部走同一个入口裁决。
- **花钱看得见**：按天 / 会话 / 步骤算钱，缓存命中率、最贵的 5 步、每日自动快照，支持日上限与降级。

**管得住**
- **管理面板**：19 个页面，改开关自动判断「立刻生效 / 需重启」，待生效项顶栏可见；含「谁能跟我说话」白名单页。
- **入口体检**：`node scripts/check-features.mjs` 比对「代码里的页面」与「文档里的功能表」，防止入口被优化掉却没人知道。
- **变更台账**：每次改动写一条 `LEDGER.md` + `state/change-ledger.jsonl`，带原因与回滚命令。
- **验收脚本**：`npm run verify` 一次跑语法 / 单测 / 提示词结构 / 工具白名单 / 路由基线。

完整功能、实现细节、已验证环境、通道差异 → [`docs/FEATURES.md`](docs/FEATURES.md)。

![面板：花费](docs/screenshots/panel-cost.png)

---

## 常用命令

| 做什么 | 命令 |
|---|---|
| 全量验收（语法 / 单测 / 提示词结构 / 工具 / 路由） | `npm run verify` |
| 只跑静态部分（不连桥接） | `npm run verify -- --no-api` |
| 入口与功能表体检 | `node scripts/check-features.mjs` |
| 写一条变更台账 | `node scripts/ledger.mjs "摘要" --file a.js:12 --why … --rollback …` |
| 看桥接日志 | `tail -f /var/log/surfcore-bridge.log` |
| 重启桥接 | `systemctl restart surfcore-bridge` |
| 面板 | `http://127.0.0.1:7800`（口令在 `/opt/her-console/token.txt`） |

---

## 文档

| 文档 | 内容 |
|---|---|
| [`docs/SANYE.md`](docs/SANYE.md) | **先看这个**：唯一事实源与交接索引（全部清单都从这里进） |
| [`docs/FEATURES.md`](docs/FEATURES.md) | 面板页面、QQ 命令、配置项 |
| [`docs/OPERATIONS.md`](docs/OPERATIONS.md) | 安装、部署、systemd、看门狗 |
| [`docs/UPGRADE.md`](docs/UPGRADE.md) | 跟着上游升级、补丁复查清单 |
| [`docs/CHANNEL-COMPAT.md`](docs/CHANNEL-COMPAT.md) | SnowLuma / OneBot 通道差异 |
| [`docs/MY-BUILD.md`](docs/MY-BUILD.md) | 这套东西是怎么一步步长出来的 |
| [`docs/LEARN-FROM-ME.md`](docs/LEARN-FROM-ME.md) | 写给 AI 的接手说明 |
| [`docs/CAOYU-FENJUE.md`](docs/CAOYU-FENJUE.md) | 写作链路的调试笔记（长文场景的闸门定位与验收，成人向，自行判断要不要看） |

---

## 隐私与边界

- 仓库不含任何真实标识：群号 / QQ 号 / 令牌 / 会话 key 一律占位符（`config.json` 已在 `.gitignore`，历史上遗漏过，已清理并轮换）。
- 记忆、日志、面板全部跑在自己的机器上，不依赖任何第三方托管。
- 面板默认只监听 `127.0.0.1`，对外请走 SSH 隧道或只读反代。

## 许可

与上游一致：MIT。改了什么、为什么改，都写在 [`LEDGER.md`](LEDGER.md) 里。
