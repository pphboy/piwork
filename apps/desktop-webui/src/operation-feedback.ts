import type { Operation } from './models.js';
import type { ActionRecord } from './action-state.js';
import { operationKindMatches } from './operation-recovery.js';

type ObservedOperation = Pick<Operation, 'id' | 'workId' | 'checkedWorkId' | 'checkedKind' | 'state' | 'terminalHint' | 'observationError'>;
export interface ImportReadbackOwner {
  readonly identity: string;
  readonly generation: string;
  readonly operationId: string;
  readonly workId: string;
  readonly kind: string;
}

/** Facts from the original Import's completed publication reads, not cached history. */
export interface ImportReadbackFacts {
  readonly identity: string;
  readonly currentRecord: boolean;
  readonly synchronizationPending: boolean;
  readonly work?: {
    readonly id: string;
    readonly checkedAt?: string;
    readonly statusError?: string;
  };
  readonly worksCheckedAt?: string;
  readonly worksError?: string;
  readonly worksLoading: boolean;
}
export function importReadbackRecovered(owner: ImportReadbackOwner, operation: ObservedOperation | undefined,
  record: Readonly<ActionRecord>, facts: ImportReadbackFacts): boolean {
  if (!facts.currentRecord || owner.identity !== facts.identity || owner.generation !== `${record.generation}:${record.token}` ||
    !operationKindMatches(owner.kind, 'import_work') || record.action !== 'confirm-import' || record.kind !== 'transfer' ||
    record.businessId !== owner.operationId || !record.result || record.pending || record.blocked || record.error ||
    record.resultTone === 'unknown' || record.refresh !== 'failed' || record.refreshFailedAt === undefined) return false;
  if (!operation || operation.id !== owner.operationId || operation.workId !== owner.workId || !owner.workId ||
    operation.checkedWorkId !== owner.workId || !operation.checkedKind || !operationKindMatches(owner.kind, operation.checkedKind) ||
    operation.observationError || operation.terminalHint || operation.state !== 'succeeded' || facts.synchronizationPending ||
    facts.work?.id !== owner.workId || facts.work.statusError || facts.worksError || facts.worksLoading) return false;
  return Date.parse(facts.work.checkedAt || '') > record.refreshFailedAt && Date.parse(facts.worksCheckedAt || '') > record.refreshFailedAt;
}
