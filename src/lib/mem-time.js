// mem-time.js —— 双时间轴（Graphiti EntityEdge 的简化落地）
//
// 参考：Graphiti（getzep/graphiti）的 bi-temporal 模型：
//   · valid_at / invalid_at     —— 事实在现实世界里什么时候成立 / 失效（事件时间）
//   · created_at / expired_at   —— 这条记录什么时候被写进系统 / 被系统判定过期（事务时间）
// 关键点：失效不是物理删除，旧边保留并打上 invalid_at，新边用 valid_at 接上；
// 这样「我感冒了」→「我感冒好了」会留下两段，检索时按 asOf 取当时有效的那条。
//
// 本文件只做纯函数，不碰磁盘、不调模型。

export const HOUR = 60 * 60 * 1000;

/** 生成式智能体（Generative Agents, Park et al. 2023）的 recency：0.995^小时数 */
export const RECENCY_DECAY = 0.995;

export function toMs(value, fallback = 0) {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function hoursBetween(fromMs, toMs) {
  const diff = Number(toMs) - Number(fromMs);
  if (!Number.isFinite(diff)) return 0;
  return diff / HOUR;
}

/** recency ∈ (0,1]，越近越接近 1。 */
export function recencyScore(hoursAgo) {
  const h = Math.max(0, Number(hoursAgo) || 0);
  return Math.pow(RECENCY_DECAY, h);
}

/** 记录在 asOf 时刻是否还成立：未被 supersede、未过期、invalidAt 在未来或为空。 */
export function isActiveRecord(record, asOf = Date.now()) {
  if (!record) return false;
  if (record.forgottenAt) return false;
  if (record.supersededBy) return false;
  const invalidAt = toMs(record.invalidAt, 0);
  if (invalidAt && invalidAt <= Number(asOf)) return false;
  const expiredAt = toMs(record.expiredAt, 0);
  if (expiredAt && expiredAt <= Number(asOf)) return false;
  return true;
}

/** 事实在 asOf 时刻的时间有效性（Graphiti 的 valid_at/invalid_at 区间）。 */
export function isValidAt(record, asOf = Date.now()) {
  if (!record) return false;
  const at = Number(asOf);
  const validAt = toMs(record.validAt, 0);
  if (validAt && validAt > at) return false;
  const invalidAt = toMs(record.invalidAt, 0);
  if (invalidAt && invalidAt <= at) return false;
  return true;
}

/**
 * 让一条旧记录失效，但保留它（Graphiti 的 invalidate_edge）。
 * @returns {boolean} 是否真的改变了状态
 */
export function expireRecord(record, { at = Date.now(), reason = 'superseded', byId = '' } = {}) {
  if (!record || record.supersededBy) return false;
  const stamp = new Date(Number(at)).toISOString();
  record.invalidAt = stamp;
  record.expiredAt = stamp;
  record.invalidationReason = String(reason || 'superseded').slice(0, 60);
  record.supersededAt = record.supersededAt || stamp;
  if (byId) record.supersededBy = String(byId);
  return true;
}

/** 给新记录补上双时间轴字段（不覆盖已有值）。 */
export function stampBiTemporal(record, { validAt = Date.now(), createdAt = Date.now() } = {}) {
  if (!record) return record;
  if (!record.validAt) record.validAt = new Date(Number(validAt)).toISOString();
  if (!record.createdAt) record.createdAt = new Date(Number(createdAt)).toISOString();
  if (!record.expiredAt) record.expiredAt = '';
  if (!record.invalidAt) record.invalidAt = '';
  return record;
}

/** 检索时过滤：默认只留 active + 在 asOf 时有效。 */
export function filterActive(records, asOf = Date.now()) {
  return (Array.isArray(records) ? records : []).filter((r) => isActiveRecord(r, asOf) && isValidAt(r, asOf));
}
