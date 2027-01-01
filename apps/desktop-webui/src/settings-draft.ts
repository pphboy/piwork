export interface SettingsFileInfo {
  path: string;
  size: number;
  editable: boolean;
  reason: string | null;
}

export interface SettingsFacts {
  skills: string[];
  packages: { name: string; enabled: boolean }[];
  agentsMd: string;
}

export interface SettingsDraft {
  /** Saved field snapshot owned by this form, independent of later Core reads. */
  fieldBaseline?: SettingsFacts;
  skills: string[];
  packages: { name: string; enabled: boolean; source?: string }[];
  agents: string;
  /** Loaded editable text for each Skill file, keyed by Skill then path. */
  files: Record<string, Record<string, string>>;
  /** Confirmed saved text for each loaded Skill file. */
  baselines: Record<string, Record<string, string>>;
  /** File metadata returned by the editor read. */
  fileInfo: Record<string, SettingsFileInfo[]>;
}

export interface SettingsPatch {
  addSkills?: string[];
  removeSkills?: string[];
  skillFiles?: { skillName: string; path: string; text: string }[];
  agentsMd?: string;
  packageFlags?: { name: string; enabled: boolean }[];
}

export interface SettingsReadback {
  desired: SettingsFacts;
  files: { skillName: string; path: string; text: string }[];
}

/** PATCH returns the desired settings, without file bytes. Only check the
 * submitted fields so concurrent changes elsewhere can still be observed. */
export function settingsPatchMatchesDesired(patch: SettingsPatch, desired: SettingsFacts): boolean {
  if (patch.addSkills?.some(name => !desired.skills.includes(name))) return false;
  if (patch.removeSkills?.some(name => desired.skills.includes(name))) return false;
  if (patch.skillFiles?.some(file => !desired.skills.includes(file.skillName))) return false;
  if (patch.agentsMd !== undefined && patch.agentsMd !== desired.agentsMd) return false;
  return !patch.packageFlags?.some(flag => desired.packages.find(item => item.name === flag.name)?.enabled !== flag.enabled);
}

/** An unknown write additionally needs the original file bytes on recheck. */
export function settingsPatchMatchesRead(patch: SettingsPatch, read: SettingsReadback): boolean {
  if (!settingsPatchMatchesDesired(patch, read.desired)) return false;
  return !(patch.skillFiles ?? []).some(file => !read.files.some(saved =>
    saved.skillName === file.skillName && saved.path === file.path && saved.text === file.text));
}

export function createSettingsDraft(facts: SettingsFacts, source = 'Saved Work copy'): SettingsDraft { // i18n-exempt: Pi Package source protocol value, not display text
  return {
    fieldBaseline: structuredClone(facts),
    skills: [...facts.skills],
    packages: facts.packages.map((item) => ({ ...item, source })),
    agents: facts.agentsMd,
    files: {},
    baselines: {},
    fileInfo: {},
  };
}

export function applySettingsRead(
  draft: SettingsDraft,
  skillName: string,
  files: SettingsFileInfo[],
  texts: Record<string, string>,
): SettingsDraft {
  const next = structuredClone(draft);
  next.fileInfo[skillName] = files.map((file) => ({ ...file }));
  next.files[skillName] = { ...texts };
  next.baselines[skillName] = { ...texts };
  return next;
}

export function editSettingsFile(draft: SettingsDraft, skillName: string, path: string, text: string): SettingsDraft {
  const next = structuredClone(draft);
  next.files[skillName] = { ...(next.files[skillName] ?? {}), [path]: text };
  return next;
}

/** Cache keys are valid Skill names and relative file paths, including names
 * such as constructor and __proto__. Only own entries are loaded facts. */
export function settingsListedFiles(draft: Pick<SettingsDraft, 'fileInfo'>, skillName: string): SettingsFileInfo[] | undefined {
  return Object.hasOwn(draft.fileInfo, skillName) ? draft.fileInfo[skillName] : undefined;
}
export function settingsLoadedText(draft: Pick<SettingsDraft, 'files' | 'baselines'>, skillName: string, path: string, baseline = false): string | undefined {
  const source = baseline ? draft.baselines : draft.files;
  const files = Object.hasOwn(source, skillName) ? source[skillName] : undefined;
  return files && Object.hasOwn(files, path) ? files[path] : undefined;
}

