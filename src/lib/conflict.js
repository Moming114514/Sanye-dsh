// src/lib/conflict.js
// 四级冲突系统 —— 逐条翻译自 Artemis（skills/behavior-engine/conflict.py, 210 行）
// 原文件注释：Level 0 无冲突 / 1 小别扭 / 2 闹脾气 / 3 严重冷战 / 4 拉黑
// 差异说明：原版输入是 mood 六轴 delta（annoyance/cringe/interest/attraction/trust），
//          我们只有他一句话 + 关系值增减，故把六轴映射成显式 trigger（见 classifyText）。
// 其余结构、等级阈值（8/15/25/85+70）、冷处理时长公式、history 结构、prompt 片段措辞保持原样。

import fs from 'node:fs';
import path from 'node:path';

export const LEVELS = ['无', '小别扭', '闹脾气', '严重冷战', '拉黑'];

/** 冲突触发词 → 六轴等价 delta（原版由 mood 引擎给出，我们按文本判） */
const HARD = /(滚|别碰我|不要你|讨厌你|烦死了|闭嘴|分手|不想理你|恶心|废物|你走)/;
const MID = /(随便|不耐烦|没意思|算了|你又不|总是|从来不|你根本)/;
const SOFT = /(对不起|我错了|别生气|不生气|哄你|抱抱|亲亲|我陪你|我听着|别走)/;

function nowIso() { return new Date().toISOString(); }
function t(iso) { const n = Date.parse(String(iso || '')); return Number.isFinite(n) ? n : 0; }

export function defaultConflict() {
  return { level: 0, since: null, reason: null, cold_until: null, history: [], lastAt: null };
}

export function readConflict(stateDir) {
  try {
    const p = path.join(stateDir, 'conflict.json');
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    return { ...defaultConflict(), ...(j || {}) };
  } catch { return defaultConflict(); }
}

export function saveConflict(stateDir, st) {
  try {
    fs.mkdirSync(stateDir, { recursive: true });
    fs.writeFileSync(path.join(stateDir, 'conflict.json'), JSON.stringify(st, null, 2));
  } catch { /* 忽略 */ }
}

/** ← conflict.py:14 active_conflict */
export function activeConflict(conflict, now = Date.now()) {
  const cut = t(conflict && conflict.cold_until);
  return { active: Number(conflict?.level || 0) > 0, cold_active: cut > now };
}

/** 把一句话判成 delta（替代原版 mood 六轴） */
export function classifyText(text) {
  const s = String(text || '');
  if (HARD.test(s)) return { annoyance: 26, cringe: 8, interest: -10 };   // trigger ≈ 44 → L2/L3
  if (MID.test(s)) return { annoyance: 12, cringe: 4, interest: -3 };     // trigger ≈ 19 → L1/L2
  if (SOFT.test(s)) return { annoyance: -10, cringe: -4, interest: 6, trust: 8, attraction: 4 };
  return { annoyance: 0, cringe: 0, interest: 0 };
}

/** ← conflict.py:39 escalate_from_mood（阈值 25/15/8、时长公式、L4 综合条件照抄） */
export function escalate(current, delta, score = {}, incomingText = '', rnd = Math.random) {
  const ann = Number(delta.annoyance || 0);
  const cr = Number(delta.cringe || 0);
  const interestDrop = -Number(delta.interest || 0);
  const trigger = ann + cr + interestDrop;

  let newLevel = Number(current.level || 0);
  let coldHours = 0;
  let reason = null;

  if (trigger >= 25 || Number(score.annoyance || 0) > 70) {
    newLevel = Math.max(newLevel, 3); coldHours = 24 + rnd() * 24; reason = '严重负面情绪爆发';
  } else if (trigger >= 15) {
    newLevel = Math.max(newLevel, 2); coldHours = 4 + rnd() * 12; reason = '明显不悦';
  } else if (trigger >= 8) {
    newLevel = Math.max(newLevel, 1); coldHours = 0.5 + rnd() * 2; reason = '轻微不适';
  }

  if (Number(score.annoyance || 0) > 85 && Number(score.cringe || 0) > 70 && Number(score.interest || 0) < -30) {
    newLevel = 4; coldHours = Math.max(coldHours, 48 + rnd() * 48); reason = '拉黑/删好友';
  }

  if (newLevel === Number(current.level || 0) && newLevel === 0) return current;

  const next = { ...current };
  if (newLevel > Number(current.level || 0)) {
    const now = nowIso();
    next.level = newLevel;
    if (!next.since) next.since = now;
    next.reason = reason || next.reason || null;
    if (coldHours > 0) {
      const cut = new Date(Date.now() + coldHours * 3600 * 1000).toISOString();
      if (!next.cold_until || t(cut) > t(next.cold_until)) next.cold_until = cut;
    }
    next.history = Array.isArray(next.history) ? next.history.slice(-30) : [];
    next.history.push({
      ts: now,
      note: `level ${Number(current.level || 0)}->${newLevel}: ${reason} | "${String(incomingText).slice(0, 60)}"`,
      delta_level: newLevel - Number(current.level || 0),
    });
    next.lastAt = now;
  }
  return next;
}

