// 私聊合并窗口：同一会话连续消息在一个窗口内只唤醒一次。
export function createPrivateMerger({ windowMs = 4000, now = () => Date.now(), setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  const pending = new Map();
  return {
    /** 收到一条私聊：总是先挂起；窗口内再来消息就重置定时器。到点回调一次（texts 为窗口内全部原文）。 */
    push(key, text, onFlush) {
      const ms = Math.max(200, Number(windowMs) || 4000);
      const entry = pending.get(key) || { texts: [], timer: null, lastAt: 0 };
      entry.texts.push(String(text ?? ''));
      entry.lastAt = now();
      entry.onFlush = onFlush;
      if (entry.timer) clearTimer(entry.timer);
      entry.timer = setTimer(() => {
        pending.delete(key);
        try { onFlush(entry.texts.slice()); } catch { /* 由调用方记日志 */ }
      }, ms);
      pending.set(key, entry);
      return entry.texts.length;
    },
    pendingCount() { return pending.size; },
    cancel(key) {
      const entry = pending.get(key);
      if (!entry) return false;
      if (entry.timer) clearTimer(entry.timer);
      pending.delete(key);
      return true;
    }
  };
}
