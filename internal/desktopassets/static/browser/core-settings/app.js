import { settingsHref, settingsLocation } from '../settings-navigation.js';
import { mountCommandMenu, fieldClass, checkboxClass, registerUiTips } from '../ui/index.js';
import { PageReadState } from './page-read-state.js';
import { createKnownDialogRecovery, safePackageRecoverySource } from './dialog-recovery.js';
import { captureViewGuard } from './view-scope.js';
import { NoticeStore, createNoticeHost } from './notices.js';
import { resultNotice, readFailureNotice, pageReadNoticeOwners } from './feedback-policy.js';
import { createLanguagePicker } from './i18n.js';
import { readWithDeadline } from './read-deadline.js';
import { pendingDots } from './pending.js';
import { ICON_SIZE } from './feedback-primitives.js';
import { startupShell } from './startup-shell.js';
import { mountQuickSetup } from './quick-setup.js';
import { randomUUID } from './browser-crypto.js';
import { packagePhaseView, packageSteps } from './package-phase.js';
import { modelPort } from './model-port.js';
import { ModelManagement } from './model-management.js';
import { ActionState, renderActionStates } from './action-state.js';
import { SkillEditor } from './skill-editor.js';
import { adapter, ConsoleError, inspectSkillFiles, inspectPackageFiles, } from "./adapter.js";
import { t, onLocaleChange, chooseLocale, languageChoices, applyDocumentTitle, formatNumber, } from './locale.js';
import { esc, icon, Button, NavLink, StatusLabel, Feedback, OwnedFeedback, PageHeader, Section, Field, Input, date, bytes, Disclosure, Copy, Empty, UploadProgress, } from "./components.js";
registerUiTips();
const surface = document.body.dataset.coreSetup === 'true' ? null : document.createElement('div');
const scope = surface ?? document.body;
const app = surface ? document.createElement('div') : document.querySelector('#app');
let mounted = false;
let startupReady = false;
let returnToDesktop;
let navigationHost;
if (surface) {
    surface.className = 'core-settings-page';
    app.className = 'core-settings-content';
    surface.append(app);
}
const activeSettings = () => !surface || mounted;
function placeBootStyleWarning(parent = document.body) {
    const warning = document.getElementById('piwork-boot-style-warning');
    if (warning && warning.parentElement !== parent)
        parent.append(warning);
}
let noticeHost;
const notices = new NoticeStore({ onChange: () => noticeHost?.render() });
noticeHost = createNoticeHost(notices, { document, closeLabel: () => t('common.close') });
scope.append(noticeHost.element);
function syncNotices() {
    notices.setIdentity(String(adapter.identityEpoch));
    const modal = [...scope.querySelectorAll('dialog[open]')].at(-1);
    placeBootStyleWarning(modal);
    const parent = modal || scope;
    if (noticeHost.element.parentElement !== parent)
        parent.append(noticeHost.element);
    const header = modal?.querySelector('.desktop-dialog-header, .dialog-heading') ?? null;
    noticeHost.setModalRegion(modal ? { container: modal, header, footer: modal.querySelector('.desktop-dialog-footer, .dialog-footer') } : null);
    const pageHeader = scope.querySelector('.topbar');
    noticeHost.setPageRegion(pageHeader ? { header: pageHeader } : null);
    noticeHost.render();
}
function publishNotice(notice) {
    notices.setIdentity(String(adapter.identityEpoch));
    notices.publish(notice);
    syncNotices();
}
const hosted = true;
const publicPath = settingsHref;
const currentURL = () => location.pathname + location.search + location.hash;
const currentSettings = () => settingsLocation(new URL(location.href));
// Catalog keys resolved on each render so a language switch updates page titles.
const modules = [
    ["module.status", "/"],
    ["module.about", "/about"],
    ["term.runtime", "/runtime"],
    ["module.quickSetup", "/setup"],
    ["module.models", "/models"],
    ["term.defaultWork", "/default-work"],
    ["module.skills", "/skills"],
    ["module.packages", "/packages"],
];
const moduleTitle = (value, fallback) => {
    const entry = modules.find(([, url]) => url === value);
    return entry ? t(entry[0]) : fallback;
};
onLocaleChange(() => {
    if (!activeSettings())
        return;
    if (!startupReady) {
        startupStatus(app.querySelector('.startup-error, [data-action="startup-retry"]') ? t('startup.unconfirmed') : '');
        return;
    }
    if (feedbackRenderer && feedback === renderedFeedback)
        feedback = renderedFeedback = feedbackRenderer();
    else
        feedbackRenderer = null;
    if (statusErrorRenderer && statusError === renderedStatusError)
        statusError = renderedStatusError = statusErrorRenderer();
    else
        statusErrorRenderer = null;
    renderPage();
    modelManagement.refreshLocale();
    refreshAccountMenu();
    syncNotices();
});
let quickSetup = null;
let pageURL = currentURL();
let path = currentSettings()?.pathname ?? '/runtime', loadId = 0, feedback = "", health = null, statusError = "", skills = [], packages = [], runtime = null, defaults = null, defaultDraft = null, runtimeDraft = { agentImage: "", provider: "", modelId: "", baseUrl: "", modelRef: "" }, operation = null;
// Retain the identity of localized notices without changing the existing HTML
// feedback contract. A later unrelated notice supersedes this renderer.
let feedbackRenderer = null;
let renderedFeedback = '';
let statusErrorRenderer = null;
let renderedStatusError = '';
let statusErrorSharesConnection = false;
let feedbackSequence = 0;
let activeFeedback = null;
function localizedFeedback(render, owner) {
    // Generic page results cannot borrow a pending/blocked mutation's identity.
    // ActionRecord failures are projected separately by renderConsoleActions.
    const sequence = ++feedbackSequence;
    const context = {
        owner: owner ?? { identity: String(adapter.identityEpoch), object: path, task: 'page-result', generation: sequence },
        key: sequence,
        text: '',
    };
    feedbackRenderer = () => {
        const previous = activeFeedback;
        activeFeedback = context;
        try {
            return render();
        }
        finally {
            activeFeedback = previous;
        }
    };
    return renderedFeedback = feedbackRenderer();
}
/** Explicit action results only; safety instructions continue to use Feedback. */
function resultFeedback(message, tone = 'info', recovery = '') {
    if (!activeFeedback)
        return localizedFeedback(() => resultFeedback(message, tone, recovery));
    const context = activeFeedback;
    context.text = message;
    const notice = resultNotice(context.owner, {
        phase: String(context.key), error: tone === 'error',
        warning: tone === 'warning' || tone === 'info', message: () => context.text,
        ...(recovery ? { recovery: { label: () => t('common.details'), run: () => {
                    if (String(adapter.identityEpoch) !== context.owner.identity)
                        return;
                    if (path !== context.owner.object) {
                        navigate(publicPath(context.owner.object));
                        return;
                    }
                    scope.querySelector('.owned-feedback button, .owned-feedback a')?.focus();
                } } } : {}),
    });
    if (notice)
        publishNotice(notice);
    if (tone === 'success' || tone === 'info')
        return '';
    return `<div class="owned-feedback ${tone}" role="status"><span>${esc(message)}</span>${recovery ? `<div class="feedback-actions">${recovery}</div>` : ''}</div>`;
}
function localizedStatusError(error, sharesConnection = false) {
    statusErrorSharesConnection = sharesConnection;
    statusErrorRenderer = () => err(error);
    return renderedStatusError = statusErrorRenderer();
}
let dirty = false, saving = false, readbackRequired = false, pollTimer, statusTimer;
let dialogRecord = null;
let currentModalTitleText = () => currentModalTitle;
let dialog = null, dialogOrigin = null, dialogAction = null, dialogDirty = false, upload = null, uploadKind = "npm", uploadTarget, uploadType = "skill", packageIntent = null, packageSourceDraft = "", intentLocked = false, rateUntil = 0;
const defaultFields = ['skills', 'packages', 'agentsMd'];
let defaultConflicts = [];
let defaultAutoTimer;
const defaultAutoFields = new Set();
let defaultComposing = false;
let defaultAutoIdentity = -1;
let defaultAgentsImported = false;
let defaultAutoFailed = false;
let setupJourney = null;
let defaultTarget = null;
let productInfo = null;
let runtimeEditing = null, defaultEditSection = null, overviewDataConfirmed = false, rememberedOperation = null, referenceReturn = null;
let pendingNavigation = null, modalError = "", currentModalTitle = "", submissionPending = false;
let preflightPending = false, selectionVersion = 0;
const actions = new ActionState(() => renderConsoleActions());
const modelManagement = new ModelManagement(() => { if (path === '/models' || path.startsWith('/models/'))
    renderPage(); }, value => { dirty = value; }, (error, identity) => isCurrentSessionError(error, identity), openModelTestDialog, publishNotice, undefined, owner => notices.resolve(owner), scope, confirmModelAction, action => confirmDiscard(action), id => navigate('/models/' + encodeURIComponent(id), true));
let defaultModelReadFailed = false;
let defaultModelReadSharesConnection = false;
let modelCatalogError = '';
let modelCatalogSharesConnection = false;
const pageReadState = new PageReadState();
let shellView = '', preparation = null;
let pageRead = null;
let pageRetryCycle = 0, pageRetryAttempt = 0, pageRetryTimer;
let healthRead = null;
let operationRead = null;
let releaseAgentImage = '', runtimeDefaultsError = '';
let actionIdentity = adapter.identityEpoch;
// Capability library state. Only the selected Skill exposes files; the editor
// owns the current path, draft and submitted snapshot.
const skillEditor = new SkillEditor({
    identity: () => adapter.identityEpoch,
    files: name => adapter.skillFiles(name),
    read: (name, file) => adapter.skillFile(name, file),
    save: (name, file, content, version) => adapter.saveSkillFile(name, file, content, version),
});
let libraryKind = "skills";
let libraryQuery = "";
let libraryFiles = null;
let libraryError = "";
let openFolders = new Set();
let mobileDetail = false;
let discardDialog = null;
const libraryMenus = new Map();
let transitionDialog = null;
let pendingTransition = null;
const manualLabelKeys = { 'save-defaults': 'intent.savingDefaults', refresh: 'intent.readingPage', 'verify-runtime': 'intent.verifyingRuntime', 'refresh-status': 'intent.checkingStatus', 'refresh-operation': 'intent.checkingOperation', 'resume-observation': 'intent.resumingObservation', readback: 'intent.readingConfiguration', 'read-default-model': 'intent.readingConfiguration', 'sign-out': 'intent.signingOut' };
function consoleIntent(button) {
    if (button.closest('#quick-setup'))
        return;
    const name = button.dataset.action || '', label = manualLabelKeys[name] ? t(manualLabelKeys[name]) : undefined;
    if (name === 'choose-default-model')
        return defaultModelIntent(button.dataset.modelRef || '', '[data-action="choose-default-model"]');
    if (!label)
        return;
    if (name === 'save-defaults')
        return { key: 'save-defaults', kind: 'configuration', resource: 'defaults', label, target: t('term.defaultWork'), anchor: '[data-action="save-defaults"]', view: path };
    return { key: name === 'sign-out' ? `manual:${path}:${name}` : `read:${path}`, kind: name === 'sign-out' ? 'identity' : 'read', label, target: path.startsWith('/operations/') ? routeId() : name === 'sign-out' ? adapter.account : path === '/runtime' ? t('term.runtime') : path === '/default-work' ? t('term.defaultWork') : t('term.core'), anchor: `[data-action="${name}"]`, view: path };
}
function publishPageReadNotice(notice) {
    for (const owner of pageReadNoticeOwners(notice, notices.items())) {
        if (owner.generation < notice.generation)
            notices.resolve(owner);
    }
    publishNotice(notice);
}
function reportReadFailure(error, identity, origin, view, retry = () => void loadPage(true)) {
    if (ownTransportReadFailure(error))
        return true;
    publishPageReadNotice(readFailureNotice({ identity: String(identity), object: origin, generation: view }, error?.code || 'READ_FAILED', () => err(error), { label: () => t('common.retry'), run: () => {
            if (identity === adapter.identityEpoch && origin === path && view === loadId)
                retry();
        } }));
    return false;
}
function renderConsoleActions() {
    if (!activeSettings())
        return;
    if (actionIdentity !== adapter.identityEpoch) {
        actionIdentity = adapter.identityEpoch;
        actions.clear();
        return;
    }
    renderActionStates(scope, actions, path, consoleIntent, record => !record.recover || record.pending || record.blocked || record.refresh === 'failed'
        || ['RESULT_UNKNOWN', 'INVALID_RESPONSE', 'ACCEPTANCE_UNKNOWN'].includes(record.errorCode || '')
        || !dialog || dialogRecord === record);
    for (const record of actions.records.values()) {
        if (record.view !== path || record.pending || (!record.error && record.refresh !== 'failed'))
            continue;
        if (record.kind === 'read') {
            const identity = String(actionIdentity), origin = path, view = loadId;
            publishPageReadNotice(readFailureNotice({ identity, object: origin, generation: view }, record.errorCode || 'READ_FAILED', () => `${moduleTitle(origin, record.targetText?.() ?? record.target)} · ${record.errorText?.() ?? record.error ?? ''}`, { label: () => t('common.retry'), run: () => {
                    if (identity === String(adapter.identityEpoch) && origin === path && view === loadId)
                        void loadPage(true);
                } }));
            continue;
        }
        const notice = resultNotice({ identity: String(actionIdentity), object: record.view || path,
            task: record.key, generation: record.token }, {
            phase: record.refresh === 'failed' ? 'refresh-failed' : 'failed',
            unknown: record.blocked, error: true,
            message: () => record.refresh === 'failed'
                ? t('refresh.notConfirmed', { message: record.resultText?.() ?? record.result ?? '', error: record.refreshErrorText?.() ?? record.refreshError ?? '' })
                : `${record.targetText?.() ?? record.target} · ${record.errorText?.() ?? record.error ?? ''}`,
            recovery: { label: () => t('common.details'), run: () => {
                    if (!actions.current(record) || actionIdentity !== adapter.identityEpoch || record.view !== path)
                        return;
                    if (record.recover && !record.blocked && record.refresh !== 'failed'
                        && !['RESULT_UNKNOWN', 'INVALID_RESPONSE', 'ACCEPTANCE_UNKNOWN'].includes(record.errorCode || '')) {
                        record.recover();
                        return;
                    }
                    const anchor = record.anchor ? scope.querySelector(record.anchor) : null;
                    const region = anchor?.closest('dialog,main') || scope.querySelector('main');
                    const target = region?.querySelector('.owned-feedback button:not([disabled]), .owned-feedback a, [data-action="readback"], [data-action="refresh"]') || anchor;
                    target?.scrollIntoView({ block: 'nearest' });
                    target?.focus();
                } },
        });
        if (notice)
            publishNotice(notice);
    }
    syncNotices();
}
class ConsoleViewChanged extends Error {
}
function currentView(includeDialog = true, allowIdentityChange = false) {
    return captureViewGuard(() => ({ path, load: loadId, dialog, identity: adapter.identityEpoch }), {
        includeDialog,
        allowIdentityChange,
    });
}
async function awaitCurrent(promise, allowIdentityChange = false) {
    const valid = currentView(true, allowIdentityChange);
    try {
        const value = await promise;
        if (!valid())
            throw new ConsoleViewChanged();
        return value;
    }
    catch (error) {
        if (error instanceof ConsoleError && error.code === 'SESSION_EXPIRED')
            throw error;
        if (!valid())
            throw new ConsoleViewChanged();
        throw error;
    }
}
async function tracked(intent, perform) {
    const previous = actions.records.get(intent.key);
    if (previous?.blocked && (scope.querySelector('#dialog-submit')?.dataset.resumeSubmission === 'true' || /Resume this submission/.test(scope.querySelector('#dialog-submit')?.textContent || '')))
        previous.blocked = false;
    const conflict = actions.conflict(intent);
    if (conflict) {
        showToast(() => t('conflict.waiting', { target: conflict.target }));
        return;
    }
    const record = actions.begin(intent);
    try {
        await perform(record);
        actions.finish(record);
    }
    catch (error) {
        if (error instanceof ConsoleViewChanged) {
            actions.finish(record);
            return;
        }
        const explained = feedback.includes(err(error)) || statusError === err(error);
        actions.fail(record, error);
        if (record.view === path && actions.current(record)) {
            if (!isSessionError(error) && !explained) {
                if (record.kind === 'read') {
                    feedback = localizedFeedback(() => OwnedFeedback(err(error), 'error', Button(t('common.retry'), 'refresh')));
                    renderPage();
                }
                else
                    showError(error);
            }
        }
    }
}
function confirmedMutation(message) {
    const record = [...actions.records.values()].find(record => record.pending && record.kind !== 'read' && record.view === path);
    if (record)
        actions.confirm(record, message);
    return record;
}
async function refreshConfirmed(message, read, destination = path, translate = () => message) {
    if (destination !== path)
        return;
    const record = confirmedMutation(message) || [...actions.records.values()].find(record => record.result === message);
    if (record)
        record.resultText = translate;
    feedback = localizedFeedback(() => resultFeedback(translate(), 'success'));
    renderPage();
    if (record) {
        await actions.refresh(record, read);
        if (destination === path && actions.current(record)) {
            if (record.refresh === 'failed') {
                feedback = localizedFeedback(() => resultFeedback(t('refresh.notConfirmed', { message: translate(), error: record.refreshErrorText?.() ?? record.refreshError ?? '' }), 'warning', Button(t('refresh.retry'), 'readback', 'secondary')));
            }
            renderPage();
        }
    }
    else {
        try {
            await read();
            if (destination === path)
                renderPage();
        }
        catch (error) {
            if (destination === path && !isSessionError(error)) {
                feedback = localizedFeedback(() => resultFeedback(t('refresh.notConfirmed', { message: translate(), error: err(error) }), 'warning', Button(t('refresh.retry'), 'readback', 'secondary')));
                renderPage();
            }
        }
    }
}
const languagePicker = createLanguagePicker({ choices: languageChoices, label: () => t('lang.menu'), onChoose: locale => {
        chooseLocale(locale);
    } });
