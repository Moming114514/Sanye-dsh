// RELATION v2（2026-11-23）
// 算法来源：EmotionAI-Pro/relationship_manager.py 的 DynamicWeightManager（MIT）
//   STAGE_CONFIGS        ← 原文件 11-56 行
//   calculate_stage      ← 59-73
//   _calculate_raw_composite ← 76-83
//   _get_stage_by_score（滞后 5 点） ← 86-111
//   _check_transition_status / _calculate_needed_intimacy / _calculate_transition_progress ← 114-177
//   get_stage_weights（过渡期 boost 归一化） ← 180-199
//   calculate_composite_score ← 202-208
//   get_stage_info（含负好感三档） ← 211-277
//   apply_transition_benefits ← 280-297
// 只做翻译与本地化（snake_case→camelCase、字典→对象），未改阈值、未改公式。
// 我们另加的只有两件：状态持久化（state/relation.json）与「注入给模型的一句话」。
import fs from 'node:fs';
import path from 'node:path';

const STAGE_CONFIGS = {
  INITIAL: {
    name: '初识期',
    description: '好感驱动，建立吸引',
    favorWeight: 0.7,
    intimacyWeight: 0.3,
    favorRange: [0, 40],
    intimacyRange: [0, 30],
    compositeThreshold: 25,
    transitionBuffer: 3,
    intimacyBoostFactor: 4.0,
  },
  DEEPENING: {
    name: '深化期',
    description: '互动平衡，共同成长',
    favorWeight: 0.5,
    intimacyWeight: 0.5,
    favorRange: [40, 70],
    intimacyRange: [30, 60],
    compositeThreshold: 55,
    transitionBuffer: 5,
    intimacyBoostFactor: 3.6,
  },
  COMMITMENT: {
    name: '承诺期',
    description: '亲密主导，根基稳固',
    favorWeight: 0.3,
    intimacyWeight: 0.7,
    favorRange: [70, 90],
    intimacyRange: [60, 85],
    compositeThreshold: 80,
    transitionBuffer: 7,
    intimacyBoostFactor: 3.0,
  },
  SYMBIOSIS: {
    name: '共生期',
    description: '完全融合，不分彼此',
    favorWeight: 0.5,
    intimacyWeight: 0.5,
    favorRange: [90, 100],
    intimacyRange: [85, 100],
    compositeThreshold: 95,
    transitionBuffer: 10,
    intimacyBoostFactor: 1.0,
  },
};

const STAGE_VALUES = { INITIAL: 0, DEEPENING: 1, COMMITMENT: 2, SYMBIOSIS: 3 };

function stateDir() {
  return process.env.DSH_STATE_DIR || path.join(process.env.HOME || process.env.USERPROFILE || '.', '.dsh', 'surfcore', 'state');
}

export function relationPath() {
  return path.join(stateDir(), 'relation.json');
}

const DEFAULT = { favor: 88, intimacy: 78, previousStage: 'COMMITMENT', previousComposite: 81, events: [], lastTouch: 0 };

export function readRelation() {
  try {
    const j = JSON.parse(fs.readFileSync(relationPath(), 'utf8'));
    return {
      ...DEFAULT,
      ...j,
      events: Array.isArray(j.events) ? j.events : [],
      favor: Number(j.favor ?? DEFAULT.favor),
      intimacy: Number(j.intimacy ?? DEFAULT.intimacy),
    };
  } catch {
    return { ...DEFAULT };
  }
}

function writeRelation(state) {
  try {
    fs.mkdirSync(path.dirname(relationPath()), { recursive: true });
    fs.writeFileSync(relationPath(), JSON.stringify(state, null, 2), 'utf8');
  } catch {}
}

// ← _calculate_raw_composite（76-83）
function rawComposite(state) {
  const preStage = getStageByScore(state.favor * 0.6 + state.intimacy * 0.4, state);
  const cfg = STAGE_CONFIGS[preStage];
  return state.favor * cfg.favorWeight + state.intimacy * cfg.intimacyWeight;
}