export function settingsFileDirty(draft: SettingsDraft, skillName: string, path: string): boolean {
  return (settingsLoadedText(draft, skillName, path) ?? '') !== (settingsLoadedText(draft, skillName, path, true) ?? '');
}

export function settingsSkillDirty(draft: SettingsDraft, skillName: string): boolean {
  return Object.keys(draft.files[skillName] ?? {}).some((path) => settingsFileDirty(draft, skillName, path));
}

export function settingsDraftDirty(draft: SettingsDraft, baseline: SettingsFacts): boolean {
  baseline = draft.fieldBaseline ?? baseline;
  if (draft.agents !== baseline.agentsMd) return true;
  if (draft.skills.length !== baseline.skills.length || draft.skills.some((name, index) => name !== baseline.skills[index])) return true;
  const saved = new Map(baseline.packages.map((item) => [item.name, item.enabled]));
  if (draft.packages.length !== baseline.packages.length) return true;
  if (draft.packages.some((item) => saved.get(item.name) !== item.enabled)) return true;
  return draft.skills.some((skill) => settingsSkillDirty(draft, skill));
}

export function buildSettingsPatch(draft: SettingsDraft, baseline: SettingsFacts): SettingsPatch {
  baseline = draft.fieldBaseline ?? baseline;
  const patch: SettingsPatch = {};
  const saved = new Set(baseline.skills);
  const current = new Set(draft.skills);
  const addSkills = draft.skills.filter((name) => !saved.has(name));
  const removeSkills = baseline.skills.filter((name) => !current.has(name));
  if (addSkills.length) patch.addSkills = addSkills;
  if (removeSkills.length) patch.removeSkills = removeSkills;
  const skillFiles: SettingsPatch['skillFiles'] = [];
  for (const [skillName, files] of Object.entries(draft.files)) {
    for (const [path, text] of Object.entries(files)) {
      if (text !== (settingsLoadedText(draft, skillName, path, true) ?? null) && current.has(skillName)) {
        skillFiles.push({ skillName, path, text });
      }
    }
  }
  if (skillFiles.length) patch.skillFiles = skillFiles;
  if (draft.agents !== baseline.agentsMd) patch.agentsMd = draft.agents;
  const packageFlags = draft.packages
    .filter((item) => baseline.packages.find((savedItem) => savedItem.name === item.name)?.enabled !== item.enabled)
    .map((item) => ({ name: item.name, enabled: item.enabled }));
  if (packageFlags.length) patch.packageFlags = packageFlags;
  return patch;
}

export type SettingsAutoSaveTarget =
  | { kind: 'agents' }
  | { kind: 'skill-file'; skillName: string; path: string }
  | { kind: 'package'; name: string };

/** Project one explicitly tracked direct-edit source, never the whole draft.
 * The caller must not pass an agents target for imported content or subsequent
 * edits of that imported draft. `baseline` is the latest confirmed Core facts;
 * the draft's own baseline remains the comparison point for local edits. */
export function buildSettingsAutoSavePatch(draft: SettingsDraft, baseline: SettingsFacts, target: SettingsAutoSaveTarget): SettingsPatch {
  const saved = draft.fieldBaseline ?? baseline;
  if (target.kind === 'agents') {
    return draft.agents === saved.agentsMd ? {} : { agentsMd: draft.agents };
  }
  if (target.kind === 'package') {
    const original = saved.packages.find(item => item.name === target.name);
    const installed = baseline.packages.some(item => item.name === target.name);
    const current = draft.packages.find(item => item.name === target.name);
    return original && installed && current && original.enabled !== current.enabled
      ? { packageFlags: [{ name: current.name, enabled: current.enabled }] } : {};
  }
  const { skillName, path } = target;
  if (!saved.skills.includes(skillName) || !baseline.skills.includes(skillName) || !draft.skills.includes(skillName)) return {};
  if (!settingsListedFiles(draft, skillName)?.some(file => file.path === path && file.editable)) return {};
  const text = settingsLoadedText(draft, skillName, path);
  const original = settingsLoadedText(draft, skillName, path, true);
  return text !== undefined && original !== undefined && text !== original
    ? { skillFiles: [{ skillName, path, text }] } : {};
}

