# 黑话自动提交已关闭（2026-11-09）

- 改了哪里：`dsh/agent-presets/qq-chat-v2/agent.cordis.yml` 与 `plugins/surfcore/presets/qq-chat-v2.patch.yml` 的工具协议第 9 条、`src/mcp-snowluma-safe.js` 的 `qq_slang_submit` 工具描述。
- 现在的规则：只有主人明确说「记下这个说法」（或「把这个词记一下」）时，才允许调用一次 `qq_slang_submit`；其余情况一律不主动提交。`qq_slang_query` 查询能力不变。
- 怎么恢复：把上述两处第 9 条改回「未收录且多次出现才 qq_slang_submit」，工具描述恢复为「把你在群里经常看到但不确定含义/用法的……」。备份在 `/tmp/agent.cordis.yml.bak.slang`、`/tmp/qq-chat-v2.patch.yml.bak.slang`、`/tmp/mcp.bak.slang`。
