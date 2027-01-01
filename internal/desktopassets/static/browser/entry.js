import { installMarkdownFields } from './markdown-field.js';
import { settingsLocation } from './settings-navigation.js';
function inSetup() {
    return settingsLocation(new URL(location.href))?.pathname === '/setup'
        && document.querySelector('meta[name="piwork-mode"]')?.getAttribute('content') === 'hosted';
}
installMarkdownFields(document);
const setup = inSetup();
if (setup) {
    document.body.dataset.coreSetup = 'true';
    await import('./core-settings/app.js');
}
else {
    await import('./app.js');
}
// Setup keeps the full-page startup shell. Daily settings mount over Works.
window.addEventListener('hashchange', () => {
    if (setup !== inSetup())
        location.reload();
});
//# sourceMappingURL=entry.js.map