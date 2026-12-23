import { operationKindMatches } from './operation-recovery.js';
export function importReadbackRecovered(owner, operation, record, facts) {
    if (!facts.currentRecord || owner.identity !== facts.identity || owner.generation !== `${record.generation}:${record.token}` ||
        !operationKindMatches(owner.kind, 'import_work') || record.action !== 'confirm-import' || record.kind !== 'transfer' ||
        record.businessId !== owner.operationId || !record.result || record.pending || record.blocked || record.error ||
        record.resultTone === 'unknown' || record.refresh !== 'failed' || record.refreshFailedAt === undefined)
        return false;
    if (!operation || operation.id !== owner.operationId || operation.workId !== owner.workId || !owner.workId ||
        operation.checkedWorkId !== owner.workId || !operation.checkedKind || !operationKindMatches(owner.kind, operation.checkedKind) ||
        operation.observationError || operation.terminalHint || operation.state !== 'succeeded' || facts.synchronizationPending ||
        facts.work?.id !== owner.workId || facts.work.statusError || facts.worksError || facts.worksLoading)
        return false;
    return Date.parse(facts.work.checkedAt || '') > record.refreshFailedAt && Date.parse(facts.worksCheckedAt || '') > record.refreshFailedAt;
}
//# sourceMappingURL=operation-feedback.js.map