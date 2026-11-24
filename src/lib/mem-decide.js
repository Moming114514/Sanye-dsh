// mem-decide.js —— 记忆写入决策（mem0 的抽取 + ADD/UPDATE/DELETE/NONE）
//
// 算法来源：mem0（mem0ai/mem0）的 memory manager。
//   · FACT_RETRIEVAL_PROMPT：从对话里抽“事实”，保留日期、去掉寒暄与提问。
//   · DEFAULT_UPDATE_MEMORY_PROMPT + get_update_memory_messages：把新事实和已有记忆一起给模型，
//     让它对每条新事实做 ADD / UPDATE / DELETE / NONE 四选一，返回 JSON。
// 这里只搬 prompt 协议和决策逻辑，不搬 mem0 的向量库适配、宿主服务、遥测。
//
// 双时间轴由 mem-time.js 负责；本文件不直接写文件。

import { expireRecord, stampBiTemporal, isActiveRecord } from './mem-time.js';

const iso = (ms) => new Date(Number(ms)).toISOString();

/** mem0 的事实抽取 prompt（节选核心约束，保持其语义）。 */
export const FACT_RETRIEVAL_PROMPT = `You are a Personal Information Organizer, specialized in accurately storing facts, user memories, and preferences.
Extract the facts from the conversation. Each fact must be a short, self-contained statement that makes sense without the conversation.
Rules:
1. Keep dates and times exactly as stated; if a fact happened on a date, put the date inside the fact text.
2. Do not store questions as facts. "你还记得星期三吗" is a question, not a fact.
3. Do not store greetings, filler, or the assistant's own speculation.
4. Prefer durable facts: preferences, relationships, events, plans, states (e.g. being sick / recovered), and commitments.
5. Output JSON only: {"facts": ["...", "..."]}`;

/** mem0 的更新决策 prompt（ADD / UPDATE / DELETE / NONE）。 */
export const DEFAULT_UPDATE_MEMORY_PROMPT = `You are a smart memory manager which controls the memory of a system.
You can perform four operations: (1) ADD a new memory, (2) UPDATE an existing memory, (3) DELETE an existing memory, (4) NONE (do nothing).

Compare the newly extracted facts with the existing memories:
- ADD: the fact is new and not covered by any existing memory.
- UPDATE: the fact refines or changes an existing memory (e.g. "感冒了" -> "感冒好了"). Put the old text in "old_memory".
- DELETE: the fact directly contradicts an existing memory and the old one should no longer be used.
- NONE: the fact is already covered, or it is a duplicate / question / filler.

Return JSON only:
{"memory": [{"id": "<existing id or new>", "text": "<fact>", "event": "ADD|UPDATE|DELETE|NONE", "old_memory": "<optional>"}]}
For ADD use "id": "new". Never invent ids that are not in the existing list.`;

/** 组装 mem0 的 get_update_memory_messages 风格消息。 */
export function buildUpdateMemoryMessages({ oldMemories = [], facts = [], today = new Date().toISOString().slice(0, 10) } = {}) {
  const existing = (Array.isArray(oldMemories) ? oldMemories : [])
    .filter((m) => m && m.id && m.text)
    .map((m) => `- id=${m.id}: ${String(m.text).replace(/\s+/g, ' ').slice(0, 160)}`)
    .join('\n') || '(none)';
  const fresh = (Array.isArray(facts) ? facts : []).map((f, i) => `${i + 1}. ${String(f).trim()}`).join('\n') || '(none)';
  const user = `Today is ${today}.

Existing memories:
${existing}

New facts extracted from the conversation:
${fresh}

Decide ADD / UPDATE / DELETE / NONE for each new fact, following the rules. Return JSON only.`;
  return [
    { role: 'system', content: DEFAULT_UPDATE_MEMORY_PROMPT },
    { role: 'user', content: user },
  ];
}

