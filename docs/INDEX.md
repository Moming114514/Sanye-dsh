# 功能索引（自动生成）

> 由 `node scripts/gen-index.mjs` 生成，别手改。查东西先看这里，再去对应文件。

## 扩展模块（src/ext/*.js）

| 模块 | 说明（首行注释） |
|---|---|
| active-window.js | D-3 活跃期：主人在某个会话叫醒她后，该会话进入 N 分钟「正常对话」，不必反复叫。 |
| advice-capture.js | 建议收集（ADVICE_CAPTURE）：把指定 QQ（比如群里那只很会出主意的机器人）说的话里 |
| attention.js | 注意力判定（一级，纯本地零成本）：群消息在叫醒她接话之前先算一个分， |
| bili.js | R7: B站同步的启动装配，从 bridge main() 搬出。 |
| blackbox.js | 黑箱模式：某些内部任务（比如学说法）不希望她的回复发到 QQ |
| bot-detect.js | bot-detect.js —— 本地判断「这条是不是机器人发的」（零 token） |
| channel.js | channel.js —— QQ 通道能力探测（NapCat / SnowLuma / 其它 OneBot v11 实现 |
| daily-recall.js | DAILY_RECALL_EXT：每天 08:30 之后，把「昨天 00:00–24:00（东八区）」的私聊压成 3~5 |
| decision-log.js | DECISION_LOG（P1）：把「要不要回」的判决落成一行可回放的 JSON。 |
| economy.js | 省钱模式：少说话、只回 @，可以全局也可精确到群。 |
| entity-auto.js | ENTITY_AUTO_EXT：新记忆自动派生「实体事件」，写进 state/entities.json（A 档） |
| episodes.js | EPISODES：原始对话层，只追加、不淘汰；检索按 bigram + 时间 |
| follow-up.js | FOLLOW_UP（2026-11-19）：他提过但一直没划掉的事，隔天主动回访一句。 |
| github-learn.js | 每周从 GitHub 高星项目里学 3 条可复用的做法（替代 B 站视频学习）。 |
| group-policy.js | 群规则唯一事实源（P2-1）。 |
| group-rate.js | 群发言频率：count 只由「真的发出去」增加；wakeGate 只记 lastAt（尝试），不记次数。 |
| impression-evolve.js | IMPRESSION_EVOLVE（2026-11-19）：他私聊里的「稳定偏好」→ 自动长成印象，攒到有把握才进记忆卡 |
| impressions.js | 印象库：她对他/对世界的看法（自己攒的，不是设定） |
| learnmode.js | 学习模式：对某个群「只看不聊」——她自己不接话，学说法照样能进去学。 |
| loops.js | 欠事（loops）与人物备注（people）：从 bridge.js 的 LOOPS_PATCH / NEXT_PATC |
| memory-card.js | 记忆卡预算：从 bridge.js 的 MEMCARD_ALIGN_PATCH 迁出（M2 第七步） |
| memory-scope.js | MEMSCOPE_PATCH：按会话给记忆卡分权限。 |
| mute.js | 静音名单：面板上「先不跟这个群/这个人聊」，不删白名单，随时恢复。 |
| owner-only.js | 只听主人：群里只在他说话之后才醒（补唤醒/主动机会/定时一律不吵模型） |
| owner-teach.js | 主人教的说法：他在私聊里纠正/示范时，让她自己记下「原来怎么说 → 该怎么说」， |
| people.js | people.js —— 人群档案接口（按群看今天最活跃的人 + 我的标记） |
| profile-ops.js | R7: 好友申请 / 资料 / 头像的操作簇，从 bridge main() 搬出。 |
| profile.js | 好友申请 / 头像待确认的状态与通知（M2 第十六步从 bridge 的 PROFILE_PATCH 搬出）。 |
| promises.js | 欠事捕获：从她自己刚发的话里认出「欠下的事」，自动进 loops（欠事层） |
| qzone-post.js | QZONE_POST：受控发说说（六闸门）。只读状态文件，不直接发 QQ。 |
| qzone-watch.js | src/ext/qzone-watch.js —— QQ 空间自动看他/她的说说（从 bridge.js 迁出，M2） |
| qzone.js | QQ 空间：读说说 / 评论 / 发说说 / 删说说。 |
| related-memory.js | 相关记忆：按「这一句」挑最相关的几条旧记忆，临时挂在私聊 roleHint 后面 |
| reminders.js | 提醒 / 告警 / 日报：从 bridge 内联块迁出（M2 第十一步） |
| reply-target.js | 回谁：把群里「这条该回谁」写成显式规则表（shadow 观测用）。 |
| safe-talk.js | 敏感话题守门：有人反复试探（AI/模型/钱/住址/账号…）时按你选的策略处理。 |
| sidecar-task.js | sidecar-task.js — 副手模式：后台学习类任务不注入人格/记忆，只保留工具与最小输出要求。 |
| speak-policy.js | 发言策略：把现在散落在 ext wakeGate + 鱼群保护里的「要不要开口」合成一个纯函数。 |
| sticker-frames.js | 看表情/动图：从最近的聊天记录里挑出最后一张图，抽 3 帧拼成横排图给模型看。 |
| stickers.js | 表情库：从 bridge.js 的 STICKER_TODO_PATCH 迁出（M2 第六步） |
| style-learn.js | 学说法：每天固定轮次让她去群里「学别人的说话框架」（只记句式，不改人格卡）。 |
| style.js | 学说法：只学目标的人怎么说话（框架），进提示词当参考 |
| talk-digest.js | TALK_DIGEST_EXT：每天 23:50 把「谈心」片段压成 3 行写进记忆卡。 |
| tech-notes.js | src/ext/tech-notes.js |
| todo-watch.js | todo-watch.js —— 他的待办：只从主人私聊里抓「还没做的事」，他说做完了就关掉。 |
| utterances.js | utterances.js —— 她说的话（调试用：汇总她所有发言 + 人工打标） |