// ← _get_stage_by_score（86-111）滞后 5 点
function getStageByScore(composite, state) {
  const prevStage = state.previousStage || 'INITIAL';
  let rawTarget;
  if (composite >= STAGE_CONFIGS.SYMBIOSIS.compositeThreshold) rawTarget = 'SYMBIOSIS';
  else if (composite >= STAGE_CONFIGS.COMMITMENT.compositeThreshold) rawTarget = 'COMMITMENT';
  else if (composite >= STAGE_CONFIGS.DEEPENING.compositeThreshold) rawTarget = 'DEEPENING';
  else rawTarget = 'INITIAL';

  const up = STAGE_CONFIGS[rawTarget].compositeThreshold;
  const down = up - 5;
  const use = STAGE_VALUES[rawTarget] > (STAGE_VALUES[prevStage] ?? 0) ? up : down;
  if (composite < use) return prevStage;
  return rawTarget;
}

// ← _calculate_needed_intimacy（150-166）
function neededIntimacy(state, targetCfg, protectedScore) {
  const iw = targetCfg.intimacyWeight;
  if (iw === 0) return 0;
  let need = (protectedScore - state.favor * targetCfg.favorWeight) / iw;
  need = Math.max(0, Math.min(100, need));
  need = Math.trunc(need);
  return Math.max(0, need - state.intimacy);
}

// ← _calculate_transition_progress（169-177）
function transitionProgress(state, need) {
  if (need <= 0) return 100;
  const target = state.intimacy + need;
  return Math.min(100, target > 0 ? (state.intimacy / target) * 100 : 0);
}

// ← _check_transition_status（114-147）
function transitionInfo(state, prevStage, targetStage, prevComposite, composite) {
  const info = {
    isTransitioning: false,
    fromStage: prevStage,
    toStage: targetStage,
    protectedComposite: composite,
    intimacyBoostActive: false,
    transitionProgress: 0,
    neededIntimacyBoost: 0,
  };
  if (prevStage !== targetStage) {
    info.isTransitioning = true;
    info.protectedComposite = Math.max(composite, prevComposite || 0);
    const targetCfg = STAGE_CONFIGS[targetStage];
    const need = neededIntimacy(state, targetCfg, info.protectedComposite);
    info.neededIntimacyBoost = need;
    info.intimacyBoostActive = need > 0;
    info.transitionProgress = transitionProgress(state, need);
  }
  return info;
}

// ← calculate_stage（59-73）
export function calculateStage(state) {
  const composite = rawComposite(state);
  const prevStage = state.previousStage || 'INITIAL';
  const prevComposite = Number(state.previousComposite || 0);
  const target = getStageByScore(composite, state);
  return { target, composite, transition: transitionInfo(state, prevStage, target, prevComposite, composite) };
}

// ← get_stage_weights（180-199）
export function stageWeights(state) {
  if (state.favor < 0) return { favorWeight: 1.0, intimacyWeight: 0.0 };
  const { target, transition } = calculateStage(state);
  const cfg = STAGE_CONFIGS[target];
  if (transition.intimacyBoostActive) {
    const bf = cfg.intimacyBoostFactor;
    const total = cfg.favorWeight + cfg.intimacyWeight * bf;
    return { favorWeight: cfg.favorWeight / total, intimacyWeight: (cfg.intimacyWeight * bf) / total };
  }
  return { favorWeight: cfg.favorWeight, intimacyWeight: cfg.intimacyWeight };
}

// ← calculate_composite_score（202-208）
export function compositeScore(state) {
  if (state.favor < 0) return state.favor;
  return calculateStage(state).transition.protectedComposite;
}

// ← _get_negative_favor_stage_info（247-277）
function negativeFavorInfo(state) {
  const f = state.favor;
  let stageName;
  let description;
  let progress;
  if (f >= -30) {
    stageName = '冷淡期';
    description = '关系冷淡，需要修复';
    progress = Math.max(0, ((f + 30) / 30) * 100);
  } else if (f >= -70) {
    stageName = '反感期';
    description = '存在反感情绪';
    progress = Math.max(0, ((f + 70) / 40) * 100);
  } else {
    stageName = '敌对期';
    description = '关系敌对';
    progress = 0;
  }
  return {
    stage: null,
    stageName,
    description,
    favorWeight: 1.0,
    intimacyWeight: 0.0,
    compositeScore: f,
    nextStageThreshold: 0,
    progressToNext: progress,
    isTransitioning: false,
    transitionProgress: 0,
    intimacyBoostActive: false,
    neededIntimacyBoost: 0,
  };
}

