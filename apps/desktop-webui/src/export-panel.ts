import { alertMarkup } from './ui/index.js';
import type { ExportFlow, ExportTransfer } from './export-flow.js';
import type { Snapshot } from './models.js';
import { exportSnapshotAvailable } from './export-admission.js';
import { t, stateText } from './locale.js';
import { pendingDots } from './pending.js';
import { fieldClass } from './ui/index.js';

/** Only export-owned facts cross this presentation boundary. No adapter or app view. */
export interface ExportPanelInput {
  readonly work?: Readonly<{ id: string; name: string }>;
  readonly flow?: Readonly<ExportFlow>;
  readonly snapshot?: Readonly<Snapshot>;
  readonly transfer?: Readonly<ExportTransfer & {
    transferred?: number;
    total?: number;
  }>;
  readonly activeFlow?: Readonly<Pick<ExportFlow, 'id' | 'phase' | 'workId' | 'snapshotId' | 'terminal'>>;
  readonly snapshots?: readonly Readonly<Snapshot>[];
  readonly snapshotQuery?: string;
}
export interface ExportPanelModel {
  readonly workId: string;
  readonly workName: string;
  readonly title: string;
  readonly summary: string;
  readonly waiting: boolean;
  readonly error: string;
  readonly flow?: Readonly<ExportFlow>;
  readonly snapshot?: Readonly<Snapshot>;
  readonly transfer?: ExportPanelInput['transfer'];
  readonly canSave: boolean;
  readonly canDownload: boolean;
  readonly busy: boolean;
  readonly downloadBlocked: boolean;
}
interface LogExportPanelInput {
  readonly scope?: Readonly<{ includeCoreLogs: true; ownedWorkCount: number; sourceCount: number }>;
  id: string; key: string; cutoff: string;
  phase: 'creating' | 'collecting' | 'packing' | 'ready' | 'failed' | 'interrupted' | 'expired' | 'unknown';
  processed: number; total: number; complete: boolean | null; warningCount: number;
  warnings: readonly { code: string; message: string }[];
  filename: string; size: number; expiresAt: string; delivered: boolean; error: string;
}

export interface ExportPanelMarkup {
  title: string;
  body: string;
  footer: string;
}

/** Commands remain owned by ExportFlows; presentation never unlocks or submits. */
export interface ExportPanelControlPort {
  check(id: string): Promise<void>;
  pause(id: string): void;
  resume(id: string): Promise<void>;
}

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]!));
function button(label: string, action: string, id = '', role = '', disabled = false, workId = '') {
  return `<button class="button ${role}" data-action="${action}"${id ? ` data-id="${esc(id)}"` : ''}${workId ? ` data-work-id="${esc(workId)}"` : ''}${disabled ? ' disabled' : ''}>${esc(label)}</button>`;
}

export function exportPanelModel(input: ExportPanelInput, now = Date.now()): ExportPanelModel {
  const workId = input.flow?.workId || input.work?.id || input.snapshot?.workId || '';
  const flow = input.flow;
  const snapshot = input.snapshot?.workId === workId && (!flow?.snapshotId || flow.snapshotId === input.snapshot.id)
    ? input.snapshot : undefined;
  const transfer = snapshot && input.transfer?.snapshotId === snapshot.id && input.transfer.workId === workId &&
    (!flow?.transferId || flow.transferId === input.transfer.transferId)
    ? input.transfer : undefined;
  const available = !!snapshot && exportSnapshotAvailable(snapshot, now);
  const canSave = available && !!transfer?.ready;
  const expired = snapshot?.status === 'expired' || snapshot?.status === 'verified' && !!snapshot.expiresAt && Number.isFinite(Date.parse(snapshot.expiresAt)) && Date.parse(snapshot.expiresAt) <= now;
  const terminalError = flow && ['failed', 'unknown', 'revoked'].includes(flow.phase) ? flow.error : '';
  const error = terminalError || (flow?.feedbackIssue ? flow.feedbackError : '') || flow?.error || snapshot?.error || transfer?.error || transfer?.observationError ||
    (expired ? t('export.packageExpired') : snapshot?.status === 'unavailable' ? t('export.packageUnavailable') : '');
  const busy = input.activeFlow?.workId === workId && !input.activeFlow.terminal;
  return {
    workId, workName: flow?.workName || input.work?.name || workId,
    title: flow ? t(`export.phase.${flow.phase}`) : t('export.packageTitle'),
    summary: flow?.paused ? t('export.pausedBody') : flow?.phase === 'delivered' ? t('export.deliveredBody') : !flow ? t('export.packageBody') : t('export.keepWorking'),
    waiting: !!flow && !flow.paused && ['checking', 'stopping', 'exporting', 'snapshot', 'preparing'].includes(flow.phase) && !error,
    error, flow, snapshot, transfer, canSave, busy,
    canDownload: available && (!flow || flow.phase === 'failed' && !!transfer?.terminalFailure),
    downloadBlocked: busy && input.activeFlow?.snapshotId !== snapshot?.id,
  };
}

