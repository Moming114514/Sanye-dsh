/**
 * 群「完全不看」与三档「怎么回」的纯逻辑，bridge 与面板 server 共用。
 */
export function ignoredGroup(cfg, gid) {
  const list = Array.isArray(cfg?.socialV2?.ignoreGroups) ? cfg.socialV2.ignoreGroups : [];
  const g = String(gid ?? '');
  return g !== '' && list.some((x) => String(x ?? '') === g);
}

export function groupModeSettings(mode) {
  if (mode === 'ignore') return { ignore: true, wake: null };
  if (mode === 'normal') {
    return {
      ignore: false,
      wake: { mode: 'active', triggers: { atMention: true, nameMention: true, poke: true, anyMessage: true, question: true, probability: 0.05 } },
    };
  }
  if (mode === 'called') {
    return {
      ignore: false,
      wake: { mode: 'active', triggers: { atMention: true, nameMention: true, poke: true, anyMessage: false, question: false, probability: 0 } },
    };
  }
  return null;
}