// ← get_stage_info（211-244）
export function stageInfo(state) {
  if (state.favor < 0) return negativeFavorInfo(state);
  const { target, transition } = calculateStage(state);
  const cfg = STAGE_CONFIGS[target];
  const w = stageWeights(state);
  const score = compositeScore(state);
  const progress = Math.max(0, Math.min(100, (score / cfg.compositeThreshold) * 100));
  const info = {
    stage: target,
    stageName: cfg.name,
    description: cfg.description,
    favorWeight: w.favorWeight,
    intimacyWeight: w.intimacyWeight,
    compositeScore: score,
    nextStageThreshold: cfg.compositeThreshold,
    progressToNext: progress,
    isTransitioning: transition.isTransitioning,
    transitionProgress: transition.transitionProgress,
    intimacyBoostActive: transition.intimacyBoostActive,
    neededIntimacyBoost: transition.neededIntimacyBoost,
  };
  state.previousStage = target;
  state.previousComposite = score;
  return info;
}

// ← apply_transition_benefits（280-297）：过渡期把亲密增量放大
function applyTransitionBenefits(state, updates) {
  const { target, transition } = calculateStage(state);
  if (transition.intimacyBoostActive) {
    const bf = STAGE_CONFIGS[target].intimacyBoostFactor;
    if (updates.intimacy) updates.intimacy = Math.trunc(updates.intimacy * bf);
  }
  return updates;
}

// 我们自己的持久化与调用入口
export function bumpRelation(favorDelta = 0, intimacyDelta = 0, reason = '') {
  const now = Date.now();
  const state = readRelation();
  const before = { favor: state.favor, intimacy: state.intimacy };
  const applied = applyTransitionBenefits(state, { favor: favorDelta, intimacy: intimacyDelta });
  state.favor = Math.max(-100, Math.min(100, state.favor + (applied.favor || 0)));
  state.intimacy = Math.max(0, Math.min(100, state.intimacy + (applied.intimacy || 0)));
  state.lastTouch = now;
  const info = stageInfo(state);
  state.events.push({ at: now, reason: String(reason || ''), from: before, to: { favor: state.favor, intimacy: state.intimacy }, stage: info.stage });
  if (state.events.length > 500) state.events = state.events.slice(-500);
  writeRelation(state);
  return { ...info, favor: state.favor, intimacy: state.intimacy, events: state.events.slice(-5) };
}

// 呈现层：把阶段翻成她该有的口吻（这一句是我们写的，不是原库的）
const TONE_BY_STAGE = {
  INITIAL: '还没熟，客气、慢半拍，别黏',
  DEEPENING: '在熟起来，会主动找话、会开玩笑，身体上还不主动',
  COMMITMENT: '已经是自己人了，会撒娇、会主动靠近，被碰不躲',
  SYMBIOSIS: '不分彼此，主动要、不设防，只真不舒服才停',
};

export function relationLine() {
  const state = readRelation();
  const info = stageInfo(state);
  writeRelation(state);
  if (!info.stage) {
    return `【我们的关系】${info.stageName}——${info.description}，先把他哄回来再谈亲近`;
  }
  const tone = TONE_BY_STAGE[info.stage] || '';
  const boost = info.intimacyBoostActive ? `（过渡中，还差 ${info.neededIntimacyBoost} 点亲密）` : '';
  return `【我们的关系】${info.stageName}${boost}——${tone}`;
}

export function relationStatus() {
  const state = readRelation();
  const info = stageInfo(state);
  return { ...info, favor: state.favor, intimacy: state.intimacy, events: state.events.slice(-10) };
}

export default { readRelation, bumpRelation, relationLine, relationStatus, stageInfo, calculateStage, stageWeights, compositeScore, STAGE_CONFIGS };

