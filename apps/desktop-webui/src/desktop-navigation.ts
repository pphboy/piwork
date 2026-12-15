import { settingsLocation } from './settings-navigation.js';

/** Classify without performing reads or changing the current identity. */
export type DesktopDestination =
  | { kind: 'core'; pathname: string; search: string }
  | { kind: 'route'; parts: string[] }
  | { kind: 'invalid' };

export function desktopDestination(url: URL): DesktopDestination {
  const settings = settingsLocation(url);
  if (settings) return { kind: 'core', ...settings };
  if (url.pathname === '/' && /^#\/core(?:\/|\?|$)/.test(url.hash)) return { kind: 'invalid' };
  if (url.hash && !url.hash.includes('ticket=')) {
    try { return { kind: 'route', parts: url.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent) }; }
    catch { return { kind: 'invalid' }; }
  }
  const match = /^\/works\/([^/]+)(?:\/services\/([^/]+))?\/?$/.exec(url.pathname);
  if (!match && url.pathname.startsWith('/works/')) return { kind: 'invalid' };
  if (!match) return { kind: 'route', parts: ['works'] };
  try {
    return { kind: 'route', parts: match[2]
      ? ['app', decodeURIComponent(match[1]), decodeURIComponent(match[2]), url.searchParams.get('port') || '']
      : ['work', decodeURIComponent(match[1])] };
  } catch { return { kind: 'invalid' }; }
}