function transferProgress(model: ExportPanelModel) {
  const transfer = model.transfer;
  if (!transfer) return '';
  const count = typeof transfer.transferred === 'number' && Number.isFinite(transfer.transferred) && transfer.transferred >= 0 ? transfer.transferred : undefined;
  const total = typeof transfer.total === 'number' && Number.isFinite(transfer.total) && transfer.total > 0 ? transfer.total : undefined;
  const bytes = count === undefined ? '' : ` · ${esc(count)}${total ? ` / ${esc(total)}` : ''} ${esc(t('progress.bytes'))}`;
  return `<p class="export-transfer-progress">${esc(t('progress.transfer'))} · ${esc(stateText(transfer.phase || transfer.state || ''))}${bytes}</p>${total && count !== undefined ? `<progress value="${Math.min(count, total)}" max="${total}" aria-label="${esc(t('progress.transferBytes'))}"></progress>` : ''}`;
}
function downloadButton(model: ExportPanelModel) {
  const { flow, snapshot, transfer } = model;
  if (model.canSave) return button(flow?.autoDeliveryConsumed ? t('export.downloadAgain') : t('editor.saveFile'), 'save-export-file', snapshot!.id, 'primary');
  if (model.canDownload) return button(transfer?.terminalFailure ? t('export.retryDownload') : t('export.downloadSnapshot'), 'download-work', snapshot!.id, 'primary', model.downloadBlocked);
  return '';
}

/** Non-modal current-task progress. No diagnostic IDs or previous package inventory. */
export function renderExportPanel(model: ExportPanelModel): ExportPanelMarkup {
  const flow = model.flow;
  const flowControls = flow && !flow.terminal
    ? button(t('quick.checkStatus'), 'check-export-flow', flow.id, 'small') + button(flow.paused ? t('export.resume') : t('export.pause'), flow.paused ? 'resume-export-flow' : 'pause-export-flow', flow.id, 'small')
    : '';
  const controls = flowControls + (model.snapshot && model.transfer ? button(t('progress.checkTransfer'), 'check-download', model.snapshot.id, 'small') : '');
  const pending = model.waiting ? `<span class="pending-status" role="status" aria-busy="true" data-pending-action="export prepare-export download-work check-export-flow resume-export-flow save-export-file check-download" data-pending-label="${esc(model.title)}">${pendingDots()}<span>${esc(model.title)}</span></span> ` : '';
  const body = [
    `<p class="export-work-name">${esc(model.workName)}</p>`,
    `<p class="export-summary">${pending || `<span role="status">${esc(model.title)}</span>`}</p>`,
    model.error ? alertMarkup('error', esc(model.error), { classes: 'export-error', urgent: false }) : `<p class="export-context">${esc(model.summary)}</p>`,
    `<p class="export-privacy">${esc(t('export.privacy'))}</p>`,
    `<details class="export-details"><summary>${esc(t('common.details'))}</summary>`,
    transferProgress(model),
    controls ? `<div class="actions">${controls}</div>` : '',
    `<p class="muted">${esc(t('export.closingNote'))}</p></details>`,
  ].join('');
  const check = flow?.phase === 'unknown' && flow.terminal && !model.canSave ? button(t('quick.checkStatus'), 'check-export-flow', flow.id, 'primary') : '';
  return { title: t('export.progress'), body, footer: downloadButton(model) || check };
}

