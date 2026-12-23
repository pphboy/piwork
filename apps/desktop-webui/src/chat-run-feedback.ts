import type { Run } from './models.js';

export type RunFeedbackFacts = Pick<Run, 'id' | 'sessionId' | 'status' | 'cursor' | 'error' | 'executionError' | 'errorCode'>;
export interface RunFeedbackObservation { readonly revision: number; readonly run: Readonly<RunFeedbackFacts> }
const key = (work: string, session: string, run: string) => JSON.stringify([work, session, run]);

/** Local observation evidence only; never a Run state machine or network owner. */
export class RunFeedbackObservations {
  private sequence = 0;
  private entries = new Map<string, RunFeedbackObservation>();
  record(work: string, run: Readonly<RunFeedbackFacts>, confirmed: boolean) {
    if (!work || !run.id || !run.sessionId) return;
    const id = key(work, run.sessionId, run.id);
    const revision = confirmed ? ++this.sequence : this.entries.get(id)?.revision ?? 0;
    this.entries.set(id, { revision, run: {
      id: run.id, sessionId: run.sessionId, status: run.status, cursor: run.cursor,
      error: run.error, executionError: run.executionError, errorCode: run.errorCode,
    } });
  }
  get(work: string, session: string, run: string) { return this.entries.get(key(work, session, run)); }
  forget(work: string, session: string, run: string) { this.entries.delete(key(work, session, run)); }
  clear() { this.entries.clear(); }
}
export interface ChatRunTarget {
  readonly identity: string;
  readonly work: string;
  readonly session: string;
  readonly run: string;
}
interface Tracked { target: ChatRunTarget; failedAt: number; tone?: 'error' | 'unknown'; problem?: Readonly<RunFeedbackFacts> }
function problemTone(run: Readonly<RunFeedbackFacts>) {
  return run.executionError || ['failed', 'interrupted'].includes(run.status) ? 'error'
    : run.error && ['accepted', 'running', 'cancelling'].includes(run.status) ? 'unknown' : undefined;
}

/** Only explicit UI acceptance registers a Run; arbitrary history reads cannot announce one. */
export class ChatRunFeedback {
  private identity = '';
  private tracked = new Map<string, Tracked>();
  setIdentity(identity: string) {
    if (identity === this.identity) return;
    this.identity = identity;
    this.tracked.clear();
  }
  accept(target: ChatRunTarget) {
    if (target.identity !== this.identity || !target.work || !target.session || !target.run) return false;
    const id = key(target.work, target.session, target.run);
    if (!this.tracked.has(id)) this.tracked.set(id, { target: { ...target }, failedAt: -1 });
    return true;
  }
  /** Retain original Runs for their Conversation even after the live slot is replaced. */
  observe(read: (target: ChatRunTarget) => RunFeedbackObservation | undefined, retire: (target: ChatRunTarget) => void) {
    for (const [id, entry] of this.tracked) {
      const observation = read(entry.target);
      if (!observation || observation.run.id !== entry.target.run || observation.run.sessionId !== entry.target.session) continue;
      const { run, revision } = observation;
      const tone = problemTone(run);
      if (tone) {
        entry.tone = tone;
        entry.problem = run;
        entry.failedAt = revision;
      } else if (revision > entry.failedAt && entry.tone !== 'error') {
        entry.tone = undefined;
        entry.problem = undefined;
        if (['succeeded', 'cancelled'].includes(run.status)) {
          this.tracked.delete(id);
          retire(entry.target);
        }
      }
    }
  }
  problems(work: string, session: string): Readonly<RunFeedbackFacts>[] {
    return [...this.tracked.values()].flatMap(entry => entry.target.work === work && entry.target.session === session && entry.problem ? [entry.problem] : []);
  }
}