function languageButtons() {
    return `<button type="button" class="btn ghost small language-trigger" data-action="language" data-language-trigger="login" aria-haspopup="listbox" aria-expanded="${languagePicker.isOpen}">${icon('globe', ICON_SIZE.control)}<span>${t('lang.menu')}</span>${icon('down', ICON_SIZE.inline)}</button>`;
}
function accountMenuContent() {
    const selected = languageChoices().find(choice => choice.selected)?.label || '';
    const language = `<button class="btn quiet language-trigger" type="button" role="menuitem" data-action="language" data-language-trigger="account" data-language-submenu="true" tabindex="-1" aria-haspopup="listbox" aria-expanded="${languagePicker.isSubmenu}">${icon('globe', ICON_SIZE.control)}<span>${t('lang.menu')}</span><span class="language-current">${esc(selected)}</span>${icon('chevron', ICON_SIZE.inline)}</button>`;
    return `<div class="dropdown-title">${esc(adapter.account)}</div><div class="modal-body"><p class="account-context"><span title="${esc(adapter.coreUrl)}">${t('shell.coreWithValue', { value: esc(adapter.coreUrl || t('shell.unavailable')) })}</span></p><div class="menu-list"><a class="btn" href="/about" data-nav role="menuitem" tabindex="-1">${icon('info', ICON_SIZE.control)} ${t('shell.aboutPiwork')}</a><div class="menu-separator" role="separator"></div>${language}</div></div>`;
}
function shell(body) {
    const view = `${adapter.identityEpoch}:${loadId}:${path}`;
    const preserve = shellView === view;
    // Same-view reads must preserve both the open surface and its trigger's state.
    const accountOpen = preserve && app.querySelector('#account-dropdown')?.hidden === false;
    const navigationOpen = preserve && !!app.querySelector('.nav')?.classList.contains('open');
    if (!preserve)
        closeAccountMenu();
    const nav = [
        [t(surface ? 'coreSettings.runtime' : 'term.runtime'), '/runtime', ['/', '/runtime', '/setup'].includes(path), 'admin-overview'],
        [t(surface ? 'coreSettings.models' : 'shell.navModelsShort'), '/models', path === '/models' || path.startsWith('/models/'), 'admin-models'],
        [t('workSetup.libraryTab'), '/skills', /^\/(skills|packages|operations)(\/|$)/.test(path), 'grid'],
        [t(surface ? 'coreSettings.defaults' : 'workSetup.defaultsTab'), '/default-work', path === '/default-work', 'admin-setup'],
    ];
    const navigation = nav.map(([name, url, active, glyph]) => `<a href="${url}" data-nav class="${active ? 'active' : ''}" ${active ? 'aria-current="page"' : ''}>${icon(glyph, ICON_SIZE.control)}<span>${name}</span></a>`).join('');
    const menu = `<div class="topbar-account">
    <a class="btn ghost small workbench-link" href="/#/works" data-workbench>${t('shell.workbench')}</a>
    <div class="account-menu">
      <button type="button" id="account-trigger" class="btn icon-button account-button" aria-label="${t('shell.menu')}" data-ui-tip="${t('shell.menu')}" aria-haspopup="menu" aria-expanded="${accountOpen}" aria-controls="account-dropdown">${icon('settings', ICON_SIZE.control)}</button>
      <div id="account-dropdown" class="admin-account-dropdown command-dropdown compact-menu" role="menu" aria-label="${t('shell.menu')}" hidden>${accountMenuContent()}</div>
    </div>
  </div>`;
    const content = `<main id="${surface ? 'core-settings-main' : 'main'}" class="main task-main" tabindex="-1"><div id="page-read-status" class="page-read-status" aria-live="polite"></div><div id="core-availability-slot"></div>${body}</main>`;
    if (navigationHost && surface) {
        const template = document.createElement('template');
        template.innerHTML = `<a href="/#/works" data-settings-return>${t('shell.workbench')}</a>` + navigation;
        template.content.querySelectorAll('a[data-nav]').forEach(link => { link.href = publicPath(link.getAttribute('href')); });
        if (navigationHost.innerHTML !== template.innerHTML)
            navigationHost.replaceChildren(template.content);
    }
    const html = surface
        ? content
        : `<header class="topbar task-shell"><div class="topbar-inner">
    <a class="brand" href="/#/works" data-workbench aria-label="${t('shell.desktopBrand')}"><img class="brand-logo" src="/desktop/piwork-logo.svg" alt="" width="40" height="40"><span class="brand-divider"></span><span class="brand-sub">Desktop</span></a>
    <nav class="nav${navigationOpen ? ' open' : ''}" aria-label="${t('shell.coreSettings')}">${navigation}</nav>
    <button class="btn ghost mobile-menu" data-action="menu" aria-label="${t('shell.openNavigation')}" aria-expanded="${navigationOpen}">${t('shell.coreSettings')} ${icon('down', ICON_SIZE.inline)}</button>
    ${menu}
  </div></header>
  ${content}`;
    // Add Model is rendered inside the page. Do not let reconciliation delete
    // the independently owned recovery control when replacing that dialog.
    const warning = document.getElementById('piwork-boot-style-warning');
    if (warning && app.contains(warning))
        placeBootStyleWarning();
    if (preserve)
        reconcileConsoleHTML(app, html);
    else
        app.innerHTML = html;
    shellView = view;
    syncAvailability();
    app.querySelectorAll('a[data-nav]').forEach(link => {
        const value = link.getAttribute('href') ?? '';
        if (value.startsWith('/') && !value.startsWith('/#/'))
            link.setAttribute('href', publicPath(value));
    });
    if (!surface)
        applyDocumentTitle(t('title.format', { page: moduleTitle(path, t('shell.coreSettings')) }));
    startStatusTimer();
}
/** Same-view rendering borrows Desktop's small DOM reconciler; navigation still creates a fresh view. */
function reconcileConsoleHTML(parent, html) {
    const template = document.createElement('template');
    template.innerHTML = html;
    const focused = document.activeElement;
    const selection = focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement
        ? { start: focused.selectionStart, end: focused.selectionEnd, direction: focused.selectionDirection } : null;
    const scroll = [...parent.querySelectorAll('*')].filter(node => node.scrollTop || node.scrollLeft).map(node => ({ node, top: node.scrollTop, left: node.scrollLeft }));
    const x = window.scrollX, y = window.scrollY;
    const key = (node) => {
        if (!(node instanceof Element))
            return `#${node.nodeType}`;
        if (node.id)
            return `id:${node.id}`;
        if (node.hasAttribute('data-action-status'))
            return `status:${node.getAttribute('data-action-status')}`;
        if (node.matches('button[data-action],button[data-model-action]'))
            return `action:${['action', 'model-action', 'id', 'name', 'direction', 'section', 'kind', 'locale'].map(name => node.getAttribute('data-' + name) || '').join(':')}`;
        if (node.matches('input,select,textarea'))
            return `${node.tagName}:${node.getAttribute('name') || node.getAttribute('data-default-skill') || node.getAttribute('data-default-package') || ''}`;
        if (node instanceof HTMLAnchorElement) {
            const target = new URL(node.getAttribute('href') || '', location.origin);
            return `link:${settingsLocation(target)?.pathname ?? target.pathname}`;
        }
        if (node instanceof HTMLDetailsElement)
            return `details:${node.querySelector('summary')?.textContent}`;
        if (node.tagName === 'SECTION')
            return node.querySelector('[data-model-form]') ? 'section:model-form' : `section:${node.querySelector('h2')?.textContent}`;
        return `${node.tagName}:${node.getAttribute('class')?.split(' ')[0] || ''}`;
    };
    const patch = (target, incoming) => {
        if (target instanceof Element && incoming instanceof Element) {
            // The action renderer owns its stable status regions and the open account menu.
            if (target.id === 'page-read-status' || target.id === 'core-availability-slot' || target.id === 'account-dropdown' || target.hasAttribute('data-action-status') || target.hasAttribute('data-library-menu'))
                return;
            for (const attr of [...target.attributes])
                if (!incoming.hasAttribute(attr.name) && !(target instanceof HTMLDetailsElement && attr.name === 'open') && !attr.name.startsWith('data-action-') && !(target === focused && ['aria-invalid', 'aria-errormessage'].includes(attr.name)))
                    target.removeAttribute(attr.name);
            for (const attr of [...incoming.attributes])
                if (target.getAttribute(attr.name) !== attr.value)
                    target.setAttribute(attr.name, attr.value);
            if (target instanceof HTMLInputElement && incoming instanceof HTMLInputElement) {
                if (target.type !== 'file' && target.type !== 'password' && target !== focused && target.value !== incoming.value)
                    target.value = incoming.value;
                target.checked = incoming.checked;
            }
            if (target instanceof HTMLTextAreaElement && incoming instanceof HTMLTextAreaElement) {
                if (target !== focused && target.value !== incoming.value)
                    target.value = incoming.value;
                return;
            }
            children(target, incoming);
            if (target instanceof HTMLSelectElement && incoming instanceof HTMLSelectElement && target.value !== incoming.value)
                target.value = incoming.value;
        }
        else if (target.nodeValue !== incoming.nodeValue)
            target.nodeValue = incoming.nodeValue;
    };
    const children = (target, incoming) => {
        let cursor = target.firstChild;
        const used = new Set();
        const desired = [...incoming.childNodes];
        for (const [index, child] of desired.entries()) {
            if (cursor && key(cursor) !== key(child)) {
                const remaining = new Set(desired.slice(index).map(key));
                while (cursor && !remaining.has(key(cursor))) {
                    const next = cursor.nextSibling;
                    target.removeChild(cursor);
                    cursor = next;
                }
            }
            if (cursor && key(cursor) === key(child)) {
                const next = cursor.nextSibling;
                used.add(cursor);
                patch(cursor, child);
                cursor = next;
            }
            else {
                const match = [...target.childNodes].find(node => node !== cursor && !used.has(node) && key(node) === key(child));
                if (match) {
                    used.add(match);
                    target.insertBefore(match, cursor);
                    patch(match, child);
                }
                else {
                    const inserted = child.cloneNode(true);
                    used.add(inserted);
                    target.insertBefore(inserted, cursor);
                }
            }
        }
        while (cursor) {
            const next = cursor.nextSibling;
            target.removeChild(cursor);
            cursor = next;
        }
    };
    children(parent, template.content);
    if (focused instanceof HTMLElement && focused.isConnected && document.activeElement !== focused)
        focused.focus({ preventScroll: true });
    if (selection && (focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement)) {
        try {
            focused.setSelectionRange(selection.start, selection.end, selection.direction || undefined);
        }
        catch { /* Non-text controls have no selection range. */ }
    }
    for (const item of scroll)
        if (item.node.isConnected) {
            item.node.scrollTop = item.top;
            item.node.scrollLeft = item.left;
        }
    if (window.scrollX !== x || window.scrollY !== y)
        window.scrollTo(x, y);
}
function disposeQuickSetup() {
    quickSetup?.dispose();
    quickSetup = null;
}
function renderQuickSetup() {
    // Background errors and sign-out failures must not replace the active form.
    if (quickSetup && scope.querySelector('#quick-setup')) {
        scope.querySelector('#quick-feedback').innerHTML = feedback;
        // The mounted form keeps its DOM, but the browser title still follows the
        // selected language, exactly as shell() would render it.
        applyDocumentTitle(t('title.format', { page: moduleTitle(path, t('title.details')) }));
        renderConsoleActions();
        return;
    }
    shell(PageHeader(t('module.quickSetup'), t('read.quickSetupDetail')) +
        `<div id="quick-feedback">${feedback}</div><section class="section quick-setup-section" aria-label="${t('module.quickSetup')}"><div id="quick-setup" class="setup-main quick-setup"></div></section>`);
    const epoch = adapter.identityEpoch, ticket = loadId;
    quickSetup = mountQuickSetup(scope.querySelector('#quick-setup'), {
        notify: publishNotice,
        resolve: owner => notices.resolve(owner),
        identity: () => String(epoch),
        csrf: () => adapter.csrfToken,
        current: () => adapter.session && epoch === adapter.identityEpoch && path === '/setup' && ticket === loadId,
        expired: () => {
            dirty = false;
            app.innerHTML = consoleStartup();
            void startConsole();
        },
        dirty: value => { dirty = value; },
        preparation: new URLSearchParams(currentSettings()?.search).get('step') === 'prepare',
        step: step => {
            const url = publicPath('/setup') + (step === 'preparation' ? '?step=prepare' : '');
            history.replaceState({ path }, '', url);
            pageURL = url;
        },
        navigate: href => {
            const url = new URL(href, location.origin);
            if (url.origin === location.origin && settingsLocation(url))
                navigate(url.href);
            else
                leaveForWorkbench(url.href);
        },
    });
}
function hasDefaultDraftInLibrary() {
    const journey = setupJourney;
    return journey !== null && defaultFields.some(field => JSON.stringify(journey.draft[field]) !== JSON.stringify(journey.baseline[field]));
}
function leaveForWorkbench(href) {
    const leave = () => {
        dirty = false;
        disposeQuickSetup();
        if (surface) {
            const callback = returnToDesktop;
            endCoreSettings();
            callback?.(href);
        }
        else {
            location.assign(href ?? '/#/works');
        }
    };
    if (settingsWritePending())
        return;
    const discardDefaultDraft = hasDefaultDraftInLibrary();
    if (quickSetup)
        quickSetup.requestLeave(leave);
    else if (skillEditor.dirty || skillEditor.unknown)
        requestSkillLeave(leave, discardDefaultDraft);
    else if (discardDefaultDraft)
        confirmDiscard(leave, t('journey.discardOnClose'));
    else if (dirty || dialogDirty)
        confirmDiscard(leave);
    else
        leave();
}
function closeAccountMenu(restore = false) {
    languagePicker.close();
    const menu = scope.querySelector('#account-dropdown');
    if (menu)
        menu.hidden = true;
    const trigger = scope.querySelector('#account-trigger');
    trigger?.setAttribute('aria-expanded', 'false');
    if (restore)
        trigger?.focus({ preventScroll: true });
}
function refreshAccountMenu() {
    const menu = scope.querySelector('#account-dropdown');
    if (!menu) {
        if (languagePicker.isSubmenu)
            languagePicker.close();
        return;
    }
    menu.innerHTML = accountMenuContent();
    menu.setAttribute('aria-label', t('shell.accountMenu'));
    if (languagePicker.isSubmenu)
        languagePicker.reanchor(menu.querySelector('[data-language-trigger="account"]'), menu);
}
function openAccountMenu(last = false) {
    languagePicker.close();
    refreshAccountMenu();
    const menu = scope.querySelector('#account-dropdown'), trigger = scope.querySelector('#account-trigger');
    if (!menu || !trigger)
        return;
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    const box = trigger.getBoundingClientRect();
    menu.style.right = `${Math.min(Math.max(8, innerWidth - box.right), innerWidth - menu.offsetWidth - 8)}px`;
    menu.style.top = `${Math.min(box.bottom + 6, Math.max(8, innerHeight - menu.offsetHeight - 8))}px`;
    const items = menu.querySelectorAll('[role=menuitem]:not([disabled]),[role=menuitemradio]:not([disabled])');
    (last ? items[items.length - 1] : items[0])?.focus({ preventScroll: true });
}
let accountPointerOutside = false;
scope.addEventListener('pointerdown', event => {
    accountPointerOutside = !event.target.closest('#account-dropdown,#account-trigger')
        && !(languagePicker.isSubmenu && event.target.closest('.language-picker'));
});
scope.addEventListener('pointerup', event => {
    if (accountPointerOutside && scope.querySelector('#account-dropdown')?.hidden === false && !event.target.closest('#account-dropdown,#account-trigger'))
        closeAccountMenu();
    accountPointerOutside = false;
});
scope.addEventListener('pointercancel', () => { accountPointerOutside = false; });
window.addEventListener('resize', () => {
    if (scope.querySelector('#account-dropdown')?.hidden === false)
        closeAccountMenu(true);
    if (surface && mounted)
        syncNotices();
});
scope.addEventListener('keydown', event => {
    const target = event.target, menu = scope.querySelector('#account-dropdown');
    if (target.closest('#account-trigger') && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
        event.preventDefault();
        openAccountMenu(event.key === 'ArrowUp');
        return;
    }
    if (!menu || menu.hidden)
        return;
    if (event.key === 'Escape') {
        event.preventDefault();
        closeAccountMenu(true);
        return;
    }
    if (!menu.contains(target))
        return;
    const items = [...menu.querySelectorAll('[role=menuitem]:not([disabled]),[role=menuitemradio]:not([disabled])')], index = items.indexOf(target);
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        items[event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    }
    else if (event.key === 'Tab') {
        closeAccountMenu(true);
    }
    else if (event.key === ' ' && target instanceof HTMLAnchorElement) {
        event.preventDefault();
        target.click();
    }
});
function showToast(message) {
    publishNotice({ identity: String(adapter.identityEpoch), object: path, task: 'local-result',
        generation: loadId, key: `local:${++feedbackSequence}`, tone: 'success', message });
}
function clearPolling() {
    clearTimeout(pollTimer);
    clearInterval(statusTimer);
}
function startStatusTimer() {
    clearInterval(statusTimer);
    statusTimer = setInterval(() => {
        if (document.visibilityState !== "visible")
            return;
        void guardIdentity().then(() => { if (path === "/" && !dialog)
            return refreshHealth(false); }).catch(error => { if (!(error instanceof ConsoleViewChanged) && !isSessionError(error) && path === "/")
            showError(error); });
    }, 15000);
}
async function guardIdentity() {
    if (!activeSettings())
        throw new ConsoleViewChanged();
    const epoch = adapter.identityEpoch;
    await adapter.guard();
    if (!activeSettings())
        throw new ConsoleViewChanged();
    if (epoch !== adapter.identityEpoch) {
        modelConfirmation?.cancel();
        closeAccountMenu();
        disposeQuickSetup();
        dirty = false;
        skillEditor.reset();
        libraryFiles = null;
        actions.clear();
        actionIdentity = adapter.identityEpoch;
        void loadPage();
        throw new ConsoleViewChanged();
    }
}
function err(e) {
    if (e instanceof ConsoleError && e.correlationId)
        return `${e.message} ${t('errors.correlationId')} ${e.correlationId}`;
    return e instanceof Error
        ? e.message
        : t('errors.requestFailed');
}
function isCurrentSessionError(error, identity) {
    // The adapter revokes the current identity before throwing its own 401. A new
    // authenticated identity, however, must never be cleared by an older request.
    return (identity === adapter.identityEpoch || !adapter.session) && isSessionError(error);
}
function isSessionError(e) {
    if (e instanceof ConsoleError && e.code === "SESSION_EXPIRED") {
        disposeQuickSetup();
        closeAccountMenu();
        clearPolling();
        resetDefaultAutosave();
        upload = null;
        packageIntent = null;
        intentLocked = false;
        closeDialog(true);
        closeDiscardDialog();
        cancelTransition();
        closeLibraryMenu();
        skillEditor.reset();
        libraryFiles = null;
        dirty = false;
        app.innerHTML = consoleStartup();
        void startConsole();
        return true;
    }
    return false;
}
function recoveryActions(e) {
    if (e instanceof ConsoleError) {
        if (e.code === "DEFAULT_REFERENCE")
            return NavLink(t('recovery.openDefaultWork'), "/default-work", "btn secondary");
        if (e.code === "PACKAGE_BUSY")
            return (NavLink(t('module.packages'), "/packages", "btn secondary") +
                " " +
                Button(t('recovery.refreshEntry'), "refresh"));
        if (e.code === "RESULT_UNKNOWN")
            return Button(path === "/runtime"
                ? t('recovery.readRuntime')
                : path === "/default-work"
                    ? t('recovery.readDefaults')
                    : t('recovery.refreshData'), "readback");
    }
    return "";
}
function showError(e) {
    for (const record of actions.records.values())
        if (record.pending && record.view === path)
            actions.fail(record, e);
    if (isSessionError(e))
        return;
    const owned = [...actions.records.values()].some(record => record.view === path && record.error === err(e));
    feedback = localizedFeedback(() => owned
        ? OwnedFeedback(err(e), "error", recoveryActions(e))
        : resultFeedback(err(e), "error", recoveryActions(e)));
    renderPage();
}
function routeId() {
    try {
        return decodeURIComponent(path.split("/").slice(2).join("/"));
    }
    catch {
        return "";
    }
}
function settingsWritePending() {
    return saving || submissionPending || skillEditor.saving || modelManagement.writePending ||
        [...actions.records.values()].some(record => record.pending && record.kind !== 'read');
}
function setSettingsRoute(next, search = '', fromHistory = false) {
    path = next;
    if (!fromHistory)
        history.pushState({ path }, '', publicPath(path) + search);
    pageURL = currentURL();
}
function navigate(next, force = false, fromHistory = false, focusDefault) {
    if (settingsWritePending() && !force)
        return;
    const url = new URL(next, location.origin);
    const destination = settingsLocation(url) ?? url;
    next = destination.pathname === '/' ? '/runtime' : destination.pathname;
    if (next === path && destination.search === settingsLocation(new URL(pageURL, location.origin))?.search && !force && !fromHistory)
        return;
    const execute = () => {
        modelConfirmation?.cancel();
        disposeQuickSetup();
        clearPolling();
        skillEditor.leave();
        libraryFiles = null;
        libraryError = "";
        openFolders.clear();
        mobileDetail = false;
        closeLibraryMenu();
        dirty = false;
        feedback = "";
        statusError = "";
        readbackRequired = false;
        saving = false;
        operation = null;
        upload = null;
        packageIntent = null;
        intentLocked = false;
        closeDialog(true);
        defaultTarget = focusDefault ?? null;
        setSettingsRoute(next, destination.search, fromHistory);
        if (surface ? path === '/setup' : path !== '/setup') {
            dirty = false;
            location.reload();
            return;
        }
        if (startupReady)
            void loadPage();
        else {
            app.innerHTML = consoleStartup();
            void startConsole();
        }
        if (surface)
            app.querySelector('main')?.scrollTo(0, 0);
        else
            window.scrollTo(0, 0);
    };
    if (quickSetup && !force) {
        quickSetup.requestLeave(execute);
        return;
    }
    if ((skillEditor.dirty || skillEditor.unknown) && next !== path && !force) {
        requestSkillLeave(execute);
        return;
    }
    if ((dirty || dialogDirty) && !force) {
        confirmDiscard(execute);
        return;
    }
    execute();
}
function trapDialogFocus(el) {
    el.addEventListener("keydown", (event) => {
        if (event.key !== 'Tab' || event.target.closest('dialog') !== el)
            return;
        const nodes = [
            ...el.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex="0"]'),
        ].filter((n) => n.getClientRects().length && !n.hasAttribute("hidden"));
        if (!nodes.length) {
            event.preventDefault();
            el.focus();
            return;
        }
        const first = nodes[0], last = nodes[nodes.length - 1];
        if (event.shiftKey &&
            (document.activeElement === first || !el.contains(document.activeElement))) {
            event.preventDefault();
            last.focus();
        }
        else if (!event.shiftKey &&
            (document.activeElement === last || !el.contains(document.activeElement))) {
            event.preventDefault();
            first.focus();
        }
    });
}
function closeDiscardDialog() {
    discardDialog?.close();
    placeBootStyleWarning();
    discardDialog?.remove();
    discardDialog = null;
    syncNotices();
}
let modelConfirmation = null;
function confirmModelAction(action, name) {
    if (modelConfirmation)
        return Promise.resolve(false);
    const origin = document.activeElement;
    const element = document.createElement('dialog');
    element.className = 'settings-child-dialog desktop-dialog-surface desktop-dialog-layout';
    element.setAttribute('aria-labelledby', 'model-confirm-title');
    const label = t(action === 'delete' ? 'models.deleteModel' : action === 'disable' ? 'models.disableModel' : 'models.enableModel');
    element.innerHTML = `<header class="desktop-dialog-header"><h2 class="desktop-dialog-title" id="model-confirm-title">${esc(label)}</h2></header><div class="desktop-dialog-body"><p>${esc(t(`models.confirm.${action}`, { name }))}</p></div><footer class="desktop-dialog-footer"><button type="button" class="btn secondary" data-choice="cancel">${t('common.cancel')}</button><button type="button" class="btn ${action === 'enable' ? 'primary' : 'danger'}" data-choice="confirm">${esc(label)}</button></footer>`;
    scope.append(element);
    return new Promise(resolve => {
        const finish = (accepted) => {
            if (modelConfirmation?.element !== element)
                return;
            modelConfirmation = null;
            element.close();
            placeBootStyleWarning();
            element.remove();
            if (origin?.isConnected && activeSettings() && !origin.closest('[inert]'))
                origin.focus();
            syncNotices();
            resolve(accepted);
        };
        modelConfirmation = { element, cancel: () => finish(false) };
        element.addEventListener('cancel', event => {
            event.preventDefault();
            finish(false);
        });
        element.addEventListener('click', event => {
            const choice = event.target.closest('[data-choice]')?.dataset.choice;
            if (choice) {
                event.stopPropagation();
                finish(choice === 'confirm');
            }
        });
        trapDialogFocus(element);
        element.showModal();
        syncNotices();
        element.querySelector('[data-choice="cancel"]')?.focus();
    });
}
function confirmDiscard(action, detail = t('discard.detail')) {
    if (discardDialog || transitionDialog)
        return;
    const origin = document.activeElement;
    const confirm = document.createElement("dialog");
    discardDialog = confirm;
    confirm.className = 'settings-child-dialog desktop-dialog-surface desktop-dialog-layout';
    confirm.setAttribute("aria-labelledby", "discard-title");
    confirm.innerHTML = `<div class="desktop-dialog-header"><h2 class="desktop-dialog-title" id="discard-title">${t('discard.title')}</h2></div><div class="dialog-body desktop-dialog-body"><p>${esc(detail)}</p><p class="muted">${t('discard.note')}</p></div><div class="dialog-footer desktop-dialog-footer"><button type="button" class="btn secondary" data-discard-choice="cancel">${t('common.cancel')}</button><button type="button" class="btn danger" data-discard-choice="discard">${t('discard.discard')}</button></div>`;
    scope.append(confirm);
    const cancel = () => {
        closeDiscardDialog();
        if (origin?.isConnected)
            origin.focus();
    };
    confirm.addEventListener("cancel", (e) => {
        e.preventDefault();
        cancel();
    });
    confirm.addEventListener("click", (e) => {
        const choice = e.target.closest("[data-discard-choice]")?.dataset.discardChoice;
        if (!choice)
            return;
        e.stopPropagation();
        if (choice === "cancel")
            cancel();
        else {
            closeDiscardDialog();
            action();
        }
    });
    trapDialogFocus(confirm);
    confirm.showModal();
    syncNotices();
    confirm.querySelector("button")?.focus();
}
function followSettingsHistory() {
    if (!activeSettings())
        return;
    const destination = currentURL();
    if (destination === pageURL)
        return;
    closeAccountMenu();
    const target = currentSettings();
    modelConfirmation?.cancel();
    const confirming = !!discardDialog || !!transitionDialog;
    const protect = confirming || dirty || dialogDirty || skillEditor.dirty || skillEditor.unknown ||
        (!target && hasDefaultDraftInLibrary()) || settingsWritePending();
    if (protect)
        history.pushState({ path }, '', pageURL);
    if (confirming || settingsWritePending())
        return;
    if (!target) {
        if (protect)
            leaveForWorkbench(destination);
        else if (surface) {
            const callback = returnToDesktop;
            endCoreSettings();
            callback?.(destination, true);
        }
        return;
    }
    navigate(destination, !protect, !protect);
}
window.addEventListener('popstate', followSettingsHistory);
window.addEventListener('hashchange', followSettingsHistory);
window.addEventListener("beforeunload", (e) => {
    if (activeSettings() && (dirty || dialogDirty || skillEditor.dirty || skillEditor.unknown || settingsWritePending())) {
        e.preventDefault();
        e.returnValue = "";
    }
});
window.addEventListener("focus", () => {
    if (activeSettings() && adapter.session) {
        void guardIdentity().catch((e) => {
            if (!(e instanceof ConsoleViewChanged) && !isSessionError(e) && path === "/")
                void refreshHealth(false);
        });
        if (path === "/")
            void refreshHealth(false);
    }
});
async function loadPage(preserve = false, automatic = false) {
    if (!activeSettings() || !startupReady)
        return;
    if (!automatic) {
        pageRetryCycle++;
        pageRetryAttempt = 0;
        clearTimeout(pageRetryTimer);
    }
    if (preserve && pageRead?.path === path && pageRead.view === loadId && pageRead.identity === adapter.identityEpoch)
        return pageRead.promise;
    if (!preserve) {
        const write = path === '/runtime' ? 'save-runtime' : path === '/default-work' ? 'save-defaults' : '';
        readbackRequired = !!actions.records.get(write)?.blocked;
    }
    const ticket = preserve ? loadId : ++loadId;
    if (!preserve) {
        resetDefaultAutosave(readbackRequired);
        resetAvailability();
        modelManagement.leave();
    }
    if (!preserve)
        for (const [key, record] of actions.records)
            if (record.kind === 'read' && record.view === path)
                actions.records.delete(key);
    const task = { path, view: ticket, identity: adapter.identityEpoch, promise: Promise.resolve() };
    pageRead = task;
    task.promise = readPage(preserve, ticket).finally(() => { if (pageRead === task)
        pageRead = null; });
    if (!preserve)
        void readAvailability();
    return task.promise;
}
function schedulePageRetry(ticket, origin, identity) {
    if (pageRetryAttempt >= 2)
        return;
    const cycle = pageRetryCycle, attempt = pageRetryAttempt++;
    clearTimeout(pageRetryTimer);
    pageRetryTimer = setTimeout(() => {
        if (cycle === pageRetryCycle && ticket === loadId && origin === path && identity === adapter.identityEpoch)
            void loadPage(true, true);
    }, attempt === 0 ? 1000 : 3000);
}
async function readPage(preserve, ticket) {
    clearPolling();
    disposeQuickSetup();
    if (!adapter.session) {
        app.innerHTML = consoleStartup(t('startup.unconfirmed'));
        return;
    }
    if (hosted && path === "/setup") {
        renderPage();
        return;
    }
    const originalPath = path, identity = adapter.identityEpoch;
    const read = async (pending) => {
        const valid = () => ticket === loadId && originalPath === path && identity === adapter.identityEpoch;
        const value = await pending.catch(error => {
            if (!valid() && adapter.session)
                throw new ConsoleViewChanged();
            throw error;
        });
        if (!valid())
            throw new ConsoleViewChanged();
        return value;
    };
    const readScope = { identity, view: ticket, path: originalPath };
    pageReadState.begin(readScope);
    const initial = pageReadState.snapshot(readScope)?.status !== 'confirmed';
    if (pageReadState.snapshot(readScope)?.status === 'loading')
        renderLoadingPage();
    const existingRead = [...actions.records.values()].find(record => record.pending && record.kind === 'read' && record.view === path);
    const record = existingRead || actions.begin({ key: `read:${path}`, kind: 'read', label: t('intent.readingPage'), target: moduleTitle(path, t('term.core')), anchor: '#page-read-status', view: path });
    renderConsoleActions();
    const readDefaultModel = async () => {
        try {
            defaults = await read(adapter.defaults());
            defaultModelReadFailed = false;
            defaultModelReadSharesConnection = false;
        }
        catch (error) {
            if (error instanceof ConsoleViewChanged || isSessionError(error))
                throw error;
            defaultModelReadFailed = true;
            defaultModelReadSharesConnection = ownTransportReadFailure(error);
        }
    };
    try {
        if (path === "/") {
            try {
                health = await read(adapter.health());
                preparation = hosted ? await read(readPreparation()) : null;
                statusError = "";
            }
            catch (e) {
                if (e instanceof ConsoleViewChanged || isCurrentSessionError(e, identity))
                    return;
                statusError = localizedStatusError(e, reportReadFailure(e, identity, originalPath, ticket));
                health = adapter.lastHealth;
                pageReadState.fail(readScope, e);
            }
            if (!statusError) {
                [runtime, defaults] = await read(Promise.all([
                    adapter.runtime(),
                    adapter.defaults(),
                ]));
                overviewDataConfirmed = true;
            }
        }
        else if (path === "/about")
            productInfo = await read(adapter.about());
        else if (path === '/models' || path.startsWith('/models/')) {
            await read(modelManagement.load(path, preserve));
            await readDefaultModel();
        }
        else if (path === "/runtime") {
            const needsReadback = readbackRequired;
            runtime = await read(adapter.runtime());
            await readDefaultModel();
            releaseAgentImage = '';
            runtimeDefaultsError = '';
            try {
                releaseAgentImage = await read(adapter.runtimeDefaults());
            }
            catch (error) {
                if (error instanceof ConsoleViewChanged || error instanceof ConsoleError && ['SESSION_EXPIRED', 'SESSION_CHANGED'].includes(error.code))
                    throw error;
                runtimeDefaultsError = ownTransportReadFailure(error) ? '' : err(error);
            }
            try {
                await read(modelManagement.load('/models'));
                modelCatalogError = '';
                modelCatalogSharesConnection = false;
            }
            catch (error) {
                if (error instanceof ConsoleViewChanged || error instanceof ConsoleError && ['SESSION_EXPIRED', 'SESSION_CHANGED'].includes(error.code))
                    throw error;
                modelCatalogSharesConnection = ownTransportReadFailure(error);
                modelCatalogError = err(error);
            }
            if (!preserve || initial) {
                runtimeEditing = !runtime || needsReadback ? 'full' : null;
            }
            try {
                health = await read(adapter.health());
                statusError = "";
            }
            catch (e) {
                if (e instanceof ConsoleViewChanged || isCurrentSessionError(e, identity))
                    return;
                statusError = localizedStatusError(e, reportReadFailure(e, identity, originalPath, ticket));
            }
            if (!needsReadback && (!preserve || !dirty))
                runtimeDraft = runtime
                    ? {
                        agentImage: releaseAgentImage,
                        provider: runtime.provider,
                        modelId: runtime.modelId,
                        baseUrl: runtime.baseUrl,
                        modelRef: confirmedDefaultModel() ?? runtime.modelRef ?? '',
                    }
                    : { agentImage: releaseAgentImage, provider: "", modelId: "", baseUrl: "", modelRef: "" };
        }
        else if (path === "/default-work") {
            const previousDefaults = defaults;
            [defaults, skills, packages] = await read(Promise.all([
                adapter.defaults(),
                adapter.skills(),
                adapter.packages(),
            ]));
            defaultModelReadFailed = false;
            try {
                await read(modelManagement.load('/models', true));
            }
            catch (error) {
                if (error instanceof ConsoleViewChanged || isSessionError(error))
                    throw error;
            }
            if (!preserve) {
                if (readbackRequired) {
                    dirty = changedDefaults();
                    showConfigurationReadback('recovery.readDefaults');
                }
                else {
                    defaultDraft = defaults ? structuredClone(defaults) : null;
                }
                defaultConflicts = [];
                defaultEditSection = null;
            }
            else if (defaults && defaultDraft && previousDefaults) {
                for (const key of defaultFields) {
                    if (JSON.stringify(defaultDraft[key]) === JSON.stringify(previousDefaults[key]))
                        Object.assign(defaultDraft, { [key]: structuredClone(defaults[key]) });
                    else if (JSON.stringify(defaults[key]) !== JSON.stringify(previousDefaults[key]) && JSON.stringify(defaults[key]) !== JSON.stringify(defaultDraft[key]) && !defaultConflicts.includes(key))
                        defaultConflicts.push(key);
                }
                dirty = changedDefaults();
            }
            else if (!dirty)
                defaultDraft = defaults ? structuredClone(defaults) : null;
            if (setupJourney && defaults && defaultDraft) {
                const kept = setupJourney;
                for (const key of defaultFields) {
                    if (JSON.stringify(kept.draft[key]) !==
                        JSON.stringify(kept.baseline[key])) {
                        if (JSON.stringify(defaults[key]) !==
                            JSON.stringify(kept.baseline[key]) &&
                            JSON.stringify(defaults[key]) !== JSON.stringify(kept.draft[key]))
                            defaultConflicts.push(key);
                        Object.assign(defaultDraft, {
                            [key]: structuredClone(kept.draft[key]),
                        });
                    }
                }
                defaultEditSection = kept.section;
                defaultAgentsImported = kept.agentsImported && defaultDraft.agentsMd !== defaults.agentsMd;
                dirty = changedDefaults();
                setupJourney = null;
            }
            else if (defaultTarget) {
                defaultEditSection = defaultTarget.kind;
            }
            else if (referenceReturn &&
                defaults?.[referenceReturn.kind].includes(referenceReturn.name)) {
                defaultEditSection = referenceReturn.kind;
            }
        }
        else if (path === "/skills" || path.startsWith("/skills/") || path === "/packages" || path.startsWith("/packages/")) {
            libraryKind = libraryKindForPath();
            [skills, packages, defaults] = await read(Promise.all([
                adapter.skills(),
                adapter.packages(),
                adapter.defaults(),
            ]));
            if (!preserve) {
                libraryQuery = "";
                libraryError = "";
                openFolders.clear();
                mobileDetail = false;
                libraryFiles = null;
                skillEditor.leave();
            }
            const selected = librarySelectedName(libraryKind);
            if (libraryKind === "packages" || !selected || !libraryItems("skills").some(item => item.name === selected)) {
                if (libraryKind === "packages") {
                    libraryFiles = null;
                }
                skillEditor.leave();
            }
            else {
                libraryError = "";
                try {
                    libraryFiles = { skill: selected, files: await read(adapter.skillFiles(selected)) };
                }
                catch (error) {
                    if (error instanceof ConsoleViewChanged || isSessionError(error))
                        throw error;
                    libraryError = ownTransportReadFailure(error) ? t('read.dataUnavailable') : err(error);
                    libraryFiles = null;
                }
                if (libraryFiles) {
                    const files = libraryFiles.files;
                    const keep = preserve && skillEditor.skill === selected && files.some(file => file.path === skillEditor.path);
                    if (!keep) {
                        const target = files.some(file => file.path === "SKILL.md") ? "SKILL.md" : files[0]?.path;
                        if (target)
                            await skillEditor.open(selected, target);
                        else
                            skillEditor.leave();
                    }
                }
            }
        }
        else if (path.startsWith("/operations/")) {
            operation = await read(adapter.operation(routeId(), undefined, true));
            rememberedOperation = structuredClone(operation);
        }
        if (ticket !== loadId || originalPath !== path || identity !== adapter.identityEpoch)
            return;
        if (path !== '/' || !statusError) {
            pageReadState.confirm(readScope, new Date().toISOString());
        }
        if (!['/', '/runtime'].includes(path) || !statusError) {
            const currentRead = { identity: String(identity), object: originalPath, generation: ticket };
            for (const owner of pageReadNoticeOwners(currentRead, notices.items()))
                notices.resolve(owner);
            notices.resolve({ ...currentRead, task: 'read' });
        }
        if (preserve && !statusError && !readbackRequired && ![...actions.records.values()].some(record => record.view === path && record.blocked))
            feedback = '';
        renderPage();
        if (!preserve && path === '/default-work' && defaultTarget) {
            const { kind, name } = defaultTarget;
            const selector = kind === 'skills' ? 'data-default-skill' : 'data-default-package';
            const picker = scope.querySelector(`[data-default-picker="${kind}"]`);
            const target = picker?.querySelector(`[${selector}="${CSS.escape(name)}"]:not(:disabled)`) ??
                picker?.querySelector('[data-default-target-unavailable]') ??
                scope.querySelector('#core-settings-main');
            target?.focus({ preventScroll: true });
            target?.scrollIntoView({ block: 'nearest' });
        }
        if (path === '/' && statusError)
            schedulePageRetry(ticket, originalPath, identity);
        if (path.startsWith("/operations/") && operation?.state === "running")
            scheduleOperation();
    }
    catch (e) {
        if (isCurrentSessionError(e, identity))
            return;
        if (ticket !== loadId || originalPath !== path || identity !== adapter.identityEpoch)
            return;
        pageReadState.fail(readScope, e);
        const connectionOwnsFailure = ownTransportReadFailure(e);
        if (record && !connectionOwnsFailure)
            actions.fail(record, e);
        schedulePageRetry(ticket, originalPath, identity);
        if (!initial && !connectionOwnsFailure) {
            const receipt = pageReadState.snapshot(readScope);
            const confirmedAt = receipt?.status === 'confirmed' ? receipt.confirmedAt : '', needsReadback = readbackRequired, readbackKey = path === '/runtime' ? 'recovery.readRuntime' : 'recovery.readDefaults';
            feedback = localizedFeedback(() => OwnedFeedback(t('read.unconfirmed', { from: confirmedAt ? t('read.from', { time: date(confirmedAt) }) : '', error: err(e), note: needsReadback ? t('read.note') : '' }), 'warning', (needsReadback ? Button(t(readbackKey), 'readback', 'secondary') : '') + Button(t('refresh.retry'), 'refresh', 'secondary')));
            renderPage();
            return;
        }
        renderPage();
    }
    finally {
        if (record && !existingRead) {
            actions.finish(record);
            if (actions.current(record))
                actions.records.delete(record.key);
        }
        if (ticket === loadId && originalPath === path && identity === adapter.identityEpoch)
            renderConsoleActions();
    }
}
function renderLoadingPage() {
    shell(`<section class="console-read-skeleton" role="status" aria-busy="true" aria-label="${esc(t('read.loadingTitle'))}"><div class="console-read-skeleton-heading skeleton-fill" aria-hidden="true"></div><div class="console-read-skeleton-panel"><div class="skeleton-fill" aria-hidden="true"></div><div class="skeleton-fill" aria-hidden="true"></div><div class="skeleton-fill" aria-hidden="true"></div></div></section>`);
}
function renderUnavailablePage(error) {
    const connectionOwnsFailure = isConnectionReadFailure(error) && connectionOwnsReadFailure();
    shell(PageHeader(moduleTitle(path, t('title.details')), t('read.manageCore'), connectionOwnsFailure ? '' : Button(`${icon('refresh', ICON_SIZE.inline)} ${t('common.refresh')}`, 'refresh')) +
        (connectionOwnsFailure ? '' : OwnedFeedback(err(error), 'error')) +
        Section(t('read.dataUnavailable'), '', Empty(t('read.couldNotLoad'), t('read.failedNotEmpty'), connectionOwnsFailure ? '' : Button(t('read.tryAgain'), 'refresh', 'primary'))));
}
function renderPage() {
    if (!activeSettings() || !startupReady)
        return;
    if (hosted && path === '/setup' && adapter.session) {
        renderQuickSetup();
        return;
    }
    disposeQuickSetup();
    const receipt = pageReadState.snapshot({ identity: adapter.identityEpoch, view: loadId, path });
    if (receipt?.status === 'loading') {
        renderLoadingPage();
        renderConsoleActions();
        return;
    }
    if (receipt?.status === 'unavailable') {
        renderUnavailablePage(receipt.error);
        renderConsoleActions();
        return;
    }
    let body = "";
    if (path === "/")
        body = statusPage();
    else if (path === "/about")
        body = productInfoPage();
    else if (path === "/runtime")
        body = runtimePage();
    else if (path === '/models' || path.startsWith('/models/')) {
        body = feedback + defaultModelRecovery() + modelManagement.markup(confirmedDefaultModel(), defaultModelBusy());
    }
    else if (path === "/default-work")
        body = defaultsPage();
    else if (path === "/skills" || path.startsWith("/skills/"))
        body = setupJourneyBanner() + capabilityLibrary("skills");
    else if (path === "/packages" || path.startsWith("/packages/"))
        body = setupJourneyBanner() + capabilityLibrary("packages");
    else if (path.startsWith("/operations/"))
        body = operationPage();
    else
        body =
            PageHeader(t('read.notFoundTitle'), t('read.notFoundDetail')) +
                NavLink(t('read.backToStatus'), "/", "btn secondary");
    shell(body);
    renderLibraryMenus();
    modelManagement.afterRender();
    renderConsoleActions();
}
function taskAction(iconName, title, description, meta, url) {
    return `<a class="task-action" href="${url}" data-nav><span class="task-action-icon">${icon(iconName, ICON_SIZE.display)}</span><span class="task-action-copy"><strong>${esc(title)}</strong><span>${esc(description)}</span></span><span class="task-action-meta">${esc(meta)}</span>${icon("arrow", ICON_SIZE.inline)}</a>`;
}
function statusPage() {
    const stale = !!statusError, connectionOwnsFailure = stale && statusErrorSharesConnection && connectionOwnsReadFailure(), ready = !!health?.ready && !stale, hasRuntime = health?.checks.some(check => check.name === 'runtimeConfigured') ? health.checks.find(check => check.name === 'runtimeConfigured')?.state === true : !!runtime, components = Object.values(preparation?.components || {}), preparing = components.some(item => ['preparing', 'retrying'].includes(item.state)) && !components.some(item => ['failed', 'unconfigured'].includes(item.state)), known = rememberedOperation && rememberedOperation.state !== "succeeded"
        ? rememberedOperation
        : null;
    let title = t('status.readyTitle'), description = t('status.readyDescription'), label = t('status.readyLabel'), tone = "ready", action = hosted ? `<a class="btn primary" href="/#/works" data-workbench>${t('status.openWorkbench')} ${icon('arrow', ICON_SIZE.inline)}</a>` : NavLink(t('status.reviewRuntime'), "/runtime", "btn primary"), next = t('status.readyNext');
    if (stale || !health) {
        title = t('status.confirmConnectionTitle');
        description = t('status.confirmConnectionDescription');
        label = t('status.needsAttention');
        tone = "blocked";
        action = connectionOwnsFailure ? '' : Button(`${icon("refresh", ICON_SIZE.inline)} ${t('status.recheckCore')}`, "refresh-status", "primary");
        next = t('status.existingTasks');
    }
    else if (!hasRuntime) {
        title = t('status.makeReadyTitle');
        description = t('status.makeReadyDescription');
        label = t('status.startHere');
        tone = "setup";
        action = NavLink(t('runtime.configure') + " " + icon("arrow", ICON_SIZE.inline), "/runtime", "btn primary");
        if (hosted)
            action = NavLink(t('module.quickSetup') + ' ' + icon('arrow', ICON_SIZE.inline), '/setup', 'btn primary');
        next = t('status.accountsLater');
    }
    else if (!ready) {
        title = preparing ? t('status.preparingTitle') : t('status.runtimeAttentionTitle');
        description = preparing ? t('status.preparingDescription') : t('status.savedWithReason', { reason: health.reason || t('adapter.health.unknown') });
        label = preparing ? t('status.preparationInProgress') : t('status.needsAttention');
        tone = preparing ? 'setup' : 'blocked';
        action = hosted && preparing ? NavLink(t('status.viewPreparation') + ' ' + icon('arrow', ICON_SIZE.inline), '/setup?step=prepare', 'btn primary') : NavLink(t('status.reviewRuntime'), '/runtime', 'btn primary');
        next = t('status.outcomesSeparate');
    }
    const primaryIsSetup = hosted && !stale && !!health && (!hasRuntime || !ready && preparing);
    const progress = stale || ready
        ? ""
        : `<div class="setup-progress" aria-label="${t('status.setupProgress')}"><span class="${hasRuntime ? "done" : "active"}"><i>${hasRuntime ? icon("check", ICON_SIZE.inline) : "1"}</i> ${hasRuntime ? t('status.runtimeSaved') : t('status.saveRuntime')}</span><span class="progress-connector"></span><span class="${ready ? "done" : hasRuntime ? "active" : ""}"><i>${ready ? icon("check", ICON_SIZE.inline) : "2"}</i> ${ready ? t('status.readinessConfirmed') : t('status.confirmReadiness')}</span></div>`;
    const modelLabel = runtime?.modelId || t(hasRuntime ? 'status.unknown' : 'runtime.notConfigured');
    const runtimeLabel = stale ? t('status.unconfirmed') : ready ? t('status.ready') : !hasRuntime ? t('runtime.notConfigured') : preparing ? t('status.preparationInProgress') : t('status.notReady');
    const secondarySetup = hosted && !primaryIsSetup ? NavLink(t('module.quickSetup'), '/setup', 'btn secondary') : '';
    const cards = [
        taskAction('admin-setup', t('shell.navSetupShort'), t('status.shapeWorkDetail'), '', '/default-work'),
        taskAction('admin-models', t('shell.navModelsShort'), t('status.modelsDetail'), '', '/models'),
        taskAction('server', t('term.runtime'), t('status.maintainRuntimeDetail'), '', '/runtime'),
    ].join('');
    const retainedTask = known ? `<div class="overview-retained-task">${NavLink(t('status.continueOperation'), '/operations/' + encodeURIComponent(known.id))}<span>${esc(known.packageName)} · ${esc(known.packagePhase)}</span></div>` : '';
    return `<div class="overview-heading"><div><h1>${t('shell.navOverview')}</h1><p>${t('status.overviewIntro')}</p></div><div class="overview-check">${connectionOwnsFailure ? '' : Button(icon('refresh', ICON_SIZE.control), 'refresh-status', 'icon-button', `aria-label="${t('status.refreshAria')}" data-ui-tip="${t('status.refreshAria')}"`)}</div></div>${feedback}
    <section class="task-lead ${tone}" data-testid="overview-next-task">
      <div class="task-lead-content"><p class="eyebrow">${t('status.currentCore')}</p><div class="overview-lead-heading">${StatusLabel(label, stale || !ready ? 'warning' : 'success')}<h2>${esc(title)}</h2></div><p class="task-lead-description">${esc(description)}</p>${progress}<div class="task-lead-actions">${action}${secondarySetup}</div></div>
      <div class="task-lead-aside overview-facts"><dl>
        <div><dt>${t('status.coreConnection')}</dt><dd>${StatusLabel(stale ? t('status.unconfirmed') : health ? t('status.reachable') : t('status.unknown'), stale || !health ? 'warning' : 'success')}</dd></div>
        <div><dt>${t('term.runtime')}</dt><dd>${StatusLabel(runtimeLabel, stale || !ready ? 'warning' : 'success')}</dd></div>
        <div><dt>${t('runtime.aiModel')}</dt><dd>${esc(modelLabel)}</dd></div>
      </dl><small>${health ? t('status.checkedAt', { time: date(health.checkedAt) }) : t('status.noConfirmedCheck')}</small><p>${esc(next)}</p></div>
    </section>${retainedTask}
    <div class="task-section-label"><h2>${t('status.manageCore')}</h2><span>${t('status.chooseObject')}</span></div><section class="task-actions overview-choices" aria-label="${t('status.adminTasks')}">${cards}</section><details class="core-diagnostics" id="core-checks"><summary><span>${icon("server", ICON_SIZE.control)} ${t('status.diagnostics')}</span><span>${StatusLabel(stale ? t('status.unconfirmed') : ready ? t('status.ready') : t('status.notReady'), stale || !ready ? "warning" : "success")}${icon("down", ICON_SIZE.inline)}</span></summary><div class="diagnostics-body"><div class="diagnostic-facts"><div><span>${t('status.coreConnection')}</span><strong>${stale ? t('status.unreachable') : health ? t('status.reachable') : t('status.unknown')}</strong></div><div><span>${t('status.processHealth')}</span><strong>${health ? (stale ? t('status.lastKnownHealthy') : t('status.healthy')) : t('status.unknown')}</strong></div><div><span>${t('status.runtimeReadiness')}</span><strong>${health ? (stale ? t('status.lastKnown') : "") + (health.ready ? t('status.ready') : t('status.notReady')) : t('status.unknown')}</strong></div></div>${stale && !connectionOwnsFailure ? OwnedFeedback(statusError + " " + t('status.staleSuffix'), "warning") : ""}${health ? health.checks.map((c) => `<div class="check-row">${icon(c.state === true ? "check" : "warning", ICON_SIZE.inline)}<span class="check-name">${esc(c.name)}</span><span class="check-note">${esc(c.detail)}</span>${StatusLabel(stale ? t('status.stale') : t(c.state === true ? 'adapter.health.ready' : c.state === false ? 'adapter.health.notReady' : 'adapter.health.unknown'), stale ? "neutral" : c.state === true ? "success" : "warning")}</div>`).join("") : Empty(t('status.noConfirmedChecks'), t('status.noConfirmedChecksDetail'))}<div class="section-footer"><span>${t('status.administratorValue', { account: esc(adapter.account) })}</span><span>${t('status.refreshInterval')}</span></div>${Disclosure(t('status.publicTechnicalFields'), `<pre>${esc(JSON.stringify({ core: "piwork-core", connection: "Console to Core loopback", health: health?.healthy ?? null, ready: health?.ready ?? null, reason: health?.reason ?? null, lastChecked: health?.checkedAt ?? null }, null, 2))}</pre>`)}</div></details>`;
}
function confirmedDefaultModel(value = defaults) {
    const ref = value?.publicConfiguration?.modelRef;
    return typeof ref === 'string' && ref ? ref : undefined;
}
function defaultModelBusy() {
    const record = actions.records.get('change-default-model');
    return saving || runtimeWriteUnconfirmed() || defaultModelReadFailed || !!record?.blocked || !!record?.pending;
}
function runtimeWriteUnconfirmed() {
    return actions.records.get('save-runtime')?.blocked === true;
}
function defaultModelRecovery() {
    if (runtimeWriteUnconfirmed()) {
        const label = t('recovery.readRuntime');
        const recovery = path === '/runtime'
            ? Button(label, 'readback')
            : NavLink(label, '/runtime', 'btn secondary');
        return OwnedFeedback(t('coreSettings.runtimeSaveUnknown'), 'unknown', recovery);
    }
    const blocked = actions.records.get('change-default-model')?.blocked;
    if (!blocked && (!defaultModelReadFailed || (defaultModelReadSharesConnection && connectionOwnsReadFailure())))
        return '';
    return OwnedFeedback(t(blocked ? 'coreSettings.defaultModelUnknown' : 'coreSettings.defaultModelReadFailed'), blocked ? 'unknown' : 'warning', Button(t('coreSettings.readDefaultModel'), 'read-default-model'));
}
function defaultModelIntent(modelRef, anchor) {
    return {
        key: 'change-default-model', kind: 'configuration', resource: modelRef,
        label: t('intent.saving'), target: t('coreSettings.defaultModel'), anchor, view: path,
    };
}
function runtimeSubmitDisabled() {
    return defaultModelBusy() || readbackRequired || (runtimeEditing === 'default'
        ? !runtimeDraft.modelRef || runtimeDraft.modelRef === confirmedDefaultModel()
        : !releaseAgentImage);
}
function runtimeModelForm() {
    const defaultOnly = runtimeEditing === 'default';
    const options = modelManagement.models.map(model => {
        const reason = !model.enabled ? t('runtime.optionDisabled')
            : !model.credentialAvailable ? t('runtime.optionKeyUnavailable') : '';
        const description = model.name + ' (' + model.model + ') · ' + model.id.slice(-8) + reason;
        return `<option ${reason ? 'disabled' : ''} ${model.modelRef === runtimeDraft.modelRef ? 'selected' : ''} value="${esc(model.modelRef)}">${esc(description)}</option>`;
    }).join('');
    const missingSelection = runtimeDraft.modelRef && !modelManagement.models.some(model => model.modelRef === runtimeDraft.modelRef)
        ? `<option selected disabled value="${esc(runtimeDraft.modelRef)}">${t('runtime.savedModelOption')}</option>` : '';
    const formDisabled = runtimeSubmitDisabled();
    const label = defaultOnly ? t('coreSettings.setDefaultModel') : t('coreSettings.saveRuntime');
    return `<form id="runtime-form" class="form-grid">
    ${!defaultOnly && runtimeDefaultsError ? OwnedFeedback(runtimeDefaultsError, 'warning') : ''}
    ${Field('modelRef', t('runtime.aiModel'), `<select class="${fieldClass}" id="modelRef" name="modelRef" required>
      <option value="">${t('runtime.chooseModel')}</option>${options}${missingSelection}
    </select>`, t(defaultOnly ? 'coreSettings.defaultModelHelp' : 'coreSettings.runtimeSaveHelp'))}
    ${NavLink(t('coreSettings.models'), '/models')}
    ${modelCatalogError ? (modelCatalogSharesConnection && connectionOwnsReadFailure() ? '' : OwnedFeedback(t('runtime.modelListFailed', { error: modelCatalogError }), 'warning'))
        : !modelManagement.models.length ? OwnedFeedback(t('runtime.noModels'), 'info') : ''}
    <div class="form-actions">
      <button type="submit" class="btn primary" ${formDisabled ? 'disabled' : ''}>${saving ? t('common.saving') : label}</button>
      ${runtime ? Button(t('runtime.cancelEditing'), 'cancel-runtime-edit', 'secondary', saving ? 'disabled' : '') : ''}
    </div>
  </form>`;
}
function runtimePage() {
    const modelRef = confirmedDefaultModel();
    const model = modelManagement.models.find(entry => entry.modelRef === modelRef);
    const state = statusError || !health ? t('runtime.readinessUnconfirmed')
        : t(health.ready ? 'runtime.readyForWork' : 'status.notReady');
    const connectionOwnsFailure = !!statusError && statusErrorSharesConnection && connectionOwnsReadFailure();
    const healthReason = connectionOwnsFailure ? '' : statusError || (health?.reason === 'RECOVERING' ? t('status.preparingDescription') : health?.reason) || '';
    const diagnostics = Disclosure(t('runtime.diagnostics'), `<dl class="summary-list">
    <dt>${t('runtime.modelReference')}</dt><dd><code>${esc(modelRef ?? runtime?.modelRef ?? t('runtime.notConfigured'))}</code></dd>
    <dt>${t('runtime.releaseAgentImage')}</dt><dd><code data-runtime-agent-image>${esc(releaseAgentImage || t('shell.unavailable'))}</code></dd>
    <dt>${t('runtime.savedAgentImage')}</dt><dd><code>${esc(runtime?.agentImage || t('runtime.notConfigured'))}</code></dd>
  </dl>`);
    const heading = PageHeader(t(runtime ? 'coreSettings.runtime' : 'runtime.configure'), '', connectionOwnsFailure ? '' : Button(`${icon('refresh', ICON_SIZE.inline)} ${t('common.refresh')}`, 'refresh', 'secondary'));
    if (!runtime) {
        return heading + feedback + defaultModelRecovery() +
            Section(t('runtime.configurationTitle'), t('runtime.configureDetail'), `<div class="section-body">${runtimeModelForm()}</div>`) +
            diagnostics;
    }
    const modelName = model?.name || (!modelRef || runtime.modelRef === modelRef ? runtime.modelId : modelRef);
    const details = `<details class="settings-runtime-details" ${runtimeEditing === 'full' ? 'open' : ''}>
    <summary>${t('coreSettings.runtimeDetails')}</summary>
    <dl class="summary-list">
      <dt>${t('runtime.modelId')}</dt><dd><code>${esc(model?.model || runtime.modelId)}</code></dd>
      <dt>${t('runtime.protocol')}</dt><dd>${esc(model?.api || runtime.provider)}</dd>
      <dt>${t('runtime.customBaseUrl')}</dt><dd>${esc(model?.baseUrl || runtime.baseUrl || t('runtime.providerDefault'))}</dd>
      <dt>${t('runtime.credential')}</dt><dd>${StatusLabel((model?.credentialAvailable ?? runtime.credentialAvailable) ? t('runtime.available') : t('shell.unavailable'), 'neutral')}</dd>
      <dt>${t('runtime.updated')}</dt><dd>${date(runtime.updatedAt)}</dd>
    </dl>
    ${runtimeEditing === 'full' ? runtimeModelForm() : Button(t('runtime.editTitle'), 'edit-runtime', 'secondary', runtimeEditing || defaultModelBusy() ? 'disabled' : '')}
    ${diagnostics}
  </details>`;
    return `<div class="settings-runtime-primary">${heading}${feedback}${defaultModelRecovery()}<div class="core-setting-rows">
    <div class="core-setting-row">
      <div><h2>${t('coreSettings.defaultModel')}</h2><p data-setting-default-model>${esc(modelName)}</p></div>
      ${Button(t('coreSettings.changeDefaultModel'), 'edit-default-model', 'secondary', runtimeEditing || defaultModelBusy() || !modelRef || readbackRequired ? 'disabled' : '')}
    </div>
    ${runtimeEditing === 'default' ? `<div class="core-setting-editor">${runtimeModelForm()}</div>` : ''}
    <div class="core-setting-row">
      <div><h2>${t('runtime.readiness')}</h2><p>${esc(state)}</p>
        ${healthReason ? `<p class="muted">${esc(healthReason)}</p>` : ''}
        <small class="muted">${health ? t('runtime.lastChecked', { time: date(health.checkedAt) }) : t('runtime.notChecked')}</small>
      </div>${Button(t('coreSettings.checkReadiness'), 'verify-runtime', 'secondary')}
    </div>
  </div></div>` + details;
}
function defaultsSelection(kind, d) {
    if (kind === "skills")
        return `<div class="selection-heading"><span>${t('defaults.selectionSkillsCount', { count: d.skills.length })}</span>${Button(t('defaults.clearAll'), "clear-skills", "ghost small", d.skills.length ? "" : "disabled")}</div><div class="ordered-list">${d.skills.length
            ? d.skills
                .map((name, i) => {
                const item = skills.find((s) => s.name === name);
                return `<div class="ordered-item"><span class="index">${i + 1}</span><span class="item-name">${esc(name)}${!item || !item.enabled ? `<span class="subtext text-danger"> · ${!item ? t('defaults.removedFromCatalog') : t('defaults.disabled')}</span>` : ""}</span><div class="ordered-actions">${Button(icon("up", ICON_SIZE.control), "move-skill", "icon-button", `data-name="${esc(name)}" data-direction="up" aria-label="${t('defaults.moveUp', { name: esc(name) })}" data-ui-tip="${t('defaults.moveUp', { name: esc(name) })}" ${i === 0 ? "disabled" : ""}`)}${Button(icon("down", ICON_SIZE.control), "move-skill", "icon-button", `data-name="${esc(name)}" data-direction="down" aria-label="${t('defaults.moveDown', { name: esc(name) })}" data-ui-tip="${t('defaults.moveDown', { name: esc(name) })}" ${i === d.skills.length - 1 ? "disabled" : ""}`)}${Button(icon("close", ICON_SIZE.control), "remove-default-skill", "icon-button", `data-name="${esc(name)}" aria-label="${t('defaults.remove', { name: esc(name) })}" data-ui-tip="${t('defaults.remove', { name: esc(name) })}"`)}</div></div>`;
            })
                .join("")
            : `<p class="help">${t('defaults.noSkills')}</p>`}</div><p class="selection-caption">${t('defaults.availableSkills')}</p><div class="selection-menu" id="skill-picker">${skills
            .filter((s) => s.enabled)
            .map((s) => `<label class="check-label"><input class="${checkboxClass}" type="checkbox" data-default-skill="${esc(s.name)}" ${d.skills.includes(s.name) ? "checked" : ""}><span>${esc(s.name)}</span></label>`)
            .join("") || `<p class="help">${t('defaults.noEnabledSkills')}</p>`}</div>`;
    return `<div class="selection-heading"><span>${t('defaults.selectionPackagesCount', { count: d.packages.length })}</span>${Button(t('defaults.clearAll'), "clear-packages", "ghost small", d.packages.length ? "" : "disabled")}</div><div class="ordered-list">${d.packages.length
        ? d.packages.map((name, i) => {
            const item = packages.find((p) => p.name === name);
            return `<div class="ordered-item"><span class="index">${i + 1}</span><span class="item-name">${esc(name)}${!item ? `<span class="subtext text-danger"> · ${t('defaults.removedFromCatalog')}</span>` : !item.enabled ? `<span class="subtext text-danger"> · ${t('defaults.disabled')}</span>` : ""}</span><div class="ordered-actions">${Button(icon("up", ICON_SIZE.control), "move-package", "icon-button", `data-name="${esc(name)}" data-direction="up" aria-label="${t('defaults.moveUp', { name: esc(name) })}" data-ui-tip="${t('defaults.moveUp', { name: esc(name) })}" ${i === 0 ? "disabled" : ""}`)}${Button(icon("down", ICON_SIZE.control), "move-package", "icon-button", `data-name="${esc(name)}" data-direction="down" aria-label="${t('defaults.moveDown', { name: esc(name) })}" data-ui-tip="${t('defaults.moveDown', { name: esc(name) })}" ${i === d.packages.length - 1 ? "disabled" : ""}`)}${Button(icon("close", ICON_SIZE.control), "remove-default-package", "icon-button", `data-name="${esc(name)}" aria-label="${t('defaults.remove', { name: esc(name) })}" data-ui-tip="${t('defaults.remove', { name: esc(name) })}"`)}</div></div>`;
        }).join("")
        : `<p class="help">${t('defaults.noPackages')}</p>`}</div><p class="selection-caption">${t('defaults.availablePackages')}</p><div class="selection-menu" id="package-picker">${packages
        .filter((p) => p.enabled || d.packages.includes(p.name))
        .map((p) => `<label class="check-label"><input class="${checkboxClass}" type="checkbox" data-default-package="${esc(p.name)}" ${d.packages.includes(p.name) ? "checked" : ""}><span>${esc(p.name)}${!p.enabled ? t('defaults.disabledReference') : ""}</span></label>`)
        .join("")}${d.packages
        .filter((n) => !packages.some((p) => p.name === n))
        .map((n) => `<label class="check-label"><input class="${checkboxClass}" type="checkbox" data-default-package="${esc(n)}" checked><span>${esc(n)}${t('defaults.removedReference')}</span></label>`)
        .join("")}</div>`;
}
function defaultsEditor(section, d) {
    const content = section === "skills"
        ? Field("skill-picker", t('defaults.orderedSkills'), defaultsSelection("skills", d), t('defaults.orderedSkillsHelp'))
        : section === "packages"
            ? Field("package-picker", t('module.packages'), defaultsSelection("packages", d), t('defaults.packagesHelp'))
            : Field("agentsMd", "AGENTS.md", `<textarea class="editor ${fieldClass}" id="agentsMd" name="agentsMd" spellcheck="false">${esc(d.agentsMd)}</textarea><div class="count-row"><span id="agents-count">${t('defaults.agentsBytes', { count: formatNumber(new TextEncoder().encode(d.agentsMd).length) })}</span><label class="btn small" for="agents-file">${icon("upload", ICON_SIZE.inline)} ${t('defaults.importFile')}</label><input type="file" id="agents-file" accept=".md,.txt,text/plain,text/markdown" hidden data-layout="layout-role-0"></div>`, t('defaults.agentsHelp'));
    let targetNotice = '';
    if (defaultTarget?.kind === section) {
        const { kind, name } = defaultTarget;
        const item = libraryItems(kind).find(item => item.name === name);
        if (!item?.enabled) {
            const reason = t(item ? 'defaults.disabled' : 'defaults.removedFromCatalog');
            targetNotice = `<p tabindex="-1" data-default-target-unavailable>${esc(name)} · ${reason}</p>`;
        }
    }
    return `<section class="core-setting-editor form-grid" id="default-editor-${section}" data-default-picker="${section}">
    ${targetNotice}
    ${content}
    ${section === 'skills' || section === 'packages'
        ? Button(t('coreSettings.openLibrary'), 'open-capability-library', 'ghost', `data-kind="${section}" ${readbackRequired ? 'disabled' : ''}`) : ''}
  </section>`;
}
function defaultChangedFields() {
    return defaults && defaultDraft
        ? defaultFields.filter((k) => JSON.stringify(defaults[k]) !== JSON.stringify(defaultDraft[k]))
        : [];
}
function referenceContext() {
    if (!referenceReturn || !defaults)
        return "";
    const selected = defaults[referenceReturn.kind].includes(referenceReturn.name);
    const verb = referenceReturn.action === "enable" ? t('reference.verbEnable') : referenceReturn.action === "disable" ? t('reference.verbDisable') : t('reference.verbRemove');
    return `<div class="journey-notice"><span>${icon(selected ? "warning" : "check", ICON_SIZE.inline)}</span><div><strong>${selected ? t('reference.resolve') : t('reference.removed')}</strong><p>${selected ? t('reference.stillSelected', { name: esc(referenceReturn.name), action: referenceReturn.action === "remove" ? t('reference.actionRemoving') : t('reference.actionDisabling') }) : t('reference.notChanged', { action: verb })}</p></div>${selected ? Button(referenceReturn.kind === "skills" ? t('reference.editSkills') : t('reference.editPackages'), "edit-defaults", "secondary", `data-section="${referenceReturn.kind}"`) : NavLink(referenceReturn.kind === "skills" ? t('reference.returnSkill') : t('reference.returnPackage'), "/" + referenceReturn.kind + "/" + encodeURIComponent(referenceReturn.name), "btn primary")}</div>`;
}
function defaultChangeSummary() {
    if (!defaultDraft || !defaults)
        return '';
    const parts = [];
    for (const [kind, label] of [['skills', t('module.skills')], ['packages', t('module.packages')]]) {
        const previous = defaults[kind];
        const next = defaultDraft[kind];
        const added = next.filter(name => !previous.includes(name));
        const removed = previous.filter(name => !next.includes(name));
        if (added.length)
            parts.push(t('coreSettings.defaultsAdded', { label, names: added.join(', ') }));
        if (removed.length)
            parts.push(t('coreSettings.defaultsRemoved', { label, names: removed.join(', ') }));
        if (JSON.stringify(previous.filter(name => next.includes(name))) !== JSON.stringify(next.filter(name => previous.includes(name)))) {
            parts.push(t('coreSettings.defaultsReordered', { label }));
        }
    }
    if (defaultDraft.agentsMd !== defaults.agentsMd)
        parts.push(t('coreSettings.instructionsChanged'));
    return parts.join(' / ');
}
function defaultsPage() {
    const heading = PageHeader(t('coreSettings.defaults'), t('defaults.usedForNewWork'), Button(`${icon('refresh', ICON_SIZE.inline)} ${t('common.refresh')}`, 'refresh'));
    if (!defaults || !defaultDraft) {
        return heading + feedback + Section(t('defaults.notAvailable'), t('defaults.notAvailableDetail'), Empty(t('defaults.configureFirst'), t('defaults.configureFirstDetail'), NavLink(t('runtime.configure'), '/runtime', 'btn primary')));
    }
    const d = defaultDraft;
    const defaultRef = confirmedDefaultModel();
    const model = modelManagement.models.find(item => item.modelRef === defaultRef);
    const rows = [
        { section: 'skills', label: t('module.skills'), value: d.skills.join(', ') || t('defaults.noSkills') },
        { section: 'packages', label: t('module.packages'), value: d.packages.join(', ') || t('defaults.noPackages') },
        { section: 'agentsMd', label: 'AGENTS.md', value: d.agentsMd.trim().split('\n').find(line => line.trim()) || t('defaults.noInstructions') },
    ];
    return heading + feedback + referenceContext() + defaultConflictNotice() +
        `<div class="core-setting-rows">
      <div class="core-setting-row">
        <div><h2>${t('coreSettings.defaultModel')}</h2><p data-setting-default-model>${esc(model?.name || defaultRef || t('runtime.notConfigured'))}</p></div>
        ${NavLink(t('coreSettings.openRuntime'), '/runtime', 'btn secondary')}
      </div>
      ${rows.map(({ section, label, value }) => {
            const expanded = defaultEditSection === section;
            return `<div class="core-setting-row" data-testid="default-summary-${section}">
          <div><h2>${esc(label)}</h2><p data-default-summary="${section}" ${section === 'agentsMd' ? 'class="instruction-preview"' : ''}>${esc(value)}</p></div>
          ${Button(t('defaults.editTarget', { target: section === 'agentsMd' ? t('defaults.editInstructionsTarget') : label }), 'edit-defaults', 'secondary', `data-section="${section}" aria-controls="default-editor-${section}" aria-expanded="${expanded}"`)}
        </div>
        ${expanded ? defaultsEditor(section, d) : `<div id="default-editor-${section}" hidden></div>`}`;
        }).join('')}
    </div>
    <div class="draft-commit settings-default-commit ${dirty ? 'has-changes' : ''}">
      <div><strong id="dirty-label" role="status">${esc(dirty ? defaultChangeSummary() : t('defaults.noUnsavedChanges'))}</strong></div>
      <div>${Button(t('defaults.discardDraft'), 'discard-defaults', 'quiet', !dirty || saving || readbackRequired ? 'disabled' : '')}
        ${Button(saving ? t('common.saving') : t('defaults.saveDefaults'), 'save-defaults', 'primary', !dirty || saving || readbackRequired || defaultConflicts.length > 0 ? 'disabled' : '')}</div>
    </div>` +
        Disclosure(t('runtime.diagnostics'), `<dl class="summary-list"><dt>${t('defaults.defaultWorkImage')}</dt><dd><code>${esc(defaults.agentImage)}</code></dd></dl>`) +
        Disclosure(t('defaults.completeConfiguration'), `<pre>${esc(JSON.stringify(defaults.publicConfiguration ?? null, null, 2))}</pre>`);
}
function defaultConflictNotice() {
    return defaultConflicts.length
        ? `<div class="journey-notice"><span>${icon("warning", ICON_SIZE.inline)}</span><div><strong>${t('conflicts.editedTitle')}</strong><p>${t('conflicts.fields', { fields: defaultConflicts.map((k) => (k === "agentsMd" ? "AGENTS.md" : k === "skills" ? t('conflicts.fieldSkills') : t('conflicts.fieldPackages'))).join(", ") })}</p></div>${Button(t('conflicts.reviewFields'), "review-default-conflicts", "primary")}</div>`
        : "";
}
function reviewDefaultConflicts() {
    if (!defaults || !defaultDraft)
        return;
    openDialog(t('conflicts.resolveTitle'), t('conflicts.resolveDetail'), `<div class="review-list">${defaultConflicts.map((k) => `<div><h3>${esc(k)}</h3><p><span>${t('conflicts.onCore')}</span>${esc(JSON.stringify(defaults[k]))}</p><p><span>${t('conflicts.yourDraft')}</span>${esc(JSON.stringify(defaultDraft[k]))}</p></div>`).join("")}</div><p class="help">${t('conflicts.resolveHelp')}</p><div data-layout="layout-role-3">${Button(t('conflicts.useCore'), "resolve-default-conflicts-core", "secondary")}</div>`, t('conflicts.keepDraft'), () => {
        defaultConflicts = [];
        closeDialog(true);
        feedback = localizedFeedback(() => resultFeedback(t('conflicts.keptDraft'), "info"));
        renderPage();
    });
}
function setupJourneyBanner() {
    return setupJourney
        ? `<div class="journey-notice settings-library-journey"><span>${icon("settings", ICON_SIZE.inline)}</span><div><strong>${t('journey.title')}</strong><p>${t('journey.detail')}</p>${Button(setupJourney.section === "skills" ? t('journey.returnSkills') : t('journey.returnPackages'), "return-to-setup", "secondary")}</div></div>`
        : "";
}
function openCapabilityLibrary(kind) {
    if (settingsWritePending() || readbackRequired)
        return;
    if (defaultDraft && defaults)
        setupJourney = {
            draft: structuredClone(defaultDraft),
            baseline: structuredClone(defaults),
            agentsImported: defaultAgentsImported,
            section: kind,
        };
    navigate("/" + kind, true);
}
function workSetupNav() {
    const library = path === "/skills" || path.startsWith("/skills/") || path === "/packages" || path.startsWith("/packages/");
    const defaultsActive = path === "/default-work";
    return `<nav class="work-view-tabs" aria-label="${t('workSetup.navigation')}">
    <a data-nav href="/skills" class="work-view-tab ${library ? "active" : ""}" ${library ? 'aria-current="page"' : ""}>${t('workSetup.libraryTab')}</a>
    <a data-nav href="/default-work" class="work-view-tab ${defaultsActive ? "active" : ""}" ${defaultsActive ? 'aria-current="page"' : ""}>${t('workSetup.defaultsTab')}</a>
  </nav>`;
}
function libraryKindForPath() {
    return path.startsWith("/packages") ? "packages" : "skills";
}
function libraryRouteName(kind) {
    return path.startsWith("/" + kind + "/") ? routeId() : "";
}
function libraryItems(kind) {
    return kind === "skills" ? skills : packages;
}
function librarySelectedName(kind) {
    const route = libraryRouteName(kind);
    if (route)
        return route;
    const first = [...libraryItems(kind)].sort((a, b) => a.name.localeCompare(b.name))[0];
    return first?.name || "";
}
function librarySelectedItem(kind) {
    return libraryItems(kind).find(item => item.name === librarySelectedName(kind)) || null;
}
function filteredLibraryItems(kind) {
    const query = libraryQuery.trim().toLowerCase();
    return [...libraryItems(kind)]
        .filter(item => !query || item.name.toLowerCase().includes(query))
        .sort((a, b) => a.name.localeCompare(b.name));
}
function isDefaultSelection(kind, name) {
    return !!defaults && (kind === "skills" ? defaults.skills : defaults.packages).includes(name);
}
function libraryDefaultStatus(kind, name) {
    if (!defaults)
        return t('common.notConfirmed');
    return t(isDefaultSelection(kind, name) ? 'coreSettings.libraryUsed' : 'coreSettings.libraryUnused');
}
function libraryDefaultShortcut(kind, item) {
    return defaults && item.enabled && !isDefaultSelection(kind, item.name) ?
        Button(t('coreSettings.locateDefaultItem'), 'locate-default-item', 'secondary', `data-kind="${kind}" data-name="${esc(item.name)}"`) : '';
}
function libraryTabButton(kind) {
    return `<button type="button" role="tab" class="type-tab ${kind === libraryKind ? "active" : ""}" data-action="library-kind" data-kind="${kind}" aria-selected="${kind === libraryKind}" tabindex="${kind === libraryKind ? "0" : "-1"}">${kind === "skills" ? t('module.skills') : t('module.packages')}<span class="count">${libraryItems(kind).length}</span></button>`;
}
function libraryRow(kind, item) {
    const selected = item.name === librarySelectedName(kind);
    const isSkill = kind === "skills";
    const note = !item.enabled ? t('common.disabled') : isDefaultSelection(kind, item.name) ? t('coreSettings.libraryUsed') : "";
    return `<div class="skill-group"><div class="skill-row-wrap">
    <button type="button" class="navigator-item ${selected ? "selected" : ""} ${item.enabled ? "" : "item-disabled"}" data-action="library-select" data-kind="${kind}" data-name="${esc(item.name)}" ${isSkill ? `aria-expanded="${selected}"` : `aria-pressed="${selected}"`} title="${esc(item.name)}">
      ${isSkill ? icon("chevron", ICON_SIZE.inline, selected ? "folder-open" : "") : ""}
      <span class="kind-icon">${icon(isSkill ? "folder" : "box", ICON_SIZE.control)}</span>
      <span class="item-copy"><strong>${esc(item.name)}</strong></span>
      <span class="row-note">${note}</span>
    </button>
    <span class="catalog-more" data-library-menu data-kind="${kind}" data-name="${esc(item.name)}"></span>
  </div>${isSkill && selected ? `<ul class="skill-files" aria-label="${t('library.filesAria', { name: esc(item.name) })}">${skillFileRows()}</ul>` : ""}</div>`;
}
function libraryEmpty(kind) {
    const noun = kind === "skills" ? t('catalog.skill') : t('catalog.package');
    return `<div class="library-empty">${icon(kind === "skills" ? "folder" : "box", ICON_SIZE.display)}<h3>${libraryQuery ? t('library.noMatches', { kind: noun }) : t('library.empty', { kind: noun })}</h3>${libraryQuery
        ? Button(t('library.clearSearch'), "library-clear-search", "secondary")
        : Button(icon("plus", ICON_SIZE.inline) + " " + (kind === "skills" ? t('library.addFirstSkill') : t('library.installFirstPackage')), kind === "skills" ? "add-skill-first" : "install-package-first", "primary")}</div>`;
}
function capabilityLibrary(kind) {
    libraryKind = kind;
    const routeName = libraryRouteName(kind);
    if (routeName && !libraryItems(kind).some(item => item.name === routeName))
        return missingPage(kind === "skills" ? "skill" : "package", "/" + kind);
    const items = filteredLibraryItems(kind);
    return `<div class="library-toolbar"><div class="library-heading"><h1>${t('workSetup.libraryTab')}</h1><p>${t('library.detail')}</p></div><div class="heading-actions">${Button(icon("refresh", ICON_SIZE.inline) + " " + t('common.refresh'), "refresh")}${Button(icon("plus", ICON_SIZE.inline) + " " + (kind === "skills" ? t('skills.add') : t('packages.install')), kind === "skills" ? "add-skill" : "install-package", "primary")}</div></div>
    ${feedback}
    <section class="inspector-layout ${mobileDetail ? "mobile-inspecting" : ""}" aria-label="${t('library.aria')}">
      <div class="navigator">
        <div class="type-tabs" role="tablist" aria-label="${t('library.kinds')}">${libraryTabButton("skills")}${libraryTabButton("packages")}</div>
        <label class="search">${icon("search", ICON_SIZE.inline)}<input class="${fieldClass}" id="catalog-search" type="search" aria-label="${t('library.searchAria')}" placeholder="${t('library.searchPlaceholder', { kind: kind === "skills" ? t('catalog.skill') : t('catalog.package') })}" value="${esc(libraryQuery)}"></label>
        <div class="navigator-list">${items.length ? items.map(item => libraryRow(kind, item)).join("") : libraryEmpty(kind)}</div>
        <div class="navigator-footer"><span>${t('library.resultCount', { count: items.length })}</span>${Button(icon("refresh", ICON_SIZE.control), "refresh", "ghost icon-button", `aria-label="${t('library.refreshAria')}" data-ui-tip="${t('library.refreshAria')}"`)}</div>
      </div>
      <div class="inspector-content ${kind === "skills" ? "editor-pane" : ""}">${kind === "skills" ? skillWorkspace(librarySelectedItem("skills")) : packageWorkspace(librarySelectedItem("packages"))}</div>
    </section>`;
}
function fileTree(files) {
    const root = new Map();
    for (const file of files) {
        let nodes = root;
        let current = "";
        const parts = file.path.split("/");
        parts.forEach((name, index) => {
            current += (current ? "/" : "") + name;
            if (!nodes.has(name))
                nodes.set(name, { name, path: current, folder: index < parts.length - 1, children: new Map() });
            nodes = nodes.get(name).children;
        });
    }
    return root;
}
function renderFileNodes(nodes, depth = 0) {
    const sorted = [...nodes.values()].sort((a, b) => a.name === "SKILL.md" ? -1 : b.name === "SKILL.md" ? 1 : Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name));
    const level = Math.min(depth, 7);
    return sorted.map(node => node.folder
        ? `<li><button type="button" class="skill-folder-row depth-${level}" data-action="library-folder" data-path="${esc(node.path)}" aria-expanded="${openFolders.has(node.path)}">${icon("chevron", ICON_SIZE.inline, openFolders.has(node.path) ? "folder-open" : "")}${icon("folder", ICON_SIZE.control)}<span>${esc(node.name)}</span></button>${openFolders.has(node.path) ? `<ul>${renderFileNodes(node.children, depth + 1)}</ul>` : ""}</li>`
        : `<li><button type="button" class="skill-file-row depth-${level} ${skillEditor.path === node.path ? "active-file" : ""}" data-action="library-open-file" data-path="${esc(node.path)}" aria-current="${skillEditor.path === node.path ? "true" : "false"}" title="${esc(node.path)}">${icon("file", ICON_SIZE.control)}<span>${esc(node.name)}</span><span class="file-dirty" aria-label="${t('editor.unsaved')}" ${skillEditor.dirty && skillEditor.path === node.path ? "" : "hidden"}>•</span></button></li>`).join("");
}
function skillFileRows() {
    const skill = librarySelectedItem("skills");
    if (!skill)
        return "";
    if (libraryError)
        return `<li class="skill-file-note text-danger">${esc(libraryError)}</li>`;
    if (!libraryFiles || libraryFiles.skill !== skill.name)
        return `<li class="skill-file-note">${t('editor.readingFiles')}</li>`;
    return libraryFiles.files.length ? renderFileNodes(fileTree(libraryFiles.files)) : `<li class="skill-file-note">${t('library.noFiles')}</li>`;
}
function fileTypeLabel(filePath) {
    const extension = filePath.split(".").pop()?.toLowerCase() || "";
    return { md: "Markdown", sh: "Shell", js: "JavaScript", mjs: "JavaScript", ts: "TypeScript", json: "JSON", yaml: "YAML", yml: "YAML", py: "Python", css: "CSS", html: "HTML", txt: "Text" }[extension] || t('editor.text');
}
function lineNumbers(text) {
    return Array.from({ length: text.split("\n").length }, (_, index) => index + 1).join("\n");
}
function editorCursor(input) {
    const before = input.value.slice(0, input.selectionStart).split("\n");
    return t('editor.cursor', { line: before.length, column: (before.at(-1) || "").length + 1 });
}
function editorStatusLabel() {
    if (skillEditor.status === "empty" || skillEditor.status === "error")
        return "";
    if (skillEditor.status === "loading")
        return t('editor.reading');
    if (skillEditor.status === "not-text")
        return t('editor.notEditable');
    if (skillEditor.unknown)
        return t('editor.unknownState');
    if (skillEditor.saving)
        return t('editor.saving');
    return skillEditor.dirty ? t('editor.unsaved') : t('editor.saved');
}
function skillWorkspace(skill) {
    if (!skill)
        return `<div class="detail-empty">${icon("folder", ICON_SIZE.display)}<p>${t('library.selectItem', { kind: t('catalog.skill') })}</p></div>`;
    const ready = skillEditor.status === "ready";
    const pathLabel = skillEditor.skill === skill.name ? skillEditor.path : "SKILL.md";
    const editable = ready && !skillEditor.unknown;
    return `<button type="button" class="mobile-detail-back" data-action="back-to-list">${icon("left", ICON_SIZE.inline)}${t('library.backToFiles')}</button>
    <div class="file-heading"><h2 id="detail-title"><span class="file-owner">${esc(skill.name)}</span>${icon("chevron", ICON_SIZE.inline)}<span class="file-path">${esc(pathLabel)}</span></h2><div class="inspector-actions">${Button(t('editor.save'), "save-file", "primary", `${editable && skillEditor.dirty ? "" : "disabled"}`)}</div></div>
    <div class="settings-library-default">
      <span>${libraryDefaultStatus('skills', skill.name)}</span>${libraryDefaultShortcut('skills', skill)}
    </div>
    ${skillEditor.unknown ? `<div class="inline-error editor-notice" role="alert">${icon("warning", ICON_SIZE.inline)}<div><span>${t('editor.unknown')}</span><div class="feedback-actions">${Button(t('editor.verify'), "verify-skill-file", "secondary")}</div></div></div>` : ""}
    ${skillEditor.status === "loading" ? `<div class="editor-placeholder" role="status">${t('editor.reading')}</div>` : skillEditor.status === "not-text" ? `<div class="editor-placeholder">${icon("file", ICON_SIZE.display)}<h3>${t('editor.notTextTitle')}</h3><p>${t('editor.notTextDetail')}</p>${Button(t('editor.updateFolder'), "library-update", "secondary", `data-kind="skills" data-name="${esc(skill.name)}"`)}</div>` : skillEditor.status === "error" ? `<div class="editor-placeholder">${icon("warning", ICON_SIZE.display)}<h3>${t('editor.readFailed')}</h3><p>${esc(skillEditor.error)}</p>${Button(t('common.retry'), "library-retry-file", "secondary")}</div>` : skillEditor.status === "ready" ? `<div class="code-editor"><pre id="line-numbers" class="line-numbers" aria-hidden="true">${lineNumbers(skillEditor.draft)}</pre><textarea id="file-editor" aria-label="${t('editor.contentAria')}" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off">${esc(skillEditor.draft)}</textarea></div>` : `<div class="detail-empty">${icon("file", ICON_SIZE.display)}<p>${t('library.selectFile')}</p></div>`}
    <div class="editor-footer"><span>${skillEditor.status === "not-text" ? t('editor.binary') : fileTypeLabel(pathLabel)}${ready ? `<span class="editor-encoding">UTF-8</span>` : ""}</span><span><span id="editor-save-state" class="${skillEditor.dirty ? "dirty" : ""}">${editorStatusLabel()}</span>${ready ? `<span id="editor-cursor">${t('editor.cursor', { line: 1, column: 1 })}</span>` : ""}</span></div>`;
}
function packageWorkspace(item) {
    if (!item)
        return `<div class="detail-empty">${icon("box", ICON_SIZE.display)}<p>${t('library.selectItem', { kind: t('catalog.package') })}</p></div>`;
    const resources = item.resources ?? 0;
    return `<button type="button" class="mobile-detail-back" data-action="back-to-list">${icon("left", ICON_SIZE.inline)}${t('module.packages')}</button>
    <div class="inspector-heading"><div><h2 id="detail-title">${esc(item.name)}</h2><p>${t('packages.piPackage')}</p></div></div>
    <dl class="inspector-properties"><dt>${t('field.status')}</dt><dd>${StatusLabel(item.enabled ? t('common.enabled') : t('common.disabled'), item.enabled ? "success" : "neutral")}</dd><dt>${t('term.defaultWork')}</dt><dd>${libraryDefaultStatus("packages", item.name)}</dd><dt>${t('field.version')}</dt><dd>${esc(item.version || t('packages.notDeclared'))}</dd><dt>${t('field.sourceKind')}</dt><dd>${esc(sourceLabel(item.sourceKind))}</dd><dt>${t('field.resolvedSource')}</dt><dd class="source-address">${esc(item.resolvedSource)}</dd><dt>${t('field.resources')}</dt><dd>${resources}</dd><dt>${t('field.updated')}</dt><dd>${date(item.updatedAt)}</dd></dl>
    <div class="settings-library-default">${libraryDefaultShortcut('packages', item)}</div>
    <p class="inspector-footnote">${t('library.packageFootnote')}</p>`;
}
function libraryInfoDialog(kind, name) {
    const item = libraryItems(kind).find(entry => entry.name === name);
    if (!item)
        return;
    const isSkill = kind === "skills";
    const details = isSkill
        ? `<dt>${t('field.files')}</dt><dd>${t('skills.ordinaryFiles', { count: item.files, size: bytes(item.bytes) })}</dd><dt>${t('field.created')}</dt><dd>${date(item.createdAt)}</dd><dt>${t('field.updated')}</dt><dd>${date(item.updatedAt)}</dd>`
        : `<dt>${t('field.version')}</dt><dd>${esc(item.version || t('packages.notDeclared'))}</dd><dt>${t('field.source')}</dt><dd>${esc(item.resolvedSource)}</dd><dt>${t('field.resources')}</dt><dd>${item.resources ?? t('ui.notProvided')}</dd>`;
    openDialog(t('library.infoTitle', { name }), isSkill ? t('library.skillInfoDetail') : t('library.packageInfoDetail'), `<dl class="inspector-properties"><dt>${t('field.status')}</dt><dd>${StatusLabel(item.enabled ? t('common.enabled') : t('common.disabled'), item.enabled ? "success" : "neutral")}</dd><dt>${t('term.defaultWork')}</dt><dd>${libraryDefaultStatus(kind, name)}</dd>${details}</dl><p class="detail-note">${t('library.existingCopiesNote')}</p>`, t('common.close'), () => closeDialog(true), "primary", false, true);
}
function closeLibraryMenu(restore = false) {
    for (const host of libraryMenus.keys()) {
        const trigger = host.querySelector('[aria-expanded="true"]');
        if (trigger) {
            trigger.click();
            if (restore)
                trigger.focus({ preventScroll: true });
        }
    }
}
function renderLibraryMenus() {
    for (const [host, menu] of libraryMenus) {
        if (!app.contains(host)) {
            menu.dispose();
            libraryMenus.delete(host);
        }
    }
    for (const host of app.querySelectorAll('[data-library-menu]')) {
        const kind = host.dataset.kind;
        const name = host.dataset.name || '';
        const item = libraryItems(kind).find(entry => entry.name === name);
        if (!item)
            continue;
        let menu = libraryMenus.get(host);
        if (!menu) {
            menu = mountCommandMenu(host);
            libraryMenus.set(host, menu);
        }
        const noun = kind === 'skills' ? t('catalog.skill') : t('catalog.package');
        menu.render({ label: t('library.itemActions', { name }), icon: icon('more', ICON_SIZE.control),
            scope: { epoch: String(adapter.identityEpoch), work: '', kind: 'library', libraryKind: kind, name },
            container: host.closest('dialog:modal') ?? (scope instanceof HTMLElement ? scope : null),
            items: [
                { action: 'library-info', label: t('library.infoAction', { noun }), icon: '' },
                { action: 'library-update', label: kind === 'skills' ? t('library.updateFolder') : t('library.updatePackage'), icon: '' },
                { action: 'library-toggle', label: `${item.enabled ? t('catalog.disable') : t('catalog.enable')} ${noun}`, icon: '' },
                { action: 'library-remove', label: `${t('catalog.remove')} ${noun}`, icon: '', danger: true },
            ],
            onAction: element => { void handleConsoleAction(element); },
        });
    }
}
function requestSkillLeave(next, discardDefaultDraft = false) {
    if (!skillEditor.dirty && !skillEditor.unknown) {
        next();
        return;
    }
    if (transitionDialog)
        return;
    pendingTransition = { next, discardDefaultDraft };
    const unknown = skillEditor.unknown;
    const dialogElement = document.createElement("dialog");
    dialogElement.className = "unsaved-dialog settings-child-dialog desktop-dialog-surface desktop-dialog-layout";
    dialogElement.setAttribute("aria-labelledby", "unsaved-title");
    dialogElement.innerHTML = `<div class="desktop-dialog-header">
    <h2 class="desktop-dialog-title" id="unsaved-title">${t('editor.unsavedTitle')}</h2>
    ${Button(icon('close', ICON_SIZE.control), 'cancel-transition', 'desktop-dialog-close', `aria-label="${t('common.close')}" data-ui-tip="${t('common.close')}"`)}
  </div><div class="dialog-body desktop-dialog-body">
    <p>${esc(skillEditor.path)}</p><p class="confirm-note">${t(unknown ? 'editor.unknownTransition' : 'editor.unsavedTransition')}</p>
    ${discardDefaultDraft ? `<p>${t('journey.discardOnClose')}</p>` : ''}
    <div id="unsaved-feedback"></div>
  </div><div class="dialog-footer desktop-dialog-footer">
    ${Button(t('editor.continueEditing'), 'cancel-transition', 'secondary')}
    ${Button(t('editor.discardChanges'), 'discard-transition', 'danger')}
    ${unknown ? Button(t('editor.verify'), 'verify-transition', 'primary')
        : Button(t(discardDefaultDraft ? 'journey.saveFileAndClose' : 'editor.saveAndSwitch'), 'save-transition', 'primary')}
  </div>`;
    scope.append(dialogElement);
    transitionDialog = dialogElement;
    dialogElement.addEventListener("cancel", event => {
        event.preventDefault();
        cancelTransition();
    });
    dialogElement.showModal();
    syncNotices();
    dialogElement.querySelector('[data-action="cancel-transition"]')?.focus();
}
function cancelTransition() {
    transitionDialog?.close();
    placeBootStyleWarning();
    transitionDialog?.remove();
    transitionDialog = null;
    pendingTransition = null;
    syncNotices();
}
async function finishTransition(save) {
    const transition = pendingTransition;
    if (!transition)
        return;
    if (save) {
        const outcome = await saveCurrentFile();
        if (outcome !== "saved" && outcome !== "stale")
            return;
        if (pendingTransition !== transition)
            return;
    }
    else if (skillEditor.unknown) {
        skillEditor.leave();
    }
    else {
        skillEditor.discard();
    }
    cancelTransition();
    transition.next();
}
async function verifyTransition() {
    const transition = pendingTransition;
    if (!transition)
        return;
    const result = await skillEditor.verify();
    if (!result || pendingTransition !== transition)
        return;
    const feedbackNode = scope.querySelector("#unsaved-feedback");
    if (feedbackNode)
        feedbackNode.innerHTML = result.matchesSubmission
            ? Feedback(t('editor.verifyConfirmed'), "success")
            : Feedback(t('editor.verifyDifferent'), "warning");
    if (!result.matchesSubmission)
        return;
    cancelTransition();
    if (transition.discardDefaultDraft)
        confirmDiscard(transition.next, t('journey.discardOnClose'));
    else
        transition.next();
}
async function refreshSkillFiles(skill) {
    if (!skill) {
        libraryFiles = null;
        return;
    }
    try {
        const files = await awaitCurrent(adapter.skillFiles(skill));
        if (skillEditor.skill === skill || !skillEditor.skill)
            libraryFiles = { skill, files };
    }
    catch (error) {
        if (error instanceof ConsoleViewChanged || isSessionError(error))
            return;
        libraryError = err(error);
    }
}
async function openSkillFile(filePath) {
    const skill = librarySelectedItem("skills");
    if (!skill)
        return;
    mobileDetail = true;
    await skillEditor.open(skill.name, filePath);
    renderPage();
}
async function saveCurrentFile() {
    const submitted = skillEditor.draft;
    const skillName = skillEditor.skill;
    const filePath = skillEditor.path;
    const previousSize = libraryFiles?.files.find(file => file.path === filePath)?.size ?? 0;
    const outcome = await skillEditor.save();
    if (outcome === "saved" && skillEditor.skill === skillName) {
        const size = new TextEncoder().encode(submitted).length;
        if (libraryFiles?.skill === skillName)
            libraryFiles.files = libraryFiles.files.map(file => file.path === filePath ? { ...file, size } : file);
        const skill = skills.find(entry => entry.name === skillName);
        if (skill) {
            skill.bytes = Math.max(0, skill.bytes + size - previousSize);
            skill.updatedAt = new Date().toISOString();
        }
        feedback = localizedFeedback(() => resultFeedback(t('editor.savedFile', { path: filePath }), "success"));
    }
    else if (outcome === "conflict") {
        feedback = localizedFeedback(() => OwnedFeedback(t('editor.conflict'), "error", Button(t('editor.reload'), "reload-skill-file", "secondary")));
    }
    else if (outcome === "unknown") {
        feedback = localizedFeedback(() => OwnedFeedback(t('editor.unknown'), "warning", Button(t('editor.verify'), "verify-skill-file", "secondary")));
    }
    else if (outcome === "failed") {
        feedback = localizedFeedback(() => resultFeedback(skillEditor.error || t('editor.saveFailed'), "error"));
    }
    renderPage();
    return outcome;
}
async function reloadCurrentFile() {
    const skill = skillEditor.skill;
    const filePath = skillEditor.path;
    if (!skill || !filePath)
        return;
    await skillEditor.open(skill, filePath);
    renderPage();
}
function confirmReloadFile() {
    const filePath = skillEditor.path;
    if (!filePath)
        return;
    openDialog(t('editor.reloadTitle'), t('editor.reloadDetail'), `<p class="muted">${esc(filePath)}</p>`, t('editor.reload'), async () => {
        closeDialog(true);
        skillEditor.forgetSubmission();
        await reloadCurrentFile();
    }, "primary");
}
async function verifyCurrentFile() {
    const result = await skillEditor.verify();
    if (!result)
        return;
    if (result.matchesSubmission) {
        feedback = localizedFeedback(() => resultFeedback(t('editor.verifyConfirmed'), "success"));
        await refreshSkillFiles(skillEditor.skill);
    }
    else {
        feedback = localizedFeedback(() => OwnedFeedback(t('editor.verifyDifferent'), "warning", Button(t('editor.reload'), "reload-skill-file", "secondary")));
    }
    renderPage();
}
function updateEditorUI() {
    const save = scope.querySelector('[data-action="save-file"]');
    if (save)
        save.disabled = !skillEditor.dirty || skillEditor.saving || skillEditor.unknown;
    const state = scope.querySelector("#editor-save-state");
    if (state) {
        state.textContent = editorStatusLabel();
        state.classList.toggle("dirty", skillEditor.dirty);
    }
    for (const marker of scope.querySelectorAll(".skill-file-row .file-dirty")) {
        marker.hidden = !(skillEditor.dirty && marker.closest(".skill-file-row")?.getAttribute("data-path") === skillEditor.path);
    }
    const input = scope.querySelector("#file-editor");
    if (!input)
        return;
    const numbers = scope.querySelector("#line-numbers");
    if (numbers) {
        const value = lineNumbers(input.value);
        if (numbers.textContent !== value)
            numbers.textContent = value;
        numbers.scrollTop = input.scrollTop;
    }
    const cursor = scope.querySelector("#editor-cursor");
    if (cursor)
        cursor.textContent = editorCursor(input);
}
function sourceLabel(kind) {
    return kind === "Local directory" ? t('source.localDirectory') : kind;
}
function missingPage(kind, url) {
    const title = kind === "skill" ? t('missing.skillTitle') : t('missing.packageTitle');
    const back = kind === "skill" ? t('missing.backSkills') : t('missing.backPackages');
    const emptyTitle = kind === "skill" ? t('missing.skillEmptyTitle') : t('missing.packageEmptyTitle');
    return (PageHeader(title, t('missing.detail'), Button(t('common.refresh'), "refresh"), NavLink(back, url)) +
        feedback +
        Section(t('missing.sectionTitle'), "", Empty(emptyTitle, t('missing.emptyDetail'), NavLink(back, url, "btn secondary"))));
}
let interruptedOperation = null;
function operationPage() {
    if (!operation)
        return (PageHeader(t('operation.unavailable'), t('operation.unavailableDetail'), Button(t('common.refresh'), "refresh"), NavLink(t('module.packages'), "/packages")) + feedback);
    const o = operation;
    const running = o.state === "running";
    const interrupted = interruptedOperation === o.id;
    const tone = o.state === "succeeded"
        ? "success"
        : o.state === "failed"
            ? "error"
            : o.state === "superseded"
                ? "warning"
                : "info";
    const phases = packageSteps;
    const phase = packagePhaseView(o.packagePhase, o.state);
    const idx = phase.index;
    return (PageHeader(t('operation.packageTitle'), t('operation.packageDetail'), Button(icon("refresh", ICON_SIZE.inline) + " " + t('common.refresh'), "refresh-operation"), NavLink(t('module.packages'), "/packages") + " / " + t('common.details')) +
        feedback + (phase.cleanupPending ? Feedback(t('operation.cleanupPending'), "warning") : "") +
        Section(t('operation.statusTitle'), "", `<div class="operation-state"><span class="system-icon ${o.state === "failed" || o.state === "superseded" ? "warning" : ""}">${running && !interrupted && !phase.cleanupPending ? pendingDots() : icon(o.state === "succeeded" ? "check" : "warning", ICON_SIZE.display)}</span><div><h3>${o.state === "succeeded" ? t('operation.published') : o.state === "failed" ? t('operation.failed') : o.state === "superseded" ? t('operation.superseded') : esc(phase.label)}</h3><p>${esc(o.packageName)}</p><div data-layout="layout-role-7">${StatusLabel(o.state, tone)}</div></div></div><div class="phase-list">${phases.map((p, i) => `<div class="phase-step ${i < idx ? "done" : i === idx ? "current" : ""}">${esc(p)}</div>`).join("")}</div><div class="section-footer"><span>${running ? (interrupted ? t('operation.observationPaused') : t('operation.checkingEvery')) : t('operation.finalState')}</span><span>${t('operation.lastConfirmed', { date: date(o.updatedAt) })}</span></div>`) +
        Section(t('operation.detailsTitle'), t('operation.detailsDetail'), `<div class="section-body"><dl class="summary-list"><dt>${t('operation.id')}</dt><dd class="inline-id"><code>${esc(o.id)}</code>${Copy(o.id)}</dd><dt>${t('operation.package')}</dt><dd>${esc(o.packageName)}</dd><dt>${t('operation.packagePhase')}</dt><dd>${esc(o.packagePhase || t('operation.phaseNotReported'))}</dd><dt>${t('operation.created')}</dt><dd>${date(o.createdAt)}</dd><dt>${t('operation.updated')}</dt><dd>${date(o.updatedAt)}</dd><dt>${t('operation.result')}</dt><dd>${esc(o.result || t('operation.noResult'))}</dd></dl>${o.diagnostic ? `<div data-layout="layout-role-4">${Feedback(o.diagnostic.message, "error")}<p class="help mono">${esc(o.diagnostic.stage)} / ${esc(o.diagnostic.code)}</p></div>` : ""}</div><div class="section-footer"><span>${t('operation.continuesNote')}</span>${o.state === "succeeded" ? NavLink(t('operation.viewPackage'), "/packages/" + encodeURIComponent(o.packageName), "btn secondary") : !running ? Button(t('operation.startNew'), "retry-operation", "secondary", `data-id="${o.id}"`) : Button(t('operation.copyId'), "copy", "secondary", `data-value="${o.id}"`)}</div>`) +
        Section(t('operation.publicTitle'), t('operation.publicDetail'), Disclosure(t('operation.viewFields'), `<pre>${esc(JSON.stringify({ id: o.id, scope: "core", state: o.state, packagePhase: o.packagePhase, packageName: o.packageName, createdAt: o.createdAt, updatedAt: o.updatedAt, result: o.result, diagnostic: o.diagnostic ?? null }, null, 2))}</pre>`)));
}
let registerDialogRecovery = null;
let dialogOriginQuery = "", addDefaultDraft = false, pendingSource = null;
function openDialog(title, description, body, submitLabel, action, kind = "primary", preserveDraft = false, readOnly = false) {
    const active = document.activeElement;
    const origin = dialogOrigin || active;
    if (dialog)
        closeDialog(true);
    dialogOrigin = origin;
    dialogOriginQuery = origin?.dataset.action
        ? `[data-action="${origin.dataset.action}"]${origin.dataset.id ? `[data-id="${origin.dataset.id}"]` : origin.dataset.name ? `[data-name="${CSS.escape(origin.dataset.name)}"]` : ""}`
        : origin?.dataset.modelAction ? `[data-model-action="${origin.dataset.modelAction}"]` : "";
    registerDialogRecovery = null;
    currentModalTitleText = typeof title === 'function' ? title : () => title;
    currentModalTitle = currentModalTitleText();
    dialogAction = readOnly ? null : action;
    if (!preserveDraft)
        dialogDirty = false;
    dialog = document.createElement("dialog");
    dialog.className = 'settings-child-dialog desktop-dialog-surface';
    dialog.setAttribute("aria-labelledby", "dialog-title");
    dialog.innerHTML = `<form id="dialog-form" class="desktop-dialog-layout"><div class="desktop-dialog-header"><h2 class="desktop-dialog-title" id="dialog-title">${esc(currentModalTitle)}</h2>${Button(icon("close", ICON_SIZE.control), "close-dialog", "desktop-dialog-close", `aria-label="${esc(t('dialog.closeAria'))}" data-ui-tip="${esc(t('dialog.closeAria'))}"`)}</div><div class="dialog-body desktop-dialog-body"><p class="dialog-description">${esc(description)}</p><div id="dialog-feedback"></div>${body}</div><div class="dialog-footer desktop-dialog-footer">${readOnly ? Button(t('common.close'), "close-dialog", "secondary") : `${Button(t('common.cancel'), "close-dialog", "secondary")}<button type="submit" class="btn ${kind}" id="dialog-submit">${esc(submitLabel)}</button>`}</div></form>`;
    scope.append(dialog);
    dialog.addEventListener("cancel", (event) => {
        if (submissionPending) {
            event.preventDefault();
            return;
        }
        event.preventDefault();
        closeDialog();
    });
    trapDialogFocus(dialog);
    dialog.showModal();
    syncNotices();
    const focus = kind === "danger" || readOnly
        ? dialog.querySelector('[data-action="close-dialog"]')
        : dialog.querySelector("input:not([type=hidden]),select,textarea,button[type=submit]");
    setTimeout(() => focus?.focus(), 0);
}
function openModelTestDialog(body) {
    openDialog(() => t('dialog.modelTestTitle'), t('dialog.modelTestDetail'), body, '', () => { }, 'primary', false, true);
    const target = dialog;
    return {
        update(body) {
            if (dialog !== target || !target.isConnected)
                return;
            currentModalTitle = t('dialog.modelTestTitle');
            target.querySelector('#dialog-title').textContent = currentModalTitle;
            target.querySelector('.dialog-description').textContent = t('dialog.modelTestDetail');
            target.querySelector('.desktop-dialog-header [data-action="close-dialog"]').setAttribute('aria-label', t('dialog.closeAria'));
            target.querySelector('.dialog-footer [data-action="close-dialog"]').textContent = t('common.close');
            target.querySelector('.dialog-body').innerHTML = `<p class="dialog-description">${esc(t('dialog.modelTestDetail'))}</p><div id="dialog-feedback"></div>${body}`;
        },
        close() { if (dialog === target)
            closeDialog(true); },
    };
}
function closeDialog(force = false) {
    if (submissionPending && !force)
        return;
    selectionVersion++;
    preflightPending = false;
    if (force)
        submissionPending = false;
    const origin = dialogOrigin;
    const query = dialogOriginQuery;
    dialog?.close();
    placeBootStyleWarning();
    dialog?.remove();
    dialog = null;
    dialogRecord = null;
    dialogAction = null;
    registerDialogRecovery = null;
    syncNotices();
    dialogDirty = false;
    dialogOrigin = null;
    modalError = "";
    if (!force) {
        upload = null;
        packageIntent = null;
        intentLocked = false;
        packageSourceDraft = "";
        if (origin?.isConnected)
            origin.focus();
        else if (query)
            scope.querySelector(query)?.focus();
    }
}
function dialogFeedback(message, tone = "error", buttons = "", cause) {
    for (const record of actions.records.values())
        if (record.pending && record.anchor === "#dialog-submit" && record.view === path)
            actions.fail(record, cause ?? new Error(message));
    const el = scope.querySelector("#dialog-feedback");
    if (el) {
        el.innerHTML = `<div class="owned-feedback ${tone}" role="alert"><span>${esc(message)}</span>${buttons ? `<div class="feedback-actions">${buttons}</div>` : ''}</div>`;
        el.scrollIntoView({ block: "nearest" });
    }
}
function dialogBusy(busy, label = t('common.saving')) {
    submissionPending = busy;
    dialog?.querySelectorAll("button").forEach((b) => {
        b.disabled = busy;
    });
    const submit = scope.querySelector("#dialog-submit");
    if (submit) {
        if (busy) {
            submit.dataset.dialogOriginalTip = submit.getAttribute('data-ui-tip') ?? '';
            submit.dataset.uiTip = label;
        }
        else {
            if (submit.dataset.dialogOriginalTip)
                submit.dataset.uiTip = submit.dataset.dialogOriginalTip;
            else
                submit.removeAttribute('data-ui-tip');
            delete submit.dataset.dialogOriginalTip;
        }
    }
}
function restoreDialogFailure(record, recovery = '') {
    if (!actions.current(record))
        return;
    dialogRecord = record;
    const error = scope.querySelector('#dialog-feedback');
    if (error)
        error.innerHTML = OwnedFeedback(`${record.targetText?.() ?? record.target} · ${record.errorText?.() ?? record.error ?? ''}`, 'error', recovery);
}
function registerKnownDialogRecovery(record, reopen) {
    record.recover = createKnownDialogRecovery({ identity: adapter.identityEpoch, view: path }, () => ({ identity: adapter.identityEpoch, view: path, failed: !record.pending && !!record.error && !record.result,
        current: actions.current(record) && !record.blocked && !['RESULT_UNKNOWN', 'INVALID_RESPONSE', 'ACCEPTANCE_UNKNOWN', 'UPLOAD_INTERRUPTED'].includes(record.errorCode || ''),
        otherDialog: !!dialog && dialogRecord !== record }), () => {
        if (dialog && dialogRecord === record) {
            dialog.querySelector('#dialog-feedback')?.scrollIntoView({ block: 'nearest' });
            return;
        }
        reopen();
    }, () => dialog?.querySelector('[data-action="close-dialog"]')?.focus());
}
function clearModalPasswords() {
    dialog
        ?.querySelectorAll("input[type=password]")
        .forEach((i) => (i.value = ""));
}
function setFieldError(id, message) {
    const input = scope.querySelector("#" + CSS.escape(id));
    const error = scope.querySelector("#" + CSS.escape(id + "-error"));
    if (input) {
        input.setAttribute("aria-invalid", "true");
        input.setAttribute("aria-describedby", id + "-error");
        input.classList.add("error-border");
        input.focus();
    }
    if (error) {
        error.textContent = message;
        error.hidden = false;
    }
}
function catalogActionDialog(kind, name, action, recovery) {
    const noun = kind === "skills" ? t('catalog.skill') : t('catalog.package');
    const danger = action !== "enable";
    const verb = action === "enable"
        ? t('catalog.enable')
        : action === "disable"
            ? t('catalog.disable')
            : t('catalog.remove');
    const markedName = `<strong>${esc(name)}</strong>`;
    const prompt = action === "remove"
        ? t('catalog.removePrompt', { name: markedName })
        : action === "disable"
            ? t('catalog.disablePrompt', { name: markedName })
            : t('catalog.enablePrompt', { name: markedName });
    openDialog(() => `${t(action === 'enable' ? 'catalog.enable' : action === 'disable' ? 'catalog.disable' : 'catalog.remove')} ${t(kind === 'skills' ? 'catalog.skill' : 'catalog.package')}`, `${name}`, `<p class="break">${prompt}</p><p class="help" data-layout="layout-role-2">${action === "enable" ? t('catalog.enableHelp') : t('catalog.changeHelp')}</p>${action === "remove" ? `<div data-layout="layout-role-5">${Field("confirm-name", t('catalog.typeName'), Input("confirm-name", "", 'required autocomplete="off"'), esc(name))}</div>` : ""}`, `${verb} ${noun}`, async (form) => {
        if (action === "remove" && form.get("confirm-name") !== name) {
            setFieldError("confirm-name", t('catalog.nameMismatch'));
            return;
        }
        dialogBusy(true);
        try {
            await awaitCurrent(adapter.catalogAction(kind, name, action));
            if (referenceReturn?.name === name && referenceReturn.kind === kind)
                referenceReturn = null;
            dialogBusy(false);
            closeDialog(true);
            const outcome = action === "remove"
                ? t('catalog.outcomeRemoved')
                : action === "disable"
                    ? t('catalog.outcomeDisabled')
                    : t('catalog.outcomeEnabled');
            const message = t('catalog.outcome', { name, outcome });
            confirmedMutation(message);
            if (action === "remove" && name === librarySelectedName(kind)) {
                setSettingsRoute('/' + kind);
                if (kind === "skills") {
                    skillEditor.reset();
                    libraryFiles = null;
                    openFolders.clear();
                }
            }
            renderPage();
            void refreshConfirmed(message, async () => {
                if (kind === "skills")
                    skills = await awaitCurrent(adapter.skills());
                else
                    packages = await awaitCurrent(adapter.packages());
            }, path, () => t('catalog.outcome', { name, outcome: t(action === 'remove' ? 'catalog.outcomeRemoved' : action === 'disable' ? 'catalog.outcomeDisabled' : 'catalog.outcomeEnabled') }));
        }
        catch (e) {
            if (e instanceof ConsoleViewChanged)
                return;
            dialogBusy(false);
            if (isSessionError(e))
                return;
            if (e instanceof ConsoleError && e.code === "DEFAULT_REFERENCE")
                referenceReturn = { kind, name, action };
            dialogFeedback(err(e), "error", e instanceof ConsoleError && e.code === "DEFAULT_REFERENCE"
                ? Button(t('catalog.reviewReference'), "resolve-default-reference", "secondary")
                : e instanceof ConsoleError && e.code === "PACKAGE_BUSY"
                    ? NavLink(t('module.packages'), "/packages", "btn secondary")
                    : "", e);
            const submit = scope.querySelector("#dialog-submit");
            if (submit)
                submit.textContent =
                    `${verb} ${noun}`;
        }
    }, danger ? "danger" : "primary");
    registerDialogRecovery = record => registerKnownDialogRecovery(record, () => catalogActionDialog(kind, name, action, record));
    if (recovery)
        restoreDialogFailure(recovery);
}
function uploadChooser(type, target, keep = false, recovery) {
    const unconfirmed = type === 'package' ? adapter.unconfirmedPackageSubmission(target) : undefined;
    if (!keep || unconfirmed) {
        upload = null;
        packageIntent = unconfirmed ?? null;
        intentLocked = !!unconfirmed;
        packageSourceDraft = unconfirmed?.source ?? '';
        addDefaultDraft = unconfirmed?.addDefault ?? false;
        uploadKind = unconfirmed?.kind ?? 'npm';
    }
    if (recovery && !unconfirmed) {
        uploadKind = recovery.kind;
        packageSourceDraft = recovery.source;
        addDefaultDraft = recovery.addDefault;
    }
    uploadType = type;
    uploadTarget = target;
    const directorySupported = "webkitdirectory" in document.createElement("input");
    const selected = upload
        ? `<div class="upload-summary">${icon("box", ICON_SIZE.control)}<div><strong>${esc(upload.name)}</strong><p class="help">${esc(upload.summary)} · ${bytes(upload.bytes)}</p></div></div>`
        : unconfirmed && (unconfirmed.kind === 'ZIP' || unconfirmed.kind === 'Local directory')
            ? `<p class="help">${esc(unconfirmed.source)}</p>` : '';
    const title = type === "skill"
        ? target
            ? t('upload.updateSkillDirectory')
            : t('skills.add')
        : target
            ? t('packages.update')
            : t('packages.install');
    const local = uploadKind === "Local directory" || uploadKind === "ZIP";
    const fileInput = type === "skill" || uploadKind === "Local directory"
        ? `<input type="file" id="upload-files" webkitdirectory directory multiple ${!directorySupported ? "disabled" : ""} aria-label="${esc(type === "skill" ? t('upload.chooseSkillDirAria') : t('upload.choosePackageDirAria'))}">`
        : `<input type="file" id="upload-files" accept=".zip,application/zip" aria-label="${esc(t('upload.chooseZipAria'))}">`;
    const body = type === "skill"
        ? `${target ? `<p class="help" data-layout="layout-role-1">${t('upload.immutableSkillName')} <strong>${esc(target)}</strong></p>` : ""}<div class="upload-box">${icon("upload", ICON_SIZE.display)}<div><p>${t('upload.chooseCompleteSkillDir')}</p>${fileInput}<p class="help">${t('upload.skillDirHelp')}</p></div></div>${!directorySupported ? Feedback(t('upload.noDirectorySupport'), "warning") : ""}${selected}<ul class="file-limits"><li>${t('upload.skillLimitIdentity')}</li><li>${t('upload.skillLimitSize')}</li><li>${t('upload.skillLimitFiles')}</li></ul>`
        : `${target ? `<p class="help" data-layout="layout-role-1">${t('upload.updateTargetNote', { name: `<strong>${esc(target)}</strong>` })}</p>` : ""}<div class="source-options" role="group" aria-label="${esc(t('upload.packageSourceAria'))}">${["npm", "Git", "Local directory", "ZIP"].map((kind) => Button(sourceLabel(kind), "package-source", "source-option" + (kind === uploadKind ? " active" : ""), `data-kind="${kind}" ${intentLocked ? "disabled" : ""}`)).join("")}</div><div id="source-confirm"></div>${local ? `<div class="upload-box">${icon("upload", ICON_SIZE.display)}<div><p>${uploadKind === "ZIP" ? t('upload.choosePackageZip') : t('upload.choosePackageDir')}</p>${fileInput}<p class="help">${uploadKind === "ZIP" ? t('upload.zipHelp') : t('upload.dirHelp')}</p></div></div>${selected}` : Field("package-source", t('upload.sourceSpec'), Input("package-source", packageSourceDraft, `required placeholder="${uploadKind === "npm" ? "@scope/package@version" : "https://github.com/owner/repository.git#ref"}" ${intentLocked ? "disabled" : ""}`), uploadKind === "npm" ? t('upload.npmHelp') : t('upload.gitHelp'))}${!target ? `<label class="check-label" data-layout="layout-role-4"><input class="${checkboxClass}" type="checkbox" id="add-default" ${addDefaultDraft ? "checked" : ""} ${intentLocked ? "disabled" : ""}><span>${t('upload.addDefault')}<br><span class="help">${t('upload.addDefaultHelp')}</span></span></label>` : ""}<ul class="file-limits"><li>${t('upload.packageLimitSize')}</li><li>${t('upload.packageLimitCount')}</li><li>${t('upload.packageLimitFiles')}</li><li>${t('upload.packageLimitMigration')}</li></ul>`;
    openDialog(() => type === 'skill' ? t(target ? 'upload.updateSkillDirectory' : 'skills.add') : t(target ? 'packages.update' : 'packages.install'), type === "skill"
        ? t('upload.skillDetail')
        : t('upload.packageDetail'), (unconfirmed ? Feedback(t('adapter.error.acceptanceLost'), 'warning') : '') + body + `<div id="upload-stage"></div>`, type === "skill"
        ? t('upload.uploadSkill')
        : intentLocked
            ? t('package.resumeSubmission')
            : target
                ? t('upload.submitUpdate')
                : t('packages.install'), type === "skill" ? submitSkill : submitPackage, "primary", keep);
    registerDialogRecovery = record => {
        const kind = uploadKind;
        const source = safePackageRecoverySource(kind, scope.querySelector('#package-source')?.value.trim() || '');
        const addDefault = !!scope.querySelector('#add-default')?.checked;
        registerKnownDialogRecovery(record, () => uploadChooser(type, target, false, { record, kind, source, addDefault }));
    };
    if (recovery && !unconfirmed) {
        restoreDialogFailure(recovery.record, type === 'package' ? Button(t('upload.editNewIntent'), 'new-package-intent', 'secondary') : '');
        if (type === 'package') {
            // This is the rejected context, not a resumable submission or a newly generated intent.
            intentLocked = true;
            const submit = scope.querySelector('#dialog-submit');
            if (submit) {
                submit.disabled = true;
                submit.textContent = t('package.resumeSubmission');
            }
            dialog?.querySelectorAll('input, [data-action="package-source"]').forEach(node => { node.disabled = true; });
        }
    }
    if (intentLocked && (!recovery || unconfirmed)) {
        const submit = scope.querySelector("#dialog-submit");
        if (submit)
            submit.dataset.resumeSubmission = "true";
        dialog
            ?.querySelectorAll("input")
            .forEach((i) => (i.disabled = true));
    }
}
async function submitSkill() {
    if (!upload) {
        dialogFeedback(t('upload.chooseValidSkillDir'));
        return;
    }
    dialogBusy(true, t('upload.uploading'));
    const selection = upload;
    const uploadCurrent = currentView();
    try {
        const s = await awaitCurrent(adapter.uploadSkill(selection, uploadTarget, (sent, total) => {
            if (!uploadCurrent())
                return;
            const el = scope.querySelector("#upload-stage");
            if (el)
                el.innerHTML =
                    sent === total
                        ? UploadProgress(t('upload.validating'), 0, 0)
                        : UploadProgress(t('upload.uploading'), sent, total);
        }));
        dialogBusy(false);
        closeDialog(true);
        upload = null;
        dialogDirty = false;
        dirty = false;
        const confirmed = t('upload.skillConfirmed', { name: s.name });
        confirmedMutation(confirmed);
        setSettingsRoute('/skills/' + encodeURIComponent(s.name));
        renderPage();
        void refreshConfirmed(confirmed, async () => {
            skills = await awaitCurrent(adapter.skills());
            defaults = await awaitCurrent(adapter.defaults());
            if (path === "/skills/" + encodeURIComponent(s.name)) {
                skillEditor.reset();
                libraryFiles = null;
                libraryError = "";
                openFolders.clear();
                await loadPage(true);
            }
        }, path, () => t('upload.skillConfirmed', { name: s.name }));
    }
    catch (e) {
        if (e instanceof ConsoleViewChanged)
            return;
        dialogBusy(false);
        if (isSessionError(e))
            return;
        const unknown = e instanceof ConsoleError &&
            ["RESULT_UNKNOWN", "UPLOAD_INTERRUPTED"].includes(e.code);
        dialogFeedback(err(e), unknown ? "warning" : "error", unknown
            ? Button(t('upload.readSkill'), "check-skill", "secondary", `data-name="${esc(selection.name)}"`)
            : "", e);
        const submit = scope.querySelector("#dialog-submit");
        if (submit)
            submit.textContent = t('upload.uploadSkill');
        if (unknown && dialogRecord)
            dialogRecord.recover = undefined;
        if (unknown)
            scope.querySelector("#dialog-submit").disabled =
                true;
    }
}
async function submitPackage(form) {
    if (!intentLocked) {
        const local = uploadKind === "Local directory" || uploadKind === "ZIP";
        if (local && !upload) {
            dialogFeedback(uploadKind === "ZIP"
                ? t('upload.chooseValidPackageZip')
                : t('upload.chooseValidPackageDir'));
            return;
        }
        const source = local
            ? upload.summary
            : String(form.get("package-source") || packageSourceDraft).trim();
        if (!source) {
            setFieldError("package-source", t('upload.enterSource'));
            return;
        }
        if (/(?:https?:\/\/)[^\s/]+:[^\s/]+@/.test(source)) {
            setFieldError("package-source", t('upload.noCredentials'));
            return;
        }
        const inferred = uploadKind === "npm"
            ? source.replace(/@[^@/]+$/, "")
            : uploadKind === "Git"
                ? source
                    .split("/")
                    .pop()
                    ?.replace(/\.git(?:#.*)?$/, "")
                    .replace(/#.*$/, "") || "package-from-git"
                : upload?.name || "Package pending Core identity";
        packageIntent = {
            key: randomUUID(),
            kind: uploadKind,
            source,
            name: uploadTarget || inferred,
            addDefault: uploadTarget
                ? false
                : !!scope.querySelector("#add-default")?.checked,
            target: uploadTarget,
        };
        packageSourceDraft = source;
        intentLocked = true;
    }
    dialogBusy(true, t('upload.submitting'));
    const uploadCurrent = currentView();
    dialog
        ?.querySelectorAll("input")
        .forEach((i) => (i.disabled = true));
    try {
        const op = await awaitCurrent(adapter.submitPackage(packageIntent, (sent, total) => {
            if (!uploadCurrent())
                return;
            const el = scope.querySelector("#upload-stage");
            if (el)
                el.innerHTML =
                    sent === total
                        ? UploadProgress(t('upload.verifying'), 0, 0)
                        : UploadProgress(t('upload.uploading'), sent, total);
        }, upload?.bytes || 0, upload ?? undefined));
        dialogBusy(false);
        closeDialog(true);
        upload = null;
        packageIntent = null;
        intentLocked = false;
        dirty = false;
        dialogDirty = false;
        interruptedOperation = null;
        setSettingsRoute('/operations/' + encodeURIComponent(op.id));
        operation = op;
        rememberedOperation = structuredClone(op);
        feedback = localizedFeedback(() => resultFeedback(t('upload.submissionAccepted'), "success"));
        renderPage();
        scheduleOperation();
    }
    catch (e) {
        if (e instanceof ConsoleViewChanged)
            return;
        dialogBusy(false);
        if (isSessionError(e))
            return;
        const ambiguous = !!adapter.unconfirmedPackageSubmission(uploadTarget) ||
            e instanceof ConsoleError && e.code === 'UPLOAD_INTERRUPTED';
        if (ambiguous && dialogRecord)
            dialogRecord.recover = undefined;
        dialogFeedback(err(e), ambiguous ? "warning" : "error", ambiguous
            ? ""
            : Button(t('upload.editNewIntent'), "new-package-intent", "secondary"), e);
        const submit = scope.querySelector("#dialog-submit");
        if (submit) {
            submit.textContent = t('package.resumeSubmission');
            submit.dataset.resumeSubmission = "true";
            submit.disabled = !ambiguous;
        }
        dialog
            ?.querySelectorAll('[data-action="package-source"]')
            .forEach((b) => (b.disabled = true));
        dialog
            ?.querySelectorAll("input")
            .forEach((i) => (i.disabled = true));
    }
}
async function readPreparation() {
    // Reuse the authenticated, read-only snapshot already consumed by Quick setup.
    return readWithDeadline(async (signal) => {
        const response = await fetch('/_web/api/onboarding', { credentials: 'same-origin', signal });
        if (response.status === 401)
            throw new ConsoleError('SESSION_EXPIRED', t('prepare.sessionExpired'));
        if (!response.ok)
            throw new Error(t('prepare.readFailed'));
        const snapshot = await response.json();
        if (!snapshot || typeof snapshot.status?.ready !== 'boolean')
            throw new Error(t('prepare.incomplete'));
        return snapshot.preparation || {};
    });
}
async function refreshHealth(showNotice = true) {
    if (pageRead?.path === path && pageRead.view === loadId && pageRead.identity === adapter.identityEpoch)
        return pageRead.promise;
    if (healthRead?.path === path && healthRead.view === loadId && healthRead.identity === adapter.identityEpoch) {
        await healthRead.promise;
        if (showNotice && statusError)
            throw new Error(statusError);
        return;
    }
    const valid = currentView(false), origin = path, identity = adapter.identityEpoch;
    const task = { path, view: loadId, identity: adapter.identityEpoch, promise: Promise.resolve() };
    healthRead = task;
    task.promise = (async () => {
        try {
            const fresh = await adapter.health();
            const prepared = hosted && origin === '/' ? await readPreparation() : preparation;
            if (!valid())
                return;
            health = fresh;
            preparation = prepared;
            statusError = '';
            notices.resolve({ identity: String(identity), object: origin, task: 'read', generation: task.view });
            if (showNotice)
                feedback = localizedFeedback(() => resultFeedback(t('status.refreshed'), 'success'));
            if (path === '/' || path === '/runtime')
                renderPage();
        }
        catch (e) {
            if (isCurrentSessionError(e, identity) || !valid())
                return;
            const sharesConnection = reportReadFailure(e, identity, origin, task.view, () => void refreshHealth(false));
            statusError = localizedStatusError(e, sharesConnection);
            if (path === '/' || path === '/runtime')
                renderPage();
            if (showNotice && !sharesConnection)
                throw e;
        }
        finally {
            if (healthRead === task)
                healthRead = null;
        }
    })();
    return task.promise;
}
function scheduleOperation() {
    clearTimeout(pollTimer);
    if (operation?.state !== "running" || !path.startsWith("/operations/"))
        return;
    pollTimer = setTimeout(() => {
        if (document.visibilityState === "visible")
            void refreshOperation();
        else
            scheduleOperation();
    }, 2000);
}
async function refreshOperation(manual = false) {
    if (pageRead?.path === path && pageRead.view === loadId && pageRead.identity === adapter.identityEpoch)
        return pageRead.promise;
    if (operationRead?.path === path && operationRead.view === loadId && operationRead.identity === adapter.identityEpoch) {
        await operationRead.promise;
        if (manual && interruptedOperation === routeId())
            throw new Error(t('operation.observationNotConfirmed'));
        return;
    }
    const id = routeId(), valid = currentView(false), identity = adapter.identityEpoch;
    const task = { path, view: loadId, identity: adapter.identityEpoch, promise: Promise.resolve() };
    operationRead = task;
    task.promise = (async () => {
        try {
            const op = await adapter.operation(id);
            if (!valid())
                return;
            operation = op;
            rememberedOperation = structuredClone(op);
            interruptedOperation = null;
            feedback = '';
            renderPage();
            if (op.state === 'running')
                scheduleOperation();
        }
        catch (e) {
            if (isCurrentSessionError(e, identity) || !valid())
                return;
            clearTimeout(pollTimer);
            interruptedOperation = id;
            feedback = localizedFeedback(() => resultFeedback(t('operation.interruptedWith', { error: err(e) }), 'warning', Button(t('operation.resumeObservation'), 'resume-observation', 'secondary')));
            renderPage();
            if (manual)
                throw e;
        }
        finally {
            if (operationRead === task)
                operationRead = null;
        }
    })();
    return task.promise;
}
function changedDefaults() {
    return defaultChangedFields().length > 0;
}
function updateDirty() {
    dirty = path === '/default-work' ? changedDefaults() : true;
    if (path === '/runtime') {
        const submit = scope.querySelector('#runtime-form button[type="submit"]');
        if (submit)
            submit.disabled = runtimeSubmitDisabled();
    }
    if (path !== '/default-work')
        return;
    const save = scope.querySelector('[data-action="save-defaults"]');
    if (save)
        save.disabled = saving || !dirty || readbackRequired || defaultConflicts.length > 0;
    const discard = scope.querySelector('[data-action="discard-defaults"]');
    if (discard)
        discard.disabled = saving || !dirty || readbackRequired;
    const label = scope.querySelector('#dirty-label');
    if (label)
        label.textContent = saving ? t('common.saving') : dirty ? defaultChangeSummary() : t('defaults.savedOutcome');
    const agents = scope.querySelector('[data-default-summary="agentsMd"]');
    if (agents)
        agents.textContent = defaultDraft?.agentsMd.trim().split('\n').find(line => line.trim()) || t('defaults.noInstructions');
    scope.querySelector('.draft-commit')?.classList.toggle('has-changes', dirty);
}
function retireConfigurationWrite(key) {
    const record = actions.records.get(key);
    if (!record?.blocked)
        return;
    actions.records.delete(key);
    notices.resolve({ identity: String(adapter.identityEpoch), object: record.view ?? path, task: key, generation: record.token });
}
function showConfigurationReadback(label) {
    feedback = localizedFeedback(() => OwnedFeedback(t('read.note'), 'unknown', Button(t(label), 'readback')));
}
async function readback() {
    if (path === "/runtime") {
        const draft = { ...runtimeDraft };
        try {
            runtime = await awaitCurrent(adapter.runtime());
            retireConfigurationWrite('save-runtime');
            readbackRequired = false;
            const matches = runtime?.modelRef === draft.modelRef && runtime?.agentImage === draft.agentImage;
            try {
                defaults = await awaitCurrent(adapter.defaults());
                defaultModelReadFailed = false;
            }
            catch (error) {
                if (error instanceof ConsoleViewChanged || isSessionError(error))
                    throw error;
                defaultModelReadFailed = true;
                defaultModelReadSharesConnection = false;
            }
            feedback = localizedFeedback(() => resultFeedback(matches
                ? t('runtime.readbackMatches')
                : t('runtime.readbackDiffers'), matches ? "success" : "warning"));
            renderPage();
        }
        catch (e) {
            if (e instanceof ConsoleViewChanged)
                return;
            showError(e);
        }
    }
    else if (path === "/default-work") {
        const baseline = defaults;
        try {
            const confirmed = await awaitCurrent(adapter.defaults());
            if (!confirmed)
                throw new ConsoleError('INVALID_RESPONSE', t('defaults.notAvailable'));
            if (baseline && defaultDraft) {
                for (const field of defaultFields) {
                    if (JSON.stringify(defaultDraft[field]) === JSON.stringify(baseline[field])) {
                        Object.assign(defaultDraft, { [field]: structuredClone(confirmed[field]) });
                    }
                }
            }
            defaults = confirmed;
            resetDefaultAutosave(true);
            retireConfigurationWrite('save-defaults');
            readbackRequired = false;
            dirty = changedDefaults();
            const hasUnsaved = dirty;
            feedback = localizedFeedback(() => resultFeedback(hasUnsaved
                ? t('defaults.readbackUnsaved')
                : t('defaults.readbackMatch'), hasUnsaved ? "warning" : "success"));
            renderPage();
        }
        catch (e) {
            if (e instanceof ConsoleViewChanged)
                return;
            showError(e);
        }
    }
    else {
        dirty = false;
        await loadPage();
    }
}
async function readDefaultModelBack() {
    const record = actions.records.get('change-default-model');
    const snapshot = await awaitCurrent(adapter.defaults());
    const ref = confirmedDefaultModel(snapshot);
    if (record?.blocked && !ref)
        throw new ConsoleError('INVALID_RESPONSE', t('coreSettings.defaultModelReadFailed'));
    defaults = snapshot;
    defaultModelReadFailed = false;
    if (record?.blocked && actions.current(record)) {
        retireConfigurationWrite(record.key);
        const matches = ref === record.resource;
        feedback = localizedFeedback(() => resultFeedback(t(matches
            ? 'coreSettings.defaultModelSaved' : 'coreSettings.defaultModelDifferent'), matches ? 'success' : 'warning'));
        if (matches && path === '/runtime' && runtimeEditing === 'default' && runtimeDraft.modelRef === ref) {
            dirty = false;
            runtimeEditing = null;
        }
    }
    renderPage();
    if (path === '/runtime') {
        runtime = await awaitCurrent(adapter.runtime());
        if (record?.blocked) {
            health = null;
            statusError = '';
        }
        renderPage();
        if (record?.blocked)
            await refreshHealth(false);
    }
}
async function saveDefaultModel(modelRef) {
    const record = actions.records.get('change-default-model');
    if (!record?.pending || !modelRef || modelRef === confirmedDefaultModel() ||
        saving || runtimeWriteUnconfirmed() || defaultModelReadFailed)
        return;
    if (!modelManagement.models.some(model => model.modelRef === modelRef && model.enabled && model.credentialAvailable)) {
        throw new ConsoleError('INVALID_REQUEST', t('runtime.selectModel'));
    }
    const valid = currentView();
    saving = true;
    renderPage();
    try {
        const value = await awaitCurrent(modelPort.chooseForFutureWork(modelRef));
        if (confirmedDefaultModel(value) !== modelRef)
            throw new ConsoleError('RESULT_UNKNOWN', t('coreSettings.defaultModelUnknown'));
        defaults = value;
        if (runtimeEditing === 'default' && path === '/runtime') {
            dirty = runtimeDraft.modelRef !== modelRef;
            if (!dirty)
                runtimeEditing = null;
        }
        const result = () => t('coreSettings.defaultModelSaved');
        record.resultText = result;
        actions.confirm(record, result());
        feedback = localizedFeedback(() => resultFeedback(result(), 'success'));
        if (path === '/runtime') {
            health = null;
            statusError = '';
            renderPage();
            await actions.refresh(record, async () => {
                runtime = await awaitCurrent(adapter.runtime());
                await refreshHealth(false);
            });
        }
    }
    catch (error) {
        if (error instanceof ConsoleViewChanged || isSessionError(error))
            return;
        actions.fail(record, error);
        if (!record.blocked)
            feedback = localizedFeedback(() => OwnedFeedback(err(error), 'error'));
    }
    finally {
        if (valid()) {
            saving = false;
            renderPage();
        }
    }
}
async function saveRuntime(form) {
    if (runtimeWriteUnconfirmed() || actions.records.get('change-default-model')?.blocked)
        return;
    const agentImage = releaseAgentImage, modelRef = String(form.get('modelRef') || '');
    if (!agentImage) {
        feedback = localizedFeedback(() => resultFeedback(t('runtime.releaseUnavailable'), 'warning'));
        renderPage();
        return;
    }
    if (!modelRef) {
        setFieldError('modelRef', t('runtime.selectModel'));
        return;
    }
    runtimeDraft = { ...runtimeDraft, agentImage, modelRef };
    const valid = currentView(), submittedVersion = JSON.stringify(runtimeDraft);
    saving = true;
    const button = scope.querySelector('#runtime-form button[type=submit]');
    if (button) {
        button.disabled = true;
        button.textContent = t('common.saving');
    }
    try {
        runtime = await awaitCurrent(adapter.saveRuntimeSelection(modelRef));
        if (!runtime || runtime.modelRef !== modelRef)
            throw new ConsoleError('RESULT_UNKNOWN', t('runtime.readBeforeSave'));
        dirty = JSON.stringify(runtimeDraft) !== submittedVersion;
        runtimeEditing = dirty ? 'full' : null;
        readbackRequired = false;
        if (!dirty)
            runtimeDraft = { agentImage: runtime.agentImage, provider: runtime.provider, modelId: runtime.modelId, baseUrl: runtime.baseUrl, modelRef: runtime.modelRef || '' };
        confirmedMutation(t('runtime.savedLabel'));
        health = null;
        statusError = '';
        feedback = localizedFeedback(() => resultFeedback(t('runtime.savedVerifying'), 'success'));
        renderPage();
        try {
            defaults = await awaitCurrent(adapter.defaults());
            defaultModelReadFailed = false;
        }
        catch (error) {
            if (error instanceof ConsoleViewChanged || isSessionError(error))
                return;
            defaultModelReadFailed = true;
            defaultModelReadSharesConnection = false;
        }
        try {
            health = await awaitCurrent(adapter.health());
            statusError = '';
        }
        catch (error) {
            if (error instanceof ConsoleViewChanged || isSessionError(error))
                return;
            statusError = localizedStatusError(error);
        }
    }
    catch (error) {
        if (error instanceof ConsoleViewChanged || isSessionError(error))
            return;
        const record = actions.records.get('save-runtime');
        if (record?.pending)
            actions.fail(record, error);
        readbackRequired = runtimeWriteUnconfirmed();
        feedback = readbackRequired ? '' : localizedFeedback(() => OwnedFeedback(err(error), 'error'));
    }
    finally {
        if (valid()) {
            saving = false;
            renderPage();
        }
    }
}
async function saveDefaults(fields) {
    if (saving ||
        !defaults ||
        !defaultDraft ||
        !dirty ||
        readbackRequired ||
        defaultConflicts.length > 0)
        return;
    defaultAutoFailed = false;
    const submitted = structuredClone(defaultDraft), valid = currentView();
    const changed = defaultChangedFields().filter(field => !fields || fields.includes(field));
    if (!changed.length)
        return;
    if (changed.includes('agentsMd') && new TextEncoder().encode(submitted.agentsMd).length > 262144) {
        defaultEditSection = "agentsMd";
        renderPage();
        setFieldError("agentsMd", t('defaults.agentsTooLarge'));
        return;
    }
    const patch = Object.fromEntries(changed.map(field => [field, submitted[field]]));
    saving = true;
    if (fields)
        updateDirty();
    else
        renderPage();
    try {
        const confirmed = await awaitCurrent(adapter.saveDefaults(patch));
        if (!confirmed || !defaultDraft || changed.some(field => JSON.stringify(confirmed[field]) !== JSON.stringify(submitted[field]))) {
            throw new ConsoleError('RESULT_UNKNOWN', t('read.note'));
        }
        const rebased = structuredClone(confirmed);
        for (const field of defaultFields) {
            if (!changed.includes(field) || JSON.stringify(defaultDraft[field]) !== JSON.stringify(submitted[field])) {
                Object.assign(rebased, { [field]: defaultDraft[field] });
            }
        }
        defaults = confirmed;
        defaultDraft = rebased;
        if (changed.includes('agentsMd') && rebased.agentsMd === confirmed.agentsMd)
            defaultAgentsImported = false;
        confirmedMutation(t('defaults.savedOutcome'));
        dirty = changedDefaults();
        readbackRequired = false;
        feedback = localizedFeedback(() => resultFeedback(t('defaults.savedOutcome'), "success"));
    }
    catch (e) {
        if (e instanceof ConsoleViewChanged || isSessionError(e))
            return;
        defaultAutoFailed = true;
        for (const record of actions.records.values())
            if (record.pending && record.kind === 'configuration' && record.view === path)
                actions.fail(record, e);
        readbackRequired = e instanceof ConsoleError && e.code === "RESULT_UNKNOWN";
        const unknown = readbackRequired;
        feedback = localizedFeedback(() => OwnedFeedback(err(e), unknown ? "unknown" : "error", unknown ? Button(t('recovery.readDefaults'), "readback") : ""));
    }
    finally {
        if (valid())
            saving = false;
    }
    if (valid()) {
        if (fields && !defaultAutoFailed)
            updateDirty();
        else
            renderPage();
    }
}
function resetDefaultAutosave(keepDraft = false) {
    clearTimeout(defaultAutoTimer);
    defaultAutoTimer = undefined;
    defaultAutoFields.clear();
    defaultComposing = false;
    defaultAutoIdentity = adapter.identityEpoch;
    defaultAutoFailed = false;
    if (!keepDraft)
        defaultAgentsImported = false;
}
function armDefaultSave() {
    clearTimeout(defaultAutoTimer);
    if (!defaultAutoFields.size || defaultComposing || defaultAutoFailed || readbackRequired)
        return;
    defaultAutoTimer = setTimeout(() => void flushDefaultSave(), 500);
}
function scheduleDefaultSave(field) {
    if (defaultAutoIdentity !== adapter.identityEpoch)
        resetDefaultAutosave();
    if (field === 'agentsMd' && defaultAgentsImported)
        return;
    defaultAutoFields.add(field);
    armDefaultSave();
}
async function flushDefaultSave() {
    if (!activeSettings() || path !== '/default-work' || defaultAutoIdentity !== adapter.identityEpoch) {
        resetDefaultAutosave();
        return;
    }
    if (saving || readbackRequired || defaultConflicts.length || defaultComposing || defaultAutoFailed || !defaultAutoFields.size)
        return;
    const intent = { key: 'save-defaults', kind: 'configuration', resource: 'defaults', label: t('intent.savingDefaults'), target: t('term.defaultWork'), anchor: '[data-action="save-defaults"]', view: path };
    if (actions.conflict(intent))
        return;
    const fields = [...defaultAutoFields];
    defaultAutoFields.clear();
    const valid = currentView(false);
    await tracked(intent, async () => {
        await guardIdentity();
        if (valid())
            await saveDefaults(fields);
    });
    if (valid() && !defaultConflicts.length)
        armDefaultSave();
}
async function importAgents(file, stillCurrent = () => true) {
    if (!defaultDraft)
        return;
    if (file.size > 262144) {
        feedback = localizedFeedback(() => resultFeedback(t('defaults.importTooLarge'), "error"));
        renderPage();
        return;
    }
    let text;
    try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
    }
    catch {
        if (!stillCurrent())
            return;
        feedback = localizedFeedback(() => resultFeedback(t('defaults.importNotUtf8'), "error"));
        renderPage();
        return;
    }
    if (!stillCurrent())
        return;
    const apply = () => {
        if (!stillCurrent() || !defaultDraft || settingsWritePending() || readbackRequired)
            return;
        defaultAutoFields.delete('agentsMd');
        defaultAgentsImported = true;
        defaultDraft.agentsMd = text;
        const field = scope.querySelector('#agentsMd');
        if (field)
            field.value = text;
        dirty = changedDefaults();
        feedback = localizedFeedback(() => resultFeedback(t('defaults.imported'), 'success'));
        renderPage();
    };
    if (defaultDraft.agentsMd !== defaults?.agentsMd) {
        openDialog(t('defaults.replaceDraftTitle'), t('defaults.replaceDraftDetail'), `<p class="muted">${t('defaults.replaceDraftNote')}</p>`, t('defaults.replaceDraft'), () => {
            closeDialog(true);
            apply();
        }, "danger");
    }
    else
        apply();
}
scope.addEventListener("input", (event) => {
    const el = event.target;
    if (el.id === "file-editor") {
        skillEditor.input(el.value);
        updateEditorUI();
        return;
    }
    if (el.id === "catalog-search") {
        libraryQuery = el.value;
        renderPage();
        return;
    }
    if (dialog?.contains(el)) {
        dialogDirty = true;
        if (el.id === "package-source")
            packageSourceDraft = el.value;
        return;
    }
    if (path === "/runtime" &&
        el.id === "modelRef") {
        Object.assign(runtimeDraft, { [el.id]: el.value });
        updateDirty();
    }
    if (path === "/runtime" && el.id === "apiKey")
        updateDirty();
    if (path === "/default-work" && defaultDraft) {
        if (el.id === "agentsMd") {
            defaultDraft.agentsMd = el.value;
            updateDirty();
            scheduleDefaultSave('agentsMd');
            const size = new TextEncoder().encode(el.value).length;
            const count = scope.querySelector("#agents-count");
            if (count) {
                count.textContent = t('defaults.agentsBytes', { count: formatNumber(size) });
                count.classList.toggle("text-danger", size > 262144);
            }
        }
    }
});
scope.addEventListener('compositionstart', event => {
    if (event.target?.id === 'agentsMd') {
        defaultComposing = true;
        clearTimeout(defaultAutoTimer);
    }
});
scope.addEventListener('compositionend', event => {
    if (event.target?.id === 'agentsMd') {
        defaultComposing = false;
        if (defaultAgentsImported)
            armDefaultSave();
        else
            scheduleDefaultSave('agentsMd');
    }
});
scope.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s" && (path === "/skills" || path.startsWith("/skills/") || path === "/packages" || path.startsWith("/packages/")) && !dialog && !transitionDialog) {
        if (skillEditor.status === "ready" && skillEditor.dirty) {
            event.preventDefault();
            void saveCurrentFile();
        }
    }
});
scope.addEventListener("scroll", (event) => {
    const target = event.target;
    if (target?.id === "file-editor") {
        const numbers = scope.querySelector("#line-numbers");
        if (numbers)
            numbers.scrollTop = target.scrollTop;
    }
}, true);
scope.addEventListener("keyup", (event) => {
    if (event.target?.id === "file-editor")
        updateEditorUI();
});
scope.addEventListener("change", async (event) => {
    const el = event.target;
    if (el.id === "add-default")
        addDefaultDraft = el.checked;
    if (el.dataset.defaultSkill && defaultDraft) {
        const name = el.dataset.defaultSkill;
        defaultDraft.skills = el.checked
            ? Array.from(new Set([...defaultDraft.skills, name]))
            : defaultDraft.skills.filter((s) => s !== name);
        dirty = changedDefaults();
        renderPage();
        scheduleDefaultSave('skills');
    }
    if (el.dataset.defaultPackage && defaultDraft) {
        const name = el.dataset.defaultPackage;
        if (el.checked && defaultDraft.packages.length >= 64) {
            el.checked = false;
            showToast(() => t('defaults.packageLimit'));
            return;
        }
        defaultDraft.packages = el.checked
            ? [...defaultDraft.packages, name]
            : defaultDraft.packages.filter((x) => x !== name);
        dirty = changedDefaults();
        renderPage();
        scheduleDefaultSave('packages');
    }
    if ((el.id === 'agents-file' || el.id === 'upload-files') && el.files?.length) {
        const version = ++selectionVersion, previous = upload, previousDialog = dialog, previousPath = path;
        const type = uploadType, kind = uploadKind, target = uploadTarget, files = [...el.files];
        preflightPending = true;
        const submit = scope.querySelector('#dialog-submit');
        if (submit)
            submit.disabled = true;
        const record = actions.begin({ key: `preflight:${version}`, kind: 'read', label: t('intent.checkingFiles'), target: files[0].name,
            anchor: el.id === 'upload-files' ? '#dialog-feedback' : '#default-editor-agentsMd', view: path });
        try {
            if (el.id === 'agents-file') {
                const owner = currentView(false);
                await importAgents(files[0], () => owner() && version === selectionVersion);
            }
            else {
                const selection = type === 'skill' ? await inspectSkillFiles(files, target) : await inspectPackageFiles(files, kind);
                if (version !== selectionVersion || previousDialog !== dialog || previousPath !== path)
                    return;
                if (target && type === 'package' && (kind === 'Local directory' || kind === 'ZIP') && selection.name !== target)
                    throw new ConsoleError('NAME_MISMATCH', t('upload.nameMismatch', { name: target }));
                upload = selection;
                uploadChooser(type, target, true);
                dialogDirty = true;
            }
            actions.finish(record);
        }
        catch (error) {
            if (version !== selectionVersion || previousPath !== path || previousDialog !== dialog)
                return;
            upload = previous;
            actions.fail(record, error);
            dialogFeedback(err(error));
        }
        finally {
            if (version === selectionVersion) {
                preflightPending = false;
                if (submit?.isConnected)
                    submit.disabled = false;
            }
            actions.records.delete(record.key);
            renderConsoleActions();
        }
    }
});
scope.addEventListener("submit", async (event) => {
    const form = event.target;
    event.preventDefault();
    if (form.id === "dialog-form") {
        const submitButton = form.querySelector('button[type="submit"]');
        if (!submissionPending && !preflightPending && !submitButton?.disabled) {
            const submit = dialogAction, data = new FormData(form);
            const registerRecovery = registerDialogRecovery;
            const titleText = currentModalTitleText;
            const packageSource = form.querySelector('#package-source') ? safePackageRecoverySource(uploadKind, String(data.get('package-source') || '')) || t('upload.sourceSpec') : '';
            const target = routeId() || String(upload?.name || packageSource || '');
            const targetText = () => `${titleText()} · ${target || t('term.core')}`;
            await tracked({ key: `dialog:${path}:${currentModalTitle}`, kind: 'configuration', resource: currentModalTitle, label: t('intent.submitting'), target: targetText(), targetText, anchor: '#dialog-submit', view: path }, async (record) => {
                dialogRecord = record;
                registerRecovery?.(record);
                await submit?.(data);
            });
        }
        return;
    }
    if (form.id === 'runtime-form' && !form.querySelector('button[type=submit]')?.disabled) {
        const data = new FormData(form);
        if (runtimeEditing === 'default') {
            const ref = String(data.get('modelRef') || '');
            await tracked(defaultModelIntent(ref, '#runtime-form'), () => saveDefaultModel(ref));
        }
        else {
            await tracked({ key: 'save-runtime', kind: 'configuration', resource: 'runtime', label: t('intent.saving'),
                target: t('term.runtime'), anchor: '#runtime-form', view: path }, () => saveRuntime(data));
        }
    }
});
scope.addEventListener("click", async (event) => {
    const element = event.target;
    const plain = event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
    if (element.id === "file-editor")
        updateEditorUI();
    if (element.closest('[data-library-menu], [data-menu-scope="library"]'))
        return;
    if (element.closest('#account-trigger')) {
        const menu = scope.querySelector('#account-dropdown');
        if (menu?.hidden)
            openAccountMenu();
        else
            closeAccountMenu();
        return;
    }
    const workbench = element.closest('a[data-workbench]');
    if (workbench) {
        if (plain) {
            event.preventDefault();
            closeAccountMenu();
            leaveForWorkbench(workbench.href);
        }
        return;
    }
    const link = element.closest("a[data-nav]");
    if (link && !plain)
        return;
    if (link) {
        event.preventDefault();
        const target = link.getAttribute("href");
        const destination = settingsLocation(new URL(target, location.origin))?.pathname ?? target;
        if (path === "/default-work" &&
            link.closest(".context-tabs") &&
            (destination === "/skills" || destination === "/packages")) {
            openCapabilityLibrary(destination.slice(1));
            return;
        }
        interruptedOperation = null;
        navigate(target);
        return;
    }
    const button = element.closest("[data-action]");
    if (!button || button.disabled)
        return;
    const intent = consoleIntent(button);
    if (intent)
        await tracked(intent, async () => { await handleConsoleAction(button); });
    else
        await handleConsoleAction(button);
});
async function handleConsoleAction(button) {
    const action = button.dataset.action;
    const name = button.dataset.name || "";
    const kind = button.dataset.kind;
    if (action === "library-kind" && kind) {
        if (kind !== libraryKind)
            requestSkillLeave(() => navigate("/" + kind));
    }
    else if (action === "library-select" && kind) {
        if (kind === libraryKind && name === librarySelectedName(kind)) {
            if (kind === "skills") {
                mobileDetail = false;
                renderPage();
            }
        }
        else
            requestSkillLeave(() => navigate(`/${kind}/${encodeURIComponent(name)}`));
    }
    else if (action === "library-folder") {
        const filePath = button.dataset.path || "";
        if (openFolders.has(filePath))
            openFolders.delete(filePath);
        else
            openFolders.add(filePath);
        renderPage();
        scope.querySelector(`[data-action="library-folder"][data-path="${CSS.escape(filePath)}"]`)?.focus();
    }
    else if (action === "library-open-file") {
        const filePath = button.dataset.path || "";
        if (filePath === skillEditor.path) {
            mobileDetail = true;
            renderPage();
        }
        else
            requestSkillLeave(() => void openSkillFile(filePath));
    }
    else if (action === "save-file") {
        await saveCurrentFile();
    }
    else if (action === "reload-skill-file") {
        confirmReloadFile();
    }
    else if (action === "verify-skill-file") {
        await verifyCurrentFile();
    }
    else if (action === "library-retry-file") {
        await reloadCurrentFile();
    }
    else if (action === "back-to-list") {
        mobileDetail = false;
        renderPage();
    }
    else if (action === "library-info" && kind) {
        libraryInfoDialog(kind, name);
    }
    else if (action === "library-update" && kind) {
        const update = () => uploadChooser(kind === "skills" ? "skill" : "package", name);
        if (kind === "skills" && name === skillEditor.skill)
            requestSkillLeave(update);
        else
            update();
    }
    else if (action === "library-toggle" && kind) {
        const item = libraryItems(kind).find(entry => entry.name === name);
        if (item)
            catalogActionDialog(kind, name, item.enabled ? "disable" : "enable");
    }
    else if (action === "library-remove" && kind) {
        const remove = () => catalogActionDialog(kind, name, "remove");
        if (kind === "skills" && name === skillEditor.skill)
            requestSkillLeave(remove);
        else
            remove();
    }
    else if (action === "library-clear-search") {
        libraryQuery = "";
        renderPage();
        scope.querySelector("#catalog-search")?.focus();
    }
    else if (action === "cancel-transition") {
        cancelTransition();
    }
    else if (action === "discard-transition") {
        void finishTransition(false);
    }
    else if (action === "save-transition") {
        void finishTransition(true);
    }
    else if (action === "verify-transition") {
        void verifyTransition();
    }
    else if (action === "review-default-conflicts") {
        reviewDefaultConflicts();
    }
    else if (action === "resolve-default-conflicts-core") {
        if (defaults && defaultDraft)
            for (const key of defaultConflicts)
                Object.assign(defaultDraft, { [key]: structuredClone(defaults[key]) });
        defaultConflicts = [];
        if (defaultDraft?.agentsMd === defaults?.agentsMd)
            defaultAgentsImported = false;
        dirty = changedDefaults();
        closeDialog(true);
        feedback = localizedFeedback(() => resultFeedback(t('defaults.conflictsKept'), "info"));
        renderPage();
    }
    else if (action === "resolve-default-reference") {
        dialogDirty = false;
        closeDialog(true);
        navigate("/default-work", true);
    }
    else if (action === "open-capability-library") {
        openCapabilityLibrary(button.dataset.kind);
    }
    else if (action === 'return-to-setup') {
        navigate('/default-work');
    }
    else if (action === 'locate-default-item' && kind && name) {
        navigate('/default-work', false, false, { kind, name });
    }
    else if (action === 'choose-default-model') {
        await saveDefaultModel(button.dataset.modelRef || '');
    }
    else if (action === 'read-default-model') {
        await readDefaultModelBack();
    }
    else if (action === 'edit-runtime' || action === 'edit-default-model') {
        if (!runtimeEditing) {
            runtimeEditing = action === 'edit-runtime' ? 'full' : 'default';
            runtimeDraft.modelRef = confirmedDefaultModel() ?? runtime?.modelRef ?? '';
            renderPage();
            scope.querySelector("#modelRef")?.focus();
        }
    }
    else if (action === "cancel-runtime-edit") {
        const cancel = () => {
            dirty = false;
            runtimeEditing = null;
            runtimeDraft = runtime
                ? {
                    agentImage: releaseAgentImage,
                    provider: runtime.provider,
                    modelId: runtime.modelId,
                    baseUrl: runtime.baseUrl,
                    modelRef: runtime.modelRef || "",
                }
                : { agentImage: "", provider: "", modelId: "", baseUrl: "", modelRef: "" };
            renderPage();
        };
        if (dirty)
            confirmDiscard(cancel);
        else
            cancel();
    }
    else if (action === "verify-runtime") {
        await refreshHealth();
    }
    else if (action === 'edit-defaults') {
        const section = button.dataset.section;
        if (section !== 'skills' && section !== 'packages' && section !== 'agentsMd')
            return;
        defaultTarget = null;
        defaultEditSection = defaultEditSection === section ? null : section;
        renderPage();
        if (defaultEditSection)
            scope.querySelector(`#default-editor-${section} input, #default-editor-${section} textarea`)?.focus();
    }
    else if (action === "save-defaults") {
        clearTimeout(defaultAutoTimer);
        defaultAutoFields.clear();
        const valid = currentView(false);
        await guardIdentity();
        if (valid())
            await saveDefaults();
        if (valid())
            armDefaultSave();
    }
    else if (action === "menu") {
        const nav = scope.querySelector(".nav");
        nav?.classList.toggle("open");
        button.setAttribute("aria-expanded", String(nav?.classList.contains("open")));
    }
    else if (action === "language") {
        const fromAccount = !!button.closest('#account-dropdown');
        languagePicker.open(button, {
            parentMenu: fromAccount ? scope.querySelector('#account-dropdown') || undefined : undefined,
            restoreFocus: () => scope.querySelector(fromAccount ? '[data-language-trigger="account"]' : '[data-language-trigger="login"]'),
        });
    }
    else if (action === "close-dialog")
        closeDialog();
    else if (action === "copy") {
        const valid = currentView();
        try {
            await navigator.clipboard.writeText(button.dataset.value || "");
            if (valid())
                showToast(() => t('common.copied'));
        }
        catch {
            if (!valid())
                return;
            feedback = localizedFeedback(() => resultFeedback(t('common.clipboardUnavailable'), 'error', Button(t('common.retry'), 'copy', 'secondary', `data-value="${esc(button.dataset.value || '')}"`)));
            renderPage();
        }
    }
    else if (action === 'retry-availability') {
        void readAvailability();
    }
    else if (action === "refresh") {
        interruptedOperation = null;
        await loadPage(true);
    }
    else if (action === "refresh-status")
        await refreshHealth();
    else if (action === "refresh-operation" || action === "resume-observation") {
        await refreshOperation(true);
    }
    else if (action === "close-refresh") {
        closeDialog(true);
        interruptedOperation = null;
        void loadPage();
    }
    else if (action === "discard-runtime" || action === "discard-defaults")
        confirmDiscard(() => {
            dirty = false;
            void loadPage();
        });
    else if (action === "readback")
        await readback();
    else if (action === "clear-skills" && defaultDraft) {
        defaultDraft.skills = [];
        dirty = changedDefaults();
        renderPage();
        scheduleDefaultSave('skills');
    }
    else if (action === "clear-packages" && defaultDraft) {
        defaultDraft.packages = [];
        dirty = changedDefaults();
        renderPage();
        scheduleDefaultSave('packages');
    }
    else if (action === "move-skill" && defaultDraft) {
        const i = defaultDraft.skills.indexOf(name), j = i + (button.dataset.direction === "up" ? -1 : 1);
        if (i >= 0 && j >= 0 && j < defaultDraft.skills.length) {
            [defaultDraft.skills[i], defaultDraft.skills[j]] = [
                defaultDraft.skills[j],
                defaultDraft.skills[i],
            ];
            dirty = changedDefaults();
            renderPage();
            scheduleDefaultSave('skills');
            document
                .querySelector(`[data-action="move-skill"][data-name="${CSS.escape(name)}"][data-direction="${button.dataset.direction}"]`)
                ?.focus();
        }
    }
    else if (action === "remove-default-skill" && defaultDraft) {
        defaultDraft.skills = defaultDraft.skills.filter((s) => s !== name);
        dirty = changedDefaults();
        renderPage();
        scheduleDefaultSave('skills');
    }
    else if (action === "move-package" && defaultDraft) {
        const i = defaultDraft.packages.indexOf(name), j = i + (button.dataset.direction === "up" ? -1 : 1);
        if (i >= 0 && j >= 0 && j < defaultDraft.packages.length) {
            [defaultDraft.packages[i], defaultDraft.packages[j]] = [defaultDraft.packages[j], defaultDraft.packages[i]];
            dirty = changedDefaults();
            renderPage();
            scheduleDefaultSave('packages');
            scope.querySelector(`[data-action="move-package"][data-name="${CSS.escape(name)}"][data-direction="${button.dataset.direction}"]`)?.focus();
        }
    }
    else if (action === "remove-default-package" && defaultDraft) {
        defaultDraft.packages = defaultDraft.packages.filter((p) => p !== name);
        dirty = changedDefaults();
        renderPage();
        scheduleDefaultSave('packages');
    }
    else if (action === "add-skill" || action === "add-skill-first")
        uploadChooser("skill");
    else if (action === "update-skill")
        uploadChooser("skill", name);
    else if (action === "install-package" || action === "install-package-first")
        uploadChooser("package");
    else if (action === "update-package")
        uploadChooser("package", name);
    else if (action === "catalog-toggle") {
        const kind = button.dataset.kind;
        const item = (kind === "skills" ? skills : packages).find((s) => s.name === name);
        if (item)
            catalogActionDialog(kind, name, item.enabled ? "disable" : "enable");
    }
    else if (action === "catalog-remove")
        catalogActionDialog(button.dataset.kind, name, "remove");
    else if (action === "package-source") {
        const kind = button.dataset.kind;
        if (kind === uploadKind)
            return;
        if (upload) {
            pendingSource = kind;
            scope.querySelector("#source-confirm").innerHTML = Feedback(t('upload.switchWarning'), "warning", Button(t('upload.keepSource'), "keep-source") +
                Button(t('upload.discardSource'), "discard-source", "danger"));
        }
        else {
            uploadKind = kind;
            packageSourceDraft = "";
            uploadChooser("package", uploadTarget, true);
        }
    }
    else if (action === "keep-source") {
        pendingSource = null;
        scope.querySelector("#source-confirm").innerHTML = "";
    }
    else if (action === "discard-source") {
        upload = null;
        packageSourceDraft = "";
        uploadKind = pendingSource;
        pendingSource = null;
        uploadChooser("package", uploadTarget, true);
    }
    else if (action === "new-package-intent") {
        intentLocked = false;
        packageIntent = null;
        uploadChooser("package", uploadTarget, true);
    }
    else if (action === "check-skill") {
        dialogDirty = false;
        closeDialog(true);
        navigate("/skills/" + encodeURIComponent(name), true);
    }
    else if (action === "retry-operation") {
        const op = adapter.store.operations.find((o) => o.id === button.dataset.id);
        if (op) {
            uploadChooser("package", op.target);
            uploadKind = op.sourceKind;
            packageSourceDraft = op.source;
            uploadChooser("package", op.target, true);
        }
    }
}
if (!surface)
    history.replaceState({ path }, '', publicPath(path + (currentSettings()?.search ?? '')));
