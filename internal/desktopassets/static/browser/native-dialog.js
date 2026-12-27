/** The native top layer is required for forms nested inside the hosted surface.
 * Commands and focus restoration stay with the owner of the operation. */
export function settingsDialog(titleId, role, wrapped = false) {
    const element = document.createElement('dialog');
    element.classList.add('settings-child-dialog', 'desktop-dialog-surface');
    if (!wrapped)
        element.classList.add('desktop-dialog-layout');
    element.setAttribute('aria-labelledby', titleId);
    element.setAttribute('role', role);
    return element;
}
export function presentDialog(element) {
    if (!element || element.open)
        return;
    element.showModal();
}
//# sourceMappingURL=native-dialog.js.map