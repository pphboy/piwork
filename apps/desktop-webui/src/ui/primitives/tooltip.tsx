import * as React from 'react';

/** The child remains the only focus target. Tooltip content must be non-interactive. */
export function Tooltip({ content, children }: { content: React.ReactNode; children: React.ReactElement<{ 'aria-describedby'?: string }> }) {
  const [open, setOpen] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(false);
  const id = React.useId();
  return <span className="relative inline-flex" onMouseEnter={() => { setDismissed(false); setOpen(true); }} onMouseLeave={() => setOpen(false)} onFocus={() => { setDismissed(false); setOpen(true); }} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }} onKeyDown={(event) => { if (event.key === 'Escape' && open) { setDismissed(true); setOpen(false); event.stopPropagation(); } }}>
    {React.cloneElement(children, { 'aria-describedby': [children.props['aria-describedby'], open && !dismissed ? id : undefined].filter(Boolean).join(' ') || undefined })}
    {open && !dismissed && <span id={id} role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-[1004] mb-1 w-max max-w-60 -translate-x-1/2 rounded-control border border-border bg-surface px-2 py-1 text-xs text-ink shadow-lg">{content}</span>}
  </span>;
}

// Shared hint placement lives here so the main app and the setup/settings entry
// cannot drift apart. Styling and show/hide stay in ui-shared/form-controls.css.
let activeUiTip: HTMLElement | undefined;
function uiTipTarget(event: Event): HTMLElement | undefined {
  const target = (event.target as Element | null)?.closest<HTMLElement>('[data-ui-tip]');
  if (!target) return undefined;
  if (target.getAttribute('aria-expanded') === 'true' || target.dataset.state === 'open') return undefined;
  return target;
}
function placeUiTip(target: HTMLElement) {
  const pseudo = getComputedStyle(target, '::after');
  const width = parseFloat(pseudo.width), height = parseFloat(pseudo.height);
  if (!(width > 0) || !(height > 0)) return;
  const trigger = target.getBoundingClientRect();
  // A modal surface owns its own hint space; the page behind it must not push
  // the placement away from the trigger. Menus and dialogs can live outside #app.
  const scope = target.closest<HTMLElement>('dialog[open], [role="dialog"]') ?? document;
  const controls = [...scope.querySelectorAll<HTMLElement>('button, a[href], input, textarea, select')]
    .filter(element => element.getClientRects().length > 0)
    .map(element => element.getBoundingClientRect())
    .filter(box => box.width > 0 && box.height > 0 && box.right > 0 && box.bottom > 0 && box.left < innerWidth && box.top < innerHeight);
  // The hint must not cover its own trigger either. Buttons and links are
  // already in the obstacle list; other tip owners are added explicitly.
  if (!target.matches('button, a[href], input, textarea, select')) controls.push(trigger);
  const clamp = (value: number, max: number) => Math.max(8, Math.min(Math.max(8, max), value));
  const measure = (x: number, y: number) => {
    const left = clamp(x, innerWidth - width - 8);
    const top = clamp(y, innerHeight - height - 8);
    let cost = Number(left !== x) + Number(top !== y);
    for (const box of controls) {
      const overlapX = Math.min(left + width, box.right) - Math.max(left, box.left);
      const overlapY = Math.min(top + height, box.bottom) - Math.max(top, box.top);
      if (overlapX > 0.5 && overlapY > 0.5) cost += 1 + overlapX * overlapY / (width * height);
    }
    return { x: left, y: top, cost };
  };
  const candidates: { x: number; y: number; cost: number }[] = [];
  const bandTools = target.closest('.works-band-tools')?.getBoundingClientRect();
  const toolbar = target.closest('.works-toolbar')?.getBoundingClientRect();
  const toolbarActions = target.closest('.works-toolbar .actions')?.getBoundingClientRect();
  const row = target.closest('.work-row');
  const topbar = target.closest('.topbar-works .topbar-right')?.getBoundingClientRect();
  if (bandTools) {
    candidates.push(measure(bandTools.left - 5 - width, trigger.top + trigger.height / 2 - height / 2));
    // On narrow screens the tools group fills the second band row, so the
    // left-of-group hint would cover the search field. Place it beside the
    // first-row directory actions instead, where there is free space.
    const directoryActions = toolbar && target.closest('.works-toolbar')?.querySelector<HTMLElement>('.actions')?.getBoundingClientRect();
    if (directoryActions) candidates.push(measure(directoryActions.left - 5 - width, trigger.top - 9 - height));
  }
  if (toolbarActions) candidates.push(measure(toolbarActions.left - 5 - width, trigger.top - 9 - height));
  if (row) {
    const rowBox = row.getBoundingClientRect();
    const anchor = row.querySelector<HTMLElement>('.work-open, .work-quick-action')?.getBoundingClientRect() ?? trigger;
    candidates.push(measure(anchor.left - 5 - width, anchor.top + anchor.height / 2 - height / 2));
    candidates.push(measure(anchor.left - 5 - width, rowBox.bottom - height));
  }
  if (topbar) candidates.push(measure(topbar.left - 5 - width, trigger.top + trigger.height / 2 - height / 2));
  // Generic anchors keep every other surface on the same mechanism: above,
  // below, left and right of the trigger, then clamped into the viewport.
  candidates.push(
    measure(trigger.left + trigger.width / 2 - width / 2, trigger.top - 5 - height),
    measure(trigger.right - width, trigger.top - 5 - height),
    measure(trigger.left + trigger.width / 2 - width / 2, trigger.bottom + 5),
    measure(trigger.right - width, trigger.bottom + 5),
    measure(trigger.left - 5 - width, trigger.top + trigger.height / 2 - height / 2),
    measure(trigger.right + 5, trigger.top + trigger.height / 2 - height / 2),
  );
  const best = candidates.reduce((current, candidate) => candidate.cost < current.cost ? candidate : current);
  target.style.setProperty('--ui-tip-x', `${Math.round(best.x * 100) / 100}px`);
  target.style.setProperty('--ui-tip-y', `${Math.round(best.y * 100) / 100}px`);
}
function positionUiTip(event: Event) {
  const target = uiTipTarget(event);
  if (!target) return;
  activeUiTip = target;
  placeUiTip(target);
}
function repositionUiTip() {
  if (!activeUiTip?.isConnected || !activeUiTip.matches(':hover, :focus-visible')) return;
  placeUiTip(activeUiTip);
}
/** One shared placement for every entry that renders `[data-ui-tip]`.
    The desktop app, Core Settings and the full-page setup entry can all mount
    it; a document may register it once. */
let uiTipsRegistered = false;
export function registerUiTips() {
  if (uiTipsRegistered || typeof document === 'undefined') return;
  uiTipsRegistered = true;
  document.addEventListener('pointerover', positionUiTip);
  document.addEventListener('focusin', positionUiTip);
  window.addEventListener('resize', repositionUiTip);
  window.addEventListener('scroll', repositionUiTip, true);
}