pageURL = currentURL();
let startupSequence = 0, availabilitySequence = 0;
let availabilityFailure;
let availabilityConfirmed = false;
let availabilityHasPageRead = false;
function resetAvailability() {
    availabilityFailure = undefined;
    availabilityConfirmed = false;
    availabilityHasPageRead = false;
}
function isConnectionReadFailure(error) {
    return error instanceof ConsoleError && error.code === 'CORE_UNREACHABLE';
}
function connectionOwnsReadFailure() {
    return !availabilityConfirmed && (!availabilityFailure || isConnectionReadFailure(availabilityFailure.cause));
}
// A business GET can see the same transport failure before /availability.
function ownTransportReadFailure(error) {
    if (!isConnectionReadFailure(error) || !connectionOwnsReadFailure())
        return false;
    availabilityHasPageRead = true;
    availabilityFailure ??= { identity: adapter.identityEpoch, cause: error };
    return true;
}
let startupTimer, availabilityTimer;
let settingsStyles;
function loadSettingsStyles() {
    if (!settingsStyles) {
        settingsStyles = readWithDeadline(signal => new Promise((resolve, reject) => {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = '/desktop/core-settings.css';
            link.addEventListener('load', () => resolve(), { once: true });
            link.addEventListener('error', () => {
                link.remove();
                reject(new Error(t('startup.unconfirmed')));
            }, { once: true });
            signal.addEventListener('abort', () => link.remove(), { once: true });
            document.head.append(link);
        })).catch(error => {
            settingsStyles = undefined;
            throw error;
        });
    }
    return settingsStyles;
}
function consoleStartup(error = '') {
    if (surface) {
        return `<main class="main"><p role="status" class="settings-pending">${error ? esc(error) + Button(t('common.retry'), 'startup-retry', 'secondary') : pendingDots() + ' ' + esc(t('startup.opening'))}</p></main>`;
    }
    return startupShell({ logoUrl: '/desktop/piwork-logo.svg', message: t('startup.opening'),
        error, pending: !error, retry: { label: t('common.retry'), action: 'startup-retry' },
        home: { label: t('startup.home'), href: '/#/works' } });
}
function startupStatus(error = '') {
    if (app.querySelector('.startup-screen, .settings-pending'))
        app.innerHTML = consoleStartup(error);
}
function syncAvailability() {
    const slot = app.querySelector('#core-availability-slot');
    if (!slot)
        return;
    const node = slot.firstElementChild;
    if (!availabilityFailure || availabilityFailure.identity !== adapter.identityEpoch) {
        if (node?.contains(document.activeElement)) {
            const selected = navigationHost?.querySelector('a[aria-current]')
                ?? app.querySelector('.nav a[aria-current]');
            const target = selected?.isConnected && !selected.closest('[inert]') && selected.getClientRects().length
                ? selected : slot.closest('main');
            target?.focus({ preventScroll: true });
        }
        node?.remove();
        return;
    }
    const message = err(availabilityFailure.cause), label = t('common.retry');
    if (!node) {
        slot.innerHTML = OwnedFeedback(message, 'warning', Button(label, 'retry-availability'));
        slot.firstElementChild.id = 'console-availability-notice';
        return;
    }
    const text = node.querySelector('span'), retry = node.querySelector('button');
    if (text.textContent !== message)
        text.textContent = message;
    if (retry.textContent !== label)
        retry.textContent = label;
}
async function readAvailability(automatic = false, attempt = 0) {
    if (!automatic) {
        availabilitySequence++;
        clearTimeout(availabilityTimer);
        adapter.cancelReads(['availability']);
    }
    const sequence = availabilitySequence, ownsView = currentView(false);
    const valid = () => sequence === availabilitySequence && ownsView();
    try {
        await adapter.connection();
        if (!valid())
            return;
        availabilityConfirmed = true;
        availabilityFailure = undefined;
        syncAvailability();
        if (availabilityHasPageRead) {
            availabilityHasPageRead = false;
            clearTimeout(pageRetryTimer);
            // Wait for an overlapping observation before asking for a fresh read.
            await pageRead?.promise;
            if (valid() && availabilityConfirmed)
                void loadPage(true, true);
        }
    }
    catch (error) {
        if (!valid())
            return;
        availabilityConfirmed = false;
        const ownerChanged = !!availabilityFailure && isConnectionReadFailure(availabilityFailure.cause) !== isConnectionReadFailure(error);
        if (!availabilityFailure || ownerChanged || !isConnectionReadFailure(error)) {
            availabilityFailure = { identity: adapter.identityEpoch, cause: error };
        }
        if (ownerChanged)
            renderPage();
        else
            syncAvailability();
        if (attempt < 2)
            availabilityTimer = setTimeout(() => { if (valid())
                void readAvailability(true, attempt + 1); }, attempt === 0 ? 1000 : 3000);
    }
}
async function startConsole(automatic = false, attempt = 0) {
    if (!activeSettings())
        return;
    if (!automatic) {
        startupReady = false;
        startupSequence++;
        clearTimeout(startupTimer);
        adapter.cancelReads(['session']);
        startupStatus();
    }
    const sequence = startupSequence, origin = currentURL();
    const valid = () => activeSettings() && sequence === startupSequence && origin === currentURL();
    try {
        await Promise.all([loadSettingsStyles(), adapter.initialize()]);
        if (!valid())
            return;
        startupReady = true;
        await loadPage();
    }
    catch {
        if (!valid())
            return;
        startupStatus(t('startup.unconfirmed'));
        if (attempt < 2)
            startupTimer = setTimeout(() => { if (valid())
                void startConsole(true, attempt + 1); }, attempt === 0 ? 1000 : 3000);
    }
}
app.addEventListener('click', event => {
    if (event.target.closest('[data-action="startup-retry"]'))
        void startConsole();
});
export function isCoreSettingsOpen() {
    return !!surface && mounted;
}
/** Desktop owns the slot and must only mount it after authorization. */
export function mountCoreSettings(host, options) {
    if (!surface || !host.isConnected)
        return;
    const target = currentSettings();
    if (!target || target.pathname === '/setup')
        return;
    returnToDesktop = options.onReturn;
    if (options.locale)
        chooseLocale(options.locale);
    if (mounted) {
        if (surface.parentElement !== host)
            host.append(surface);
        return;
    }
    mounted = true;
    host.append(surface);
    path = target.pathname;
    pageURL = currentURL();
    app.innerHTML = consoleStartup();
    void startConsole();
}
/** Optional external sidebar slot; navigation retains all existing leave guards. */
export function mountCoreSettingsNavigation(host) {
    if (navigationHost === host)
        return;
    if (navigationHost) {
        navigationHost.replaceChildren();
        navigationHost.onclick = null;
    }
    navigationHost = host;
    host.setAttribute('aria-label', t('shell.coreSettings'));
    host.onclick = event => {
        if (event.target.closest('a[data-settings-return]')) {
            event.preventDefault();
            requestCoreSettingsExit();
            return;
        }
        const link = event.target.closest('a[data-nav]');
        if (!link || !host.contains(link) || !activeSettings())
            return;
        event.preventDefault();
        navigate(link.href);
    };
    if (mounted && startupReady)
        renderPage();
}
export function requestCoreSettingsExit(href) {
    if (mounted)
        leaveForWorkbench(href);
}
function endCoreSettings() {
    if (!surface || !mounted)
        return;
    mounted = false;
    startupReady = false;
    startupSequence++;
    availabilitySequence++;
    resetAvailability();
    loadId++;
    selectionVersion++;
    pageRetryCycle++;
    clearTimeout(startupTimer);
    clearTimeout(availabilityTimer);
    clearTimeout(pageRetryTimer);
    adapter.cancelReads();
    clearPolling();
    modelConfirmation?.cancel();
    modelManagement.leave();
    closeLibraryMenu();
    closeAccountMenu();
    closeDiscardDialog();
    cancelTransition();
    closeDialog(true);
    skillEditor.leave();
    resetDefaultAutosave();
    setupJourney = null;
    defaultTarget = null;
    dirty = false;
    saving = false;
    feedback = '';
    statusError = '';
    upload = null;
    packageIntent = null;
    intentLocked = false;
    interruptedOperation = null;
    shellView = '';
    placeBootStyleWarning();
    app.replaceChildren();
    navigationHost?.replaceChildren();
    if (navigationHost)
        navigationHost.onclick = null;
    navigationHost = undefined;
    surface.remove();
    returnToDesktop = undefined;
}
export function revokeCoreSettings() {
    if (!surface || (!mounted && !adapter.session))
        return;
    adapter.forgetSession();
    skillEditor.reset();
    modelManagement.reset();
    actions.clear();
    endCoreSettings();
}
if (!surface) {
    app.innerHTML = consoleStartup();
    document.dispatchEvent(new Event('piwork:boot-ready'));
    void startConsole();
}
window.addEventListener('pagehide', () => {
    startupSequence++;
    availabilitySequence++;
    pageRetryCycle++;
    clearTimeout(startupTimer);
    clearTimeout(availabilityTimer);
    clearTimeout(pageRetryTimer);
    resetDefaultAutosave();
    adapter.cancelReads(['session', 'availability']);
    languagePicker.close();
    modelConfirmation?.cancel();
    modelManagement.leave();
    disposeQuickSetup();
    closeAccountMenu();
    closeLibraryMenu();
    closeDiscardDialog();
    cancelTransition();
    skillEditor.reset();
    actions.clear();
    clearPolling();
    selectionVersion++;
    preflightPending = false;
});
function productInfoPage() {
    const info = productInfo, build = info?.build, notes = info?.releaseNotes;
    const releases = `<a class="btn secondary small" href="https://github.com/pphboy/piwork/releases" target="_blank" rel="noopener noreferrer">${t('about.allReleases')}${icon('external', ICON_SIZE.inline)}</a>`;
    const heading = PageHeader(t('module.about'), t('about.detail'), Button(t('common.refresh'), 'refresh', 'secondary') + releases);
    if (!build)
        return heading + feedback + Section(t('term.core'), '', Empty(t('about.versionUnavailable'), t('about.buildUnavailable')));
    const summary = Section(t('term.core'), '', `<div class="section-body"><dl class="summary-list about-build"><dt>${t('about.coreVersion')}</dt><dd class="about-version">${esc(build.version)}</dd><dt>${t('about.build')}</dt><dd class="row-line"><code>${esc(build.commit)}</code>${build.modified ? StatusLabel(t('about.modified'), 'warning') : ''}</dd><dt>${t('about.platform')}</dt><dd>${esc(build.os)} / ${esc(build.architecture)}</dd></dl></div>`);
    const changes = notes ? `<div class="release-intro"><h3>${esc(notes.title)}</h3>${notes.publishedAt ? `<p class="help">${esc(notes.publishedAt)}</p>` : ''}</div>${notes.sections.map((section) => `<div class="release-note-group"><h4>${esc(section.title)}</h4><ul>${section.items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul></div>`).join('')}` : `<p class="muted">${t('about.noReleaseNotes')}</p>`;
    return heading + feedback + summary + Section(t('about.releaseNotes'), notes ? t('about.version', { version: notes.version }) : '', `<div class="section-body release-notes">${changes}</div>`, '', 'about-release');
}
window.addEventListener('pageshow', event => { if (event.persisted && activeSettings())
    void loadPage(); });
//# sourceMappingURL=app.js.map