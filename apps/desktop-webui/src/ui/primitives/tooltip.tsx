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
type UiTipSide = 'top' | 'bottom' | 'left' | 'right';
function placeUiTip(target: HTMLElement) {
  const pseudo = getComputedStyle(target, '::after');
  const width = parseFloat(pseudo.width), height = parseFloat(pseudo.height);
  if (!(width > 0) || !(height > 0)) return;
  const trigger = target.getBoundingClientRect();
  const gap = 6, inset = 8;
  // The hint belongs to its trigger: the Works groups keep their established
  // preferred side, while every other surface uses the generic above/below
  // placement. The hint only flips when the preferred side lacks room.
  const preferred: UiTipSide = target.closest('.works-empty') ? 'top'
    : target.closest('.works-toolbar') ? 'bottom'
    : target.closest('.work-row') ? 'left'
    : target.closest('.topbar-works') ? 'left' : 'top';
  const opposite: Record<UiTipSide, UiTipSide> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
  const place = (side: UiTipSide) => {
    const x = side === 'left' ? trigger.left - gap - width
      : side === 'right' ? trigger.right + gap
      : trigger.left + trigger.width / 2 - width / 2;
    const y = side === 'top' ? trigger.top - gap - height
      : side === 'bottom' ? trigger.bottom + gap
      : trigger.top + trigger.height / 2 - height / 2;
    const fits = side === 'top' ? y >= inset
      : side === 'bottom' ? y + height <= innerHeight - inset
      : side === 'left' ? x >= inset
      : x + width <= innerWidth - inset;
    return { side, x, y, fits };
  };
  const primary = place(preferred);
  const flipped = place(opposite[preferred]);
  const otherAxis: UiTipSide[] = preferred === 'top' || preferred === 'bottom' ? ['left', 'right'] : ['top', 'bottom'];
  const placed = primary.fits ? primary
    : flipped.fits ? flipped
    : otherAxis.map(place).find(candidate => candidate.fits) ?? primary;
  // Clamp only the centred axis to the viewport inset; never shift the hint
  // along its placement axis to dodge unrelated controls.
  const clamp = (value: number, max: number) => Math.max(inset, Math.min(Math.max(inset, max), value));
  const x = clamp(placed.x, innerWidth - width - inset);
  const y = clamp(placed.y, innerHeight - height - inset);
  target.style.setProperty('--ui-tip-x', `${Math.round(x * 100) / 100}px`);
  target.style.setProperty('--ui-tip-y', `${Math.round(y * 100) / 100}px`);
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