/** Explicitly opened, Work-scoped diagnostics. Never embedded in progress Details. */
export function renderExportRecoveryPanel(input: ExportPanelInput): ExportPanelMarkup {
  const model = exportPanelModel(input);
  const { flow, snapshot } = model;
  const row = (label: string, value: string) => `<dt>${esc(label)}</dt><dd>${value}</dd>`;
  const copyableID = (id: string) => `<code>${esc(id)}</code> <button class="button small" data-action="copy" data-copy="${esc(id)}">${esc(t('common.copy'))}</button>`;
  const operation = (id?: string) => id ? button(id, 'operation', id, 'text-button') : '';
  const facts = (snapshot ? row(t('export.snapshotLabel'), copyableID(snapshot.id)) + row(t('export.statusLabel'), esc(stateText(snapshot.status))) + row(t('export.sizeLabel'), esc(snapshot.size || t('text.notProvided'))) + row(t('export.expiresLabel'), esc(snapshot.expiresAt || t('text.notProvided'))) : '') +
    (flow?.stopOperationId ? row(t('export.stopLabel'), operation(flow.stopOperationId)) : '') +
    (flow?.exportOperationId || snapshot?.operationId ? row(t('export.exportLabel'), operation(flow?.exportOperationId || snapshot?.operationId)) : '');
  const transferIdentity = model.transfer?.transferId || flow?.transferId;
  const transferFact = transferIdentity ? row(t('progress.transfer'), copyableID(transferIdentity)) : '';
  const known = (input.snapshots || []).filter(value => value.workId === model.workId && value.id !== snapshot?.id);
  // The lookup comes before any recovered facts so the original snapshot ID is the first action in the panel.
  const lookup = model.workId ? `<label class="field">${esc(t('ops.findSnapshot'))}<div class="input-action"><input id="snapshot-query" class="${fieldClass}" value="${esc(input.snapshotQuery)}" placeholder="snapshot-…">${button(t('ops.findSnapshotButton'), 'lookup-snapshot', '', '', false, model.workId)}</div></label>` : '';
  const snapshotFacts = facts || transferFact
    ? `<section class="export-recovery-facts">${snapshot ? `<h3 class="export-recovery-heading">${esc(t('export.packageTitle'))}</h3>` : ''}<dl class="export-snapshot">${facts}${transferFact}</dl></section>`
    : '';
  const knownPackages = known.length
    ? `<section class="export-recovery-known"><h3 class="export-recovery-heading">${esc(t('export.otherPackages'))}</h3><div class="menu-list">${known.map(value =>
      button(`${value.id} · ${stateText(value.status)}`, 'view-snapshot', value.id, '', false, value.workId)).join('')}</div></section>`
    : '';
  const body = [
    `<p class="export-work-name">${esc(model.workName)}</p>`,
    `<p class="export-recovery-intro">${esc(t('recovery.previousExportBody'))}</p>`,
    model.error ? alertMarkup('error', esc(model.error), { classes: 'export-error', urgent: false }) : '',
    '<section class="export-recovery export-details">',
    lookup,
    snapshotFacts,
    model.snapshot && model.transfer
      ? `<div class="actions">${button(t('progress.checkTransfer'), 'check-download', model.snapshot.id, 'small')}</div>` : '',
    knownPackages,
    `<p class="export-privacy">${esc(t('export.privacy'))}</p>`,
    '</section>',
  ].join('');
  const fresh = !flow && model.workId && ['expired', 'unavailable'].includes(snapshot?.status || '') ? button(t('export.exportCurrentWork'), 'prepare-export', model.workId, 'primary', model.busy) : '';
  const current = input.activeFlow?.workId === model.workId ? input.activeFlow : flow;
  const progress = current && current.phase !== 'revoked' ? button(t('export.progress'), 'show-export-progress', current.id, '', false, model.workId) : '';
  return { title: t('recovery.previousExport'), body, footer: progress + (downloadButton(model) || fresh) };
}

