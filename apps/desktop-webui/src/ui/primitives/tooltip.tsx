let activeUiTip: HTMLElement | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let generation = 0;
// Visibility belongs to the controller, not the DOM attributes that a render may replace.
let visible = false;

function targetFor(node: EventTarget | null): HTMLElement | undefined {
  return node instanceof Element ? node.closest<HTMLElement>('[data-ui-tip]') ?? undefined : undefined;
}
function menuOpen(target: HTMLElement) {
  return (target.hasAttribute('aria-haspopup') && target.getAttribute('aria-expanded') === 'true') ||
    target.dataset.state === 'open' || !!target.closest('details[open] > summary');
}
function clearUiTip() {
  generation += 1;
  clearTimeout(timer);
  timer = undefined;
  visible = false;
  activeUiTip?.removeAttribute('data-ui-tip-visible');
  activeUiTip = undefined;
}
function placeUiTip(target: HTMLElement) {
  const pseudo = getComputedStyle(target, '::after');
  const width = parseFloat(pseudo.width), height = parseFloat(pseudo.height);
  if (!(width > 0) || !(height > 0)) return false;
  const rect = target.getBoundingClientRect(), gap = 6, inset = 8;
  if (width > innerWidth - 2 * inset) return false;
  const x = Math.max(inset, Math.min(innerWidth - width - inset, rect.left + (rect.width - width) / 2));
  const above = rect.top - gap - height, below = rect.bottom + gap;
  const sideX = rect.right + gap + width <= innerWidth - inset ? rect.right + gap : rect.left - gap - width >= inset ? rect.left - gap - width : undefined;
  const y = above >= inset ? above : below + height <= innerHeight - inset ? below :
    target.getAttribute('role') === 'separator' && sideX !== undefined && height <= innerHeight - 2 * inset ? Math.max(inset, Math.min(innerHeight - height - inset, rect.top + (rect.height - height) / 2)) : undefined;
  const side = above < inset && below + height > innerHeight - inset && y !== undefined;
  if (y === undefined) return false;
  const left = side ? sideX! : x;
  if (target.style.getPropertyValue('--ui-tip-x') !== `${left}px`) target.style.setProperty('--ui-tip-x', `${left}px`);
  if (target.style.getPropertyValue('--ui-tip-y') !== `${y}px`) target.style.setProperty('--ui-tip-y', `${y}px`);
  return true;
}
function showUiTip(target: HTMLElement) {
  if (activeUiTip !== target) return;
  if (!target.isConnected || !target.dataset.uiTip || !target.getClientRects().length || menuOpen(target) || !placeUiTip(target)) {
    clearUiTip();
    return;
  }
  timer = undefined;
  visible = true;
  target.setAttribute('data-ui-tip-visible', '');
}
export function repositionUiTip() {
  if (!activeUiTip) return;
  if (!activeUiTip.isConnected || !activeUiTip.dataset.uiTip || !activeUiTip.getClientRects().length || menuOpen(activeUiTip)) clearUiTip();
  else if (visible) {
    if (!placeUiTip(activeUiTip)) clearUiTip();
    else if (!activeUiTip.hasAttribute('data-ui-tip-visible')) activeUiTip.setAttribute('data-ui-tip-visible', '');
  }
}
let uiTipsRegistered = false;
export function registerUiTips() {
  if (uiTipsRegistered || typeof document === 'undefined') return;
  uiTipsRegistered = true;
  document.addEventListener('pointerover', event => {
    if (event.pointerType === 'touch') return;
    const target = targetFor(event.target);
    if (!target || target === targetFor(event.relatedTarget)) return;
    clearUiTip();
    if (menuOpen(target)) return;
    activeUiTip = target;
    const scheduledGeneration = generation;
    timer = setTimeout(() => { if (generation === scheduledGeneration) showUiTip(target); }, 500);
  });
  document.addEventListener('pointerout', event => {
    const target = targetFor(event.target);
    if (target && target === activeUiTip && target !== targetFor(event.relatedTarget)) clearUiTip();
  });
  document.addEventListener('focusin', event => {
    const target = targetFor(event.target);
    if (!target || !target.matches(':focus-visible')) return;
    clearUiTip();
    activeUiTip = target;
    showUiTip(target);
  });
  document.addEventListener('focusout', event => {
    if (targetFor(event.target) === activeUiTip) clearUiTip();
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') clearUiTip(); }, true);
  document.addEventListener('pointerdown', clearUiTip, true);
  window.addEventListener('hashchange', clearUiTip);
  window.addEventListener('resize', clearUiTip);
  window.addEventListener('scroll', clearUiTip, true);
  new MutationObserver(() => repositionUiTip()).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-expanded', 'data-state', 'open', 'data-ui-tip', 'hidden', 'inert', 'class', 'style'] });
}