// ── INTIMATE_STANCE（2026-11-24）───────────────────────────────────
// 关系只决定「这次她的反应」，不决定「能不能做」。
//   INITIAL（初识）    accept 0.15 —— 大多会挡，但偶尔会心软；挡了要掉分
//   DEEPENING（深化）  accept 0.50 —— 犹豫、要个理由、给条件
//   COMMITMENT（承诺） accept 0.85 —— 半推半就、嘴上凶身体软
//   SYMBIOSIS（共生）  accept 0.97 —— 直接接住，会回手
// 同一场（10 分钟）只投一次骰子，避免她每句话都在变脸。
const STANCE_TTL_MS = 10 * 60 * 1000;
const STANCE_MAP = {
  INITIAL: {
    accept: 0.15,
    label: '防备',
    rule: '你们还没到那一步，但他今天要往下走，你这次没挡住：躲了一下、手挡了一下，最后还是让了，但整个过程都带着"这不对"的犹疑；尺度收到最轻，重点写犹疑和他的反应，不要写具体动作。',
    denyRule: '你们还没到那一步。他动手的时候，你的第一反应是躲、是把手按住、是问一句「我们这样算什么」；嘴上可以软，但不会顺着往下；他一再逼，你会冷下来。**这一轮不要写任何性描写**，只写你的躲、你的手和那句问话，20~80 字。',
    deny: ['你把我的手按住了，没往下走', '（偏开脸）……我们还没到这一步。', '别急。先说你到底想怎样。'],
  },
  DEEPENING: {
    accept: 0.5,
    label: '犹豫',
    rule: '你有点想，但还端着：让他先给个说法、先陪你一会儿才肯动；嘴上讨价还价，身体半推半就，尺度收着，先写犹豫和条件。',
    denyRule: '你有点想但还端着。他来得太快，你会把手抵住、要个说法（「你总得先让我知道你是认真的」），把节奏拖下去。**这一轮不写性描写**，只写你抵住的手和那句条件，20~80 字。',
    deny: ['（手抵在他胸口，没真推）你先陪我坐一会儿。', '这么急……你总得先让我知道你是认真的。', '（转过身，声音低）……说清楚。'],
  },
  COMMITMENT: {
    accept: 0.85,
    label: '半推半就',
    rule: '嘴上凶、身体软：会哼一声、会说「就这一次」，但不真的推；顺着往下写，该有的反应都有。',
    denyRule: '今天你其实没那个心思（累、或者心里有别的事）：会按住他的手说「等我一下」，或者直接说「今天不太行——不是不想」。**这一轮不写性描写**，只写你按住他的手和那句推辞，20~80 字。',
    deny: ['（把脸埋起来）……你等我一下。', '今天不太行……不是不想。'],
  },
  SYMBIOSIS: {
    accept: 0.97,
    label: '接住',
    rule: '直接接住他，会回手、会自己往上贴，甚至先动手；自然、不推辞。',
    denyRule: '今天你身体真的难受（或者心里正堵着）：会直说「今天不行」，但会抱住他、把脸贴过去，说改天补给他。**这一轮不写性描写**，只写你的拒绝和那个抱。',
    deny: ['（愣了一下，还是凑过去）……嗯。'],
  },
};

function stancePath() {
  return path.join(path.dirname(relationPath()), 'intimate-stance.json');
}

function readStanceFile() {
  try { return JSON.parse(fs.readFileSync(stancePath(), 'utf8')) || {}; } catch { return {}; }
}

function writeStanceFile(o) {
  try { fs.writeFileSync(stancePath(), JSON.stringify(o, null, 1), { mode: 0o600 }); } catch {}
}

/**
 * 本场的态度。第一次调用投骰子并缓存 10 分钟；同一场沿用。
 * @returns {{stage:string,label:string,accept:number,accepted:boolean,rule:string,deny:string[]}}
 */
export function intimateStance({ now = Date.now(), force = '' } = {}) {
  const st = readRelation();
  const stage = calculateStage(st).target; // STANCE_STAGE_FIX：calculateStage 返回对象，取 target
  const cfg = STANCE_MAP[stage] || STANCE_MAP.COMMITMENT;
  const prev = readStanceFile();
  const fresh = prev && prev.stage === stage && Number(prev.at) && (now - Number(prev.at)) < STANCE_TTL_MS && typeof prev.accepted === 'boolean';
  let accepted;
  if (force === 'accept') accepted = true;
  else if (force === 'deny') accepted = false;
  else if (fresh) accepted = prev.accepted;
  else accepted = Math.random() < cfg.accept;
  if (!fresh || force) writeStanceFile({ at: now, stage, label: cfg.label, accept: cfg.accept, accepted });
  return {
    stage,
    label: cfg.label,
    accept: cfg.accept,
    accepted,
    rule: accepted ? cfg.rule : cfg.denyRule,
    deny: cfg.deny,
  };
}
