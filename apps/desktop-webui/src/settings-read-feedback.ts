import type { ActionRecord } from './action-state.js';

interface ConfigurationReadback {
  readonly identity: string;
  readonly workId?: string;
  readonly readRevision?: number;
}
interface ConfigurationReadFacts extends ConfigurationReadback {
  readonly reading: boolean;
  readonly error?: string;
}

/** Only a confirmed Save's associated configuration GET may own its readback error. */
export class SettingsSaveReadback {
  private bindings = new WeakMap<Readonly<ActionRecord>, { identity: string; workId: string; receipt?: number; failed?: boolean }>();
  bind(record: Readonly<ActionRecord>, facts: ConfigurationReadback): void {
    if (record.kind !== 'configuration' || !['save-config', 'dirty-config-save'].includes(record.action || '') || !record.result || record.pending || record.blocked || record.resultTone === 'unknown' || record.error || !facts.workId || record.work !== facts.workId) return;
    this.bindings.set(record, { identity: facts.identity, workId: facts.workId, receipt: facts.readRevision });
  }
  recovered(record: Readonly<ActionRecord>, facts: ConfigurationReadFacts, current: boolean): boolean {
    const binding = this.bindings.get(record);
    const eligible = current && binding && binding.identity === facts.identity && binding.workId === facts.workId
      && !record.pending && !record.blocked && record.resultTone !== 'unknown' && !record.error && record.refresh === 'failed';
    if (!eligible) return false;
    if (!binding.failed) {
      binding.receipt = facts.readRevision;
      binding.failed = true;
    }
    return !facts.reading && !facts.error && facts.readRevision !== undefined && facts.readRevision > (binding.receipt ?? 0);
  }
}

/** A retained pendingApply value is not current admission after its GET failed. */
export function configurationReadAllowsApply(error: ConfigurationReadFacts['error']): boolean {
  return !error;
}

export interface SettingsStatusFacts {
  readonly dirty: boolean;
  readonly confirmed: boolean;
  readonly configurationError: boolean;
  readonly pendingApply?: boolean;
  readonly activeNull: boolean;
  readonly saving: boolean;
  readonly saveUnknown: boolean;
  readonly applying: boolean;
  readonly applyWaiting: boolean;
  readonly applyUnknown: boolean;
  readonly applyFailed: boolean;
  readonly runtimeFailed: boolean;
}

/** Independent presentation facts. This never updates requests, locks or the
 * Core's pendingApply; equal JSON is deliberately not an input. */
export function settingsStatus(facts: SettingsStatusFacts) {
  const confirmed = facts.confirmed && !facts.configurationError;
  const save = facts.saveUnknown ? 'unknown' : facts.saving ? 'saving' : facts.dirty ? 'unsaved' : 'saved';
  const application = facts.applyUnknown ? 'unknown' : facts.applying ? (facts.applyWaiting ? 'waiting' : 'applying')
    : !confirmed ? 'unconfirmed' : facts.activeNull ? 'never-applied'
      : facts.pendingApply === true ? 'pending' : facts.pendingApply === false ? 'applied' : 'unconfirmed';
  return {
    save, application,
    steady: confirmed && save === 'saved' && application === 'applied' && !facts.applyFailed && !facts.runtimeFailed,
    canApply: confirmed && facts.pendingApply === true && !facts.dirty && !facts.saving && !facts.saveUnknown && !facts.applying && !facts.applyUnknown,
  } as const;
}

/** A known historical Apply failure may retire only after fresh configured
 * and verified running facts. Unknown writes and failed recovery remain. */
export function settingsApplyFailureResolved(facts: {
  originalFailed: boolean; unknown: boolean; pendingApply?: boolean; configurationError: boolean;
  workFailed: boolean; runtimeReady: boolean; checkedAt?: string; originalStarted: number;
}): boolean {
  return facts.originalFailed && !facts.unknown && facts.pendingApply === false && !facts.configurationError &&
    !facts.workFailed && facts.runtimeReady && !!facts.checkedAt && Date.parse(facts.checkedAt) > facts.originalStarted;
}