## HTTP 路由（bridge.js 里注册的）

- `/`
- `/api/authorize/read`
- `/api/bili/dynamics/poll`
- `/api/bili/memory/refresh`
- `/api/bili/share-now`
- `/api/console/notify-ai`
- `/api/console/token`
- `/api/debug/frames`
- `/api/debug/prompt`
- `/api/debug/sticker-prune`
- `/api/debug/stylelearn`
- `/api/dsh/effort`
- `/api/greeting/test`
- `/api/images/draw`
- `/api/images/draw-local`
- `/api/images/message`
- `/api/llm/direct`
- `/api/llm/direct-wake`
- `/api/llm/wake-real`
- `/api/memory-card/notify`
- `/api/mode`
- `/api/owner-audit`
- `/api/preset/sim-prompt`
- `/api/preset/sim-prompt/restore`
- `/api/purpose/preview`
- `/api/purpose/run`
- `/api/restart`
- `/api/role`
- `/api/role-mode`
- `/api/roles/create`
- `/api/roles/delete`
- `/api/roles/limit`
- `/api/roles/rename`
- `/api/roles/update`
- `/api/security`
- `/api/send/group`
- `/api/send/private`
- `/api/send/reply`
- `/api/send/voice`
- `/api/session/reset`
- `/api/slang`
- `/api/slang/batch-confirm`
- `/api/slang/batch-delete`
- `/api/slang/batch-reject`
- `/api/slang/clear`
- `/api/slang/config`
- `/api/slang/extract`
- `/api/slang/research`
- `/api/social`
- `/api/social/flush`
- `/api/social/state`
- `/api/socialV2/activity`
- `/api/socialV2/advice`
- `/api/socialV2/attention`
- `/api/socialV2/attn-set`
- `/api/socialV2/check-send`
- `/api/socialV2/close`
- `/api/socialV2/collect-sticker`
- `/api/socialV2/config`
- `/api/socialV2/diary`
- `/api/socialV2/economy`
- `/api/socialV2/entities`
- `/api/socialV2/entity-note`
- `/api/socialV2/feedback`
- `/api/socialV2/feedback-clear`
- `/api/socialV2/forward-media`
- `/api/socialV2/forward-message`
- `/api/socialV2/group-policy`
- `/api/socialV2/group-recent`
- `/api/socialV2/grouprate`
- `/api/socialV2/history-catchup`
- `/api/socialV2/impression`
- `/api/socialV2/initial-prompt`
- `/api/socialV2/learnmode`
- `/api/socialV2/limit-mute`
- `/api/socialV2/loop`
- `/api/socialV2/mark-read`
- `/api/socialV2/memory-append`
- `/api/socialV2/memory-clear`
- `/api/socialV2/memory-remove`
- `/api/socialV2/memory-update`
- `/api/socialV2/mood`
- `/api/socialV2/mute`
- `/api/socialV2/names`
- `/api/socialV2/owner-teach`
- `/api/socialV2/people`
- `/api/socialV2/people-mark`
- `/api/socialV2/person`
- `/api/socialV2/prompt`
- `/api/socialV2/qzone-comment`
- `/api/socialV2/qzone-feed`
- `/api/socialV2/recall`
- `/api/socialV2/recalls`
- `/api/socialV2/record-sent`
- `/api/socialV2/reset`
- `/api/socialV2/safetalk`
- `/api/socialV2/self-image`
- `/api/socialV2/send-burst`
- `/api/socialV2/send-message`
- `/api/socialV2/send-poke`
- `/api/socialV2/send-sticker`
- `/api/socialV2/send-voice`
- `/api/socialV2/slang/submit`
- `/api/socialV2/sticker-frames`
- `/api/socialV2/sticker-image`
- `/api/socialV2/sticker-list`
- `/api/socialV2/sticker-note`
- `/api/socialV2/sticker-remark`
- `/api/socialV2/style-candidate`
- `/api/socialV2/style-list`
- `/api/socialV2/style-note`
- `/api/socialV2/tech-notes`
- `/api/socialV2/token-guard`
- `/api/socialV2/tool-log`
- `/api/socialV2/tool-log/clear`
- `/api/socialV2/voices`
- `/api/socialV2/wait`
- `/api/socialV2/wake`
- `/api/socialV2/wake-config`
- `/api/status`
- `/api/stickers`
- `/api/stickers/note`
- `/api/stickers/remark`
- `/api/stickers/sync`
- `/api/test-send`
- `/api/tokens/reset`
- `/api/tokens/summary`
- `/api/voice/list`
- `/api/voice/packs`
- `/api/voice/packs/activate`
- `/api/voice/packs/cancel`
- `/api/voice/packs/clean`
- `/api/voice/packs/cloud-config`
- `/api/voice/packs/enable`
- `/api/voice/packs/import`
- `/api/voice/packs/import-cancel`
- `/api/voice/packs/import-delete-backup`
- `/api/voice/packs/import-delete-source`
- `/api/voice/packs/import-inspect`
- `/api/voice/packs/install`
- `/api/voice/packs/remove`
- `/api/voice/packs/sample`
- `/api/voice/packs/start`
- `/api/voice/packs/stop`
- `/api/voice/packs/test`
- `/api/voice/rules`
- `/api/voice/send`
- `/api/voice/tts-check`
- `/api/whitelist`
- `/api/workspace/reset`
- `/apple-touch-icon.png`
- `/favicon.ico`

