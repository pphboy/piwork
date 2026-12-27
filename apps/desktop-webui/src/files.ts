import { t } from './locale.js';

type FileEntry = { href: string; name: string; kind: string; directory: boolean; size: number | null;
  modified: string | null; contentType: string | null };
const dav = "DAV:";
const piwork = "urn:piwork:files";

function child(parent: Element, name: string): Element | undefined {
  return Array.from(parent.children).find((item) => item.namespaceURI === dav && item.localName === name);
}

function value(parent: Element, name: string): string | undefined { return child(parent, name)?.textContent ?? undefined; }

export function parseEntries(xml: string, base: string): FileEntry[] {
  if (xml.length > 16_777_216 || /<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error(t('d.files.listingDoctype'));
  const documentXml = new DOMParser().parseFromString(xml, "application/xml");
  if (documentXml.querySelector("parsererror")) throw new Error(t('d.files.listingMalformed'));
  const entries: FileEntry[] = [];
  for (const response of Array.from(documentXml.getElementsByTagNameNS(dav, "response"))) {
    const href = value(response, "href");
    if (!href || !href.startsWith(base) || href.includes("?") || href.includes("#")) throw new Error(t('d.files.listingPath'));
    const propstat = Array.from(response.getElementsByTagNameNS(dav, "propstat")).find((item) => /^HTTP\/1\.1 200\b/.test(value(item, "status") ?? ""));
    const properties = propstat ? child(propstat, "prop") : undefined;
    if (!properties) throw new Error(t('d.files.listingMetadata'));
    const type = child(properties, "resourcetype");
    const directory = !!type && Array.from(type.children).some((item) => item.namespaceURI === dav && item.localName === "collection");
    const kind = properties.getElementsByTagNameNS(piwork, "kind")[0]?.textContent ?? (directory ? "directory" : "file");
    const relative = href.slice(base.length).replace(/\/$/, "");
    if (relative.includes("/")) continue;
    let name: string;
    try { name = decodeURIComponent(relative); } catch { throw new Error(t('d.files.listingEncoding')); }
    const sizeText = value(properties, "getcontentlength");
    entries.push({ href, name: name || "/", kind, directory,
      size: sizeText && /^\d+$/.test(sizeText) ? Number(sizeText) : null,
      modified: value(properties, "getlastmodified") ?? null,
      contentType: value(properties, "getcontenttype") ?? null });
  }
  return entries;
}

export interface FileMutationResult { path: string; status: 'succeeded' | 'failed' | 'unknown'; message: string; httpStatus: number }
/** Normalize an href only inside the exact Work root; never decode a separator. */
function mutationPath(href: string | undefined, base: string): string {
  if (!href || !href.startsWith(base) || href.includes('?') || href.includes('#')) throw new Error(t('d.files.resultInvalidPath'));
  const relative = href.slice(base.length).replace(/\/$/, '');
  const segments = relative ? relative.split('/').map(segment => {
    let decoded: string; try { decoded = decodeURIComponent(segment); } catch { throw new Error(t('d.files.resultEncoding')); }
    if (!decoded || decoded === '.' || decoded === '..' || /[\\/\x00-\x1f\x7f]/.test(decoded)) throw new Error(t('d.files.resultUnsafe'));
    return decoded;
  }) : [];
  return '/' + segments.join('/');
}
export function mutationResults(xml: string, base: string): { succeeded: string[]; failed: string[]; results: FileMutationResult[] } {
  if (xml.length > 16_777_216 || /<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error(t('d.files.resultDoctype'));
  const documentXml = new DOMParser().parseFromString(xml, 'application/xml');
  if (documentXml.querySelector('parsererror')) throw new Error(t('d.files.resultMalformed'));
  const results: FileMutationResult[] = [];
  for (const response of Array.from(documentXml.getElementsByTagNameNS(dav, 'response'))) {
    const path = mutationPath(value(response, 'href'), base);
    const direct = value(response, 'status');
    const states = direct ? [direct] : Array.from(response.getElementsByTagNameNS(dav, 'propstat')).map(item => value(item, 'status') ?? '');
    if (!states.length) throw new Error(t('d.files.resultMissingStatus'));
    const statuses = states.map(state => {
      const match = /^HTTP\/(?:1\.[01]|2) (\d{3})\b/.exec(state);
      if (!match || Number(match[1]) < 100 || Number(match[1]) > 599) throw new Error(t('d.files.resultInvalidStatus'));
      return Number(match[1]);
    });
    const httpStatus = statuses.find(status => status >= 500 || status < 200 || status === 408) ?? statuses.find(status => status >= 300) ?? statuses[0]!;
    const status = httpStatus >= 500 || httpStatus < 200 || httpStatus === 408 ? 'unknown' : httpStatus < 300 ? 'succeeded' : 'failed';
    const code = response.getElementsByTagNameNS(piwork, 'code')[0]?.textContent?.trim();
    const description = value(response, 'responsedescription')?.trim();
    results.push({ path, status, httpStatus, message: code || description || (status === 'succeeded' ? t('d.files.resultConfirmed') : status === 'unknown' ? t('d.files.resultUnconfirmed', { status: httpStatus }) : t('d.files.requestFailed', { status: httpStatus })) });
  }
  if (!results.length) throw new Error(t('d.files.resultEmpty'));
  return { results, succeeded: results.filter(row => row.status === 'succeeded').map(row => row.path), failed: results.filter(row => row.status !== 'succeeded').map(row => `${row.path}: ${row.message}`) };
}