/** The count is authoritative; these are only examples from Core's safe, bounded warning sample. */
export function logExportReasons(warnings: LogExportPanelInput['warnings']): string[] {
  const reasons = new Set<string>();
  for (const warning of warnings) {
    const message = warning.message.trim();
    if (message) reasons.add(message);
  }
  return [...reasons];
}

export function renderLogExportPanel(state: LogExportPanelInput | null, format: { size: (value: number) => string; time: (value: string) => string }, now = Date.now()): ExportPanelMarkup {
  const title = t('logs.title');
  if (!state) return { title, body: `<p>${esc(t('logs.none'))}</p>`, footer: button(title, 'export-logs-again', '', 'primary') };
  const elapsed = !!state.expiresAt && Date.parse(state.expiresAt) <= now;
  const phase = state.phase === 'ready' && elapsed ? 'expired' : state.phase;
  const ready = phase === 'ready' && !!state.filename;
  const running = phase === 'creating' || phase === 'collecting' || phase === 'packing';
  const partial = ready && (state.complete === false || state.warningCount > 0);
  const label = t(phase === 'creating' ? 'logs.preparing' : phase === 'ready' && !ready ? 'logs.checkingArchive' : phase === 'ready' && partial ? 'logs.readyPartial' : `logs.${phase}`);
  const labelMarkup = running && !state.error ? `${pendingDots()} ` : '';
  const sourceCount = state.total ? `<p>${esc(t('logs.sources', { processed: state.processed, total: state.total }))}</p>` : '';
  const reasons = logExportReasons(state.warnings);
  const row = (label: string, value: string) => value ? `<dt>${esc(label)}</dt><dd>${esc(value)}</dd>` : '';
  const scope = state.scope;
  const scopeFacts = scope ? row(t('logs.archiveScope'), t('logs.scopeSummary', { works: scope.ownedWorkCount, sources: scope.sourceCount })) : '';
  const archiveFacts = row(t('logs.archiveId'), state.id) + scopeFacts + row(t('logs.archiveFile'), state.filename) +
    row(t('logs.archiveCutoff'), state.cutoff && format.time(state.cutoff)) + row(t('logs.archiveSize'), state.filename ? t('logs.size', { size: format.size(state.size) }) : '') +
    row(t('logs.archiveExpires'), state.expiresAt && format.time(state.expiresAt));
  const details = archiveFacts || reasons.length ? `<details class="export-details"><summary>${esc(t('logs.archiveDetails'))}</summary>${archiveFacts ? `<dl>${archiveFacts}</dl>` : ''}${reasons.length ? `<ul>${reasons.map(reason => `<li>${esc(reason)}</li>`).join('')}</ul>` : ''}${partial ? `<p>${esc(t('logs.manifest'))}</p>` : ''}</details>` : '';
  const status = `<p class="log-export-result" role="status">${labelMarkup}${esc(label)}${partial ? ` · ${esc(t('logs.gaps', { count: state.warningCount }))}` : ''}</p>`;
  const body = `${status}${sourceCount}${state.error ? alertMarkup('error', esc(state.error), { classes: 'export-error', urgent: false }) : ''}<p>${esc(t('logs.body'))}</p>${details}<p class="muted">${esc(t(state.delivered ? 'logs.downloadStarted' : 'logs.footnote'))}</p>`;
  const recheck = state.id && phase !== 'expired' && (running || !ready && phase === 'ready' || state.error || phase === 'unknown') ? button(t('quick.checkStatus'), 'check-log-export') : '';
  const retry = !state.id && phase === 'unknown' && state.key ? button(t('logs.retrySame'), 'retry-log-export', '', 'primary') : '';
  const fresh = (ready || ['failed', 'interrupted', 'expired'].includes(phase)) ? button(t('logs.exportAgain'), 'export-logs-again', '', ready ? 'quiet' : 'primary') : '';
  return { title, body, footer: (ready ? button(t(state.delivered ? 'logs.downloadAgain' : 'logs.download'), 'download-log-export', '', 'primary') : '') + recheck + retry + fresh };
}