export function settingsPatchEmpty(patch: SettingsPatch): boolean {
  return !patch.addSkills?.length && !patch.removeSkills?.length && !patch.skillFiles?.length &&
    patch.agentsMd === undefined && !patch.packageFlags?.length;
}

/** Confirms only the captured file targets. The adapter updates the saved
 * skill/package/AGENTS baseline, so a late response never overwrites edits
 * made after the request was submitted. */
export function confirmSettingsPatch(draft: SettingsDraft, patch: SettingsPatch): SettingsDraft {
  const next = structuredClone(draft);
  if (next.fieldBaseline) {
    const baseline = next.fieldBaseline;
    baseline.skills = baseline.skills.filter(name => !patch.removeSkills?.includes(name));
    for (const name of patch.addSkills ?? []) if (!baseline.skills.includes(name)) baseline.skills.push(name);
    if (patch.agentsMd !== undefined) baseline.agentsMd = patch.agentsMd;
    for (const flag of patch.packageFlags ?? []) {
      const item = baseline.packages.find(item => item.name === flag.name);
      if (item) item.enabled = flag.enabled;
      else baseline.packages.push({ ...flag });
    }
  }
  for (const file of patch.skillFiles ?? []) {
    next.baselines[file.skillName] = { ...(next.baselines[file.skillName] ?? {}), [file.path]: file.text };
  }
  return next;
}

/** Refresh untouched form fields without turning a stale value into an edit.
 * Changed groups keep their own baseline until their captured patch confirms. */
export function rebaseSettingsDraft(draft: SettingsDraft, latest: SettingsFacts): SettingsDraft {
  const next = structuredClone(draft);
  const baseline = draft.fieldBaseline ?? latest;
  next.fieldBaseline = structuredClone(baseline);
  if (draft.agents === baseline.agentsMd) {
    next.agents = latest.agentsMd;
    next.fieldBaseline.agentsMd = latest.agentsMd;
  }
  const sameSkills = draft.skills.length === baseline.skills.length && draft.skills.every((name, index) => name === baseline.skills[index]);
  if (sameSkills && !draft.skills.some(name => settingsSkillDirty(draft, name))) {
    next.skills = [...latest.skills];
    next.fieldBaseline.skills = [...latest.skills];
  }
  const samePackages = draft.packages.length === baseline.packages.length && draft.packages.every(item => baseline.packages.some(saved => saved.name === item.name && saved.enabled === item.enabled));
  if (samePackages) {
    next.packages = latest.packages.map(item => ({ ...item, source: draft.packages.find(old => old.name === item.name)?.source }));
    next.fieldBaseline.packages = latest.packages.map(item => ({ ...item }));
  }
  return next;
}

/** A known rejected save can retire when its edited targets were withdrawn.
 * Other draft targets and unknown writes do not prove that withdrawal. */
export function settingsPatchTargetsWithdrawn(original: SettingsPatch, current: SettingsPatch): boolean {
  return !(original.addSkills ?? []).some(name => current.addSkills?.includes(name)) &&
    !(original.removeSkills ?? []).some(name => current.removeSkills?.includes(name)) &&
    !(original.skillFiles ?? []).some(file => current.skillFiles?.some(target => target.skillName === file.skillName && target.path === file.path)) &&
    (original.agentsMd === undefined || current.agentsMd === undefined) &&
    !(original.packageFlags ?? []).some(flag => current.packageFlags?.some(target => target.name === flag.name));
}

/** Browser preflight for the existing editor contract limits. Core repeats
 * these checks; parity cases use WORK_SETTINGS_LIMITS from contracts. */
export function settingsPatchBudgetProblem(patch: SettingsPatch): 'file' | 'agents' | 'request' | undefined {
  const bytes = (value: string) => new TextEncoder().encode(value).byteLength;
  if (patch.skillFiles?.some(file => bytes(file.text) > 1024 * 1024)) return 'file';
  if (patch.agentsMd !== undefined && bytes(patch.agentsMd) > 256 * 1024) return 'agents';
  if ((patch.skillFiles?.length ?? 0) > 64 || bytes(JSON.stringify(patch)) > 2 * 1024 * 1024) return 'request';
  return undefined;
}