/** ← conflict.py:120 soften_from_mood（positive>=12 降一级；冷处理剩一半） */
export function soften(current, delta) {
  const positive = Number(delta.attraction || 0) + Number(delta.trust || 0) + Number(delta.interest || 0);
  if (positive < 12 || Number(current.level || 0) === 0) return current;

  const next = { ...current };
  next.level = Math.max(0, Number(current.level || 0) - 1);
  if (next.level === 0) {
    next.cold_until = null; next.since = null; next.reason = null;
  } else if (next.cold_until) {
    const remain = Math.max(0, t(next.cold_until) - Date.now());
    if (remain > 0) next.cold_until = new Date(Date.now() + remain / 2).toISOString();
  }
  next.history = Array.isArray(next.history) ? next.history.slice(-30) : [];
  next.history.push({ ts: nowIso(), note: `softened to level ${next.level} (positive ${positive.toFixed(0)})`, delta_level: next.level - Number(current.level || 0) });
  next.lastAt = nowIso();
  return next;
}

/** 一步处理：先看是否在哄，再决定升级/降温 */
export function stepConflict(current, text) {
  const d = classifyText(text);
  const isSoft = SOFT.test(String(text || ''));
  if (isSoft) {
    const after = soften(current, d);
    return { state: after, action: after.level !== current.level ? 'soften' : 'none' };
  }
  const after = escalate(current, d, {}, text);
  return { state: after, action: after.level !== current.level ? 'escalate' : 'none' };
}

/** ← conflict.py:171 conflict_prompt_fragment（措辞按三叶第一人称改写，等级逻辑不动） */
export function conflictPromptFragment(conflict, now = Date.now()) {
  const ac = activeConflict(conflict, now);
  if (!ac.active) return '';
  const level = Number(conflict.level || 0);
  const hoursLeft = conflict.cold_until ? Math.max(0, Math.round((t(conflict.cold_until) - now) / 3600000)) : 0;
  const lines = [`【你正在生气】程度：${LEVELS[level] || level}`];
  if (conflict.reason) lines.push(`因为：${conflict.reason}`);
  if (ac.cold_active) {
    if (level >= 3) lines.push(`还在冷着（约 ${hoursLeft} 小时）。回得极短：嗯、随便、累。不要主动、不要撒娇、不要长句。`);
    else lines.push(`还有点不痛快（约 ${hoursLeft} 小时）。可以回，但话少、不贴人、不主动起话头。`);
  } else {
    lines.push('气快消了，可以慢慢缓过来，但别当没发生过——要他自己提一句才算翻篇。');
  }
  lines.push('规则：不许假装没生气，也不许演苦情；他要哄你可以松动，但别一秒就软。');
  return lines.join('\n');
}

/** 冷处理期回复长度/主动性闸（新增，原版无） */
export function conflictReplyGuard(conflict, now = Date.now()) {
  const ac = activeConflict(conflict, now);
  const level = Number(conflict.level || 0);
  if (!ac.active) return { maxChars: 0, noProactive: false, cold: false };
  if (level >= 3) return { maxChars: 40, noProactive: true, cold: ac.cold_active };
  if (level === 2) return { maxChars: 90, noProactive: true, cold: ac.cold_active };
  return { maxChars: 140, noProactive: false, cold: ac.cold_active };
}
