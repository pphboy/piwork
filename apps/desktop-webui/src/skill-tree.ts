import { sharedIcon, ICON_SIZE } from './feedback-primitives.js';

type Branch = { name: string; path: string; children: Map<string, Branch> };
type TreeOptions = {
  scope: 'library' | 'settings';
  active: string;
  folders: ReadonlySet<string>;
  dirty: (path: string) => boolean;
  unsaved: string;
  escape: (text: string) => string;
};

const arrow = sharedIcon('chevron', ICON_SIZE.inline, '<path d="m9 6 6 6-6 6"/>')!;
const folder = sharedIcon('folder', ICON_SIZE.control, '<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"/><path d="M3 10h18"/>')!;
const documentIcon = sharedIcon('file', ICON_SIZE.control, '<path d="M5 3h9l5 5v13H5Z"/><path d="M14 3v5h5M8 12h8M8 16h6"/>')!;
const code = sharedIcon('code', ICON_SIZE.control, '<path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16"/>')!;

export function skillRootLabel(escapedName: string) {
  return `${arrow}${folder}<span class="skill-name">${escapedName}</span>`;
}

export function skillPath(owner: string, path: string, escape: TreeOptions['escape']) {
  const segments = [owner, ...path.split('/').filter(Boolean)];
  return segments.map(name => `<span title="${escape(name)}">${escape(name)}</span>`).join(arrow);
}

export function revealSkillPath(folders: Set<string>, path: string) {
  for (let index = path.indexOf('/'); index > 0; index = path.indexOf('/', index + 1)) {
    folders.add(path.slice(0, index));
  }
}

export function toggleFolder(folders: Set<string>, path: string) {
  if (folders.has(path)) folders.delete(path);
  else folders.add(path);
}

// A filter, a collapsed folder or a deletion can remove the original row.
// Never send focus to a hidden editor, a disabled file or another surface.
export function focusSkillControl(scope: ParentNode, selector: string) {
  for (const query of [selector, '.skill-tree .skill-root[aria-current=true]', '.skill-navigator input', '[data-control=skill-list-add]']) {
    const target = scope.querySelector<HTMLElement>(query);
    if (!target || target.matches(':disabled, [aria-disabled=true]') || target.closest('[inert]') || !target.getClientRects().length) continue;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return;
  }
}

function compare(a: Branch, b: Branch) {
  if (a.name === 'SKILL.md') return -1;
  if (b.name === 'SKILL.md') return 1;
  return Number(!!b.children.size) - Number(!!a.children.size) || a.name.localeCompare(b.name);
}

// Both editors own their drafts and I/O. This view only projects their file lists.
export function skillFiles(files: readonly { path: string; disabledReason?: string }[], options: TreeOptions): string {
  const { scope, active, folders, escape } = options;
  const root = new Map<string, Branch>();
  const disabled = new Map<string, string>();
  for (const file of files) {
    if (file.disabledReason) disabled.set(file.path, file.disabledReason);
    let nodes = root;
    let path = '';
    for (const name of file.path.split('/')) {
      path = path ? `${path}/${name}` : name;
      if (!nodes.has(name)) nodes.set(name, { name, path, children: new Map() });
      nodes = nodes.get(name)!.children;
    }
  }
  function rows(nodes: Map<string, Branch>): string {
    return [...nodes.values()].sort(compare).map(node => {
      const path = escape(node.path);
      const name = `<span class="skill-name">${escape(node.name)}</span>`;
      if (node.children.size) {
        const open = folders.has(node.path);
        return `<li><button type="button" class="skill-folder-row" data-action="${scope}-folder" data-path="${path}"
          title="${path}" aria-expanded="${open}">${arrow}${folder}${name}</button>${open ? `<ul>${rows(node.children)}</ul>` : ''}</li>`;
      }
      const reason = disabled.get(node.path);
      const action = scope === 'library' ? 'library-open-file' : 'settings-file';
      const glyph = /\.(?:[cm]?[jt]sx?|py|sh|css|html|json|ya?ml)$/i.test(node.name) ? code : documentIcon;
      return `<li><button type="button" class="skill-file-row" data-action="${action}" data-path="${path}"
        title="${path}${reason ? ' · ' + escape(reason) : ''}" aria-current="${active === node.path}" ${reason ? 'disabled' : ''}>
        ${glyph}${name}${reason ? `<span class="file-reason">${escape(reason)}</span>` : ''}
        <span class="file-dirty" aria-label="${escape(options.unsaved)}" ${options.dirty(node.path) ? '' : 'hidden'}>•</span>
      </button></li>`;
    }).join('');
  }
  return rows(root);
}
