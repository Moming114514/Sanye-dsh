// LEARNED：最小 learned 层（他教过的说话规矩），不塞进 persona.tone.md。
// 纯函数：输入文件全文 + 配置，输出可直接拼进唤醒提示词的段落。
export function buildLearnedBlock(text, { enabled = true, maxItems = 5, maxChars = 300 } = {}) {
  if (enabled === false) return '';
  const maxN = Math.max(0, Math.floor(Number(maxItems) || 0));
  const maxC = Math.max(0, Math.floor(Number(maxChars) || 0));
  if (!maxN || !maxC) return '';
  const rules = String(text || '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^[-*]\s+/.test(l) || /^\d+[.、)]\s*/.test(l))
    .map((l) => l.replace(/^[-*]\s+/, '').replace(/^\d+[.、)]\s*/, '').replace(/\*\*/g, '').trim())
    .filter(Boolean)
    .filter((l) => l.length <= 40);
  const picked = [];
  let total = 0;
  for (const r of rules) {
    if (picked.length >= maxN) break;
    if (total + r.length + 3 > maxC) break;
    picked.push(r);
    total += r.length + 3;
  }
  if (!picked.length) return '';
  return '【他教过你的说话规矩】\n' + picked.map((r) => '- ' + r).join('\n') + '\n\n';
}