/** 从模型输出里抠出 JSON 数组（容忍 ```json 围栏、前后废话）。 */
export function parseMemoryOps(raw) {
  const text = String(raw || '').trim();
  if (!text) return [];
  const candidates = [];
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) candidates.push(fence[1]);
  candidates.push(text);
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) candidates.push(text.slice(start, end + 1));
  for (const c of candidates) {
    try {
      const parsed = JSON.parse(c);
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.memory) ? parsed.memory : parsed.memories);
      if (!Array.isArray(list)) continue;
      return list
        .filter((op) => op && typeof op === 'object')
        .map((op) => ({
          id: String(op.id ?? 'new'),
          text: String(op.text ?? '').trim(),
          event: String(op.event ?? op.action ?? 'NONE').toUpperCase(),
          oldMemory: String(op.old_memory ?? op.oldMemory ?? '').trim(),
        }))
        .filter((op) => op.text || op.event === 'DELETE' || op.event === 'NONE');
    } catch { /* try next candidate */ }
  }
  return [];
}

function defaultCreateRecord(input) {
  const now = Date.now();
  return stampBiTemporal({
    id: `mem_test_${Math.random().toString(36).slice(2, 8)}`,
    text: String(input.text || '').trim(),
    title: String(input.title || input.text || '').slice(0, 80),
    key: String(input.key || ''),
    tags: Array.isArray(input.tags) ? input.tags : [],
    importance: Number(input.importance) || 60,
    createdAt: new Date(now).toISOString(),
    lastSeenAt: new Date(now).toISOString(),
    supersededBy: '',
    supersededAt: '',
    invalidAt: '',
    expiredAt: '',
  }, { validAt: input.validAt || now, createdAt: now });
}

/**
 * 把决策应用到记忆卡。
 * @returns {{added:number, updated:number, deleted:number, none:number, skipped:number}}
 */
export function applyMemoryOps(card, ops, { now = Date.now(), validAt = now, createRecord = defaultCreateRecord } = {}) {
  const stats = { added: 0, updated: 0, deleted: 0, none: 0, skipped: 0 };
  const records = card && Array.isArray(card.records) ? card.records : [];
  const today = new Date(Number(now)).toISOString().slice(0, 10);
  for (const op of Array.isArray(ops) ? ops : []) {
    const event = String(op.event || 'NONE').toUpperCase();
    if (event === 'NONE' || !event) { stats.none += 1; continue; }
    const target = records.find((r) => r && r.id === op.id) || null;

    if (event === 'ADD' || (event === 'UPDATE' && !target)) {
      const text = String(op.text || '').trim();
      if (!text) { stats.skipped += 1; continue; }
      const dup = records.find((r) => isActiveRecord(r, now) && String(r.text || '').trim() === text);
      if (dup) { stats.none += 1; continue; }
      const rec = createRecord({
        text,
        title: text.slice(0, 60),
        key: `mem0:${today}:${stats.added + 1}:${text.slice(0, 12)}`,
        importance: 70,
        tags: ['mem0'],
        validAt,
      });
      if (!rec) { stats.skipped += 1; continue; }
      stampBiTemporal(rec, { validAt, createdAt: now });
      records.push(rec);
      stats.added += 1;
      continue;
    }

    if (!target) { stats.skipped += 1; continue; }

    if (event === 'UPDATE') {
      if (target.pinned || target.isInitial) { stats.skipped += 1; continue; }
      const text = String(op.text || '').trim();
      if (!text) { stats.skipped += 1; continue; }
      const history = Array.isArray(target.history) ? target.history : [];
      history.push({ text: target.text, at: new Date(Number(now)).toISOString(), event: 'UPDATE' });
      target.history = history.slice(-10);
      target.text = text;
      target.updatedAt = new Date(Number(now)).toISOString();
      target.lastSeenAt = iso(now);
      if (validAt) target.validAt = iso(validAt);
      stats.updated += 1;
      continue;
    }

    if (event === 'DELETE') {
      if (target.pinned || target.isInitial) { stats.skipped += 1; continue; }
      const changed = expireRecord(target, { at: now, reason: 'mem0-delete', byId: `mem0:${today}` });
      if (changed) stats.deleted += 1; else stats.none += 1;
      continue;
    }

    stats.skipped += 1;
  }
  return stats;
}