## 聊天命令（管理员/主人可用）

- `/active`
- `/allow`
- `/allow-add`
- `/allow-del`
- `/cost`
- `/half`
- `/mode`
- `/mood`
- `/mute`
- `/muted`
- `/new`
- `/off`
- `/offpeak`
- `/on`
- `/open`
- `/quiet`
- `/reset`
- `/restart`
- `/role`
- `/silent`
- `/speak`
- `/status`
- `/study`
- `/study-status`
- `/不同意头像`
- `/主人`
- `/允许`
- `/全开`
- `/关机`
- `/加油`
- `/只听主人`
- `/同意头像`
- `/名单`
- `/好友`
- `/好友列表`
- `/好友申请`
- `/学`
- `/学习`
- `/学习一个`
- `/开机`
- `/心情`
- `/模式`
- `/正常`
- `/白名单`
- `/禁止`
- `/花费`
- `/谷价`
- `/重启`
- `/静音`
- `/静音列表`

## 脚本（scripts/）

- `scripts/add-lunch-memories.mjs`
- `scripts/add-today-noon.mjs`
- `scripts/apply-update.mjs`
- `scripts/audit-bridge-harness.mjs`
- `scripts/backfill-20261117-night.mjs`
- `scripts/backfill-history.mjs`
- `scripts/balance-snapshot.mjs`
- `scripts/bili-memory-sync.mjs`
- `scripts/billing-report.mjs`
- `scripts/bug-reminder.mjs`
- `scripts/build-agent-preset-patches.mjs`
- `scripts/build-memory-vectors.mjs`
- `scripts/check-features.mjs`
- `scripts/check-onebot-status.mjs`
- `scripts/check-routes.mjs`
- `scripts/check-session-integrity.mjs`
- `scripts/check-tool-mentions.mjs`
- `scripts/clean-dead-workspaces.mjs`
- `scripts/clean-group-noise.mjs`
- `scripts/clean-media.sh`
- `scripts/console-ui-fixture.mjs`
- `scripts/context-call-chain-report.mjs`
- `scripts/context-telemetry-report.mjs`
- `scripts/daily-changes.mjs`
- `scripts/daily-cost-snapshot.mjs`
- `scripts/daily-digest.mjs`
- `scripts/daily-stats.mjs`
- `scripts/detect-profile.mjs`
- `scripts/diagnose-acl.mjs`
- `scripts/digest-talks.mjs`
- `scripts/direct-agent-test.mjs`
- `scripts/dsh-modules.mjs`
- `scripts/dsh-tool-names.mjs`
- `scripts/dump-manifests.mjs`
- `scripts/eval-golden.mjs`
- `scripts/gen-index.mjs`
- `scripts/group-digest.mjs`
- `scripts/harden-state-acl.mjs`
- `scripts/human-report.mjs`
- `scripts/install-session-guard.mjs`
- `scripts/intimate-digest.mjs`
- `scripts/ledger.mjs`
- `scripts/llm-direct-test.mjs`
- `scripts/make-manifest.mjs`
- `scripts/media-stats.mjs`
- `scripts/mem-algo-test.mjs`
- `scripts/mem-backup.mjs`
- `scripts/mem-bench.mjs`
- `scripts/mem-decide-live-test.mjs`
- `scripts/mem-snapshot.mjs`
- `scripts/memory-archive.mjs`
- `scripts/migrate-group-policy.mjs`
- `scripts/migrate-memory-key.mjs`
- `scripts/migrate-rules.mjs`
- `scripts/p3-direct-smoke.mjs`
- `scripts/patch-dsh-session-guard.mjs`
- `scripts/patch-snowluma-sdk.mjs`
- `scripts/portable-export.mjs`
- `scripts/portable-verify.mjs`
- `scripts/preset-mode.mjs`
- `scripts/privacy-rules-lib.mjs`
- `scripts/privacy-scan.mjs`
- `scripts/probe-020-protocol.mjs`
- `scripts/probe-020-settings.mjs`
- `scripts/probe-auth.mjs`
- `scripts/probe-bili-card-formats.mjs`
- `scripts/probe-events.mjs`
- `scripts/probe-models.mjs`
- `scripts/probe-rpc-compat.mjs`
- `scripts/probe-snowluma-heartbeat.mjs`
- `scripts/probe-tools.mjs`
- `scripts/probe-workspace.mjs`
- `scripts/probe.mjs`
- `scripts/publish-via-api.mjs`
- `scripts/publish.sh`
- `scripts/purpose-inspect.mjs`
- `scripts/release-manifest.mjs`
- `scripts/replay-hooks.mjs`
- `scripts/restart-bridge.sh`
- `scripts/scan-dsh-tool-names.mjs`
- `scripts/selfcheck.mjs`
- `scripts/send-test-group.mjs`
- `scripts/send-voice.mjs`
- `scripts/setup-dsh.mjs`
- `scripts/snap-split.mjs`
- `scripts/snapshot.mjs`
- `scripts/speak-policy-report.mjs`
- `scripts/speak-policy-smoke.mjs`
- `scripts/sticker-audit.mjs`
- `scripts/sync-dsh-port.mjs`
- `scripts/tag-stickers.mjs`
- `scripts/test-action-planner.mjs`
- `scripts/test-admin-identity.mjs`
- `scripts/test-admin-prompt-wiring.mjs`
- `scripts/test-agent-preset-patches.mjs`
- `scripts/test-allowlist.mjs`
- `scripts/test-audit-bridge.mjs`
- `scripts/test-audit-protocol-helpers.mjs`
- `scripts/test-audit-protocol.mjs`
- `scripts/test-audit-regressions.mjs`
- `scripts/test-audit-security-mcp.mjs`
- `scripts/test-audit-security.mjs`
- `scripts/test-audit-setup-guards.mjs`
- `scripts/test-audit-setup.mjs`
- `scripts/test-audit.mjs`
- `scripts/test-backlog-cap.mjs`
- `scripts/test-bili-card-ark.mjs`
- `scripts/test-bili-card.mjs`
- `scripts/test-bili-dynamics.mjs`
- `scripts/test-bili-memory.mjs`
- `scripts/test-bili-qr-login.mjs`
- `scripts/test-bili-share-dedup.mjs`
- `scripts/test-bili-state-paths.mjs`
- `scripts/test-billing-report.mjs`
- `scripts/test-billing-service.mjs`
- `scripts/test-blacklist.mjs`
- `scripts/test-callname.mjs`
- `scripts/test-character-store.mjs`
- `scripts/test-closure-wiring.mjs`
- `scripts/test-console-encoding.mjs`
- `scripts/test-console-static.mjs`
- `scripts/test-console-ui.mjs`
- `scripts/test-console.mjs`
- `scripts/test-context-call-chain.mjs`
- `scripts/test-context-snapshot.mjs`
- `scripts/test-context-telemetry.mjs`
- `scripts/test-conversation-closure.mjs`
- `scripts/test-core-rev-sync.mjs`
- `scripts/test-dsh-auth.mjs`
- `scripts/test-dsh-inbox-projection.mjs`
- `scripts/test-dsh-port.mjs`
- `scripts/test-dsh-session-retire.mjs`
- `scripts/test-dsh-v2-wait.mjs`
- `scripts/test-encoding.mjs`
- `scripts/test-feed-core.mjs`
- `scripts/test-fish-guard.mjs`
- `scripts/test-forward.mjs`
- `scripts/test-gate-events.mjs`
- `scripts/test-greeting.mjs`
- `scripts/test-group-policy.mjs`
- `scripts/test-hardening.mjs`
- `scripts/test-history-catchup.mjs`
- `scripts/test-identity-guard.mjs`
- `scripts/test-issue-regressions.mjs`
- `scripts/test-launch-components.mjs`
- `scripts/test-limit-report.mjs`
- `scripts/test-mcp-exec.mjs`
- `scripts/test-mcp-host.mjs`
- `scripts/test-mcp-safe.mjs`
- `scripts/test-mcp-servers-stdio.mjs`
- `scripts/test-mcp-web-search.mjs`
- `scripts/test-md-to-plain.mjs`
- `scripts/test-media-search.mjs`
- `scripts/test-memory-card-act.mjs`
- `scripts/test-memory-card-wiring.mjs`
- `scripts/test-memory-card.mjs`
- `scripts/test-mux-reconnect.mjs`
- `scripts/test-night-schedule.mjs`
- `scripts/test-onebot-connection.mjs`
- `scripts/test-owner-audit.mjs`
- `scripts/test-persona-classify.mjs`
- `scripts/test-persona-layers.mjs`
- `scripts/test-platform-start.mjs`
- `scripts/test-plugin-compat.mjs`
- `scripts/test-pref-scan.mjs`
- `scripts/test-preset-local-tools.mjs`
- `scripts/test-preset-prompt.mjs`
- `scripts/test-privacy-scan.mjs`
- `scripts/test-purpose-engine.mjs`
- `scripts/test-purpose-wiring.mjs`
- `scripts/test-qq-fish-guard.mjs`
- `scripts/test-qq-mode-plugin.mjs`
- `scripts/test-qq-model-view.mjs`
- `scripts/test-qq-preset-contract.mjs`
- `scripts/test-question-answers.mjs`
- `scripts/test-release-manifest.mjs`
- `scripts/test-reply-wait.mjs`
- `scripts/test-role-card.mjs`
- `scripts/test-scheduler-permission.mjs`
- `scripts/test-self-identity.mjs`
- `scripts/test-session-map.mjs`
- `scripts/test-setup-dsh-idempotent.mjs`
- `scripts/test-share-dynamic.mjs`
- `scripts/test-slang-learn.mjs`
- `scripts/test-snowluma-channel-gate.mjs`
- `scripts/test-snowluma-conn.mjs`
- `scripts/test-snowluma-startup-warning.mjs`
- `scripts/test-snowluma-upstream-health.mjs`
- `scripts/test-speak-policy.mjs`
- `scripts/test-sticker-semantics.mjs`
- `scripts/test-stickers.mjs`
- `scripts/test-token-budget-bridge.mjs`
- `scripts/test-token-budget-service.mjs`
- `scripts/test-token-budget.mjs`
- `scripts/test-token-economy.mjs`
- `scripts/test-token-guard.mjs`
- `scripts/test-token-usage.mjs`
- `scripts/test-update-apply-result.mjs`
- `scripts/test-update-version-fallback.mjs`
- `scripts/test-v2-initial-prompt.mjs`
- `scripts/test-v2-wait.mjs`
- `scripts/test-version.mjs`
- `scripts/test-vision-media.mjs`
- `scripts/test-voice-cloud-credentials.mjs`
- `scripts/test-voice-diagnostics.mjs`
- `scripts/test-voice-edge.mjs`
- `scripts/test-voice-gates.mjs`
- `scripts/test-voice-gui.mjs`
- `scripts/test-voice-pack-import.mjs`
- `scripts/test-voice-packs-default.mjs`
- `scripts/test-voice-preview.mjs`
- `scripts/test-voice-route.mjs`
- `scripts/test-voice-system.mjs`
- `scripts/test-voice-tts.mjs`
- `scripts/test-voice-volume.mjs`
- `scripts/test-voice.mjs`
- `scripts/test-wake-policy.mjs`
- `scripts/test-watch-actions.mjs`
- `scripts/test-watch-history.mjs`
- `scripts/uninstall.mjs`
- `scripts/upgrade.mjs`
- `scripts/verify-agent-presets-017.mjs`
- `scripts/verify-dsh-020-adaptation.mjs`
- `scripts/verify-persona-config.mjs`
- `scripts/verify-remote-manifest.mjs`
- `scripts/verify.mjs`
- `scripts/version.mjs`
- `scripts/voice-activate.mjs`
- `scripts/voice-e2e.mjs`
- `scripts/voice-live-check.mjs`
- `scripts/voice-send-test.mjs`
- `scripts/voice-tool-locator.mjs`
- `scripts/vt.mjs`
- `scripts/vt2.mjs`

