import type { RunModel } from './models.js';

export interface ThinkingOption {
  level: string | null;
  profile?: string;
}

// Recognized levels in display order. The Agent determines which are selectable.
const order = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];

// Match ResourceIdSchema and the writable Thinking pairs in chat-controls.ts.
// The catalog still decides which of those pairs are offered for this model.
export function validModelRef(ref: unknown): boolean {
  return ref === null || (typeof ref === 'string' && /^[a-zA-Z0-9-]{16,128}$/.test(ref));
}

export function validThinkingPair(level: string | null, profile?: string | null): boolean {
  if (level === null) return profile == null;
  if (!order.includes(level)) return false;
  if (profile == null || profile === 'responses-effort-v1') return true;
  if (profile === 'messages-adaptive-v1') return level !== 'minimal';
  if (profile === 'messages-budget-v1') return level !== 'xhigh' && level !== 'max';
  return false;
}

// The catalog has its own version, independent of the Work chat capability.
// Check the data used for selection and submission before publishing it.
export function validChatCatalog(value: Record<string, unknown>): boolean {
  const version = value.contractVersion;
  if (typeof version !== 'number' || ![1, 2, 3, 4, 5].includes(version) ||
      value.availability !== 'available' || typeof value.checkedAt !== 'string' || !value.checkedAt ||
      !Array.isArray(value.models) || value.models.length > 256) return false;
  if (value.unavailableModels !== undefined && (!Array.isArray(value.unavailableModels) ||
      !value.unavailableModels.every(model => model && validModelRef(model.modelRef)))) return false;

  const validLevels = (levels: unknown): levels is string[] =>
    Array.isArray(levels) && levels.length > 0 && new Set(levels).size === levels.length && levels.every(level => order.includes(level));
  const validModel = (model: RunModel) => {
    if (!model || ![model.label, model.provider, model.model].every(field => typeof field === 'string' && field.trim()) ||
        !validModelRef(model.modelRef)) return false;
    const { thinkingLevels: levels, defaultThinkingLevel: initial, compatibleThinkingProfiles: profiles } = model;
    if (profiles !== undefined) {
      const minimumVersion = model.thinkingAvailability === 'unknown' ? 4 : 5;
      if (version < minimumVersion || !Array.isArray(profiles) || !profiles.length || profiles.length > 2) return false;
      if (!profiles.every(p => p && typeof p.profile === 'string' && validLevels(p.levels) &&
          p.levels.every((level: string) => validThinkingPair(level, p.profile)))) return false;
    }
    if (model.thinkingAvailability === 'unknown') {
      return version >= 3 && Array.isArray(levels) && !levels.length && initial === null && (version === 3 || !!profiles);
    }
    return model.thinkingAvailability === undefined && validLevels(levels) && typeof initial === 'string' && levels.includes(initial);
  };
  const fallback = value.defaultModel;
  return (fallback === null ? version !== 1 : validModel(fallback as RunModel)) && value.models.every(validModel);
}

export function thinkingOptions(model: RunModel | undefined, capability: number, retained?: ThinkingOption): ThinkingOption[] {
  if (!model || capability !== 5) return [];
  const options = new Map<string | null, ThinkingOption>();
  if (model.thinkingAvailability === 'unknown') options.set(null, { level: null });
  for (const level of model.thinkingLevels ?? []) options.set(level, { level });
  for (const mapping of model.compatibleThinkingProfiles ?? []) {
    for (const level of mapping.levels) {
      if (!options.has(level)) options.set(level, { level, profile: mapping.profile });
    }
  }
  if (retained && !options.has(retained.level)) options.set(retained.level, { ...retained });
  return [...options.values()].sort((a, b) => {
    const rank = (level: string | null) => level === null ? -1 : order.indexOf(level) < 0 ? order.length : order.indexOf(level);
    return rank(a.level) - rank(b.level);
  });
}
