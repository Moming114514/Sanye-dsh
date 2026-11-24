# 面板功能清单（FEATURES.md）

> **用途**：优化导航 / 重构面板 / 删页之前，必须跑一次 `node scripts/check-features.mjs`。
> **起因**：白名单页（`allow`，谁能跟我说话）在 2026-11-22 的一次导航精简里被删掉，两天后才发现——因为当时没有任何清单记录过它存在。
> **规则**：
> 1. 页面表是**自动生成**的（`--update`），不要手改；手改会在下次自检时被覆盖并报 `FEATURES_DIFF`。
> 2. 删任何一页，必须在下面「历史」里写一行：日期 / 页 / 原因 / 替代入口。
> 3. 新增一页 = `app.js` 的 `PAGES` 加一行 → `check-features.mjs --update` → 提交。

## 页面表（自动生成，勿手改）

<!-- PAGES:START -->
| # | 页面 id | 名字 | 实际调用的接口（自动扫描） | 状态 |
|---|---|---|---|---|
| 1 | `overview` | 概览 | — | 在用 |
| 2 | `commands` | 命令 | `/api/commands`、`/api/panel/health` | 在用 |
| 3 | `people` | 人 | `/api/people-mark` | 在用 |
| 4 | `allow` | 谁能跟我说话 | `/api/allow` | 在用 |
| 5 | `settings` | 设置 | `/api/restart-bridge` | 在用 |
| 6 | `group-rules` | 群规则 | `/api/decision-stats`、`/api/human-report`、`/api/human-stats` | 在用 |
| 7 | `safe` | 安全 | `/api/access`、`/api/active-window`、`/api/attn-get`、`/api/attn-set`、`/api/backups`、`/api/bridge/restart`、`/api/decision-stats`、`/api/decisions/mark`、`/api/decisions?`、`/api/econ`、`/api/entry`、`/api/gr`、`/api/group-mode`、`/api/human-report`、`/api/human-stats`、`/api/learn`、`/api/mute`、`/api/names`、`/api/panel/token-guard`、`/api/preset`、`/api/safe`、`/api/why?key=` | 在用 |
| 8 | `cost` | 花费 | `/api/impr`、`/api/panel/token-guard` | 在用 |
| 9 | `health` | 健康 | — | 在用 |
| 10 | `personality` | 性格 | — | 在用 |
| 11 | `maintenance` | 维护 | — | 在用 |
| 12 | `memory` | 记忆 | `/api/plugins` | 在用 |
| 13 | `archive` | 档案 | `/api/access`、`/api/panel/entities?`、`/api/panel/people`、`/api/people-mark` | 在用 |
| 14 | `style` | 学说话 | `/api/bridge/restart`、`/api/style`、`/api/style-add`、`/api/style-bulk`、`/api/style-now`、`/api/style-short` | 在用 |
| 15 | `talk` | 说话 | `/api/persona` | 在用 |
| 16 | `entry` | 入口 | — | 在用 |
| 17 | `decisions` | 决策记录 | `/api/backup`、`/api/cost`、`/api/feature`、`/api/features`、`/api/friends`、`/api/learn`、`/api/logs?name=`、`/api/mood/history`、`/api/mute`、`/api/overview`、`/api/pending`、`/api/qq/stats`、`/api/qqmode`、`/api/restart`、`/api/say`、`/api/setting` | 在用 |
| 18 | `plugins` | 插件 | — | 在用 |
| 19 | `map` | 功能地图 | `/api/plugins`、`/api/restart-bridge` | 在用 |
<!-- PAGES:END -->

## 命令行等价入口（`src/bridge.js`）

| 命令 | 作用 | 备注 |
|---|---|---|
| `/名单` `/白名单` | 看私聊/群白名单 | ALLOW_CMD（2026-11-23）|
| `/允许 私聊\|群 <id>` | 加白名单 | 写 `config.json`，热更新 |
| `/禁止 私聊\|群 <id>` | 移出白名单 | 同上 |
| `/模式` `/模式 开\|关\|自动` | 亲密模式三态 | `state/prompt-mode.json` |
| `/帮助` | 全部命令分页 | 群里前缀是 `#` |
| `/花费` `/心情` `/谷价` `/学` … | 见 `/帮助` | — |

## 历史：删过 / 改过的东西（手写审计，不许删行）

| 日期 | 对象 | 发生了什么 | 现状 |
|---|---|---|---|
| 2026-11-22 | 面板页 `allow`（谁能跟我说话） | 导航精简时被删，接口 `config.allow` 还在 | **2026-11-24 已恢复**（`/api/allow` + `pageAllow`），并补 `check-features.mjs` 防再犯 |
| 2026-11-23 | `recentChat` 内存窗口 | 与 `social-v2.recentMessages` 双写不一致，只有她的独白 | 已改由 `DIALOG_TAIL` 直读 social-v2（单一事实源）|
| 2026-11-23 | 亲密轮 prefill | v6 把 `scenePrefix` 关成空串，句子变碎 | v8 恢复 `intimatePrime()` |

## 自检

```bash
node scripts/check-features.mjs            # 报告差异；有差异 exit 1（FEATURES_DIFF）
node scripts/check-features.mjs --update   # 重写上面的页面表
```

检查三项：
1. `PAGES` 里的页 ↔ 本文件的页面表（防「代码里加了页但没人知道」/「表里写了不存在的页」）；
2. 每页实际调用的 `/api/*`（自动扫描函数体）；
3. 关键接口探活（404 / 5xx 直接报 `API_BAD`）。
