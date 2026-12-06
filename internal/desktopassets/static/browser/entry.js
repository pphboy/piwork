import { settingsLocation } from './settings-navigation.js';
function inSettings() {
    return !!settingsLocation(new URL(location.href))
        && document.querySelector('meta[name="piwork-mode"]')?.getAttribute('content') === 'hosted';
}
const settings = inSettings();
if (settings) {
    const stylesheet = document.querySelector('link[rel="stylesheet"]');
    if (stylesheet)
        stylesheet.href = '/desktop/core-settings.css';
    await import('./core-settings/app.js');
}
else {
    await import('./app.js');
}
// The two views have independent observers and draft owners. Navigating
// between them replaces the document after each view's history guard runs.
window.addEventListener('hashchange', () => {
    if (settings !== inSettings())
        location.reload();
});
//# sourceMappingURL=entry.js.map