## 定时器

- `sanye-digest.service`
- `sanye-selfcheck.service`
- `sanye-bug-reminder.service`
- `sanye-stats.service`
- `sanye-media-clean.service`
- `sanye-memarchive.service`

## 补丁标记（出现次数）

| 标记 | 次数 |
|---|---|
| `LLM_DIRECT_PATCH` | 11 |
| `NEXT_PATCH` | 11 |
| `STYLE_PATCH` | 11 |
| `SPEAK_POLICY_PATCH` | 9 |
| `EXT_PATCH` | 8 |
| `MEMSCOPE_PATCH` | 7 |
| `LOOPS_PATCH` | 7 |
| `PROFILE_PATCH` | 6 |
| `CHANNEL_CAPS_PATCH` | 5 |
| `GROUPRATE_PATCH` | 5 |
| `VIEW_STICKER_PATCH` | 5 |
| `BILISTUDY_PATCH` | 4 |
| `QZONE_FEED_PATCH` | 4 |
| `STYLE_GATE_PATCH` | 4 |
| `IMPR_PATCH` | 4 |
| `VOICE_PATCH` | 3 |
| `QUIET_PATCH` | 3 |
| `STICKER_CAP_PATCH` | 3 |
| `EXTAUTH_PATCH` | 3 |
| `PEOPLE_PATCH` | 3 |
| `NAMES_PATCH` | 3 |
| `ECONOMY_PATCH` | 3 |
| `RELATEDMEM_PATCH` | 3 |
| `GROUPSUM_PATCH` | 3 |
| `FAVBYBV_PATCH` | 2 |
| `BOTDETECT_PATCH` | 2 |
| `RECALL_FUZZY_PATCH` | 2 |
| `SIDECAR_PATCH` | 2 |
| `ATTNSET_PATCH` | 2 |
| `PRIVATEONLY_PATCH` | 2 |
| `CHANNEL_ALIAS_PATCH` | 2 |
| `QZONE_PATCH` | 2 |
| `STICKER_AUTOADD_PATCH` | 2 |
| `LEARNMODE_PATCH` | 2 |
| `ATTENTION_PATCH` | 2 |
| `ADVICE_PATCH` | 2 |
| `OWNERTEACH_PATCH` | 2 |
| `TECHNOTES_PATCH` | 2 |
| `TOOLJSON_RETRY_PATCH` | 2 |
| `STUDYNOTE_PATCH` | 2 |
| `STYLE_TRIGGER_PATCH` | 2 |
| `BOOST_PATCH` | 2 |
| `MUTE_CMD_PATCH` | 2 |
| `SAMPLE_PATCH` | 2 |
| `PROMISE_PATCH` | 2 |
| `INVERTED_INDEX_PATCH` | 2 |
| `MID_FALLBACK_PATCH` | 1 |
| `DEDE_COOKIE_PATCH` | 1 |
| `PENDING_STATE_PATCH` | 1 |
| `HASWATCHED_PATCH` | 1 |
| `G2_REPLY_TARGET_PATCH` | 1 |
| `PLUGINS_PATCH` | 1 |
| `DIRECT_SCOPES_PATCH` | 1 |
| `ALLOW_HOT_PATCH` | 1 |
| `STICKER_TMPPATH_PATCH` | 1 |
| `STICKER_KIND_PATCH` | 1 |
| `STICKER_ID_PATCH` | 1 |
| `BACKLOG_PRIVATE_ONLY_PATCH` | 1 |
| `DBGPROMPT_PATCH` | 1 |
| `RECALL_TOUCH_PATCH` | 1 |
| `DRAW_PATCH` | 1 |
| `TOKENGUARD_PATCH` | 1 |
| `MUTE_PATCH` | 1 |
| `WIDEWINDOW_PATCH` | 1 |
| `SIDECAR_ENTRY_PATCH` | 1 |
| `OWNER_RELABEL_PATCH` | 1 |
| `RECALL_RULE_PATCH` | 1 |
| `GROUP_CORE_PATCH` | 1 |
| `LANGSPEC_PATCH` | 1 |
| `DIGEST_PATCH` | 1 |
| `TELLOWNER_PATCH` | 1 |
| `WALLET_PATCH` | 1 |
| `RELMEM_V2_PATCH` | 1 |
| `CACHEORDER_PATCH` | 1 |
| `FOLLOW_UP_PATCH` | 1 |
| `MEM_MAINT_PATCH` | 1 |
| `DIRECT_SLIM_PATCH` | 1 |
| `COSTTEXT_PATCH` | 1 |
| `GAPQUIET_PATCH` | 1 |
| `BILILINK_PATCH` | 1 |
| `CMD_LINE_PATCH` | 1 |
| `CMD_PREFIX_PATCH` | 1 |
| `MUTE_BY_NAME_PATCH` | 1 |
| `KW_CMD_PATCH` | 1 |
| `STATUS_CMD_PATCH` | 1 |
| `POKE_LITE_PATCH` | 1 |
| `CFGSNAP_PATCH` | 1 |
| `TONE_PATCH` | 1 |
| `STEP_SLIM_PATCH` | 1 |
| `QZONE_REPLY_PATCH` | 1 |
| `ABSTIME_PATCH` | 1 |
| `DISPLAYONLY_PATCH` | 1 |
| `MOODV3_PATCH` | 1 |
| `IDENTITY_RELABEL_PATCH` | 1 |
| `STICKER_W_PATCH` | 1 |
| `STYLE_SHORT_PATCH` | 1 |
| `REPLYONLY_PATCH` | 1 |
| `MEMCARD_ALIGN_PATCH` | 1 |
| `OWNERONLY_GATE_PATCH` | 1 |
| `FRIEND_BATCH_PATCH` | 1 |
| `QZONE_WATCH_PATCH` | 1 |
| `ASSOC_PATCH` | 1 |
| `STICKER_TODO_PATCH` | 1 |
| `HOT_ENABLED_PATCH` | 1 |
| `STYLE_NOW_PATCH` | 1 |
| `STYLE_EXEMPT_PATCH` | 1 |
| `STYLE_INJECT_PATCH` | 1 |
| `STYLE_STRICT_PATCH` | 1 |
