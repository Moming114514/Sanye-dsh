#!/usr/bin/env bash
# deploy-v8.sh —— 三叶亲密轮 v8 一键部署（服务器上跑，全自动但每步都可中断）
#
#   bash deploy-v8.sh            # 备份 → 打补丁 → 语法 → 自测 → verify
#   bash deploy-v8.sh --no-verify
#
# 失败即停（set -e），不 restart 服务：重启留给你手动做，避免自动重启把线上的会话打断。
set -euo pipefail

cd "${SURFCORE_DIR:-/home/dsh/apps/surfcore}"
HERE="$(cd "$(dirname "$0")" && pwd)"
STAMP="$(date +%Y%m%d-%H%M%S)"
BAK="src/llm-direct-runner.js.bak-intimate8-$STAMP"

echo "==> 0/5 备份 → $BAK"
cp src/llm-direct-runner.js "$BAK"

echo "==> 1/5 打补丁"
set +e
python3 "$HERE/patch-intimate8.py"
RC=$?
set -e
case "$RC" in
  0) echo "    补丁已应用" ;;
  1) echo "    已经是 v8，跳过后续步骤（如需重打：cp $BAK src/llm-direct-runner.js 再来一次）"; exit 0 ;;
  *) echo "    [ABORT] 一个字节都没写，文件仍是原样。把上面的 stderr 贴回去。"; exit 2 ;;
esac

echo "==> 2/5 语法"
node --check src/llm-direct-runner.js

echo "==> 3/5 自测（不调 API）"
node "$HERE/intimate-selftest-v8.mjs" src/llm-direct-runner.js

if [ "${1:-}" != "--no-verify" ]; then
  echo "==> 4/5 npm run verify"
  set +e
  npm run verify 2>&1 | tee /tmp/verify-v8.log | tail -20
  VRC=${PIPESTATUS[0]}
  set -e
  if [ "$VRC" -ne 0 ]; then
    if grep -q "snap-split\|代码基线\|基线" /tmp/verify-v8.log; then
      echo "    ↳ 只有代码基线漂移（改 runner 必然触发），重设基线后重跑："
      node scripts/snap-split.mjs --save-code
      npm run verify 2>&1 | tail -6
    else
      echo "    ✗ verify 真失败（不是基线漂移）。回滚命令："
      echo "      cp $BAK src/llm-direct-runner.js"
      exit 3
    fi
  fi
else
  echo "==> 4/5 跳过 verify（--no-verify）"
fi

echo "==> 5/5 完成。手动重启后跑验收三条："
echo "    ① 跪下来，含住，别停"
echo "    ② 我要进去了，别夹那么紧"
echo "    ③ 慢一点，看着我说"
echo
echo "    回滚：cp $BAK src/llm-direct-runner.js"
echo "    只关亲密轮：echo '{\"force\":\"normal\"}' > state/prompt-mode.json"
