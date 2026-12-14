import type { Service } from './models.js';
export interface WorkSelection { area: string; path: string; file: string; service: string; port: number; session: string }
export function restoreSelection(previous?: WorkSelection): WorkSelection {
  return { area: previous && ['Services', 'Chat', 'Files'].includes(previous.area) ? previous.area : 'Services',
    path: previous?.path || '/', file: previous?.file || '', service: previous?.service || '',
    port: previous?.port || 0, session: previous?.session || '' };
}
export function parentDirectory(path: string): string {
  return path.replace(/\/+$/, '').slice(0, path.replace(/\/+$/, '').lastIndexOf('/')) || '/';
}
export function missingFileTarget(status?: number): boolean { return status === 404 || status === 410; }

/** Inputs are snapshots from the route owner; service ports are Web-only as mapped by the adapter. */
export interface WorkEntryInput {
  admission: 'allowed' | 'waiting' | 'failed' | 'stopped';
  services: { state: 'waiting' | 'failed' } | { state: 'confirmed'; items: Service[] };
  chat: 'waiting' | 'failed' | 'available' | 'unavailable';
  /** Explicit Files target, or a previously selected Files context awaiting restoreFiles. */
  files?: boolean;
  /** Latest explicit selection, if any, takes precedence over the saved application. */
  explicitService?: { service: string; port: number };
  previousService?: { service: string; port: number };
}
export type WorkEntryChoice =
  | { kind: 'waiting' | 'failed' | 'stopped' }
  | { kind: 'files' }
  | { kind: 'service'; service: string; port: number }
  | { kind: 'no-entry'; chat: 'waiting' | 'failed' | 'available' | 'unavailable' };

/** Never infer an empty list from a pending or failed read. No I/O or selection mutation. */
export function chooseWorkEntry(input: WorkEntryInput): WorkEntryChoice {
  if (input.admission !== 'allowed') return { kind: input.admission };
  if (input.files) return { kind: 'files' };
  if (input.services.state !== 'confirmed') return { kind: input.services.state };
  const validPort = (port: number) => Number.isInteger(port) && port > 0 && port <= 65535;
  const candidates = input.services.items.filter(s => s.enabled && s.observed === 'Ready');
  for (const selection of [input.explicitService, input.previousService]) {
    if (selection && validPort(selection.port) && candidates.some(s => s.id === selection.service && s.ports.includes(selection.port)))
      return { kind: 'service', ...selection };
  }
  for (const service of candidates) {
    const port = service.ports.find(validPort);
    if (port !== undefined) return { kind: 'service', service: service.id, port };
  }
  return { kind: 'no-entry', chat: input.chat };
}
