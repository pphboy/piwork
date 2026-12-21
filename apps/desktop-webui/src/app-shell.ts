/** Layout only. Navigation and canvas content remain owned by the caller. */
export function appShell(content: string, labels: { navigation: string; open: string; close: string; works: string; brand: string; commands: string; commandIcon: string; panelIcon: string }, expanded: boolean, navigation?: string, globalMenu = ''): string {
  const commands = `<button type="button" class="button icon-button" data-global-commands aria-label="${labels.commands}" data-ui-tip="${labels.commands}">${labels.commandIcon}</button>`;
  const toggle = (closing: boolean) => {
    const label = closing ? labels.close : labels.open;
    return `<button type="button" class="button icon-button${closing ? ' desktop-shell-toggle' : ''}" data-shell-toggle aria-controls="desktop-sidebar" aria-expanded="${expanded}" aria-label="${label}" data-ui-tip="${label}">${labels.panelIcon}</button>`;
  };
  return `<div id="desktop-shell" class="desktop-shell${expanded ? ' is-expanded' : ''}">
    <aside id="desktop-sidebar" class="desktop-sidebar" aria-label="${labels.navigation}"${expanded ? '' : ' inert'}>
      <div class="desktop-sidebar-head">
        <a class="desktop-sidebar-brand" href="#/works" aria-label="${labels.brand}"><img src="/desktop/piwork-logo.svg" alt="" width="24" height="24"><strong>Piwork</strong></a>
        ${globalMenu}${commands}${toggle(true)}
      </div>
      ${navigation === undefined ? `<nav id="desktop-sidebar-slot" data-ui-leaf><a href="#/works">${labels.works}</a></nav>` : `<nav id="desktop-sidebar-slot" aria-label="${labels.navigation}">${navigation}</nav>`}
    </aside>
    <div id="desktop-canvas" class="desktop-canvas"><div class="desktop-shell-open">${toggle(false)}${commands}</div>${content}</div>
  </div>`;
}
