import { focusSkillControl, revealSkillPath, skillFiles, skillPath, skillRootLabel, toggleFolder } from './skill-tree.js';
import { editorSaveMode, markdownField } from './markdown-field.js';
import { alertMarkup } from './ui/index.js';
import { checkboxClass, cn, fieldClass, mountAccountMenu, mountCommandMenu, mountCommandPalette, mountStopConfirmation, registerUiTips, repositionUiTip, provideDialogIcons } from './ui/index.js';
import { createRecentWorks, projectWorks } from './works-directory.js';
import { directoryFilters, directoryRow, recentWorkLinks } from './works-directory-view.js';
let stopConfirmationMount;
const fileCommandMounts = new Map();
const workCommandMounts = new Map();
const accountCommandMounts = new Map();
let agentCommandMount;
import { settingsHref, settingsLocation } from './settings-navigation.js';
import { desktopDestination } from './desktop-navigation.js';
import { appShell } from './app-shell.js';
import { resolveServiceViewTarget } from "./service-view-controls.js";
import { sessionLabel } from './session-label.js';
import { thinkingName } from './chat-model-labels.js';
import { ControlFeedback } from './control-feedback.js';
import { createLanguagePicker } from './i18n.js';
import { pendingDots } from './pending.js';
import { startupShell } from './startup-shell.js';
import { composerEditorGeometry, composerMatchesConsumedDraft } from './composer-layout.js';
import { sharedIcon } from './feedback-primitives.js';
provideDialogIcons(sharedIcon);
import { fileReadContextCurrent } from './file-read-feedback.js';
import { SettingsSaveReadback, configurationReadAllowsApply, settingsStatus, settingsApplyFailureResolved } from './settings-read-feedback.js';
import { acceptedChatSubmissionOwns } from './chat-submission-feedback.js';
import { importReadbackRecovered } from './operation-feedback.js';
import { ChatRunFeedback } from './chat-run-feedback.js';
import { menuCommands, workHeaderModel, workHeaderStatusPresentation } from './work-chrome.js';
import { renderChatMarkdown } from './chat-markdown.js';
import { inspectorPanel, workInspector } from './work-inspector.js';
import { requestListInspector, requestDetailInspector } from './request-inspector.js';
import { chatFormMessage, readChatForm, renderChatForm } from './chat-form.js';
import { syncDialogPresentation, overlayRole, anchoredOverlay, overlayAnchorBounds, overlayPlacement, menuDestination, overlayForAction, isTaskInspector } from './overlay-role.js';
import { WorkspacePanelsStore, splitGeometry, keyboardSplit, executionAnchors } from './workspace-layout.js';
import { workCompletionReady, serviceCompletionReady, importCanStart } from './completion-exits.js';
import { restoreSelection, chooseWorkEntry, parentDirectory, missingFileTarget } from './work-navigation.js';
import { renameField, validLocalName, canSubmitName, canDismissLightModal, pointOutsideDialog, canCancelPiRequest } from './control-rules.js';
import { NewWorkDraftRevision, hasUnsentDrafts, createSubmissionBlocked } from './draft-revision.js';
import { transferResultSummary, FileMutationResults, UnknownFileLocks, uploadReview, fileActionResource, confirmedDirectorySelection } from './file-results.js';
import { droppedFiles, sameFileDropTarget } from './file-drop.js';
import { exportWorkConflict } from './export-admission.js';
import { exportPanelModel, renderExportPanel, renderExportRecoveryPanel, renderLogExportPanel } from './export-panel.js';
import { ExportFlows } from './export-flow.js';
import { saveExportFile } from './export-panel-controls.js';
import { operationKind } from './operation-recovery.js';
import { operationCauseStatus } from './operation-diagnostics.js';
import { activityGroups, messageReadingSource, readingFragmentsChanged } from './chat-projection.js';
import { ImageDrafts } from './images.js';
import { buildSettingsPatch, buildSettingsAutoSavePatch, confirmSettingsPatch, editSettingsFile, rebaseSettingsDraft, settingsDraftDirty, settingsFileDirty, settingsPatchEmpty, settingsSkillDirty, settingsPatchMatchesRead, settingsPatchTargetsWithdrawn, settingsListedFiles, settingsLoadedText, } from './settings-draft.js';
import { ActionState, renderActionStates } from './action-state.js';
import { adapter, DesktopError, describeError, fileVersion, logExportDownloadable } from "./adapter.js";
import { filesDeepLink, filesRouteTarget, isFilesRoute } from "./file-reference.js";
import { t, stateText, onLocaleChange, chooseLocale, languageChoices, applyDocumentTitle, LocalizedMessage, formatTime, formatDateTime, formatNumber, formatBytes, formatPercent } from './locale.js';
const root = document.querySelector("#app");
let shellExpanded = true;
function setShellExpanded(expanded) {
    shellExpanded = expanded;
    const shell = root.querySelector('#desktop-shell');
    shell?.classList.toggle('is-expanded', expanded);
    shell?.querySelector('#desktop-sidebar')?.toggleAttribute('inert', !expanded);
    shell?.querySelectorAll('[data-shell-toggle]').forEach(button => button.setAttribute('aria-expanded', String(expanded)));
    shell?.querySelector(expanded ? '.desktop-shell-toggle' : '.desktop-shell-open [data-shell-toggle]')?.focus({ preventScroll: true });
}
root.addEventListener('click', event => {
    if (event.target.closest('[data-shell-toggle]'))
        setShellExpanded(!shellExpanded);
});
// The palette only projects controls already admitted by the current page. Selection
// resolves the control again so stale identity, route, disabled state or write locks
// cannot be bypassed by keeping the dialog open.
let globalPalette;
let globalPaletteHost;
let globalPaletteFocus = null;
let globalPaletteOwner;
const paletteActions = [
    ['new-work', 'global', 'plus'], ['import', 'global', 'upload'],
    ['tab-Services', 'work', 'grid'], ['tab-Files', 'work', 'folder'],
    ['settings', 'work', 'settings'], ['refresh-files', 'work', 'refresh'],
];
function paletteOwner() {
    return { epoch: adapter.identityEpoch, href: location.href, context: viewKey() };
}
function ownsPalette() {
    const owner = globalPaletteOwner, now = paletteOwner();
    return owner?.epoch === now.epoch && owner.href === now.href && owner.context === now.context;
}
function paletteAvailable() {
    return adapter.state.signedIn && !adapter.coreGate.blocked && !!root.querySelector('#desktop-shell') &&
        !view.modal && !document.querySelector('dialog:modal, [role="menu"][data-state="open"]');
}
function paletteControls() {
    if (!paletteAvailable())
        return [];
    const work = current(), area = route()[0];
    const commands = paletteActions.flatMap(([action, scope, glyph]) => {
        const control = [...root.querySelectorAll(`[data-action="${action}"]`)].find(el => !el.closest('[inert], #modal, #core-settings-slot') && el.getClientRects().length > 0 &&
            !el.hasAttribute('disabled') && el.getAttribute('aria-disabled') !== 'true');
        if (!control)
            return [];
        const intent = actionIntent(control);
        if (intent && actions.conflict(intent))
            return [];
        const label = control.getAttribute('aria-label') || control.textContent?.trim();
        return label ? [{ id: action, label, control, scope, context: area === 'work' ? work?.name : undefined, iconMarkup: icon(glyph, ICON.control) }] : [];
    });
    if (canOpenCoreSettings() && (area === 'works' || area === 'work' && work && !work.accessRevoked)) {
        // The account menu is closed here. Use the same scoped navigation action
        // rather than opening a hidden menu or issuing management requests.
        const control = document.createElement('button');
        control.dataset.action = 'open-core-settings';
        commands.push({ id: 'open-core-settings', scope: 'global', label: t('globalCommands.coreSettings'), control, iconMarkup: icon('settings', ICON.control) });
    }
    return commands;
}
function closeGlobalPalette(restore = true) {
    const focus = globalPaletteFocus;
    globalPalette?.dispose();
    globalPalette = undefined;
    globalPaletteHost?.remove();
    globalPaletteHost = undefined;
    globalPaletteOwner = undefined;
    globalPaletteFocus = null;
    if (restore && focus?.isConnected && !focus.closest('[inert]') && focus.getClientRects().length)
        focus.focus({ preventScroll: true });
}
function openGlobalPalette() {
    if (globalPalette || !paletteAvailable())
        return false;
    globalPaletteOwner = paletteOwner();
    globalPaletteFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    globalPaletteHost = document.createElement('div');
    document.body.append(globalPaletteHost);
    globalPalette = mountCommandPalette(globalPaletteHost);
    globalPalette.render({ commands: paletteControls(), title: t('globalCommands.title'), searchLabel: t('globalCommands.search'), emptyLabel: t('globalCommands.empty'),
        groupLabels: { work: t('globalCommands.workGroup', { name: current()?.name ?? '' }), global: t('globalCommands.globalGroup') },
        searchIconMarkup: icon('search', ICON.display), closeLabel: t('common.close'),
        keyHints: { navigate: t('globalCommands.navigate'), run: t('globalCommands.run') },
        onClose: () => closeGlobalPalette(ownsPalette()),
        onSelect: id => {
            const sameOwner = ownsPalette();
            const control = sameOwner ? paletteControls().find(item => item.id === id)?.control : undefined;
            closeGlobalPalette(sameOwner);
            if (control) {
                const epoch = adapter.identityEpoch;
                void dispatchAction(control).catch(error => controlError(control, epoch, error)).finally(render);
            }
        },
    });
    return true;
}
root.addEventListener('click', event => {
    if (event.target.closest('[data-global-commands]'))
        openGlobalPalette();
});
document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && !event.isComposing && event.key.toLowerCase() === 'k' && openGlobalPalette()) {
        event.preventDefault();
    }
});
onLocaleChange(render);
const pendingAges = new Map();
let lastAdmittedHTML = '', lastAdmittedView = '', coreWasBlocked = true, routeDeferredByCore = false;
let pendingNoticeTimer;
let fileDropTarget;
let fileDropInvalidated = false;
const imageDrafts = new ImageDrafts(() => render());
const imageDraftErrors = new Map();
const textDraftRevisions = new Map();
let imageSelection = 0;
const sessionDeletionDrafts = new WeakMap();
let sessionReplacement;
const pendingImageSubmissions = new Map();
const chatDraftSnapshots = new Map();
const imageObserver = new IntersectionObserver(entries => { for (const entry of entries)
    if (entry.isIntersecting) {
        const el = entry.target;
        imageObserver.unobserve(el);
        const w = adapter.getWork(el.dataset.work), session = w?.sessions.find(s => s.id === el.dataset.session), image = session?.messages.find(m => m.runId === el.dataset.run && m.images?.some(i => i.imageIndex === Number(el.dataset.index)))?.images?.find(i => i.imageIndex === Number(el.dataset.index));
        if (w && session && image)
            adapter.loadHistoryImage(w.id, session.id, el.dataset.run, image);
    } });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// HTML consumes the first newline after a textarea start tag. Supply that
// delimiter explicitly so leading newlines in the owned draft remain data.
const textareaContent = (value) => "\n" + esc(value);
// Extracted production renderers run without the module import graph, so the
// three tier values stay beside the helpers; feedback-primitives.test.mjs locks
// them to the shared ICON_SIZE contract.
const ICON = Object.freeze({ inline: 14, control: 16, display: 20 });
// A status badge over the 16px Core glyph cannot take a control size without
// covering the server drawing; 10px is the deliberate overlay exception.
const CORE_STATUS_MARK_SIZE = 10;
const iconPaths = {
    arrow: '<path d="m10 5-7 7 7 7M3 12h18"/>',
    reset: '<path d="M3 10a9 9 0 1 1 2.6 8.4M3 4v6h6"/>',
    'panel-right': '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
    'panel-left': '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
    edit: '<path d="m16 3 5 5M4 20l4-1L21 6l-5-5L3 14l-1 8Z"/>',
    move: '<path d="M3 7V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v3M3 7v12a2 2 0 0 0 2 2h7M14 17h8m-3-3 3 3-3 3"/>',
    chevron: '<path d="m9 5 7 7-7 7"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    server: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 12h18M7 7.5h.01M7 16.5h.01M11 7.5h6m-6 9h3"/>',
    note: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    counter: '<path d="M9 3 7 21M17 3l-2 18M3 9h18M2 15h18"/>',
    spark: '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    folder: '<path d="M3 7V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
    chat: '<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l-2 2V11.5a9.5 9.5 0 0 1 19 0Z"/>',
    settings: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="16" cy="17" r="3"/>',
    external: '<path d="M14 3h7v7M10 14 21 3M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5"/>',
    copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
    link: '<path d="M10 13a4 4 0 0 0 6 .5l4-4a4 4 0 0 0-5.7-5.7l-2.3 2.3m2 5a4 4 0 0 0-6-.5l-4 4a4 4 0 0 0 5.7 5.7l2.3-2.3"/>',
    upload: '<path d="M12 16V3m-5 5 5-5 5 5M3 15v6h18v-6"/>',
    download: '<path d="M12 3v13m-5-5 5 5 5-5M3 17v4h18v-4"/>',
    alert: '<path d="M11 4 2 19a1 1 0 0 0 1 1.5h18A1 1 0 0 0 22 19L13 4a1.2 1.2 0 0 0-2 0ZM12 9v4m0 3.5h.01"/>',
    play: '<path d="m8 4 12 8-12 8Z"/>',
    'send-pending': '<circle cx="12" cy="12" r="8" opacity=".2"/><path d="M12 4a8 8 0 0 1 8 8"/>',
    'send-failed': '<circle cx="12" cy="12" r="8"/><path d="M12 8v5M12 16h.01"/>',
    'send-unknown': '<circle cx="12" cy="12" r="8"/><path d="M9.8 9a2.3 2.3 0 1 1 3.5 2c-.9.5-1.3 1-1.3 2M12 16h.01"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    'stop-send': '<rect x="3" y="9" width="6" height="6" rx="1" fill="currentColor" stroke="none"/><path d="M16 19V5m-4 4 4-4 4 4"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
    'check-status': '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5M7.8 10.5l1.9 1.9 3.4-4"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
    send: '<path d="M12 20V4m-6 6 6-6 6 6"/>',
    focus: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
    file: '<path d="M14 2H4v20h16V8Zm0 0v6h6M8 13h8M8 17h5"/>',
    lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4"/>',
    trash: '<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/>',
    terminal: '<path d="m4 7 5 5-5 5m8 0h8"/>',
    logout: '<path d="M9 3H3v18h6M10 12h11m-5-5 5 5-5 5"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/>',
    inspect: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>',
};
/** Shared geometry, names and stroke; feature-local drawings keep their shapes. */
const icon = (name, size) => sharedIcon(name, size, iconPaths[name] || iconPaths.grid);
// Native controls retain their explicit shared roles and local geometry.
const btn = (label, action, cls = "", extra = "") => `<button class="${cn('button', cls)}" data-action="${action}" ${extra}>${label}</button>`;
const languageName = () => languageChoices().find(choice => choice.selected)?.label || '';
const languageTrigger = (cls = 'account-button quiet', key = 'topbar') => btn(`${icon('globe', ICON.control)}<span>${t('lang.menu')}</span>${icon('down', ICON.inline)}`, 'language', `${cls} language-trigger`, `data-language-trigger="${key}" aria-label="${esc(t('lang.triggerAria', { language: languageName() }))}" aria-haspopup="listbox" aria-expanded="${typeof languagePicker !== 'undefined' && languagePicker.isOpen}"`);
const workLink = (label, id, cls = '', withIcon = true, extra = '') => `<a class="button ${cls}" data-action="open-work" data-id="${esc(id)}" href="#/work/${encodeURIComponent(id)}" ${extra}>${withIcon ? icon('open-work', label ? ICON.inline : ICON.control) : ''}${label}</a>`;
/** Directory-only icon actions keep the original action, target and accessible name. */
const workOpenLink = (w) => workLink('', w.id, 'icon-button quiet work-open', true, `aria-label="${esc(t('quick.openWork'))}" data-ui-tip="${esc(t('quick.openWork'))}"`);
const workQuickIcon = (name, label, action, w) => btn(icon(name, ICON.control), action, 'icon-button quiet work-quick-action', `data-id="${esc(w.id)}" aria-label="${esc(label)}" data-ui-tip="${esc(label)}"`);
const badge = (status, label) => `<span class="status ${status.toLowerCase().replaceAll(" ", "-")}"><i></i>${esc(label ?? stateText(status))}</span>`;
const feedback = (text, tone = "info", action = "") => alertMarkup(tone, text + (action ? `<div class="feedback-actions">${action}</div>` : ''), { classes: 'feedback owner-recovery', icon: icon(tone === 'success' ? 'check' : tone === 'info' ? 'info' : 'alert', ICON.inline) });
const empty = (symbol, title, body, action = "", extraClass = "") => `<div class="empty${extraClass ? ` ${extraClass}` : ''}">${icon(symbol, ICON.display)}<h2>${title}</h2><p>${body}</p>${action}</div>`;
const pendingStatus = (label, ownedActions = '') => `<span class="pending-status" role="status" aria-busy="true" data-pending-label="${esc(label)}" ${ownedActions ? `data-pending-action="${ownedActions}"` : ''}>${pendingDots()}<span>${esc(label)}</span></span>`;
/**
 * A decorative wait that takes exactly the glyph's box; the owning control keeps
 * its hit area. The size is a discrete class, not an inline style, so the slot
 * fits the inline, control and display tiers under the page CSP.
 */
const busyIcon = (pending, name, size = ICON.control) => `<span class="pending-icon-slot${size <= ICON.inline ? ' micro' : size >= ICON.display ? ' large' : ' small'}" aria-hidden="true">${pending ? pendingDots() : icon(name, size)}</span>`;
const operationBusy = (op) => !!op && ['accepted', 'pending', 'preparing', 'running'].includes(op.state) && !op.error && !op.observationError && !adapter.operationPaused(op.id);
/**
 * First read with no confirmed content: shape only. One task renders one wait —
 * the skeleton never stacks dots, text and another loader; the region name and
 * busy state live in attributes so no ordinary loading line enters the layout.
 */
const readPlaceholder = (label, shape = "rows") => `<div class="read-placeholder read-placeholder-${esc(shape)}" role="status" aria-busy="true" aria-label="${esc(label)}"><div class="read-placeholder-line skeleton-fill" aria-hidden="true"></div><div class="read-placeholder-line skeleton-fill" aria-hidden="true"></div><div class="read-placeholder-line skeleton-fill" aria-hidden="true"></div></div>`;
const readFailure = (label, error, action, busy = false) => alertMarkup('warning', `<div><span>${esc(label)}</span><details><summary>${t('common.details')}</summary><p>${esc(error)}</p></details></div>${btn(busy ? pendingDots() : icon('refresh', ICON.control), action, `icon-button quiet ${busy ? 'is-reading' : ''}`, `aria-label="${busy ? esc(t('readFailure.retryingAria', { label: label.toLowerCase() })) : esc(t('readFailure.retryAria', { label: label.toLowerCase() }))}" data-ui-tip="${busy ? esc(t('readFailure.retryingAria', { label: label.toLowerCase() })) : esc(t('readFailure.retryAria', { label: label.toLowerCase() }))}" ${busy ? 'disabled aria-busy="true" data-read-busy="true"' : ''}`)}`, { classes: 'feedback read-failure' });
const expandedComposerDrafts = new Set();
let view = {
    search: "",
    worksFilter: 'all',
    deleteConfirmed: false,
    modal: "",
    data: {},
    tab: "Services",
    service: "",
    port: 3000,
    session: "",
    drafts: {},
    includeIdentity: false,
    path: "/",
    file: "",
    fileDraft: "",
    fileOriginal: "",
    fileBaseline: "",
    fileEditable: false,
    fileReread: null,
    fileUnprotected: false,
    fileWriteUncertain: false,
    fileStatus: "idle",
    fileError: "",
    selected: [],
    settingsTab: "Skills",
    settingsSkill: "",
    settingsFile: "",
    skillSearch: "",
    addSkillSelected: [],
    addSkillDirectory: undefined,
    addSkillError: "",
    addSkillSubmitting: false,
    config: null,
    configWorkId: "",
    configDirty: false,
    note: "note-1",
    noteTitle: "",
    noteBody: "",
    noteLoaded: "",
    modalError: "",
    modalNameError: null,
    createName: "",
    createAdvanced: false,
    createSkillMode: "defaults",
    createPackageMode: "defaults",
    createSkills: [],
    createPackages: [],
    createAgents: "",
    importName: "",
    inspected: false,
    inspectFilename: "",
    inspectActual: false,
    installType: "Core",
    installSource: "",
    installName: "",
    formName: "",
    formDestination: "/",
    formOverwrite: false,
    coreAddress: adapter.state.core.address,
    authAccount: '',
    logTime: "",
    serviceOpenError: '',
    logsExpanded: false,
    scrollPinned: true,
    layout: 'workspace',
    literalSlash: false,
    commandIndex: 0,
    commandDismissed: '',
    commandRevision: '',
    commandCaret: 0,
    fullscreenError: '',
};
const languagePicker = createLanguagePicker({ choices: languageChoices, label: () => t('lang.menu'), onChoose: chooseLocale });
const workspacePanels = new WorkspacePanelsStore();
const expandedActivity = new Map();
const activityLayouts = new Map();
let workspaceReturn, chatReturn;
const chatReading = new Map();
let pendingWebCommand;
let importSignInSuspended = false;
const actions = new ActionState(() => render(), undefined, describeError);
let latestCreateToken = 0;
const createDraft = new NewWorkDraftRevision();
const unknownFiles = new UnknownFileLocks();
let fileAttempt;
let modalTransfers = [];
let uploadPickerTarget;
let pendingUploadTarget;
function resetCreateFields() {
    view.createName = '';
    view.createAdvanced = false;
    view.createSkillMode = 'defaults';
    view.createPackageMode = 'defaults';
    view.createSkills = [];
    view.createPackages = [];
    view.createAgents = '';
}
const workControls = new Map();
const serviceControls = new Map();
const importStarts = new Map();
function controlReady(control, w) {
    return !!control?.operationId && workCompletionReady(adapter.getOperation(control.operationId), w.id, adapter.project(w).usable);
}
const controlActionKeys = {
    'Start Work': 'action.startWork', 'Retry Work': 'action.retryWork', // i18n-exempt: internal control identifiers, rendered through controlActionText
    'Create Work': 'create.submit', 'Stop Work': 'workMenu.stop', 'Delete Work': 'workMenu.delete', // i18n-exempt: internal control identifiers
    'start Service': 'action.startService', 'restart Service': 'action.restartService',
    'retry Service': 'action.retryService', 'stop Service': 'action.stopService', 'remove Service': 'action.removeService',
};
/** Presentation only: internal control identifiers stay unchanged for comparisons. */
const controlActionText = (action) => controlActionKeys[action] ? t(controlActionKeys[action]) : action;
function operationAction(op) {
    const key = {
        'work:create': 'create.submit', 'work:start': 'action.startWork', 'work:retry': 'action.retryWork',
        'work:stop': 'workMenu.stop', 'work:delete': 'workMenu.delete',
        'service:enable': 'action.startService', 'service:disable': 'action.stopService',
        'service:restart': 'action.restartService', 'service:retry': 'action.retryService', 'service:remove': 'action.removeService',
        'service:*': 'action.controlService', 'apply:configuration': 'recovery.apply',
        'package:install': 'recovery.packageInstall', 'package:update': 'recovery.packageUpdate', 'package:remove': 'recovery.packageRemove', 'package:*': 'recovery.package',
        'transfer:import': 'import.title', 'transfer:export': 'recovery.export', 'work:*': 'recovery.workAction',
    };
    return t(key[operationKind(op.checkedKind || op.kind)] || 'recovery.task');
}
function workControl(w) {
    // Settle against this Operation's own target, not a generic "usable" flag.
    // A created Work the user then stopped is still a fully converged create; the
    // old check demanded Ready-and-running forever and left the task on screen.
    const settled = (op) => {
        if (!op || op.localRecordSaved === false || adapter.workSynchronizationPending(w.id))
            return false;
        if (w.lifecycleIntent?.operationId && op.id !== w.lifecycleIntent.operationId)
            return false;
        if (w.lifecycleIntent)
            return false;
        if (op.state === 'superseded')
            return true;
        if (op.state !== 'succeeded')
            return false;
        if (op.action === 'stop' || op.action === 'delete')
            return !w.statusError && (w.desired === 'stopped' || w.desired === 'deleted') && (w.status === 'Stopped' || w.status === 'Deleted');
        return !w.statusError && w.desired === 'running' && ['Ready', 'Degraded'].includes(w.status);
    };
    const local = workControls.get(w.id);
    if (local && (!w.lifecycleIntent || !local.operationId || w.lifecycleIntent.operationId === local.operationId) && !settled(local.operationId ? adapter.getOperation(local.operationId) : undefined))
        return local;
    const ids = adapter.project(w).operationIds;
    const id = w.lifecycleIntent?.operationId || (ids.length === 1 ? ids[0] : undefined);
    const op = id ? adapter.getOperation(id) : undefined;
    if (!op?.action || settled(op) || op.workId !== w.id || !(w.lifecycleIntent?.operationId === id || op.checkedWorkId === w.id))
        return undefined;
    return { workId: w.id, action: `${op.action[0].toUpperCase()}${op.action.slice(1)} Work`, phase: 'accepted', operationId: id };
}
function serviceOperations(w, serviceId) {
    return adapter.state.operations.filter(op => op.workId === w.id && operationKind(op.checkedKind || op.kind).startsWith('service:') && (serviceId === undefined || op.checkedServiceId === serviceId));
}
function serviceControl(w, serviceId) {
    const local = serviceControls.get(`${w.id}:${serviceId}`);
    if (local)
        return local;
    const pending = serviceOperations(w, serviceId).filter(op => !['succeeded', 'superseded'].includes(op.state));
    if (pending.length !== 1)
        return undefined;
    const op = pending[0];
    return { workId: w.id, serviceId, action: operationAction(op), phase: 'accepted', operationId: op.id };
}
function serviceControlBlocked(w, serviceId) {
    const local = serviceControls.get(`${w.id}:${serviceId}`);
    const original = local?.operationId ? adapter.getOperation(local.operationId) : undefined;
    return !!local && (['pending', 'unknown'].includes(local.phase) || !!original && !['succeeded', 'failed', 'superseded'].includes(original.state)) || serviceOperations(w, serviceId).some(op => !['succeeded', 'failed', 'superseded'].includes(op.state));
}
function serviceTaskList(w, serviceId) {
    const operations = serviceOperations(w, serviceId);
    const control = serviceId ? serviceControl(w, serviceId) : undefined;
    const related = control ? operations.filter(op => op.id !== control.operationId) : operations;
    if (!related.length)
        return '';
    return `<details class="related-task-list"><summary>${t('recovery.relatedTasks')}</summary>${related.map(op => `<div class="related-task"><span>${esc(operationAction(op))} · ${esc(op.observationError ? t('common.notConfirmed') : stateText(op.state))}</span>${btn(t('quick.checkStatus'), 'check-service-operation', 'text-button small', `data-id="${esc(op.id)}" data-work-id="${esc(w.id)}"`)}${btn(t('common.details'), 'operation', 'text-button small', `data-id="${esc(op.id)}"`)}</div>`).join('')}</details>`;
}
function unassignedServiceTasks(w) {
    return serviceOperations(w).filter(op => !op.checkedServiceId || !w.services.some(service => service.id === op.checkedServiceId)).map(op => {
        const explanation = op.checkedServiceId ? t('recovery.serviceRemoved') : t('recovery.serviceTargetUnconfirmed');
        return `<div class="recovery-task"><div class="recovery-task-copy"><strong>${esc(operationAction(op))} · ${esc(op.observationError ? t('common.notConfirmed') : stateText(op.state))}</strong><small>${esc(explanation)}</small>${op.error ? `<small>${esc(op.error)}</small>` : ''}</div><div class="actions">${btn(t('quick.checkStatus'), 'check-service-operation', 'small', `data-id="${esc(op.id)}" data-work-id="${esc(w.id)}"`)}${btn(t('common.details'), 'operation', 'small', `data-id="${esc(op.id)}"`)}</div></div>`;
    }).join('');
}
/**
 * One task, one state slot. In a list row or the Work header the control reuses
 * the object's existing status position and renders a single compact line, so an
 * ordinary wait never adds a row or pushes navigation. The read-only check and
 * the original Operation details live in that object's own menu.
 */
function controlMarkup(control, compact = false) {
    if (!control)
        return '';
    const op = control.operationId ? adapter.getOperation(control.operationId) : undefined;
    const state = op?.state || control.phase;
    const submitting = !op && control.phase === 'pending';
    const busy = submitting || operationBusy(op);
    const label = state === 'pending' ? t('control.submitting') : state === 'accepted' ? t('control.acceptedWaiting') : state === 'unknown' ? t('control.resultUnknown') : state === 'reviewed' ? t('control.outcomeUnknown') : stateText(state);
    const action = controlActionText(control.action);
    const reason = control.error || op?.observationError || op?.error || (op?.state === 'failed' ? t('recovery.noCause') : '');
    const status = `${action} · ${label}`;
    // Work submits in its own button. Service details owns the wait even after reopening.
    const animate = busy && (!submitting || !!control.serviceId);
    const content = animate ? `<span class="pending-status" data-pending-label="${esc(status)}">${pendingDots()}<span>${esc(status)}</span></span>` : `<span>${esc(status)}</span>`;
    const details = `${reason ? `<small>${esc(reason)}</small>` : ''}${op?.localRecordSaved === false ? `<small>${t('recovery.recordNotSaved')}</small>` : ''}`;
    if (compact)
        return `<span class="object-control-state${reason ? ' has-problem' : ''}" role="status" aria-busy="${busy}" title="${esc(reason || status)}">${content}${details}</span>`;
    return `<div class="object-control-progress" role="status" aria-busy="${busy}">${content}${details}<div class="actions">${control.operationId ? btn(t('control.operationDetails'), 'operation', 'text-button small', `data-id="${esc(control.operationId)}"`) : ''}${btn(t('control.checkProgress'), control.serviceId ? 'check-service-progress' : 'check-work-progress', 'text-button small', `data-id="${esc(control.workId)}"${control.serviceId ? ` data-service-id="${esc(control.serviceId)}"` : ''}`)}</div></div>`;
}
/**
 * The Work's own menu is where its outstanding Operation can be read and checked
 * on demand. It is the reachable recovery path for a projected state, not a new
 * global list.
 */
function workMenuTasks(w) {
    const tasks = adapter.state.operations.filter(op => op.workId === w.id && adapter.operationNeedsAttention(op));
    const local = workControls.get(w.id);
    const unknown = local && !local.operationId && ['pending', 'unknown', 'reviewed'].includes(local.phase);
    return tasks.length || unknown ? `<div class="menu-list">${btn(`${icon('clock', ICON.control)} ${t('history.currentTasks')}`, 'work-current-tasks', '', `data-id="${esc(w.id)}"`)}</div>` : '';
}
/** Tasks whose Work is not visible in the list: entry and rows, never a pushing state row. */
function orphanTaskRows() {
    const visible = new Set(projectWorks(adapter.state.works, view.search, view.worksFilter).items.map(work => work.id));
    const tasks = adapter.state.operations.filter(op => {
        if (op.workId && visible.has(op.workId))
            return false;
        if (adapter.getWork(op.workId)?.accessRevoked)
            return false;
        const kind = operationKind(op.checkedKind || op.kind);
        return ['work:create', 'work:delete', 'transfer:import'].includes(kind) || kind.startsWith('work:') && adapter.operationNeedsAttention(op);
    });
    const createProblems = [...actions.records.values()].filter(record => record.action === 'create-work' && !record.businessId && !record.pending && (record.blocked || record.error) && !createFormOwnsFeedback(record));
    const createRows = createProblems.map(record => `<article class="recovery-task"><div class="recovery-task-copy"><strong>${esc(t('create.submit'))}</strong><small>${esc(actions.message(record))}</small></div><div class="actions">${record.blocked ? btn(t('recovery.findWorkTask'), 'find-work-task', 'small', 'data-recovery-scope="original-task"') : btn(t('works.newWork'), 'new-work', 'small')}</div></article>`).join('');
    const transfer = adapter.inspectionContext;
    const unconfirmedImport = transfer && transfer.importState !== 'unsubmitted' && !transfer.operationId;
    const transferCount = unconfirmedImport ? 1 : 0, multiple = tasks.length + transferCount > 1;
    if (!tasks.length && !unconfirmedImport && !createProblems.length)
        return { count: 0, rows: '' };
    const row = (op, index) => {
        const status = op.observationError ? t('common.notConfirmed') : stateText(op.state);
        const label = `${multiple ? `${t('recovery.taskNumber', { number: index + transferCount + 1 })} · ` : ''}${operationAction(op)} · ${status}`;
        const reason = op.observationError || op.error || (op.state === 'failed' ? t('recovery.noCause') : '');
        const completed = ['succeeded', 'superseded'].includes(op.state);
        return `<article class="recovery-task" data-operation-id="${esc(op.id)}"><div class="recovery-task-copy"><strong>${operationBusy(op) ? pendingStatus(label) : esc(label)}</strong>${op.importName ? `<small>${esc(op.importName)}</small>` : ''}${reason ? `<small>${esc(reason)}</small>` : ''}${op.localRecordSaved === false ? `<small>${t('recovery.recordNotSaved')}</small>` : ''}</div><div class="actions">${btn(t('quick.checkStatus'), 'check-task-operation', 'small', `data-id="${esc(op.id)}"`)}${btn(t('common.details'), 'operation', 'small', `data-id="${esc(op.id)}"`)}${completed ? btn(t('common.close'), 'dismiss-completed-operation', 'quiet small', `data-id="${esc(op.id)}"`) : ''}</div></article>`;
    };
    const transferRow = unconfirmedImport ? `<article class="recovery-task" data-transfer-id="${esc(transfer.id)}"><div class="recovery-task-copy"><strong>${multiple ? `${esc(t('recovery.taskNumber', { number: 1 }))} · ` : ''}${esc(t('import.title'))} · ${esc(transfer.importState === 'submitting' ? t('control.submitting') : t('control.resultUnknown'))}</strong><small>${esc(t('recovery.checkOriginalImport'))}</small></div><div class="actions">${btn(t('quick.checkStatus'), 'check-inspection-import', 'small')}${btn(t('common.details'), 'import', 'small')}</div></article>` : '';
    return { count: tasks.length + transferCount + createProblems.length, rows: `${createRows}${transferRow}${tasks.slice(0, 3).map(row).join('')}${tasks.length > 3 ? `<details><summary>${t('recovery.moreTasks', { count: tasks.length - 3 })}</summary>${tasks.slice(3).map((op, index) => row(op, index + 3)).join('')}</details>` : ''}` };
}
/**
 * A fixed-geometry entry in the Works header. It never changes size with the
 * task count and never sits in front of the search box or list, and it stays
 * reachable through search, an empty list and a failed list read.
 */
function orphanTasksEntry() {
    const { count } = orphanTaskRows();
    if (!count && !adapter.operationRecords.error)
        return '<div class="works-task-entry" aria-hidden="true"></div>';
    const label = adapter.operationRecords.error ? t('recovery.pendingTasks') : t('works.taskEntry', { count });
    const ariaLabel = adapter.operationRecords.error ? t('recovery.pendingTasks') : t('works.taskEntryAria', { count });
    return `<div class="works-task-entry">${btn(`${icon('clock', ICON.inline)} <span>${label}</span>`, 'works-tasks', 'quiet small', `aria-haspopup="dialog" aria-expanded="${view.modal === 'works-tasks'}" aria-label="${esc(ariaLabel)}"`)}</div>`;
}
function orphanTaskList() {
    const { count, rows } = orphanTaskRows();
    if (!count)
        return '';
    return `<section class="recovery-tasks" aria-label="${esc(t('recovery.pendingTasks'))}">${rows}</section>`;
}
function settingsTaskRows(operations, retired = new Set()) {
    if (!operations.length)
        return '';
    const row = (op) => {
        const status = op.observationError ? t('common.notConfirmed') : stateText(op.state);
        const label = `${operationAction(op)} · ${status}`;
        const reason = op.observationError || op.error || (op.state === 'failed' ? t('recovery.noCause') : '');
        return `<div class="recovery-task settings-task" data-operation-id="${esc(op.id)}"><div class="recovery-task-copy"><strong>${operationBusy(op) ? pendingStatus(label) : esc(label)}</strong>${reason ? `<small>${esc(reason)}</small>` : ''}${op.localRecordSaved === false ? `<small>${t('recovery.recordNotSaved')}</small>` : ''}</div><div class="actions">${btn(t('quick.checkStatus'), 'check-task-operation', 'small', `data-id="${esc(op.id)}"`)}${btn(t('common.details'), 'operation', 'small', `data-id="${esc(op.id)}"`)}</div></div>`;
    };
    const visible = operations.filter(op => op.localRecordSaved === false || !retired.has(op.id) && !['succeeded', 'superseded'].includes(op.state));
    const completed = operations.filter(op => op.localRecordSaved !== false && (retired.has(op.id) || ['succeeded', 'superseded'].includes(op.state)));
    return `<section class="recovery-tasks">${visible.map(row).join('')}${completed.length ? `<details class="related-task-list"><summary>${t('recovery.relatedTasks')}</summary>${completed.map(row).join('')}</details>` : ''}</section>`;
}
function operationTechnicalDetails(op, extra = '') {
    const diagnostic = op.diagnostic;
    const row = (label, value) => value === undefined || value === '' ? '' : `<dt>${label}</dt><dd><code>${esc(value)}</code></dd>`;
    const fields = `${row(t('ops.operationId'), op.id)}${row(t('ops.workId'), op.workId)}${row(t('recovery.serviceId'), op.checkedServiceId || diagnostic?.serviceId)}${row(t('ops.snapshotId'), op.snapshotId)}${row(t('diag.correlationId'), op.correlationId)}${row(t('diag.errorCode'), diagnostic?.code)}${row(t('diag.stage'), diagnostic?.stage)}${row(t('recovery.skillName'), diagnostic?.skillName)}${row(t('recovery.field'), diagnostic?.field)}${row(t('diag.exitCode'), diagnostic?.exitCode)}${diagnostic?.retryable === undefined ? '' : `<dt>${t('diag.retryable')}</dt><dd>${diagnostic.retryable ? t('diag.yes') : t('diag.no')}</dd>`}${row(t('ops.lastConfirmed'), op.updated)}${extra}`;
    const stages = op.diagnostics?.stages.length ? `<h3>${t('recovery.stages')}</h3><ol>${op.diagnostics.stages.map(stage => `<li>${[stage.timestamp, stage.component, stage.stage, stage.outcome, stage.code, stage.serviceId, stage.skillName, stage.message].filter(Boolean).map(esc).join(' · ')}</li>`).join('')}</ol>` : '';
    const rollback = op.diagnostics?.rollback, rollbackError = rollback?.error, collection = op.diagnostics?.diagnosticCollection;
    const extraDiagnostics = `${rollback ? `<h3>${t('recovery.rollback')}</h3><dl class="property-list">${row(t('ops.state'), rollback.state)}${row(t('diag.errorCode'), rollbackError?.code)}${row(t('diag.stage'), rollbackError?.stage)}${row(t('recovery.reportedCause'), rollbackError?.message)}${row(t('recovery.suggestedFix'), rollbackError?.remediation)}</dl>` : ''}${collection ? `<h3>${t('recovery.diagnosticCollection')}</h3><dl class="property-list">${row(t('ops.state'), collection.state)}${row(t('diag.errorCode'), collection.code)}</dl>` : ''}`;
    return `<details class="operation-technical"><summary>${t('recovery.technicalDetails')}</summary><dl class="property-list">${fields}</dl>${btn(t('ops.copyId'), 'copy', 'small', `data-copy="${esc(op.id)}"`)}${stages}${extraDiagnostics}${op.diagnostics?.truncated ? `<p>${t('merge.olderEntries')}</p>` : ''}</details>`;
}
function operationRelatedService(op) {
    const work = adapter.getWork(op.workId);
    const serviceId = op.checkedServiceId || (op.workId && op.checkedWorkId === op.workId ? op.diagnostic?.serviceId : undefined);
    return work && serviceId ? work.services.find(item => item.id === serviceId) : undefined;
}
function operationFailure(op) {
    if (op.state !== 'failed')
        return '';
    const cause = operationCauseStatus(op.diagnostic);
    const reason = `${op.error ? `<p><strong>${t('recovery.reportedCause')}:</strong> ${esc(op.error)}</p>` : ''}${cause === 'missing' ? `<p>${esc(t('recovery.noCause'))}</p>` : cause === 'unconfirmed' ? `<p>${esc(t('recovery.causeUnconfirmed'))}</p>` : ''}`;
    const remediation = op.diagnostic?.remediation ? `<p><strong>${t('recovery.suggestedFix')}:</strong> ${esc(op.diagnostic.remediation)}</p>` : '';
    const service = operationRelatedService(op);
    const logs = service && current()?.id === op.workId ? btn(t('recovery.viewServiceLogs'), 'operation-service-logs', 'small', `data-id="${esc(op.id)}"`) : `<p>${t('recovery.noRelatedLogs')}</p>`;
    return alertMarkup('warning', `${reason}${remediation}${logs}`, { classes: 'operation-failure', urgent: false });
}
function workRowControl(work, control) {
    const op = control?.operationId && adapter.getOperation(control.operationId);
    if (op && ['succeeded', 'failed', 'superseded'].includes(op.state) && !op.observationError && !work.statusError && !work.lifecycleIntent && !adapter.workSynchronizationPending(work.id) && (adapter.project(work).usable || work.status === 'Failed' || work.status === 'Stopped' && work.desired === 'stopped'))
        return '';
    return controlMarkup(control, true);
}
async function submitWorkStart(w, record, imported) {
    const old = workControls.get(w.id), permitted = adapter.project(w).action;
    if (!['start', 'retry'].includes(permitted) || old && ['pending', 'unknown'].includes(old.phase))
        throw new Error(t('action.checkWorkControl'));
    const control = { workId: w.id, action: permitted === 'retry' ? 'Retry Work' : 'Start Work', phase: 'pending' }; // i18n-exempt: internal control identifier
    const epoch = adapter.identityEpoch;
    workControls.set(w.id, control);
    render();
    try {
        const op = await adapter.lifecycle(w.id, permitted);
        if (epoch !== adapter.identityEpoch)
            throw new ViewChanged();
        control.operationId = op.id;
        control.phase = 'accepted';
        if (imported) {
            imported.startId = op.id;
            imported.phase = 'accepted';
        }
        if (record) {
            record.businessId = op.id;
            record.successFeedback = 'owner';
            retainOperationFeedback(record, op);
            actions.confirm(record, new LocalizedMessage('action.accepted', { id: op.id }));
        }
        void adapter.loadWork(w.id).catch(() => undefined);
        render();
    }
    catch (error) {
        if (epoch === adapter.identityEpoch) {
            const status = error.httpStatus;
            control.phase = status && status >= 400 && status < 500 ? 'failed' : 'unknown';
            control.error = error instanceof Error ? error.message : String(error);
            if (imported) {
                imported.phase = control.phase;
                imported.error = control.error;
            }
            if (record && control.phase === 'unknown')
                record.blocked = true;
            render();
        }
        throw error;
    }
}
async function submitServiceControl(w, serviceId, action, record) {
    const key = `${w.id}:${serviceId}`;
    if (serviceControlBlocked(w, serviceId))
        throw new Error(t('action.checkServiceControl'));
    const epoch = adapter.identityEpoch, origin = location.hash, choice = modalChoice;
    const control = { workId: w.id, serviceId, action: `${action} Service`, phase: 'pending' };
    serviceControls.set(key, control);
    render();
    try {
        const op = await adapter.operateService(w.id, serviceId, action);
        if (epoch !== adapter.identityEpoch)
            throw new ViewChanged();
        control.operationId = op.id;
        control.phase = 'accepted';
        if (record) {
            record.businessId = op.id;
            record.successFeedback = 'owner';
            retainOperationFeedback(record, op);
            actions.confirm(record, new LocalizedMessage('action.accepted', { id: op.id }));
        }
        if (origin === location.hash && choice === modalChoice && current()?.id === w.id)
            openModal('service-details', { serviceId });
        void adapter.loadServices(w.id).catch(() => undefined);
        render();
    }
    catch (error) {
        if (epoch === adapter.identityEpoch) {
            const status = error.httpStatus;
            control.phase = status && status >= 400 && status < 500 ? 'failed' : 'unknown';
            control.error = error instanceof Error ? error.message : String(error);
            if (record && control.phase === 'unknown')
                record.blocked = true;
            render();
        }
        throw error;
    }
}
function advanceImportStarts() {
    for (const intent of importStarts.values()) {
        if (intent.consumed || intent.epoch !== adapter.identityEpoch)
            continue;
        if (intent.origin !== location.hash || intent.choice !== modalChoice || intent.task && intent.task !== activeTaskInspection() || intent.selection !== `${areaChoice}:${serviceChoice}:${sessionChoice}:${fileChoice}`) {
            intent.consumed = true;
            continue;
        }
        const w = adapter.getWork(intent.workId), op = intent.startId && adapter.getOperation(intent.startId);
        if (op && ['failed', 'superseded'].includes(op.state)) {
            intent.consumed = true;
            continue;
        }
        if (w && op && workCompletionReady(op, w.id, adapter.project(w).usable)) {
            intent.consumed = true;
            queueMicrotask(() => {
                if (intent.epoch === adapter.identityEpoch && intent.origin === location.hash && intent.choice === modalChoice && (!intent.task || intent.task === activeTaskInspection()))
                    void openWork(w).catch(error => reportInitializationFailure(error, intent.epoch, location.hash));
            });
        }
    }
}
const exportFlows = new ExportFlows(adapter, {
    deliver: (_flow, url) => downloadURL(url),
    changed: () => render(),
    visible: () => document.visibilityState === 'visible',
    canSubmitWorkMutation: (workId, flowId) => !exportWorkConflict(actions.records.values(), workId, flowId),
});
function openExportFlow(flow, record, launcher) {
    if (record) {
        record.businessId = flow.id;
        record.successFeedback = 'owner';
        actions.confirm(record, new LocalizedMessage('action.exportIntentRetained'));
    }
    openTaskInspector('export', { workId: flow.workId, flowId: flow.id }, launcher);
}
function beginExport(work, stopConfirmed = false, record, launcher) {
    const old = exportFlows.forWork(work.id);
    if (old && !old.terminal) {
        if (old.mode !== 'new')
            throw new Error(t('action.downloadActive'));
        openExportFlow(old, record, launcher);
        return;
    }
    if (!stopConfirmed && work.desired === 'running') {
        openModal('stop-work', { id: work.id, exportAfterStop: 'true' }, launcher);
        return;
    }
    openExportFlow(exportFlows.start(work.id, { mode: 'new', stopConfirmed }), record, launcher);
}
class ViewChanged extends Error {
}
let sessionChoice = 0, areaChoice = 0, serviceChoice = 0, selectionRequest = 0, modalChoice = 0, taskChoice = 0;
let settingsSectionChoice = 0;
let servicePreparationScheduled = false;
const fileSelections = new Map();
const viewKey = () => `${location.hash}:${view.modal}:${modalChoice}:${view.tab}:${view.path}:${view.service}:${view.port}:${sessionChoice}`;
const actionLabels = {
    'save-session-name': 'sessions.savingName', 'confirm-delete-session': 'sessions.deleting', 'auto-name-session': 'sessions.startingAutoName', 'check-session-operation': 'sessions.checkingOperation',
    'check-session-capabilities': 'sessions.managementChecking',
    'retry-chat-submission': 'chat.retryMessage',
    'sign-in': 'actions.signIn', 'sign-out': 'actions.signOut', 'confirm-switch-core': 'actions.switchingCore', 'check-connection': 'actions.checkingConnection', 'retry-known-operations': 'quick.checkStatus',
    'retry-works': 'actions.loadingWorks', 'create-work': 'actions.creatingWork', 'start-work': 'actions.startingWork', 'start-import-open': 'actions.startingImportedWork', 'check-work-progress': 'actions.checkingWorkProgress', 'check-service-progress': 'actions.checkingServiceProgress', 'confirm-stop': 'actions.stoppingWork', 'confirm-delete': 'actions.deletingWork',
    'retry-work-read': 'actions.loadingWork', 'open-work': 'actions.loadingWork', 'check-work': 'actions.checkingWork', settings: 'actions.readingSettings', 'tab-Services': 'actions.loadingServices', 'tab-Files': 'actions.readingWorkspace',
    'retry-services': 'actions.readingServices', 'check-chat-submission': 'actions.checkingOriginalSubmission', 'check-session-creation': 'actions.checkingOriginalSubmission',
    'load-models': 'actions.readingModels', 'save-model': 'actions.savingSessionModel', 'check-session-model': 'actions.readingSessionModel', 'check-active-run': 'actions.checkingActiveRun', 'pi-requests': 'actions.readingPiRequests', 'refresh-pi-requests': 'actions.readingPiRequests', 'pi-request-detail': 'actions.readingPiRequest', 'cancel-pi-request': 'actions.cancellingPiRequest', 'retry-pi-request': 'actions.retryingPiRequest', 'next-pi-requests': 'actions.readingMorePiRequests', 'next-pi-evidence': 'actions.readingMoreEvidence',
    'load-earlier-history': 'actions.readingEarlierMessages', 'reload-history': 'actions.readingRecentMessages', 'retry-conversation': 'actions.readingConversation', 'sessions': 'actions.readingSessions', 'select-session': 'actions.readingSession', 'new-session': 'actions.creatingSession', 'send-message': 'actions.submittingMessage', 'cancel-run': 'actions.requestingCancellation', 'resume-run': 'actions.reconnectingRun',
    'recheck-run-history': 'actions.readingRunHistory',
    'service-action': 'actions.submittingServiceControl', 'confirm-service-control': 'actions.submittingServiceControl', 'refresh-temporary-cleanups': 'merge.refreshCleanup', 'select-service': 'actions.loadingServices', 'open-controlled-service': 'actions.loadingServices', 'check-service-operation': 'actions.checkingServiceProgress',
    'open-app': 'actions.openingApplication', 'open-window': 'actions.openingApplication', 'retry-service-entry': 'actions.preparingApplication', 'check-preview': 'actions.checkingPreview',
    'refresh-files': 'actions.readingWorkspace', 'file-path': 'actions.readingDirectory', 'open-file': 'actions.readingFile', 'open-source': 'actions.readingFile', 'retry-file-preview': 'actions.readingFile', 'save-file': 'actions.savingFile', 'dirty-save': 'actions.savingFile',
    'confirm-upload-overwrite': 'actions.uploadingFiles', 'confirm-folder': 'actions.creatingFolder', 'retry-selected-files': 'actions.retryingSelectedPaths', 'confirm-transfer': 'actions.transferringFiles', 'confirm-file-delete': 'actions.deletingFiles',
    'open-add-skill': 'settings.addSkill', 'confirm-add-skill': 'settings.addingSkill', 'settings-skill': 'settings.loadingFiles', 'settings-file': 'settings.loadingFiles', 'save-config': 'actions.savingSettings', 'dirty-config-save': 'actions.savingSettings', 'refresh-config': 'actions.readingSettings', 'refresh-packages': 'actions.readingSettings', 'apply-config': 'actions.submittingApply', 'check-catalog': 'actions.readingCatalog',
    'confirm-install': 'actions.submittingPackage', 'confirm-remove-package': 'actions.removingPackage', 'confirm-import': 'actions.submittingImport', 'prepare-export': 'actions.preparingExport',
    'export': 'actions.preparingExport', 'view-snapshot': 'actions.checkingSnapshot', 'save-export-file': 'actions.checkingOriginalDownload', 'check-export-flow': 'actions.checkingExport', 'resume-export-flow': 'actions.resumingExport',
    'download-work': 'actions.preparingDownload', 'check-download': 'actions.checkingTransfer', 'check-operation': 'actions.checkingOperation', 'check-task-operation': 'actions.checkingOperation', 'lookup-snapshot': 'actions.readingSnapshot',
    'resume-operation': 'actions.resumingObservation', 'check-inspection-import': 'actions.checkingTransfer', 'retry-inspection-cleanup': 'actions.releasingLocalTransfer',
};
const serviceControlKeys = { start: 'action.startService', stop: 'action.stopService', restart: 'action.restartService', retry: 'action.retryService', remove: 'action.removeService' };
function actionIntent(el, action = el.dataset.action || '') {
    let label = actionLabels[action] ? t(actionLabels[action]) : undefined;
    if (!label)
        return;
    if (action === 'send-message' && el.dataset.cancelRunId)
        label = t('action.stoppingRunSend');
    if (['service-action', 'confirm-service-control'].includes(action)) {
        const control = el.dataset.control || view.data.control || '';
        label = serviceControlKeys[control] ? t(serviceControlKeys[control]) : control ? t('action.controlServiceNamed', { control }) : t('action.controlService');
    }
    const w = targetWork(el);
    let kind = 'read';
    if (action === 'send-message' && !el.closest('[data-chat-form]') && w && !imageDrafts.get(draftKey(w)).length && !view.literalSlash && /^\/(model|thinking)\s*$/.test((view.drafts[draftKey(w)] || '').trim()))
        return;
    if (['sign-in', 'sign-out', 'confirm-switch-core'].includes(action))
        kind = 'identity';
    else if (['create-work', 'start-work', 'start-import-open', 'confirm-stop', 'confirm-delete'].includes(action))
        kind = 'lifecycle';
    else if (['save-file', 'dirty-save', 'confirm-upload-overwrite', 'confirm-folder', 'confirm-transfer', 'confirm-file-delete', 'retry-selected-files', 'upload-input'].includes(action))
        kind = 'files';
    else if (['save-config', 'dirty-config-save', 'confirm-add-skill', 'apply-config', 'confirm-install', 'confirm-remove-package'].includes(action))
        kind = 'configuration';
    else if (action === 'service-action' || action === 'confirm-service-control') {
        if (action === 'service-action' && ['stop', 'remove'].includes(el.dataset.control || ''))
            return;
        kind = 'service';
    }
    else if (['new-session', 'send-message', 'retry-chat-submission', 'cancel-run', 'save-model', 'cancel-pi-request', 'retry-pi-request', 'save-session-name', 'confirm-delete-session', 'auto-name-session'].includes(action))
        kind = 'agent';
    else if (['confirm-import', 'download-work', 'prepare-export', 'export'].includes(action))
        kind = 'transfer';
    // Opening, filtering, and retrying observe the same Work/filter page.
    // Keep this key independent of the current Files selection or menu entry.
    if (['pi-requests', 'refresh-pi-requests', 'next-pi-requests'].includes(action)) {
        const serviceName = action === 'pi-requests' ? '' : requestList()?.serviceName || '';
        const resource = `requests:${JSON.stringify(serviceName)}`;
        return {
            key: `read:${w?.id || 'local'}:${resource}:pi-requests`,
            kind: 'read', work: w?.id, resource, action, label,
            target: `${w?.name || ''}${serviceName ? ` · ${serviceName}` : ''}`,
            anchor: focusKey(el),
            owner: el, view: location.hash, projected: true,
            sourceContext: `requests:${serviceName}`,
        };
    }
    // Service log entry points read the snapshot the bounded log area already owns,
    // so they register no action record and cannot lock their own trigger.
    const serviceAction = ['service-action', 'confirm-service-control', 'open-app', 'open-window', 'retry-service-entry', 'check-preview', 'select-service', 'open-controlled-service'].includes(action);
    const serviceId = el.dataset.serviceId || el.dataset.id || view.data.serviceId || view.service;
    const servicePort = action === 'select-service' ? w?.services.find(service => service.id === serviceId)?.ports[0] : Number(el.dataset.port) || view.port;
    const requestAction = ['pi-request-detail', 'next-pi-evidence', 'cancel-pi-request', 'retry-pi-request'].includes(action);
    const fallbackResource = requestAction ? `request:${el.dataset.id || activeRequests()?.detail?.id || ''}` : ['save-session-name', 'confirm-delete-session', 'auto-name-session', 'check-session-operation'].includes(action) ? `session:${JSON.stringify(el.dataset.session || view.data.sessionId || '')}` : action === 'refresh-temporary-cleanups' ? `cleanup:${el.dataset.kind}:${el.dataset.ref}` : action === 'confirm-import' ? adapter.inspectionTransfer : ['retry-conversation', 'load-earlier-history', 'reload-history', 'check-active-run'].includes(action) ? el.dataset.session || view.session : action === 'refresh-files' ? view.file || view.path : action === 'create-work' ? view.createName.trim() : kind === 'lifecycle' || action === 'settings' ? w?.id : serviceAction ? `service:${serviceId}${kind === 'service' ? '' : `:${servicePort}`}` : el.dataset.path || el.dataset.id || view.data.serviceId || view.data.paths || (action === 'confirm-folder' ? joinPath(view.path, view.formName) : view.file || view.path);
    const resource = action === 'recheck-run-history' ? runHistoryResource(el.dataset.runId || '', el.dataset.session || '') : action === 'cancel-run' ? `run:${el.dataset.runId || ''}` : ['save-config', 'dirty-config-save', 'apply-config'].includes(action) ? 'configuration' : action === 'confirm-add-skill' ? `skill:${el.dataset.id || view.addSkillSelected.join(',') || view.addSkillDirectory?.name || ''}` : ['settings-skill', 'settings-file'].includes(action) ? `skill:${el.dataset.skill || view.settingsSkill}:${el.dataset.path || ''}` : fileActionResource(action, view.file, fallbackResource);
    const key = `${kind}:${w?.id || 'local'}:${resource}:${action}`;
    const chatAction = ['new-session', 'send-message', 'retry-chat-submission', 'cancel-run', 'resume-run', 'check-session-model', 'save-model', 'retry-conversation', 'load-earlier-history', 'reload-history'].includes(action);
    const anchor = `${el.closest('#task-inspector') ? '#task-inspector ' : el.closest('#modal') ? '#modal ' : ''}${focusKey(el)}`;
    return { key, kind, work: w?.id, resource, action, label, target: action === 'create-work' ? view.createName || t('target.newWork') : chatAction ? w?.name || t('target.chat') : `${w?.name || adapter.state.core.address || (adapter.hosted ? t('target.server') : t('target.localCli'))}${resource && resource !== w?.id ? ` · ${resource === 'configuration' ? t('settings.title') : resource}` : ''}`,
        anchor, owner: el, view: location.hash, origin: view.file || view.path, sourceContext: `${view.tab}:${view.session}:${view.modal}` };
}
async function dispatchAction(el, perform, intent = actionIntent(el)) {
    if (el.getAttribute?.('aria-disabled') === 'true')
        return;
    if (el.dataset.menuEpoch && Number(el.dataset.menuEpoch) !== adapter.identityEpoch)
        return;
    if (['work-header', 'agent'].includes(el.dataset.menuScope || '') && el.dataset.id !== current()?.id)
        return;
    const skillMenu = el.closest('.skill-menu');
    if (skillMenu && (Number(skillMenu.dataset.menuEpoch) !== adapter.identityEpoch || skillMenu.dataset.menuWork !== current()?.id || skillMenu.dataset.menuSkill !== el.dataset.id))
        return;
    // Publishing local feedback can reconcile this button before the action runs.
    // Bind the clicked action and its explicit object IDs before that render.
    const action = el.dataset.action || '', target = el.cloneNode(false);
    if (el.closest('#task-inspector')) {
        target.dataset.taskChoice = String(taskChoice);
        const task = activeTaskInspection();
        const workId = task?.data.workId || (task?.name === 'operation' ? adapter.getOperation(task.data.id)?.workId : '');
        if (workId && !target.dataset.workId && !target.dataset.id)
            target.dataset.workId = workId;
    }
    const requestEntry = action === 'pi-requests' && el.dataset.menuScope === 'agent' ? '#agent-command-mount [data-action="agent-menu"]' : undefined;
    const navigationFocus = ['tab-Services', 'tab-Files', 'settings'].includes(action) && document.activeElement === el, focusEpoch = adapter.identityEpoch;
    const saveFocus = document.activeElement === el && el.closest('.settings-savebar') ? view.settingsTab : undefined;
    const skillFocus = document.activeElement === el && el.closest('[data-skill-objects]') && view.config
        ? { draft: view.config, name: el.dataset.skill || settingsSkillName(view.config), selector: focusKey(el) } : null;
    const execute = perform ?? ((record) => handleAction(action, target, record, requestEntry, el));
    if (!intent) {
        await execute();
        return;
    }
    if (intent.action === 'create-work' && createSubmissionBlocked(actions.records.values(), view.createName)) {
        controlFeedback.set(el, new LocalizedMessage('action.createBlocked'), 'warning');
        return;
    }
    if (intent.work && intent.kind === 'lifecycle' && exportFlows.workControlBlocked(intent.work)) {
        controlFeedback.set(localTrigger(el), new LocalizedMessage('action.lifecycleBlocked'), 'warning');
        return;
    }
    if (intent.work && ['export', 'prepare-export'].includes(intent.action || '') && exportWorkConflict(actions.records.values(), intent.work)) {
        controlFeedback.set(localTrigger(el), new LocalizedMessage('action.exportBlocked'), 'warning');
        return;
    }
    const conflict = actions.conflict(intent);
    if (conflict) {
        controlFeedback.set(localTrigger(el), new LocalizedMessage('action.conflict', { target: conflict.target, phase: String(conflict.phase) }), 'warning');
        return;
    }
    const record = actions.begin(intent);
    try {
        await execute(record);
        actions.finish(record);
    }
    catch (error) {
        if (!(error instanceof ViewChanged)) {
            const unknown = record.blocked;
            actions.fail(record, error);
            record.blocked ||= unknown;
            reviewReadyImport();
        }
        else
            actions.finish(record);
        if (record.action === 'create-work' && record.token < latestCreateToken)
            throw new ViewChanged();
        throw error;
    }
    finally {
        if (record.work && actions.current(record) && ['files', 'configuration'].includes(record.kind))
            adapter.uploadProgress.delete(record.work);
        // A read lock can blur its button. Restore only the still-selected original navigation.
        if (navigationFocus && focusEpoch === adapter.identityEpoch && actions.current(record) && current()?.id === record.work && !view.modal) {
            const active = document.activeElement;
            const button = [...root.querySelectorAll(`#desktop-sidebar [data-action="${action}"].active, .work-tabs [data-action="${action}"].active`)]
                .find(candidate => !candidate.disabled && !candidate.closest('[inert]') && candidate.getClientRects().length > 0);
            if (button && (active === document.body || active === root))
                button.focus({ preventScroll: true });
        }
        if (saveFocus && saveFocus === view.settingsTab && focusEpoch === adapter.identityEpoch &&
            current()?.id === record.work && record.view === location.hash && actions.current(record) && !view.modal &&
            (document.activeElement === document.body || document.activeElement === root)) {
            const control = root.querySelector(`.settings-savebar [data-action="${action}"]:enabled`)
                ?? root.querySelector('.settings-savebar [data-action="refresh-config"]:enabled');
            control?.focus({ preventScroll: true });
        }
        if (skillFocus && view.config === skillFocus.draft && focusEpoch === adapter.identityEpoch &&
            current()?.id === record.work && record.view === location.hash && actions.current(record) && !view.modal &&
            settingsSkillName(view.config) === skillFocus.name && (document.activeElement === document.body || document.activeElement === root)) {
            focusSkillControl(root, `[data-skill-objects] ${skillFocus.selector}[aria-current=true]`);
        }
    }
}
function reviewReadyImport() {
    const context = adapter.inspectionContext;
    if (!context?.ready || context.importState !== 'unsubmitted' || adapter.inspectionTransfer !== context.id)
        return;
    for (const record of actions.records.values())
        if (record.action === 'confirm-import' && record.resource === context.id && record.blocked)
            actions.review(record);
}
function progressText(progress) {
    const total = typeof progress.total === 'number' && Number.isFinite(progress.total) && progress.total > 0 ? progress.total : undefined;
    return `${esc(progress.phase)}${progress.transferred !== undefined ? ` · ${esc(progress.transferred)}${total ? ` / ${total}` : ''} ${t('progress.bytes')}` : ''}${total ? `<progress value="${Math.min(progress.transferred || 0, total)}" max="${total}" aria-label="${esc(t('progress.transferBytes'))}"></progress>` : ''}`;
}
/** Transfer phases are protocol values; only the presentation is localized. */
const importStageKeys = {
    receiving: 'import.stage.receiving', validating: 'import.stage.validating', uploading: 'import.stage.forwarding', submitting: 'import.stage.submitting',
};
function importStage(phase) {
    const key = importStageKeys[phase];
    return key ? t(key) : esc(phase);
}
/**
 * Only the browser's own receive phase has a trustworthy completed/total pair.
 * Checking, forwarding to Core, submitting and observation stay unquantified so
 * a finished transfer is never presented as a finished import.
 */
function importTransferMarkup() {
    const progress = adapter.transferProgress;
    if (!progress)
        return '';
    if (progress.error)
        return feedback(esc(progress.error), 'warning');
    const transferPhase = String(progress.phase || '');
    // A verified package is reported by the result section, not as a pending stage.
    if (transferPhase === 'ready' || transferPhase === 'accepted')
        return '';
    const total = typeof progress.total === 'number' && Number.isFinite(progress.total) && progress.total > 0 ? progress.total : undefined;
    const known = typeof progress.transferred === 'number' && Number.isFinite(progress.transferred) && progress.transferred >= 0 ? progress.transferred : undefined;
    const stage = pendingStatus(importStage(transferPhase), 'work-file-input');
    if (transferPhase === 'receiving' && known !== undefined && total !== undefined) {
        const completed = Math.min(known, total);
        return feedback(`${stage}<span class="import-transfer-bytes">${formatBytes(completed)} / ${formatBytes(total)} · ${formatPercent(completed, total)}</span><progress value="${completed}" max="${total}" aria-label="${esc(t('progress.transferBytes'))}"></progress>`);
    }
    if (transferPhase === 'receiving' && known !== undefined)
        return feedback(`${stage}<span class="import-transfer-bytes">${formatBytes(known)}</span>`);
    return feedback(stage);
}
/** Concise verified-package facts. No raw inspection object is ever rendered. */
function importResultMarkup() {
    const inspection = adapter.inspection;
    if (!inspection)
        return '';
    const counts = inspection.counts && typeof inspection.counts === 'object' ? inspection.counts : {};
    const bindings = inspection.bindingRequirements && typeof inspection.bindingRequirements === 'object' ? inspection.bindingRequirements : {};
    const models = Array.isArray(bindings.models) ? bindings.models.length : 0;
    const secrets = Array.isArray(bindings.secrets) ? bindings.secrets.length : 0;
    const rows = [];
    const source = typeof inspection.sourceName === 'string' ? inspection.sourceName.trim() : '';
    if (source)
        rows.push(`<dt>${t('import.summaryName')}</dt><dd>${esc(source)}</dd>`);
    if (typeof inspection.size === 'number' && Number.isFinite(inspection.size))
        rows.push(`<dt>${t('import.summarySize')}</dt><dd>${formatBytes(inspection.size)}</dd>`);
    if (typeof counts.entries === 'number' && Number.isFinite(counts.entries))
        rows.push(`<dt>${t('import.summaryEntries')}</dt><dd>${formatNumber(counts.entries)}</dd>`);
    if (typeof counts.packages === 'number' && Number.isFinite(counts.packages) && counts.packages > 0)
        rows.push(`<dt>${t('import.summaryPackages')}</dt><dd>${formatNumber(counts.packages)}</dd>`);
    // WSNAP-002: the offline summary states model and external credential needs.
    if (models)
        rows.push(`<dt>${t('import.summaryModels')}</dt><dd>${formatNumber(models)}</dd>`);
    if (secrets)
        rows.push(`<dt>${t('import.summarySecrets')}</dt><dd>${formatNumber(secrets)}</dd>`);
    return `<section class="import-result">${feedback(adapter.hosted ? t('import.verifiedServer') : t('import.verifiedLocal'), "success")}${rows.length ? `<dl class="import-facts">${rows.join('')}</dl>` : ''}<p class="muted">${icon("lock", ICON.inline)} ${t('import.note')}</p></section>`;
}
function uploadProgressMarkup() {
    const work = current(), progress = work && adapter.uploadProgress.get(work.id);
    if (!progress)
        return '';
    const waiting = !progress.error && !['failed', 'unknown', 'ready', 'succeeded', 'delivered'].includes(String(progress.phase).toLowerCase());
    return feedback(`${waiting ? pendingStatus(String(progress.phase), 'upload-input confirm-upload-overwrite confirm-install') : ''}${esc(progress.path)}${progress.count ? ` · ${t('progress.fileOf', { index: progress.index, count: progress.count })}` : ''} · ${progressText(progress)}`);
}
/**
 * Files upload feedback belongs to the existing file-actions trigger: the same
 * fixed 40px box carries a ring while real bytes are known and dots otherwise,
 * and one accessible name states the file, count and confirmed bytes. The
 * on-demand disclosure is the same trigger, so the toolbar and file rows never
 * move — and the file menu stays openable throughout.
 */
function filesUploadState() {
    const work = current();
    if (!work)
        return;
    const progress = adapter.uploadProgress.get(work.id);
    return progress?.scope === 'files' ? progress : undefined;
}
function currentFileDropTarget() {
    const work = current();
    if (!work || route()[0] !== 'work' || view.tab !== 'Files' || view.file || view.layout === 'chat-only')
        return;
    return { epoch: adapter.identityEpoch, workId: work.id, directory: view.path, view: viewKey() };
}
function fileDropUnavailable(target) {
    const work = adapter.getWork(target.workId);
    const directory = adapter.directories.get(`${target.workId}:${target.directory}`);
    if (!work || !adapter.state.signedIn || adapter.coreGate.blocked || !adapter.project(work).usable ||
        !directory?.checkedAt || !!directory.error || !!view.modal)
        return true;
    return !!actions.conflict({ key: 'file-drop-check', action: 'upload-input', kind: 'files', work: target.workId,
        resource: target.directory, label: '', target: '' });
}
function syncFileDropOverlay() {
    const overlay = root.querySelector('[data-file-drop-overlay]');
    if (!fileDropTarget) {
        if (overlay)
            overlay.hidden = true;
        return;
    }
    const currentTarget = currentFileDropTarget();
    if (!currentTarget || !sameFileDropTarget(fileDropTarget, currentTarget) || fileDropUnavailable(currentTarget) || !overlay) {
        fileDropTarget = undefined;
        fileDropInvalidated = true;
        if (overlay)
            overlay.hidden = true;
        return;
    }
    const path = overlay.querySelector('[data-file-drop-path]');
    if (path)
        path.textContent = fileDropTarget.directory;
    // A long directory can extend well beyond the scrolling panel. Keep the
    // message inside its visible portion instead of centering it far offscreen.
    const area = overlay.closest('[data-file-drop-area]');
    const panel = area?.closest('#workspace-main');
    if (area && panel) {
        const box = area.getBoundingClientRect(), viewport = panel.getBoundingClientRect();
        const top = Math.max(0, viewport.top - box.top, -box.top) + 12;
        const bottom = Math.max(0, box.bottom - Math.min(viewport.bottom, innerHeight)) + 12;
        overlay.style.top = `${top}px`;
        overlay.style.bottom = `${bottom}px`;
    }
    overlay.hidden = false;
}
function clearFileDrop(resetInvalidated = true) {
    fileDropTarget = undefined;
    if (resetInvalidated)
        fileDropInvalidated = false;
    const overlay = root.querySelector('[data-file-drop-overlay]');
    if (overlay)
        overlay.hidden = true;
}
function uploadTriggerLabel(progress) {
    if (!progress)
        return t('files.moreActions');
    const total = typeof progress.total === 'number' && Number.isFinite(progress.total) && progress.total > 0 ? progress.total : undefined;
    const bytes = progress.transferred !== undefined ? ` · ${progress.transferred}${total ? ` / ${total}` : ''} ${t('progress.bytes')}` : '';
    return t('files.uploadProgressLabel', {
        name: progress.path || t('progress.transferBytes'),
        phase: String(progress.phase),
        index: progress.index ?? 1,
        count: progress.count ?? 1,
        bytes,
    }).replace(/\s+/g, ' ').trim();
}
function uploadTriggerMarkup(progress) {
    const total = typeof progress.total === 'number' && Number.isFinite(progress.total) && progress.total > 0 ? progress.total : undefined;
    const sent = typeof progress.transferred === 'number' ? progress.transferred : 0;
    const ratio = total ? Math.max(0, Math.min(1, sent / total)) : undefined;
    const settled = !!progress.error || ['failed', 'unknown', 'ready', 'succeeded', 'delivered'].includes(String(progress.phase).toLowerCase());
    return `<span class="pending-icon-slot" aria-hidden="true">${settled ? icon('more', ICON.control) : ratio === undefined ? pendingDots() : `<span class="upload-ring" style="--upload-ratio:${ratio.toFixed(3)}"></span>`}</span>`;
}
/**
 * On-demand transfer facts for the trigger above. It is a disclosure, not a
 * banner: it never enters the toolbar flow, so neighbouring controls and the
 * file list keep their positions while the transfer runs.
 */
function uploadDetailMarkup(progress) {
    const waiting = !progress.error && !['failed', 'unknown', 'ready', 'succeeded', 'delivered'].includes(String(progress.phase).toLowerCase());
    const total = typeof progress.total === 'number' && Number.isFinite(progress.total) && progress.total > 0 ? progress.total : undefined;
    const bytes = progress.transferred !== undefined
        ? `${esc(progress.transferred)}${total ? ` / ${esc(total)}` : ''} ${t('progress.bytes')}`
        : '';
    return `<details class="file-upload-details"><summary>${t('files.uploadDetails')}</summary><p>${esc(progress.path || '')}${progress.count ? ` · ${t('progress.fileOf', { index: progress.index, count: progress.count })}` : ''}</p><p>${waiting ? pendingStatus(String(progress.phase)) : ''}${bytes}</p>${total ? `<progress value="${Math.min(progress.transferred || 0, total)}" max="${total}" aria-label="${esc(t('progress.transferBytes'))}"></progress>` : ''}</details>`;
}
const controlFeedback = new ControlFeedback(() => render(), name => icon(name, ICON.inline));
const feedbackIdentity = () => String(adapter.identityEpoch);
const chatRunFeedback = new ChatRunFeedback();
function retainAcceptedChatRun(work, session, run, epoch) {
    if (epoch !== adapter.identityEpoch)
        return;
    chatRunFeedback.setIdentity(String(epoch));
    chatRunFeedback.accept({ identity: String(epoch), work, session, run });
}
function observedRunProblems(work, session) {
    if (work.accessRevoked)
        return [];
    return chatRunFeedback.problems(work.id, session);
}
const actionOperationOwners = new WeakMap();
function retainOperationFeedback(record, operation) {
    if (!actions.current(record) || record.action !== 'confirm-import')
        return;
    actionOperationOwners.set(record, { identity: feedbackIdentity(), generation: `${record.generation}:${record.token}`, operationId: operation.id, workId: operation.workId, kind: operation.kind });
}
let routeLoad = 0;
const workReadErrors = new Map();
const settingsSaveReadback = new SettingsSaveReadback();
let signOutProblem;
const sessionRecoveryProblems = new Map();
const fileDropProblems = new Map();
const fileResultEvidence = new Map();
const filesFeedbackKey = (work, path) => JSON.stringify([work, path]);
/** Confirmed mutations keep their receipt while their original GET recovers. */
function syncFeedbackRecovery() {
    chatRunFeedback.setIdentity(feedbackIdentity());
    chatRunFeedback.observe(target => adapter.getRunFeedback(target.work, target.session, target.run), target => adapter.forgetRunFeedback(target.work, target.session, target.run));
    for (const record of actions.records.values()) {
        if (record.refresh !== 'failed' || !actions.current(record))
            continue;
        const work = record.work ? adapter.getWork(record.work) : undefined;
        const owner = actionOperationOwners.get(record);
        const recovered = () => {
            const original = record.work ? adapter.getWork(record.work) : undefined;
            if (settingsSaveReadback.recovered(record, {
                identity: feedbackIdentity(), workId: original?.id,
                reading: !!original?.resourceLoading?.configuration, error: original?.resourceErrors?.configuration,
                readRevision: original?.configurationReadRevision,
            }, actions.current(record)))
                return true;
            return !!owner && importReadbackRecovered(owner, adapter.getOperation(owner.operationId), record, {
                identity: feedbackIdentity(), currentRecord: actions.current(record),
                synchronizationPending: adapter.workSynchronizationPending(owner.workId),
                work: adapter.getWork(owner.workId), worksCheckedAt: adapter.worksChecked,
                worksError: adapter.worksError, worksLoading: adapter.worksLoading,
            });
        };
        if (recovered())
            queueMicrotask(() => { if (recovered())
                actions.retireConfirmedRefresh(record); });
        else if (record.kind === 'files' && !['save-file', 'dirty-save'].includes(record.action || '') && work && !!record.result && record.refreshFailedAt !== undefined && record.origin) {
            const path = record.origin;
            const directory = adapter.directories.get(`${work.id}:${path}`);
            if (directory?.checkedAt && !directory.error && !directory.loading && Date.parse(directory.checkedAt) > record.refreshFailedAt) {
                queueMicrotask(() => {
                    if (directory === adapter.directories.get(`${work.id}:${path}`) && !directory.error && !directory.loading)
                        actions.retireConfirmedRefresh(record);
                });
            }
        }
    }
}
let lastFocus = null;
let pendingNav = null;
let sourceGuardReturn;
/** The request inspector a Files target was opened from, so Back can restore it. */
let fileSourceReturn;
let composition = false;
let lastRoute = "";
const route = () => {
    const destination = desktopDestination(new URL(location.href));
    return destination.kind === 'core' && destination.pathname !== '/setup' ? ['core'] : destination.kind === 'route' ? destination.parts : ['works'];
};
const current = () => adapter.getWork(route()[1] || "");
const activeService = (w) => w.services.find((s) => s.id === view.service) ||
    w.services.find((s) => s.enabled && s.observed === "Ready" && s.ports.length) ||
    w.services[0];
const unavailable = () => ["core-offline", "cli-closed"].includes(adapter.state.scenario) || !adapter.state.signedIn || adapter.state.sessionState === 'unavailable';
const dirty = () => view.file && view.fileDraft !== view.fileOriginal;
function localTrigger(element) {
    const scope = element.dataset.menuScope;
    const id = element.dataset.id;
    if (scope === 'work-row' || scope === 'work-header')
        return (id && menuEntryForWork(element, id)) || element;
    if (scope === 'agent')
        return root.querySelector('#agent-command-mount [data-action="agent-menu"]') || element;
    return element;
}
function controlError(owner, epoch, error) {
    if (epoch !== adapter.identityEpoch || error instanceof ViewChanged ||
        [...actions.records.values()].some(record => record.owner === owner && record.error))
        return;
    controlFeedback.set(localTrigger(owner), () => describeError(error), 'error');
}
function navigate(hash) {
    const go = () => {
        location.hash = hash;
    };
    if (dirty()) {
        pendingNav = go;
        openModal("dirty-file");
        return;
    }
    if (settingsNeedGuard()) {
        pendingNav = go;
        openModal("dirty-settings");
        return;
    }
    go();
}
const workSelections = new Map();
let selectionWorkId = '', fileChoice = 0, filesRestoreNotice = '';
let pendingWorkArea;
function workAreaPending(workId) {
    const r = route();
    if (r[0] !== 'work' || r[1] !== workId || r[2])
        return false;
    if (pendingWorkArea?.workId === workId)
        return pendingWorkArea.choice === areaChoice;
    return selectionWorkId !== workId && !workSelections.has(workId);
}
function rememberWork() {
    if (selectionWorkId && !workAreaPending(selectionWorkId) && adapter.getWork(selectionWorkId))
        workSelections.set(selectionWorkId, {
            area: view.tab, path: view.path, file: view.file,
            service: view.service, port: view.port, session: view.session,
        });
}
async function restoreFiles(w, previous, valid) {
    const choice = fileChoice, area = areaChoice;
    const currentSelection = () => valid() && choice === fileChoice && area === areaChoice && view.tab === 'Files';
    let path = previous.path;
    while (currentSelection()) {
        try {
            await adapter.loadDirectory(w.id, path);
        }
        catch (error) {
            if (!currentSelection())
                return;
            if (missingFileTarget(error.httpStatus) && path !== '/') {
                path = parentDirectory(path);
                continue;
            }
            filesRestoreNotice = t('restore.folderFailed', { error: error instanceof Error ? error.message : String(error) });
            render();
            return;
        }
        if (!currentSelection())
            return;
        view.path = path;
        if (path !== previous.path)
            filesRestoreNotice = t('restore.folderMoved', { path });
        if (previous.file && path === previous.path) {
            try {
                await openFile(w, previous.file);
            }
            catch (error) {
                if (!valid() || area !== areaChoice || view.tab !== 'Files' || error instanceof ViewChanged)
                    return;
                filesRestoreNotice = t('restore.fileFailed', { error: error instanceof Error ? error.message : String(error) });
            }
        }
        if (valid())
            render();
        return;
    }
}
function draftKey(w, session = view.session) {
    return `${w.id}:${session || "new"}`;
}
function imageDraftMarkup(w, key) {
    const images = imageDrafts.get(key), reason = images.length ? adapter.imageInputReason(w.id, view.session) : '';
    return `${images.length ? `<div class="chat-image-drafts">${images.map(image => `<div class="chat-image-draft"><img src="${esc(image.url)}" alt="${esc(image.name)}"><span>${esc(image.name)}${image.reading ? pendingStatus(t('image.checking')) : ''}</span>${btn(t('image.remove'), 'remove-chat-image', 'small', `data-id="${esc(image.id)}" aria-label="${esc(t('image.removeAria', { name: image.name }))}"`)}</div>`).join('')}</div>` : ''}${reason ? feedback(adapter.imageCapabilities.get(w.id)?.loading ? pendingStatus(reason, 'check-image-support') : esc(reason), 'warning', adapter.imageCapabilities.get(w.id)?.error ? btn(t('image.checkSupport'), 'check-image-support', 'small') : '') : ''}${imageDraftErrors.get(key)?.message ? feedback(esc(imageDraftErrors.get(key).message), 'warning') : ''}`;
}
async function addChatImages(files) {
    const w = current();
    if (!w)
        return;
    const key = draftKey(w), epoch = adapter.identityEpoch, origin = location.hash, session = view.session, selection = imageSelection;
    const valid = () => epoch === adapter.identityEpoch && origin === location.hash && selection === imageSelection && (!session || view.session === session);
    imageDraftErrors.set(key, { message: '' });
    const errors = await imageDrafts.add(key, files, valid);
    if (valid()) {
        imageDraftErrors.set(key, { message: errors.join(' ') });
        render();
    }
}
function historyImageMarkup(w, session, run, image) {
    const key = adapter.historyImageKey(w.id, session, run, image.imageIndex), state = adapter.imageLoads.get(key);
    const attrs = `data-work="${esc(w.id)}" data-session="${esc(session)}" data-run="${esc(run)}" data-index="${esc(image.imageIndex)}"`;
    return `<div class="chat-history-image" data-history-image ${attrs}>${state?.phase === 'ready' ? `<button data-action="preview-chat-image" ${attrs} aria-label="${esc(t('image.viewAria', { index: image.imageIndex + 1 }))}"><img src="${esc(state.url)}" alt="${esc(t('image.sentAlt', { index: image.imageIndex + 1 }))}" loading="lazy"></button>` : state?.phase === 'error' ? `${feedback(esc(state.error), 'warning')}${btn(t('image.retry'), 'retry-chat-image', 'small', attrs)}` : pendingStatus(t('image.loading'), 'retry-chat-image')}</div>`;
}
const workRouteReadFailures = new Map();
function currentWorkReadFailure(work) {
    return work && !work.accessRevoked && work.id === current()?.id ? workRouteReadFailures.get(work.id) : undefined;
}
function menuEntryForWork(element, workId) {
    const scope = element.dataset.menuScope;
    if (scope !== 'work-row' && scope !== 'work-header')
        return undefined;
    return root.querySelector(`[data-work-command="${scope === 'work-row' ? 'row' : 'header'}"][data-work-id="${CSS.escape(workId)}"] [data-action="work-menu"]`) ?? undefined;
}
function workMenuLauncher(workId) {
    return root.querySelector(`#work-command-header-${CSS.escape(workId)} [data-action="work-menu"]`) ?? undefined;
}
async function openWork(w, record) {
    await guard(async () => {
        rememberWork();
        view.modal = '';
        modalChoice++;
        history.pushState(null, '', location.pathname + location.search + `#/work/${encodeURIComponent(w.id)}`);
        lastRoute = location.hash;
        if (record)
            record.view = location.hash;
        await loadRoute(record ? { launcher: record.owner } : undefined);
    });
}
function currentNameError() {
    const failure = view.modalNameError;
    const name = (view.modal === 'import' ? view.importName : view.createName).trim();
    return failure && failure.name === name ? failure.message : '';
}
function nameFieldError(id, importing = false) {
    const message = currentNameError();
    return message ? alertMarkup('error', esc(message) + (importing ? esc(t('name.leaveBlank')) : ''), { id, classes: 'name-field-error field-alert' }) : '';
}
function clearNameFieldError(renderNow = true) {
    if (!view.modalNameError)
        return;
    for (const [key, record] of actions.records) {
        if (!record.pending && !record.blocked && record.error === view.modalNameError.message && record.action === (view.modal === 'import' ? 'confirm-import' : 'create-work'))
            actions.records.delete(key);
    }
    view.modalNameError = null;
    view.modalError = '';
    if (renderNow)
        render();
}
function importNameFeedback(op) {
    if (operationKind(op.checkedKind || op.kind) !== 'transfer:import')
        return '';
    const name = op.importName || adapter.getWork(op.workId)?.name;
    if (!name)
        return `<div class="import-name-feedback">${feedback(t('import.nameUnconfirmed'))}</div>`;
    const title = op.state === 'succeeded' ? t('import.importedAs') : t('import.nameSelected');
    const renamed = op.importSourceName && op.importSourceName !== name;
    return `<div class="import-name-feedback">${feedback(`${t('import.titleLine', { title, name: `<strong>${esc(name)}</strong>` })}${renamed ? `<p>${t('import.renamed', { source: `<strong>${esc(op.importSourceName)}</strong>` })}</p>` : ''}`)}</div>`;
}
let overlayAnchor = "";
let overlayContext = "";
let overlayOpening = false;
let serviceListScroll = 0;
let requestNavigation;
function activeRequests() {
    const navigation = requestNavigation;
    return adapter.state.signedIn && navigation?.epoch === adapter.identityEpoch && navigation.route === location.hash && navigation.workId === current()?.id ? navigation : undefined;
}
function requestList() {
    const navigation = activeRequests();
    return navigation && !navigation.detail ? navigation.list : undefined;
}
/** A page observation may finish in the adapter after its inspector has moved on. */
async function readRequestPage(workId, serviceName, record, more = false) {
    const navigation = activeRequests();
    const list = requestList();
    const selected = () => navigation?.workId === workId && activeRequests() === navigation
        && requestList() === list && list?.serviceName === serviceName && (!record || actions.current(record));
    const discardStale = () => {
        if (selected())
            return;
        if (record)
            actions.discardRead(record);
        throw new ViewChanged();
    };
    try {
        await adapter.loadRequests(workId, serviceName, more);
    }
    catch (error) {
        discardStale();
        throw error;
    }
    discardStale();
}
let sessionInitialFocus;
function openModal(name, data = {}, launcher) {
    if (isTaskInspector(name)) {
        openTaskInspector(name, data, launcher);
        return;
    }
    if (name === 'import') {
        if (adapter.prepareNewImport()) {
            view.importName = '';
            view.inspectFilename = '';
            view.inspected = false;
            view.inspectActual = false;
        }
        else
            adapter.resumeImportObservation();
    }
    fileActionsContext = '';
    const sourceFocus = launcher ?? (document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null);
    const existing = root.querySelector('#modal');
    if (!existing?.contains(sourceFocus))
        overlayAnchor = focusKey(sourceFocus) || focusReturn;
    if (['service-picker', 'service-details'].includes(name) && root.querySelector('#service-select'))
        overlayAnchor = '#service-select';
    if (name === 'chat-response-settings')
        overlayAnchor = data.entry || '#response-settings-trigger';
    overlayContext = `${adapter.identityEpoch}:${location.hash}:${view.tab}:${view.path}`;
    if (name === 'service-details' && data.fromPicker === 'true') {
        const list = root.querySelector('#modal .service-picker-list');
        if (list)
            serviceListScroll = list.scrollTop;
    }
    modalChoice++;
    sessionInitialFocus = undefined;
    lastFocus = sourceFocus;
    view.modal = name;
    view.data = data;
    view.modalError = "";
    view.modalNameError = null;
    if (name !== 'work-read-alert') {
        view.formName = name === 'session-rename' ? data.name || '' : '';
        view.formDestination = view.path;
        view.formOverwrite = false;
        fileAttempt = undefined;
        modalTransfers = [];
        view.deleteConfirmed = false;
    }
    overlayOpening = true;
    try {
        render();
    }
    finally {
        overlayOpening = false;
    }
    const panel = root.querySelector('#modal');
    if (overlayRole(name) === 'menu')
        panel?.querySelector('[role=menuitem]:not([disabled])')?.focus({ preventScroll: true });
    else if (overlayRole(name) === 'drawer')
        panel?.querySelector('[data-action=close-modal]')?.focus({ preventScroll: true });
    else if (name === 'sessions' && panel) {
        const selected = panel.querySelector('[role=option][aria-selected=true]:not([disabled])');
        const fallback = panel.querySelector('[role=option]:not([disabled])') || panel.querySelector('[data-action=new-session]:not([disabled])') || panel.querySelector('[data-action=close-modal]');
        (selected || fallback)?.focus();
        if (!selected && fallback && document.activeElement === fallback) {
            const pending = sessionInitialFocus = { choice: modalChoice, fallback };
            panel.addEventListener('focusin', event => { if (sessionInitialFocus === pending && event.target !== fallback)
                sessionInitialFocus = undefined; });
        }
    }
    else if (name === 'session-rename') {
        const input = panel?.querySelector('#session-name');
        input?.focus();
        input?.select();
    }
    // Reopening the import dialog (for example after signing in) must not leave
    // focus on the page behind it; a name field that is already focused wins.
    else if (name === 'import' && panel && !panel.contains(document.activeElement))
        (panel.querySelector('#import-name') || panel.querySelector('[data-action=close-modal]'))?.focus({ preventScroll: true });
    else if (name === 'service-details') {
        if (data.fromPicker === 'true') {
            const list = panel?.querySelector('.service-picker-list');
            if (list?.getClientRects().length)
                list.scrollTop = serviceListScroll;
            panel?.querySelector('#modal-title')?.focus({ preventScroll: true });
        }
        else
            panel?.querySelector('[data-action="service-action"]:not([disabled]), [data-action="refresh-logs"]')?.focus({ preventScroll: true });
    }
    else if (anchoredOverlay(name))
        panel?.querySelector('[aria-selected=true],button:not([disabled]),input:not([disabled]),summary')?.focus({ preventScroll: true });
}
function closeModal(restoreFocus = true) {
    if (!view.modal || (view.modal === 'add-skill' && view.addSkillSubmitting))
        return;
    if (languagePicker.isSubmenu)
        languagePicker.close();
    if (['session-rename', 'session-delete'].includes(view.modal) && Number(view.data.epoch) === adapter.identityEpoch && current()?.id === view.data.workId) {
        const workId = view.data.workId, sessionId = view.data.sessionId;
        modalChoice++;
        view.modal = 'sessions';
        view.data = { id: workId, sessionMenu: adapter.getWork(workId)?.sessions.some(s => s.id === sessionId) ? sessionId : '' };
        view.modalError = '';
        render();
        if (restoreFocus) {
            const trigger = root.querySelector(`#modal [data-action="toggle-session-menu"][data-session="${CSS.escape(sessionId)}"]`);
            (trigger || root.querySelector('#modal [role=option][aria-selected=true]') || root.querySelector('#modal [data-action=new-session]'))?.focus({ preventScroll: true });
        }
        return;
    }
    if (['dirty-file', 'dirty-settings'].includes(view.modal) && sourceGuardReturn) {
        const original = sourceGuardReturn;
        sourceGuardReturn = undefined;
        pendingNav = null;
        if (original.epoch === adapter.identityEpoch && original.route === location.hash) {
            modalChoice++;
            view.modal = original.modal;
            view.data = { ...original.data };
            view.modalError = '';
            render();
            root.querySelector(original.focus)?.focus({ preventScroll: true });
            return;
        }
    }
    const dialog = root.querySelector('#modal');
    const responseSettings = view.modal === 'chat-response-settings';
    const responseContext = responseSettings && chatSettingsContextCurrent();
    const source = view.data.source, oldFocus = lastFocus;
    const settingsEntry = ['skill-detail', 'add-skill'].includes(view.modal) ? overlayAnchor : '';
    const workAlertReturn = view.modal === 'work-read-alert' && current()?.id === view.data.workId ? workMenuLauncher(view.data.workId) : undefined;
    const selector = view.modal === 'work-read-alert' ? '' : settingsEntry || (responseSettings && responseContext ? source === 'command' ? '#composer' : view.data.entry || '#response-settings-trigger' : focusReturn);
    const caret = [Number(view.data.caretStart), Number(view.data.caretEnd)];
    if (responseSettings && pendingWebCommand && ['model', 'thinking'].includes(pendingWebCommand.kind) && !pendingWebCommand.pair)
        pendingWebCommand = undefined;
    if (view.modal === 'new-work' || view.modal === 'import')
        clearNameFieldError(false);
    if (view.modal === "import") {
        adapter.suspendImportObservation();
        void adapter.abandonInspection();
        importAwaitingName = false;
    }
    // Invalidate before closing native presentation; no exit snapshot or delayed callback owns focus.
    modalChoice++;
    view.modal = "";
    view.modalError = "";
    view.modalNameError = null;
    if (responseSettings)
        focusReturn = '';
    const restore = (continuing) => {
        const visible = (node) => !!node?.isConnected && !!node.getClientRects().length && !node.closest('[inert]') && !node.disabled;
        let target = visible(continuing || null) ? continuing : (selector ? root.querySelector(selector) : null);
        if (!visible(target) && visible(oldFocus))
            target = oldFocus;
        if (!visible(target) && visible(workAlertReturn ?? null))
            target = workAlertReturn;
        if (!visible(target))
            target = [...root.querySelectorAll('[data-action=account],[data-action=work-menu],[data-action^=tab-],[data-action=exit-service-focus],[data-action=service-focus],#composer')].find(visible) || null;
        if (target && target !== document.activeElement)
            target.focus({ preventScroll: true });
        if (!continuing && responseSettings && responseContext && source === 'command' && target instanceof HTMLTextAreaElement)
            target.setSelectionRange(caret[0], caret[1]);
    };
    if (dialog instanceof HTMLDialogElement && dialog.open)
        dialog.close();
    render();
    if (restoreFocus)
        restore();
}
const phase = (op) => `<div class="phase-track" role="status" aria-busy="${operationBusy(op)}"><div>${operationBusy(op) ? pendingStatus(t('phase.current', { phase: stateText(op.phase || op.state) })) : `<span>${op.state === 'succeeded' ? icon('check', ICON.inline) : icon('clock', ICON.inline)}</span>${t('phase.current', { phase: esc(stateText(op.phase || op.state)) })}`}</div></div>`;
function scenarioBar() { return ""; }
function brand() {
    return `<a href="#/works" class="brand" aria-label="${esc(t('brand.worksAria'))}"><img class="brand-logo" src="/desktop/piwork-logo.svg" alt="" width="40" height="40"><span class="brand-product">Desktop</span></a>`;
}
function canOpenCoreSettings() {
    return adapter.hosted && adapter.state.signedIn && adapter.state.core.role === 'admin';
}
let coreSettings;
let loadingCoreSettings;
let coreSettingsError = '';
let coreReturn;
root.addEventListener('click', event => {
    if (!coreSettings?.isCoreSettingsOpen() || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
        return;
    const brandLink = event.target.closest('.desktop-sidebar-brand');
    if (!brandLink || brandLink.closest('[inert]'))
        return;
    event.preventDefault();
    coreSettings.requestCoreSettingsExit('/#/works');
});
function syncCoreSettings() {
    if (!canOpenCoreSettings()) {
        coreSettings?.revokeCoreSettings();
        return;
    }
    const target = settingsLocation(new URL(location.href));
    if (!target || target.pathname === '/setup')
        return;
    const host = root.querySelector('#core-settings-mount');
    const nav = root.querySelector('#desktop-sidebar-slot');
    if (!host || !nav)
        return;
    if (coreSettings) {
        coreSettings.mountCoreSettings(host, { locale: languageChoices().find(choice => choice.selected)?.id, onReturn: (href, historyLeave) => {
                const fallback = coreReturn?.epoch === adapter.identityEpoch ? coreReturn.href : '/#/works';
                coreReturn = undefined;
                if (!historyLeave)
                    history.pushState(null, '', href || fallback);
                lastRoute = location.hash;
                const epoch = adapter.identityEpoch, origin = location.hash;
                void loadRoute().catch(error => reportInitializationFailure(error, epoch, origin));
                render();
            } });
        coreSettings.mountCoreSettingsNavigation(nav);
    }
    else if (!loadingCoreSettings && !coreSettingsError) {
        loadingCoreSettings = import('./core-settings/app.js').then(module => {
            coreSettings = module;
            syncCoreSettings();
        }).catch(error => {
            coreSettingsError = describeError(error);
            render();
        }).finally(() => { loadingCoreSettings = undefined; });
    }
}
function quickSetupLink() {
    if (!canOpenCoreSettings())
        return '';
    return `<a class="button quiet small" href="${settingsHref('/setup')}">${icon('settings', ICON.control)}<span>${esc(t('account.quickSetup'))}</span></a>`;
}
const accountMenuMount = '<span id="account-command-mount" data-ui-leaf></span>';
function topbar() {
    if (adapter.state.sessionState !== "ready")
        return `<header class="topbar">${brand()}<div class="topbar-right">${languageTrigger()}</div></header>`;
    return `<header class="topbar">${brand()}${view.modal !== 'connection' && route()[0] !== 'works' ? coreConnectionStatus() : ''}<div class="topbar-right">${!adapter.state.signedIn ? languageTrigger() : ''}${accountMenuMount}</div></header>`;
}
function defaultCorePreferences() {
    const p = adapter.preferences, blocked = ['saving', 'clearing', 'unconfirmed'].includes(p.phase);
    const pending = p.reading ? t('defaults.reading') : p.phase === 'saving' ? t('defaults.saving') : p.phase === 'clearing' ? t('defaults.restoring') : p.phase === 'loading' ? t('defaults.reading') : p.phase === 'unconfirmed' ? t('defaults.unconfirmed') : '';
    const control = (label, action, busy, disabled) => btn(`<span class="button-pending-content${busy ? ' is-pending' : ''}"><span>${esc(label)}</span>${busy ? `<span class="button-pending-indicator">${pendingDots()}</span>` : ''}</span>`, action, 'quiet small', `${disabled ? 'disabled' : ''} ${busy ? `aria-busy="true" data-pending-action="${action}" data-ui-tip="${esc(pending)}"` : ''}`);
    return `<section class="default-core-preferences" aria-label="${esc(t('defaults.aria'))}"><p class="muted">${t('defaults.currentConnection', { address: `<code>${esc(adapter.state.core.address)}</code>` })}</p><p>${t('defaults.savedDefault', { value: `<strong>${esc(p.confirmed ? p.coreUrl || t('defaults.notSet') : t('defaults.notRead'))}</strong>` })}</p><p class="muted">${t('defaults.help')}</p><div>${control(t('defaults.save'), 'save-default-core', p.phase === 'saving', blocked)}${control(t('defaults.restore'), 'clear-default-core', p.phase === 'clearing', blocked)}${control(t('defaults.read'), 'read-default-core', p.reading || p.phase === 'loading', ['saving', 'clearing', 'loading'].includes(p.phase) || p.reading)}</div>${p.phase === 'unconfirmed' || p.waiting ? `<p role="status" aria-live="polite">${esc(pending)}${p.waiting ? esc(t('defaults.stillWaiting')) : ''}</p>` : ''}${p.error ? `<p class="action-recovery" role="status">${esc(p.error)}</p>` : ''}<div class="preference-receipt" role="status">${esc(p.notice)}</div></section>`;
}
function coreConnectionStatus() {
    const check = adapter.connectionCheck;
    const error = adapter.statusReadError || check.error;
    if (error)
        return `<span class="muted" role="status">${t('conn.notConfirmed', { error: esc(error) })}</span>`;
    const label = check.waiting ? t('conn.stillChecking') : t('conn.checking');
    const pending = [...actions.records.values()].filter(record => record.pending && record.action === 'check-connection');
    const pendingKey = pending.length === 1 ? ` data-pending-key="${esc(pending[0].key)}"` : '';
    return `<span class="pending-icon-slot core-check-slot" ${check.checking ? `role="status" aria-busy="true" aria-label="${esc(label)}" data-ui-tip="${esc(label)}" data-pending-action="check-connection"${pendingKey}` : 'aria-hidden="true"'}>${check.checking ? '<i class="header-check-skeleton skeleton-fill" aria-hidden="true"></i>' : ''}</span>`;
}
function coreRuntimeUnavailable() { return adapter.status?.readiness?.available && adapter.status.readiness.value?.state === 'RUNTIME_UNAVAILABLE'; }
function coreRecovering() { return !adapter.connectionCheck.error && adapter.status.health?.available && adapter.status?.readiness?.available && adapter.status.readiness.value?.state === 'RECOVERING'; }
function worksConnectionTrigger() {
    const { health, readiness, service, files } = adapter.status;
    const check = adapter.connectionCheck;
    const [tone, mark, status] = check.checking ? ['checking', 'refresh', 'conn.checkingShort']
        : adapter.state.sessionState === 'unavailable' ? ['unknown', 'send-unknown', 'conn.unavailable']
            : adapter.statusReadError || check.error ? ['unknown', 'send-unknown', 'common.notConfirmed']
                : health?.available === false ? ['offline', 'close', 'conn.unreachable']
                    : !health?.available ? ['unknown', 'send-unknown', 'conn.notChecked']
                        : !readiness?.available || typeof readiness.value?.ready !== 'boolean' ? ['unknown', 'send-unknown', 'common.notConfirmed']
                            : coreRecovering() ? ['degraded', 'clock', 'conn.starting']
                                : readiness.value?.ready === false ? ['degraded', 'alert', coreRuntimeUnavailable() ? 'conn.runtimeUnavailable' : 'conn.runtimeNotReady']
                                    : !service?.available || !files?.available ? ['degraded', 'alert', 'connection.partial']
                                        : ['ready', 'check', 'conn.connected'];
    const label = esc(t('connection.summary', { status: t(status) }));
    return btn(`<span class="works-core-glyph" aria-hidden="true">${icon('server', ICON.control)}<span class="works-core-mark">${icon(mark, CORE_STATUS_MARK_SIZE)}</span></span>`, 'connection', 'icon-button quiet works-core-trigger', `id="works-core-trigger" aria-label="${label}" data-ui-tip="${label}" data-state="${tone}" ${check.checking ? 'aria-busy="true"' : ''}`);
}
function worksConnectionPanel() {
    const { health, readiness, service, files } = adapter.status;
    const check = adapter.connectionCheck;
    const busy = check.checking || [...actions.records.values()].some(record => actions.current(record) && record.action === 'check-connection' && record.pending);
    const error = adapter.statusReadError || check.error;
    const rows = [
        { id: 'core', name: 'term.core', state: health, result: health?.available === false ? 'conn.unreachable' : undefined },
        { id: 'runtime', name: 'term.runtime', state: readiness, result: !readiness?.available || typeof readiness.value?.ready !== 'boolean' ? 'common.notConfirmed' : readiness.value.ready === false ? coreRuntimeUnavailable() ? 'conn.runtimeUnavailable' : 'conn.runtimeNotReady' : undefined },
        { id: 'services', name: 'connection.services', state: service },
        { id: 'files', name: 'connection.files', state: files },
    ].map(({ id, name, state, result }) => {
        const confirmed = state?.available && !result;
        const label = result || (confirmed ? 'connection.available' : state?.value ? 'connection.unavailable' : 'common.notConfirmed');
        const detail = [state?.error, state?.reason, state?.value?.reason].find(value => typeof value === 'string' && value);
        return `<div class="works-connection-result" data-capability="${id}"><dt>${esc(t(name))}</dt><dd><span class="works-connection-result-label" data-tone="${confirmed ? 'positive' : label === 'common.notConfirmed' ? 'neutral' : 'warning'}">${icon(confirmed ? 'check' : label === 'common.notConfirmed' ? 'info' : 'alert', ICON.inline)}${esc(t(label))}</span>${detail ? `<p>${esc(detail)}</p>` : ''}</dd></div>`;
    }).join('');
    const label = esc(t('connection.check'));
    return `<dialog id="modal" aria-modal="false" aria-labelledby="modal-title" class="modal anchored-overlay selection-popover works-connection-popover">
    <div class="modal-head"><h2 id="modal-title">${t('connection.title')}</h2>${btn(icon('close', ICON.control), 'close-modal', 'icon-button quiet', `aria-label="${esc(t('modal.closeDialog'))}" data-ui-tip="${esc(t('modal.closeDialog'))}"`)}</div>
    <div class="modal-body">
      <dl class="works-connection-address"><dt>${t('connection.address')}</dt><dd>${esc(adapter.state.core.address)}</dd></dl>
      ${check.checking ? `<p class="works-connection-note" role="status">${t(check.waiting ? 'conn.stillChecking' : 'conn.checking')}${check.checkedAt ? ` ${t('connection.previousResults')}` : ''}</p>` : ''}
      ${error && !check.checking ? alertMarkup('warning', `${t('conn.notConfirmed', { error: esc(error) })}${check.checkedAt ? ` ${t('connection.previousResults')}` : ''}`, { classes: 'works-connection-error', urgent: false }) : ''}
      <dl class="works-connection-results" aria-label="${esc(t('connection.capabilities'))}">${rows}</dl>
    </div>
    <div class="modal-footer">
      <div class="works-connection-time">${t('connection.lastConfirmed')} ${check.checkedAt ? `<time datetime="${esc(check.checkedAt)}">${esc(formatDateTime(check.checkedAt))}</time>` : esc(t('text.notProvided'))}</div>
      ${adapter.hosted ? '' : btn(t('account.switchCore'), 'switch-core', 'quiet small works-connection-switch')}
      ${btn(icon('refresh', ICON.control), 'check-connection', 'icon-button quiet works-connection-check', `id="works-connection-check" aria-label="${label}" data-ui-tip="${label}" ${busy ? 'aria-disabled="true" aria-busy="true" data-read-busy="true" data-pending-action="check-connection"' : ''}`)}
    </div>
  </dialog>`;
}
function startupSessionVisible() {
    return !adapter.state.signedIn && adapter.state.sessionState !== 'ready' &&
        !adapter.signInUnknown && adapter.state.scenario !== 'cli-closed';
}
function signIn() {
    applyDocumentTitle(t('doc.connect'));
    const loading = adapter.state.sessionState === 'loading';
    const retryAvailable = !loading || !!adapter.state.sessionError;
    const importHint = importSignInSuspended && adapter.inspection ? `<p class="auth-import-context">${t('action.signInImport')}</p>` : '';
    if (adapter.privateAccess) {
        return `${topbar()}<main class="auth-main">
      <h1>${t('auth.connectToCore')}</h1>
      ${adapter.state.sessionError ? feedback(esc(adapter.state.sessionError), 'warning') : ''}
      ${adapter.hosted || adapter.state.sessionState !== 'ready'
            ? btn(t('auth.retry'), 'retry-session', 'primary')
            : `<label class="field">${t('auth.coreAddress')}<input id="auth-core" value="${esc(view.coreAddress || adapter.state.core.address)}"></label>
          ${defaultCorePreferences()}${btn(t('switchCore.connect'), 'confirm-switch-core', 'primary full')}
          <div class="auth-divider">${t('auth.inspectDivider')}</div>${btn(t('auth.inspectPackage'), 'import', 'quiet')}`}
    </main>`;
    }
    if (adapter.hosted)
        return `${topbar()}<main class="auth-main"><h1>${loading ? t('auth.opening') : t('auth.connectToPiwork')}</h1><p class="muted" role="status">${loading && !adapter.state.sessionError ? pendingStatus(t('auth.readingServerSession'), 'retry-session') : esc(adapter.state.sessionError || t('auth.signInContinue'))}</p>${loading ? '' : `<a class="button primary" href="/login">${t('auth.signIn')}</a>`}${retryAvailable ? btn(t('auth.retry'), 'retry-session', 'quiet') : ''}</main>`;
    if (adapter.state.sessionState !== 'ready')
        return `${topbar()}<main class="auth-main"><div class="auth-symbol">${icon('lock', ICON.display)}</div><h1>${loading ? t('auth.opening') : t('auth.desktopUnavailable')}</h1><p class="muted" role="status" aria-live="polite">${loading && !adapter.state.sessionError ? pendingStatus(t('auth.connectingLocal'), 'retry-session') : esc(adapter.state.sessionError || t('auth.retryConnection'))}</p>${adapter.signInUnknown ? feedback(t('d.error.signInUnknown'), 'warning') : ''}${retryAvailable ? btn(t('auth.retry'), 'retry-session', 'primary full') : ''}${loading ? '' : `<p class="muted">${t('auth.startDesktop', { command: `<code>${esc(adapter.startCommand())}</code>` })}</p>`}</main>`;
    return `${topbar()}<main class="auth-main"><div class="auth-symbol">${icon("lock", ICON.display)}</div><h1>${t('auth.connectToCore')}</h1><p class="muted">${t('auth.coreAccountHelp')}</p>${importHint}${adapter.state.cleanupRequired ? feedback(t('auth.cleanupIncomplete', { command: `<code>${esc(adapter.logoutCommand())}</code>` }), 'warning') : ''}${adapter.signInUnknown ? feedback(t('d.error.signInUnknown'), 'warning') + btn(t('auth.retry'), 'check-sign-in', 'quiet') : ''}<label class="field">${t('auth.coreAddress')}<input id="auth-core" value="${esc(view.coreAddress || adapter.state.core.address)}" placeholder="http://127.0.0.1:7181"></label>${defaultCorePreferences()}${signOutProblem?.epoch === adapter.identityEpoch ? feedback(esc(signOutProblem?.message), 'warning') : ''}<label class="field">${t('auth.account')}<input id="auth-account" autocomplete="username" value="${esc(view.authAccount)}"></label><label class="field">${t('auth.password')}<input id="auth-password" type="password" autocomplete="current-password"></label>${btn(t('auth.signIn'), "sign-in", "primary full", adapter.signInUnknown ? 'disabled' : '')}<div class="auth-divider">${t('auth.inspectDivider')}</div>${btn(`${icon("upload", ICON.inline)} ${t('auth.inspectPackage')}`, "import", "quiet")}</main>`;
}
function coreStartupPage() {
    const gate = adapter.coreGate, starting = gate.phase === 'recovering', checking = gate.phase === 'checking';
    const phase = gate.phase;
    return `${topbar()}<main class="core-startup-page"><section class="core-startup-state" aria-labelledby="core-startup-title"><div class="core-startup-symbol ${starting ? 'is-starting' : ''}">${starting ? '<span class="core-startup-blocks" aria-hidden="true"><i></i><i></i><i></i><i></i></span>' : icon(checking ? 'clock' : 'info', ICON.display)}</div><h1 id="core-startup-title">${t('coreGate.title.' + phase)}</h1><p>${t('coreGate.body.' + phase)}</p>${starting ? `<p class="core-startup-wait" role="status"><i class="core-starting-spinner" aria-hidden="true"></i>${t('coreGate.autoChecking')}</p>` : checking ? `<p role="status">${pendingDots()} ${t('conn.checking')}</p>` : `<p class="core-startup-reason">${esc(adapter.connectionCheck.error || adapter.status.readiness?.error || adapter.status.health?.error || adapter.status.readiness?.value?.reason || '')}</p>`}<div class="core-startup-actions">${!starting && !checking ? btn(t('coreGate.checkAgain'), 'check-connection', 'primary') : ''}${btn(t('coreGate.viewStatus'), 'connection', 'text-button')}${gate.phase === 'unconfigured' ? quickSetupLink() : ''}</div><p class="core-startup-hint">${t('coreGate.hint')}</p></section></main>`;
}
function coreSafeAction(action) {
    if (action === 'retry-core-settings')
        return canOpenCoreSettings() && route()[0] === 'core';
    return ['account', 'connection', 'check-connection', 'retry-known-operations', 'retry-session', 'retry-sign-in', 'sign-out', 'switch-core', 'confirm-switch-core', 'read-default-core', 'save-default-core', 'clear-default-core', 'close-task-inspector', 'close-modal', 'back-works', 'back-work', 'language', 'choose-language', 'copy', 'log-export', 'check-log-export', 'download-log-export', 'operation', 'check-operation', 'work-history', 'work-current-tasks', 'history-filter', 'find-work-task', 'check-work', 'check-work-progress', 'check-task-operation', 'cancel-navigation', 'discard-navigation', 'dirty-discard', 'dirty-config-discard', 'copy-local', 'open-core-settings', 'about-piwork', 'refresh-about', 'export-logs', 'export-logs-again', 'retry-log-export'].includes(action) || action.startsWith('locale-');
}
function coreRecoveryHTML() {
    // Keep editor nodes and drafts, but cached markup never preserves a revoked application.
    const template = document.createElement('template');
    template.innerHTML = lastAdmittedHTML;
    template.content.querySelector('#task-inspector')?.remove();
    let revoked = false;
    for (const frame of template.content.querySelectorAll('iframe[data-service-key]')) {
        const [workId, serviceId, port] = frame.dataset.serviceKey.split(':');
        if (adapter.canRetainServiceFrame(workId, serviceId, Number(port)))
            continue;
        const work = adapter.getWork(workId), service = work?.services.find(item => item.id === serviceId);
        const replacement = document.createElement('div');
        replacement.innerHTML = work && !adapter.project(work).retainWorkspace ? workState(work)
            : service && (!service.enabled || !['Ready', 'Starting'].includes(service.observed)) ? serviceStatePlaceholder(work, service)
                : empty('grid', t('service.entryUnavailable'), esc(adapter.serviceEntryError(workId, serviceId, Number(port)) || t('service.entryCheckStatus')));
        frame.replaceWith(...replacement.childNodes);
        revoked = true;
    }
    if (revoked)
        lastAdmittedHTML = template.innerHTML;
    return template.innerHTML;
}
function worksRefreshButton() {
    const pending = adapter.worksLoading || [...actions.records.values()].some(record => record.action === 'retry-works' && record.pending && record.view === location.hash);
    const label = pending ? t('works.reading') : t('works.refresh');
    return btn(pending && (!!adapter.worksChecked || !!adapter.worksError || adapter.state.works.length > 0) ? pendingDots() : icon('refresh'), 'retry-works', `icon-button quiet ${pending ? 'is-reading' : ''}`, `aria-label="${esc(label)}" ${pending ? 'disabled aria-busy="true" data-read-busy="true"' : ''} data-ui-tip="${esc(label)}"`);
}
const recentWorks = createRecentWorks((() => { try {
    return sessionStorage;
}
catch {
    return undefined;
} })());
let recordedVisit = '', recentDirectoryRead = '';
function updateRecentWorks() {
    if (adapter.recentIdentity !== undefined)
        recentWorks.bind(adapter.recentIdentity);
    const target = route(), work = current();
    if (adapter.worksChecked && adapter.worksChecked !== recentDirectoryRead && !adapter.worksError) {
        recentDirectoryRead = adapter.worksChecked;
        recentWorks.prune(new Set(adapter.state.works.filter(w => !w.accessRevoked).map(w => w.id)));
    }
    for (const id of adapter.confirmedDeletedWorkIds)
        recentWorks.remove(id);
    for (const item of adapter.state.works)
        if (item.accessRevoked)
            recentWorks.remove(item.id);
    if (target[0] !== 'work' || target[2] === 'settings' || !work || recordedVisit !== work.id)
        recordedVisit = '';
    if (target[0] !== 'work' || target[2] === 'settings' || !work || work.accessRevoked || recordedVisit || !adapter.state.signedIn || adapter.coreGate.blocked || !adapter.project(work).usable || workAreaPending(work.id))
        return;
    const picked = activeService(work);
    const opened = view.tab === 'Files' ? !!adapter.directories.get(`${work.id}:${view.path}`)?.checkedAt
        : view.tab === 'Chat' ? !!work.resourceChecked?.agent && !work.resourceErrors?.agent
            : !!picked && adapter.canRetainServiceFrame(work.id, picked.id, view.port);
    if (opened) {
        recordedVisit = work.id;
        recentWorks.record(work.id);
    }
}
function worksToolbar(count) {
    return `<header class="works-toolbar"><div class="directory-heading"><h1>${esc(t('works.directoryTitle'))}</h1><span class="work-count">${esc(count)}</span></div>
    <div class="works-band-tools"><div class="search-box">${icon('search', ICON.inline)}<input id="search" type="search" class="${fieldClass}" value="${esc(view.search)}" placeholder="${esc(t('works.searchPlaceholder'))}" aria-label="${esc(t('works.searchAria'))}">${view.search ? btn(icon('close', ICON.control), 'clear-search', 'icon-button quiet', `aria-label="${esc(t('works.clearSearch'))}" data-ui-tip="${esc(t('works.clearSearch'))}"`) : ''}</div>${orphanTasksEntry()}${worksRefreshButton()}</div>
    <div class="actions">${btn(icon('upload', ICON.control), 'import', 'icon-button quiet', `aria-label="${esc(t('works.import'))}" data-ui-tip="${esc(t('works.import'))}"`)}${worksConnectionTrigger()}${accountMenuMount}${btn(`${icon('plus', ICON.inline)}<span>${esc(t('works.newWork'))}</span>`, 'new-work', 'primary works-new-work')}</div></header>`;
}
function restoreComposerSelection(selection) {
    const composer = root.querySelector('#composer');
    if (!composer || !selection || selection.draft !== composer.dataset.draftKey || !composer.getClientRects().length || composer.closest('[inert]'))
        return;
    composer.setSelectionRange(...selection.range, selection.direction);
    return composer;
}
let inspector;
let composerSelection;
function rememberComposerSelection(event) {
    const input = event.target;
    if (input instanceof HTMLTextAreaElement && input.id === 'composer' && input.dataset.draftKey) {
        composerSelection = { draft: input.dataset.draftKey, range: [input.selectionStart, input.selectionEnd], direction: input.selectionDirection };
    }
}
root.addEventListener('select', rememberComposerSelection, true);
root.addEventListener('focusout', rememberComposerSelection);
let taskInspection;
const taskBody = () => root.querySelector('#task-inspector .work-inspector-body');
function validTaskInspection(task) {
    if (!task || !adapter.state.signedIn || task.epoch !== adapter.identityEpoch || task.route !== location.hash)
        return false;
    if (task.name === 'log-export')
        return adapter.state.core.role === 'admin';
    const id = task.data.workId;
    const workId = id || (task.name === 'operation' ? adapter.getOperation(task.data.id)?.workId : undefined);
    if (!workId)
        return true;
    const work = adapter.getWork(workId);
    return !!work && !work.accessRevoked || task.name === 'operation' && !work;
}
function activeTaskInspection() { return validTaskInspection(taskInspection) ? taskInspection : undefined; }
async function readInspectorOperation(task) {
    task.checking = true;
    task.error = '';
    render();
    try {
        const op = await adapter.checkOperation(task.data.id, true, task.data.workId);
        if (activeTaskInspection() !== task)
            throw new ViewChanged();
        return op;
    }
    catch (error) {
        if (activeTaskInspection() !== task)
            throw new ViewChanged();
        const original = adapter.getOperation(task.data.id);
        const missing = error instanceof DesktopError && [404, 410].includes(error.httpStatus || 0);
        task.error = original?.observationError && !missing ? '' : missing ? t('history.unavailable') : describeError(error);
        return undefined;
    }
    finally {
        task.checking = false;
        if (activeTaskInspection() === task)
            render();
    }
}
function openTaskInspector(name, data, launcher) {
    const source = launcher || (document.activeElement instanceof HTMLElement ? document.activeElement : undefined);
    const sourceMenu = source?.closest('[role="menu"]');
    const fromRail = !!source?.closest('#task-inspector') || !!data.returnToRail;
    const previous = activeTaskInspection();
    const recent = fromRail && previous && !(name === previous.name && name === 'export-recovery') ? previous : undefined;
    const reopeningParent = recent?.parent?.name === name && recent.parent.data.flowId === data.flowId && name === 'export';
    if (reopeningParent) {
        closeTaskInspector();
        return;
    }
    const parent = recent;
    if (parent) {
        parent.scroll = taskBody()?.scrollTop || 0;
        parent.expanded = [...root.querySelectorAll('#task-inspector details')].flatMap((node, index) => node.open ? [String(index)] : []);
    }
    const underlyingBody = !previous ? root.querySelector('#work-inspector .work-inspector-body, #request-inspector .work-inspector-body, #run-inspector .work-inspector-body') : null;
    const underlying = underlyingBody?.parentElement?.id ? { id: underlyingBody.parentElement.id, scroll: underlyingBody.scrollTop } : previous?.underlying;
    const original = ['works-tasks', 'service-details', 'import', 'package-detail'].includes(view.modal)
        ? { name: view.modal, data: { ...view.data }, scroll: root.querySelector('.modal-body')?.scrollTop || 0 } : undefined;
    const sourceKey = source && source !== document.body && !sourceMenu ? focusKey(source) : '';
    const menuKey = sourceMenu?.getAttribute('aria-labelledby');
    const modalSource = !!source?.closest('#modal') || !!view.modal;
    const entry = parent && sourceKey ? `#task-inspector ${sourceKey}` : original && sourceKey ? `#modal ${sourceKey}`
        : modalSource ? overlayAnchor || focusReturn : launcher ? sourceKey : menuKey ? `#${CSS.escape(menuKey)}` : sourceKey || focusReturn;
    const replacingLookup = fromRail && previous?.name === 'export-recovery' && name === 'export-recovery';
    const selection = previous?.selection || (route()[0] === 'work' && !inspector && !activeRequests() && !activeRunInspection() ? composerSelection : undefined);
    rememberChatPosition();
    taskChoice++;
    if (view.modal) {
        modalChoice++;
        view.modal = '';
        view.data = {};
        view.modalError = '';
        const dialog = root.querySelector('dialog#modal');
        if (dialog?.open)
            dialog.close();
    }
    taskInspection = replacingLookup ? { ...previous, data, error: '', checking: false }
        : { name, data, epoch: adapter.identityEpoch, route: location.hash, launcher: entry, selection, origin: original,
            parent, underlying, scroll: 0, query: '', error: '', expanded: [] };
    // Entering an Import detail keeps the pre-existing Import observation path.
    // Leaving the rail is presentation only; closing Import proper owns its pause/cleanup.
    if (name === 'operation' && data.id)
        adapter.resumeImportOperation(data.id);
    fileActionsContext = '';
    render();
    const opened = taskInspection;
    focusVisible('#task-inspector-title');
    if (sourceMenu)
        requestAnimationFrame(() => {
            // The command menu can restore its trigger after the view is committed.
            if (activeTaskInspection() === opened && !view.modal && (document.activeElement === document.body || (entry && document.activeElement?.matches(entry))))
                focusVisible('#task-inspector-title');
        });
}
function closeTaskInspector(restore = true) {
    const previous = activeTaskInspection();
    taskInspection = previous && validTaskInspection(previous.parent) ? previous.parent : undefined;
    if (!previous)
        return;
    taskChoice++;
    if (!restore) {
        taskInspection = undefined;
        return;
    }
    if (taskInspection) {
        render();
        const body = taskBody();
        if (body) {
            [...body.querySelectorAll('details')].forEach((node, index) => { node.open = taskInspection.expanded.includes(String(index)); });
            body.scrollTop = taskInspection.scroll;
        }
        if (!focusVisible(previous.launcher))
            focusVisible('#task-inspector-title');
        return;
    }
    const origin = previous.origin;
    const packageOrigin = origin?.name === 'package-detail' ? origin : undefined;
    const work = packageOrigin ? current() : undefined;
    const packageLauncher = packageOrigin && !view.modal && work && work.id === packageOrigin.data.workId && !work.accessRevoked &&
        work.config.packages.some(item => item.name === packageOrigin.data.id)
        ? root.querySelector(`[data-action="package-detail"][data-id="${CSS.escape(packageOrigin.data.id)}"]`) : undefined;
    if (origin && (!adapter.coreGate.blocked || origin.name === 'works-tasks') &&
        (origin.name !== 'service-details' || current()?.services.some(item => item.id === origin.data.serviceId)) &&
        (origin.name !== 'import' || !!adapter.inspectionContext) &&
        (!packageOrigin || packageLauncher)) {
        openModal(origin.name, origin.data, packageLauncher ?? undefined);
        const body = root.querySelector('#modal .modal-body');
        if (body)
            body.scrollTop = origin.scroll;
        if (focusVisible(previous.launcher) || (packageOrigin && focusVisible('#modal [data-action="close-modal"]')))
            return;
    }
    else
        render();
    if (packageOrigin && (view.modal || focusVisible('.settings-tabs [aria-selected="true"], [data-action="back-works"]')))
        return;
    if (previous.underlying) {
        const body = root.querySelector(`#${previous.underlying.id} .work-inspector-body`);
        if (body)
            body.scrollTop = previous.underlying.scroll;
    }
    if (inspector && focusVisible(previous.launcher || '#work-inspector-title'))
        return;
    if (restoreComposerSelection(previous.selection) && focusVisible('#composer'))
        return;
    for (const fallback of [previous.launcher, '#work-inspector-title', '#request-inspector-title', '#run-inspector-title',
        '[data-action="work-menu"]', '[data-action="works-tasks"]', '[data-action="account"]', '#search', '[data-action="connection"]']) {
        if (focusVisible(fallback))
            return;
    }
}
function directoryWithInspector(content, inspection) {
    return `<div class="directory-with-inspector">${content}<aside class="directory-inspector"${inspection ? '' : ' hidden inert'}>${inspection}</aside></div>`;
}
function exportProgressEntry(work) {
    const flow = exportFlows.forWork(work.id);
    if (!flow || flow.phase === 'revoked')
        return '';
    return btn(`${icon('download', ICON.inline)} ${esc(t('export.progress'))}`, 'show-export-progress', 'quiet small', `data-id="${esc(flow.id)}" data-work-id="${esc(work.id)}"`);
}
function closeWorkInspector() {
    const previous = inspector;
    inspector = undefined;
    render();
    if (!previous)
        return;
    const composer = restoreComposerSelection(previous.selection);
    if (composer)
        composer.focus({ preventScroll: true });
    else
        focusVisible(previous.launcher);
}
function inspectorMarkup(work) {
    const state = adapter.project(work);
    const needsCheck = [...actions.records.values()].some(record => record.blocked && record.kind === 'lifecycle' && record.work === work.id);
    const id = esc(work.id);
    return workInspector({ name: work.name, desired: work.desired, id: work.id, network: work.network || '', account: adapter.state.core.account }, {
        icon: icon('info', ICON.control), close: btn(icon('close', ICON.control), 'close-work-inspector', 'icon-button quiet', `aria-label="${esc(t('modal.closeDialog'))}"`),
        status: `${badge(state.label)}${state.explanation ? `<small>${esc(state.explanation)}</small>` : ''}`,
        copyId: btn(icon('copy', ICON.control), 'copy', 'icon-button quiet', `data-copy="${id}" aria-label="${esc(t('workInfo.copyId'))}"`),
        copyNetwork: btn(icon('copy', ICON.control), 'copy', 'icon-button quiet', `data-copy="${esc(work.network || '')}" aria-label="${esc(t('workInfo.copyNetwork'))}"`),
        recovery: needsCheck ? `<div class="work-info-recovery">${btn(`${icon('refresh', ICON.inline)} ${t('workInfo.checkOriginal')}`, 'check-work', 'quiet small', `data-id="${id}"`)}</div>` : '',
        actions: `${btn(`${icon('clock', ICON.inline)} ${t('history.title')}`, 'work-history', 'quiet small', `data-id="${id}"`)}${exportProgressEntry(work)}${btn(`${icon('download', ICON.inline)} ${t('recovery.previousExport')}`, 'find-previous-export', 'quiet small', `data-id="${id}"`)}${btn(`${icon('search', ICON.inline)} ${t('recovery.findWorkTask')}`, 'find-work-task', 'quiet small', `data-id="${id}"`)}`,
    });
}
function works() {
    const { items, total } = projectWorks(adapter.state.works, view.search, view.worksFilter);
    const confirmed = !!adapter.worksChecked || total > 0;
    const problem = adapter.worksError;
    const refresh = () => btn(t('works.retryLoading'), 'retry-works', 'small');
    let content;
    if (!confirmed && problem)
        content = empty('refresh', t('works.loadFailed'), `<span class="works-error-cause">${esc(problem)}</span>${t('works.loadFailedBody')}`, refresh());
    else if (!confirmed && (adapter.state.scenario === 'loading' || adapter.worksLoading || adapter.connectionCheck.checking))
        content = `<div class="loading-list" role="status" aria-label="${esc(t('works.loadingAria'))}" aria-busy="true">${[1, 2, 3].map(() => '<div class="skeleton" aria-hidden="true"><i class="skeleton-fill"></i><span class="skeleton-fill"></span><span class="skeleton-fill"></span></div>').join('')}</div>`;
    else if (!confirmed)
        content = empty('grid', t('works.notReadTitle'), t('works.notReadBody'), btn(t('works.read'), 'retry-works', 'small'));
    else if (!total)
        content = empty('work', t('works.emptyTitle'), t('works.emptyBody'), '', 'works-empty');
    else if (!items.length)
        content = empty('search', t('works.noMatchTitle'), t('works.noMatchBody'), btn(t('works.resetFilters'), 'reset-work-filters', 'quiet'), 'works-empty works-search-empty');
    else
        content = `<div class="work-table"><div class="work-table-head"><span>${t('works.colName')}</span><span>${t('works.colStatus')}</span><span>${t('workInfo.id')}</span><span class="sr-only">${t('works.colQuick')}</span></div>${items.map(work => directoryRow(work, workStatus(work) + workRowControl(work, workControl(work)), btn(icon('copy', ICON.control), 'copy', 'icon-button quiet', `data-id="${esc(work.id)}" data-copy="${esc(work.id)}" aria-label="${esc(t('workInfo.copyId'))}" data-ui-tip="${esc(t('workInfo.copyId'))}"`), quickAction(work, true))).join('')}</div>`;
    const recent = view.worksFilter === 'all' && adapter.worksChecked ? recentWorkLinks(recentWorks.select(adapter.state.works, view.search)) : '';
    const inspected = inspector && adapter.getWork(inspector.id);
    return directoryWithInspector(`<main class="works-page" data-role="workspace-directory">${worksToolbar(confirmed ? t('works.count', { count: total }) : t('works.countUnread'))}${confirmed && problem ? feedback(t('works.refreshFailed', { error: esc(problem) }), 'warning', refresh()) : ''}${recent}${content}<div class="works-footer"><span>${icon('lock', ICON.inline)} ${t('works.ownOnly')}</span><span>${esc(adapter.state.core.account)}</span></div></main>`, taskInspectorMarkup() || (inspected ? inspectorMarkup(inspected) : ''));
}
function quickAction(w, directory = route()[0] === 'works') {
    const onWorks = route()[0] === 'works';
    const open = () => directory ? workOpenLink(w) : workLink(t('quick.openWork'), w.id, 'quiet small work-open', false);
    if (onWorks && controlReady(workControls.get(w.id), w))
        return open();
    const state = adapter.project(w);
    if (state.action === 'stop' && !onWorks)
        return '';
    if (state.action === 'stop' && state.usable)
        return open();
    const action = state.action === 'stop' ? 'check' : state.action;
    const label = { start: t('action.startWork'), retry: t('action.retryWork'), check: t('quick.checkStatus') }[action];
    const command = action === 'check' ? 'check-work' : 'start-work';
    if (directory)
        return workQuickIcon(action === 'start' ? 'play' : action === 'retry' ? 'refresh' : 'check-status', label, command, w);
    return btn(`${icon(action === 'start' ? 'play' : 'refresh', ICON.inline)} ${label}`, command, 'quiet small', `data-id="${esc(w.id)}"`);
}
function workStatus(w) {
    const state = adapter.project(w);
    return `${badge(state.label)}${state.explanation ? `<small>${esc(state.explanation)}</small>` : w.status === 'Degraded' ? `<small>${t('work.capabilityAttention')}</small>` : ''}`;
}
function workRouteFeedback(w) {
    const pending = [...actions.records.values()].filter(record => record.work === w.id && record.view === location.hash && record.pending && (record.key.startsWith('route:') || ['open-work', 'retry-work-read'].includes(record.action || '')));
    if (!pending.length)
        return '';
    const slow = pending.some(record => Date.now() - record.started >= 10000);
    const label = slow ? t('work.stillReading') : t('work.reading');
    return `<span class="work-read-feedback sr-only" role="status" aria-busy="true" aria-label="${esc(label)}"></span>`;
}
function workHeader(w, standalone = false, navigation = '') {
    const model = workHeaderModel({ id: w.id, name: w.name, status: adapter.project(w).label, standalone });
    const control = workControl(w);
    const presentation = workHeaderStatusPresentation({
        workId: w.id, control, operation: control?.operationId ? adapter.getOperation(control.operationId) : undefined,
        synchronizationPending: adapter.workSynchronizationPending(w.id),
    });
    const status = presentation === 'control' ? controlMarkup(control, true)
        : badge(adapter.project(w).label);
    // Keep the exit and fullscreen controls in the fixed-height toolbar.
    const fullscreenNotice = view.fullscreenError && (view.layout === 'service-only' || view.layout === 'service-chat')
        ? alertMarkup('error', esc(view.fullscreenError), { classes: 'fullscreen-error', urgent: false }) : '';
    const serviceChrome = !standalone && navigation && route()[2] !== 'settings' && adapter.project(w).retainWorkspace ? view.tab === 'Services' ? serviceHeaderControls(w) : `<div class="service-header-controls"><div class="actions focus-actions">${workspaceChatToggle(w)}${focusControls(w)}</div></div>` : '';
    return `<header class="work-header"><div class="work-header-main">${btn(icon("arrow", ICON.control), model.backAction, "icon-button quiet", `aria-label="${esc(t(model.backLabelKey))}" data-ui-tip="${esc(t(model.backLabelKey))}"`)}<span class="header-divider"></span><img class="work-brand-logo" src="/desktop/piwork-logo.svg" alt="" width="28" height="28"><h1 title="${esc(w.name)}">${esc(w.name)}</h1><span class="work-header-status" role="group" aria-label="${esc(t('service.observed'))}: ${esc(stateText(adapter.project(w).label))}" title="${esc(t('service.observed'))}: ${esc(stateText(adapter.project(w).label))}">${status}</span>${workRouteFeedback(w)}<span class="header-read-slot" ${presentation === 'reading' ? `role="status" aria-busy="true" aria-label="${esc(t('work.reading'))}"` : 'aria-hidden="true"'}>${presentation === 'reading' ? '<i class="skeleton-fill"></i>' : ''}</span>${view.modal !== "connection" ? coreConnectionStatus() : ""}</div>${navigation}${serviceChrome}<div class="actions header-actions">${quickAction(w)}<span id="work-command-header-${esc(w.id)}" data-ui-leaf data-work-command="header" data-work-id="${esc(w.id)}"></span></div></header>${fullscreenNotice}`;
}
function workTabs(settings, pending = false) {
    return `<nav class="work-tabs" aria-label="${esc(t('work.areasAria'))}"><div>${[['Services', t('work.tabServices')], ['Files', t('work.tabFiles')]].map(([value, label]) => btn(`${icon(`nav-${value.toLowerCase()}`, ICON.control)}<span>${label}</span>`, `tab-${value}`, !settings && !pending && view.tab === value ? "tab active" : "tab")).join("")}</div></nav>`;
}
let observedCanvas = null;
let observedCanvasNarrow;
const canvasObserver = new ResizeObserver(entries => {
    const entry = entries[0];
    if (!entry || entry.target !== observedCanvas)
        return;
    const narrow = entry.contentRect.width < 900;
    if (observedCanvasNarrow !== undefined && narrow !== observedCanvasNarrow)
        render();
    observedCanvasNarrow = narrow;
});
function workspaceIsNarrow() {
    const canvas = root.querySelector('.desktop-canvas');
    const sidebar = root.querySelector('#desktop-sidebar');
    return (canvas?.clientWidth || innerWidth - (sidebar?.getBoundingClientRect().width || 0)) < 900;
}
function observeCanvas() {
    const canvas = root.querySelector('.desktop-canvas');
    if (canvas === observedCanvas)
        return;
    canvasObserver.disconnect();
    observedCanvas = canvas;
    observedCanvasNarrow = undefined;
    if (canvas)
        canvasObserver.observe(canvas);
}
function workPage(w) {
    const settings = route()[2] === "settings", panels = workspacePanels.get(w.id);
    const pending = workAreaPending(w.id);
    if (pending) {
        const loading = `<main class="work-loading">${readPlaceholder(t('work.loading'), 'service')}</main>`;
        return `${workHeader(w, false, workTabs(settings, true))}${directoryWithInspector(loading, taskInspectorMarkup() || (inspector?.id === w.id ? inspectorMarkup(w) : ''))}`;
    }
    const serviceArea = view.tab === 'Services' || view.tab === 'Files', narrow = workspaceIsNarrow();
    const requests = activeRequests();
    const run = activeRunInspection();
    const information = inspector?.id === w.id;
    const taskPanel = taskInspectorMarkup();
    const inspection = taskPanel || (requests ? requestInspectorMarkup(w, requests) : run ? runInspectorMarkup(w, run.target) : information ? inspectorMarkup(w) : '');
    const inspecting = !!inspection;
    if (settings)
        return `${workHeader(w, false, workTabs(true))}${directoryWithInspector(settingsPage(w), inspection)}`;
    const keepService = fileSourceReturn?.navigation.workId === w.id && fileSourceReturn.navigation.tab === 'Services';
    const serviceContent = view.tab === 'Services' || keepService ? `<div class="workspace-service-content" ${view.tab !== 'Services' ? 'hidden inert' : ''}>${services(w)}</div>` : '';
    const hiddenChat = !inspecting && (view.layout === 'service-only' || serviceArea && view.layout === 'workspace' && (narrow ? !panels.narrowChat : panels.collapsed));
    const narrowChat = serviceArea && narrow && !hiddenChat && view.layout !== 'chat-only';
    return `${workHeader(w, false, workTabs(false))}${serviceNotice(w)}${adapter.project(w).retainWorkspace && !adapter.project(w).usable ? feedback(t('work.statusUnconfirmed'), "warning", btn(t('work.checkWork'), "check-work", "small", `data-id="${esc(w.id)}"`)) : ""}${!adapter.project(w).retainWorkspace ? `${view.layout !== "workspace" ? `<div class="focus-unavailable"><b>${esc(w.name)}</b>${focusControls(w)}</div>` : ""}${directoryWithInspector(workState(w), inspection)}` : `<div class="work-layout ${view.tab === "Chat" || view.layout === "chat-only" ? "chat-main" : ""} ${hiddenChat ? "chat-hidden" : ""} ${serviceArea ? "service-workspace" : ""} ${narrowChat ? "narrow-chat" : ""} ${narrow ? "canvas-narrow" : "canvas-wide"} ${inspecting ? "inspecting" : ""} ${taskPanel ? 'task-inspecting' : ''}"><section id="workspace-main" class="main-panel" ${view.layout === "chat-only" ? "inert" : ""}>${serviceContent}${view.tab === "Files" ? files(w) : ""}</section><div id="workspace-splitter" class="workspace-splitter" role="separator" aria-orientation="vertical" aria-label="${esc(t('work.resizeAria'))}" aria-controls="workspace-main workspace-chat" aria-valuemin="0" aria-valuemax="100" aria-valuenow="70" data-ui-tip="${esc(t('work.resizeTitle'))}" tabindex="${serviceArea && !narrow && !hiddenChat && view.layout !== 'chat-only' ? 0 : -1}"><span class="workspace-splitter-grip" aria-hidden="true"></span></div><aside id="workspace-chat" class="agent-side" ${hiddenChat ? "inert" : ""}><div class="shared-chat" ${inspecting ? 'hidden inert' : ''}>${agent(w, view.tab === "Chat" || view.layout === "chat-only")}</div><div class="shared-inspector" ${inspecting ? '' : 'hidden inert'}>${inspection}</div></aside></div>`}`;
}
function workState(w) {
    const state = adapter.project(w);
    const stopped = state.action === 'start';
    const title = stopped ? t('state.stoppedTitle') : { Preparing: t('state.preparing'), Starting: t('state.starting'), Stopping: t('state.stopping'), Unknown: t('state.unknown') }[state.label] || state.label;
    const details = state.operationIds.length ? btn(t('control.operationDetails'), 'work-operations', '', `data-id="${esc(w.id)}"`) : '';
    return `<main class="work-state">${!workControls.has(w.id) && state.operationIds.some(id => operationBusy(adapter.getOperation(id))) ? pendingStatus(t('state.working', { state: state.label })) : ''}${empty(stopped ? 'stop' : w.status === 'Failed' ? 'info' : 'clock', title, stopped ? t('state.stoppedBody') : esc(state.explanation || w.error || t('state.waitingBody')), `<div class="actions">${quickAction(w)}${btn(t('work.settings'), 'settings')}${details}${exportProgressEntry(w)}${state.exportable ? btn(`${icon('download', ICON.inline)} ${t('state.exportWork')}`, 'export', '', `data-id="${esc(w.id)}"`) : ''}</div>`)}
    <details class="state-footnote"><summary>${t('state.details')}</summary><p>${t('state.target', { value: esc(stateText(w.desired)) })} · ${t('state.lastConfirmed', { value: esc(stateText(w.status)) })} · ${t('state.checked', { value: esc(w.checkedAt || t('common.notConfirmed')) })}</p></details></main>`;
}
function serviceUnavailableReason(service) {
    if (service.temporary?.mode === 'once' && service.observed === 'Completed')
        return t('merge.onceCompleted');
    if (service.temporary?.mode === 'once' && service.observed === 'Running')
        return t('merge.onceRunning');
    if (!service.enabled)
        return t('service.disabledReason');
    if (service.observed === 'Starting')
        return t('service.startingReason');
    if (service.observed === 'Recovering')
        return t('merge.recoveringReason');
    if (service.observed === 'Failed')
        return t('service.failedReason');
    if (service.observed === 'Stopped')
        return t('service.stoppedReason');
    return t('service.unconfirmedReason');
}
/** Only a confirmed Service catalog may describe Service facts; a failed or absent read says nothing. */
function serviceCatalogConfirmed(w) {
    return !!w.resourceChecked?.services && !w.resourceErrors?.services;
}
function serviceFacts(w) {
    const services = serviceCatalogConfirmed(w) ? w.services.filter(s => s.enabled && s.observed !== 'Removed' && !s.temporary) : [];
    return { failed: services.filter(s => s.observed === 'Failed'), starting: services.filter(s => s.observed === 'Starting'), recovering: services.filter(s => s.observed === 'Recovering'), unknown: services.filter(s => s.observed === 'Unknown') };
}
/** The Work summary never substitutes for the concrete Service facts it summarizes. */
function serviceNotice(w) {
    if (w.status !== 'Degraded' || !serviceCatalogConfirmed(w))
        return '';
    const { failed, starting, recovering, unknown } = serviceFacts(w);
    if (failed.length) {
        const summary = failed.length === 1 ? t('merge.failedOne', { name: esc(failed[0].name), reason: esc(serviceFailureReason(failed[0])) }) : t('service.failedMany', { count: failed.length });
        const entry = failed.length === 1
            ? btn(t('service.viewDetails'), 'service-details', 'text-button', `data-id="${esc(failed[0].id)}"`)
            : btn(t('service.viewDetails'), 'manage-services', 'text-button');
        return alertMarkup('warning', `${summary}. ${t('merge.checkOthers')} ${entry}`, { classes: 'work-notice', icon: icon('info', ICON.inline) });
    }
    if (recovering.length) {
        const summary = recovering.length === 1 ? t('merge.recoveringOne', { name: esc(recovering[0].name) }) + (recovering[0].diagnostic?.message ? `: ${esc(recovering[0].diagnostic.message)}` : '') : t('merge.recoveringMany', { count: recovering.length });
        const entry = recovering.length === 1 ? btn(t('service.viewDetails'), 'service-details', 'text-button', `data-id="${esc(recovering[0].id)}"`) : btn(t('service.viewDetails'), 'manage-services', 'text-button');
        return alertMarkup('warning', `${summary}. ${entry}`, { classes: 'work-notice', icon: icon('info', ICON.inline) });
    }
    if (unknown.length) {
        const summary = unknown.length === 1 ? `${esc(unknown[0].name)}: ${esc(unknown[0].diagnostic?.message || t('merge.statusUnconfirmed'))}` : t('merge.unknownMany', { count: unknown.length });
        const entry = unknown.length === 1 ? btn(t('service.viewDetails'), 'service-details', 'text-button', `data-id="${esc(unknown[0].id)}"`) : btn(t('service.viewDetails'), 'manage-services', 'text-button');
        return alertMarkup('warning', `${summary}. ${entry}`, { classes: 'work-notice', icon: icon('info', ICON.inline) });
    }
    if (starting.length) {
        const summary = starting.length === 1 ? t('service.startingOne', { name: esc(starting[0].name) }) : t('service.startingMany', { count: starting.length });
        return alertMarkup('warning', `${summary}. ${t('service.startingNotFailure')}`, { classes: 'work-notice', icon: icon('clock', ICON.inline) });
    }
    return alertMarkup('warning', `${t('service.someNotReady')} ${btn(t('service.viewDetails'), 'manage-services', 'text-button')}`, { classes: 'work-notice', icon: icon('info', ICON.inline) });
}
function serviceFailureTitle(s) {
    const stage = s.diagnostic?.stage;
    return stage === 'service-start' || stage === 'service-readiness' ? t('service.failedToStart', { name: esc(s.name) }) : t('service.failed', { name: esc(s.name) });
}
/** A historical lastError never presents a confirmed Ready or newly Starting Service as failed. */
function serviceFailureReason(s) {
    return s.diagnostic?.message || s.error || t('service.failureDefault');
}
/** The four-square booting placeholder is limited to a confirmed, enabled, runnable Starting Service. */
function serviceStartupConfirmed(w, s) {
    return s.enabled && s.observed === 'Starting' && serviceCatalogConfirmed(w) && adapter.project(w).usable;
}
function serviceStartupPlaceholder(s, action) {
    return `<div class="empty startup-placeholder" role="status" aria-busy="true" aria-label="${esc(t('service.startingName', { name: s.name }))}">${icon('grid', ICON.display)}<h2>${esc(t('service.startingName', { name: s.name }))}</h2><p>${esc(serviceUnavailableReason(s))}</p>${action}</div>`;
}
function serviceStatePlaceholder(w, s) {
    if (!s.enabled)
        return empty('grid', `${esc(t('service.disabledName', { name: s.name }))}`, esc(serviceUnavailableReason(s)), btn(t('service.manage'), 'manage-services', 'primary'));
    if (s.observed === 'Failed')
        return empty('grid', serviceFailureTitle(s), `${esc(t('service.failureBody', { reason: serviceFailureReason(s) }))}`, btn(t('service.viewDetails'), 'service-details', 'primary', `data-id="${esc(s.id)}"`) + btn(t('service.manage'), 'manage-services'));
    if (serviceStartupConfirmed(w, s))
        return serviceStartupPlaceholder(s, btn(t('service.manage'), 'manage-services'));
    return empty('grid', `${esc(t('service.stateName', { name: s.name, state: stateText(s.observed.toLowerCase()) }))}`, esc(serviceUnavailableReason(s)), btn(t('service.manage'), 'manage-services', 'primary'));
}
function serviceLinkProblem(w, s, port) {
    if (!s.ports.includes(port))
        return t('service.portNotDeclared');
    if (!s.enabled || s.observed !== 'Ready')
        return serviceUnavailableReason(s);
    return adapter.serviceEntryError(w.id, s.id, port) || (!adapter.project(w).usable || !serviceCatalogConfirmed(w) ? t('service.availabilityUnconfirmed') : '');
}
function serviceHeaderControls(w) {
    const s = route()[0] === 'app' ? w.services.find(service => service.id === route()[2]) : activeService(w);
    const picker = w.services.length ? btn(`${icon('grid', ICON.control)}<span class="service-name">${esc(s?.name || t('work.tabServices'))}</span>${icon('down', ICON.inline)}`, 'service-picker', 'quiet service-trigger', `id="service-select" ${s ? `data-service-id="${esc(s.id)}"` : ''} aria-label="${esc(s ? t('service.pickerAria', { name: s.name }) : t('service.switch'))}" aria-haspopup="dialog" data-ui-tip="${esc(t('service.switch'))}"`) : '';
    const problem = s && serviceLinkProblem(w, s, view.port);
    const target = s ? `data-link-work="${esc(w.id)}" data-link-service="${esc(s.id)}" data-link-port="${view.port}" ${problem ? `aria-disabled="true" data-ui-tip="${esc(problem)}"` : ''}` : '';
    return `<div class="service-header-controls"><span class="service-selector">${picker}</span><div class="actions focus-actions">${workspaceChatToggle(w)}${focusControls(w)}${s ? layoutButton('external', t('service.openNewTab'), 'open-app', target) + layoutButton('link', t(adapter.hosted ? 'service.copyAccessLink' : 'service.copyLocalLink'), 'copy-local', target) : ''}</div></div>`;
}
function serviceFallbackHeader(w) {
    return route()[0] === 'app' ? `<div class="service-toolbar">${serviceHeaderControls(w)}</div>` : '';
}
function serviceViewport(w, service) {
    const key = `${w.id}:${service.id}:${view.port}`, url = adapter.serviceEntryUrl(w.id, service.id, view.port);
    // The entry probe normalizes ticket URLs while reconciliation retains the live
    // iframe. Never gate application visibility on src equality or window.load:
    // a usable application may still have unfinished subresources.
    return `<div class="service-viewport"><iframe data-service-key="${esc(key)}" class="real-service-frame" title="${esc(t('service.applicationTitle', { name: service.name }))}" src="${esc(url)}"></iframe></div>`;
}
async function selectServiceTarget(w, service, port) {
    serviceChoice++;
    view.serviceOpenError = '';
    view.service = service.id;
    view.port = port;
    if (route()[0] === 'app') {
        history.replaceState(null, '', `#/app/${encodeURIComponent(w.id)}/${encodeURIComponent(service.id)}/${port}`);
        lastRoute = location.hash;
    }
    closeModal();
    render();
    if (service.enabled && service.observed === 'Ready')
        await adapter.ensureServiceEntry(w.id, service.id, port);
}
async function selectAgentService(attempt) {
    const w = current(), choice = serviceChoice;
    const valid = () => attempt.current() && current()?.id === attempt.workId && view.session === attempt.sessionId && serviceChoice === choice;
    if (!w || !valid() || !adapter.project(w).usable)
        return;
    if (!w.services.some(service => service.id === attempt.request.serviceId))
        await adapter.loadServices(w.id);
    if (!valid())
        return;
    const target = resolveServiceViewTarget(attempt.request, w.services, { serviceId: activeService(w)?.id || '', port: view.port });
    if (!target)
        return;
    await guard(async () => {
        if (!valid() || !await exitWorkspaceFocus() || !valid())
            return;
        const live = resolveServiceViewTarget(attempt.request, w.services, { serviceId: activeService(w)?.id || '', port: view.port });
        if (!live)
            return;
        areaChoice++;
        view.tab = 'Services';
        await selectServiceTarget(w, live.service, live.port);
    });
}
async function refreshDisplayedService(attempt) {
    const w = current();
    if (!w || !attempt.current() || w.id !== attempt.workId || view.session !== attempt.sessionId)
        return;
    const target = resolveServiceViewTarget(attempt.request, w.services, { serviceId: activeService(w)?.id || '', port: view.port });
    if (!target)
        return;
    const { service, port } = target, key = `${w.id}:${service.id}:${port}`;
    const frame = [...root.querySelectorAll('iframe[data-service-key]')].find(node => node.dataset.serviceKey === key);
    const valid = () => attempt.current() && current()?.id === w.id && view.session === attempt.sessionId
        && activeService(w)?.id === service.id && view.port === port && frame?.isConnected && !!frame.getClientRects().length
        && adapter.project(w).usable && !!w.services.find(item => item.id === service.id && item.enabled && item.observed === 'Ready' && item.ports.includes(port))
        && !!adapter.serviceEntryUrl(w.id, service.id, port) && adapter.serviceEmbed(w.id, service.id, port) !== 'denied';
    if (!frame || !valid())
        return;
    await adapter.serviceFrameLoaded(w.id, service.id, port);
    if (!valid())
        return;
    try {
        if (frame.contentWindow) {
            frame.contentWindow.location.reload();
            return;
        }
    }
    catch { /* Isolated Desktop application origins require the validated entry. */ }
    const url = adapter.serviceEntryUrl(w.id, service.id, port);
    if (url && adapter.serviceEmbed(w.id, service.id, port) === 'allowed')
        frame.src = url;
}
function observeServiceFrames() {
    for (const frame of root.querySelectorAll('iframe[data-service-key]'))
        if (!frame.dataset.observed) {
            const epoch = adapter.identityEpoch;
            frame.dataset.observed = 'true';
            frame.addEventListener('load', () => {
                if (!frame.isConnected || epoch !== adapter.identityEpoch)
                    return;
                // Navigation is a reason to recheck embedding, not a visibility gate.
                const [workId, serviceId, port] = frame.dataset.serviceKey.split(':');
                void adapter.serviceFrameLoaded(workId, serviceId, Number(port)).catch(() => undefined);
            });
        }
}
function services(w) {
    if (!w.resourceChecked?.services && !w.resourceErrors?.services)
        return `${serviceFallbackHeader(w)}${readPlaceholder(t('service.loading'), 'service')}`;
    const s = route()[0] === "app" ? w.services.find(service => service.id === route()[2]) : activeService(w);
    if (w.resourceErrors?.services && !w.resourceChecked?.services)
        return serviceFallbackHeader(w) + feedback(esc(w.resourceErrors.services), "warning", btn(t('service.retry'), "retry-services"));
    if ((!s || !s.ports.length) && w.resourceErrors?.services)
        return serviceFallbackHeader(w) + feedback(`${t('service.availabilityUnconfirmed')} ${esc(w.resourceErrors.services)}`, 'warning', btn(t('service.retry'), 'retry-services', 'small'));
    if (!s || !s.ports.length)
        return serviceFallbackHeader(w) + empty("grid", t('service.noneReady'), t('service.noneReadyBody'), route()[0] === 'work' && adapter.project(w).usable ? btn(t('service.focusChat'), 'focus-chat', 'primary') : '');
    const serviceKey = `${w.id}:${s.id}:${view.port}`;
    const keepStartingFrame = s.observed === 'Starting' && s.enabled && s.ports.includes(view.port) && w.desired === 'running'
        && (w.status === 'Ready' || w.status === 'Degraded')
        && [...root.querySelectorAll('iframe[data-service-key]')].some(frame => frame.dataset.serviceKey === serviceKey);
    return `${w.resourceErrors?.services ? feedback(`${t('service.availabilityUnconfirmed')} ${esc(w.resourceErrors.services)}`, "warning", btn(t('service.retry'), "retry-services", "small")) : ""}${route()[0] === 'app' ? `<div class="service-toolbar">${serviceHeaderControls(w)}</div>` : ''}${view.serviceOpenError ? feedback(esc(view.serviceOpenError), "warning") : ""}${s.enabled && s.observed === "Ready" && adapter.serviceEmbed(w.id, s.id, view.port) === "denied" ? empty("external", t('service.opensOwnTab'), t('service.embedDenied'), btn(`${icon("external", ICON.inline)} ${t('service.openApplicationTab')}`, "open-app", "primary")) : (!s.enabled || s.observed !== "Ready") && !keepStartingFrame ? serviceStatePlaceholder(w, s) : adapter.serviceEntryError(w.id, s.id, view.port) ? empty("grid", t('service.entryUnavailable'), esc(adapter.serviceEntryError(w.id, s.id, view.port)), btn(t('common.retry'), "retry-service-entry", "primary")) : adapter.serviceEntryUrl(w.id, s.id, view.port) ? serviceViewport(w, s) : (adapter.serviceEntryPending(w.id, s.id, view.port) || adapter.project(w).usable && s.enabled && s.observed === 'Ready' && s.ports.includes(view.port)) ? readPlaceholder(t('service.opening', { name: s.name }), 'service') : empty("grid", t('service.entryNotConfirmed'), s.ports.includes(view.port) ? t('service.entryCheckStatus') : t('service.portNotDeclared'), btn(t('common.retry'), "retry-service-entry", "primary", s.ports.includes(view.port) ? "" : "disabled"))}${adapter.servicePreviewUnconfirmed(w.id, s.id, view.port) ? feedback(esc(adapter.servicePreviewError(w.id, s.id, view.port) || t('service.previewUnconfirmed')), "warning", btn(t('service.checkPreview'), "check-preview", "small") + btn(t('service.openNewTab'), "open-app", "small")) : ""}<div class="service-bottom"><span>${icon("lock", ICON.inline)} ${t('service.privateConnection')} ${w.resourceChecked?.services ? ` · ${t('service.retrieved', { time: esc(formatTime(w.resourceChecked.services)) })}` : ""}</span><span class="domain" title="${esc(s.domain)}">${esc(s.domain)}</span></div>`;
}
function conversationHistoryControls(w, session) {
    const state = session.history;
    if (!state)
        return '';
    const error = state.error ? feedback(esc(state.error), 'warning', btn(state.expired ? t('chat.reloadRecent') : t('chat.retryHistory'), 'reload-history', 'small')) : '';
    const earlier = state.hasMore ? btn(state.loading ? pendingDots() + ' ' + t('chat.loadingEarlier') : t('chat.loadEarlier'), 'load-earlier-history', 'small quiet', `${state.loading || state.expired || !adapter.project(w).usable ? 'disabled' : ''} ${state.loading ? 'aria-busy="true"' : ''}`) : '';
    if (!earlier && !error)
        return '';
    return `<div class="history-pagination">${earlier}${error}</div>`;
}
function resizeComposerEditor() {
    const input = root.querySelector('#composer');
    if (!input)
        return;
    const expanded = expandedComposerDrafts.has(input.dataset.draftKey || '');
    input.style.height = '1px';
    const geometry = composerEditorGeometry(input.scrollHeight, innerHeight, expanded);
    input.style.height = `${geometry.height}px`;
    input.style.overflowY = geometry.overflow;
}
function agent(w, focus) {
    const replacement = sessionReplacement && sessionReplacement.workId === w.id
        && sessionReplacement.epoch === adapter.identityEpoch
        && sessionReplacement.route === location.hash
        && sessionReplacement.choice === sessionChoice
        && (!view.session || view.session === sessionReplacement.sessionId)
        ? sessionReplacement : undefined;
    const session = w.sessions.find((s) => s.id === view.session) || (replacement ? undefined : w.sessions.find(s => s.source?.kind !== 'service'));
    if (session) {
        if (!view.session && view.drafts[draftKey(w, "")] && !view.drafts[draftKey(w, session.id)]) {
            view.drafts[draftKey(w, session.id)] = view.drafts[draftKey(w, "")];
            textDraftRevisions.set(draftKey(w, session.id), textDraftRevisions.get(draftKey(w, "")) || 0);
        }
        const from = draftKey(w, ""), to = draftKey(w, session.id);
        if (imageDrafts.get(from).length && !imageDrafts.get(to).length && imageDraftErrors.has(from)) {
            imageDraftErrors.set(to, imageDraftErrors.get(from));
            imageDraftErrors.delete(from);
        }
        imageDrafts.move(from, to);
        view.session = session.id;
    }
    const deletion = session && adapter.sessionManagement.operation(w.id, session.id);
    const deleting = !!deletion && deletion.kind === 'delete' && deletion.phase !== 'failed';
    const supported = adapter.cancelAndSendCapabilities.get(w.id) === 1, observed = adapter.activeRuns.get(w.id);
    const observedRun = supported ? observed?.run : w.run;
    const activeRun = observedRun && ["accepted", "running", "cancelling"].includes(observedRun.status) ? observedRun : null;
    const active = !!activeRun;
    const busy = active && activeRun.sessionId !== session?.id;
    const activeUnconfirmed = supported && (!observed?.confirmed || !!observed.error);
    const checkingActive = !!observed?.visibleLoading;
    const composerKey = draftKey(w, session?.id || "");
    const composerExpanded = expandedComposerDrafts.has(composerKey);
    const draft = view.drafts[composerKey] || "";
    adapter.activateChat(w.id, session?.id || "");
    if (!adapter.imageCapabilities.has(w.id))
        queueMicrotask(() => { void adapter.loadImageCapabilities(w.id); });
    const modelReady = adapter.modelReady(w.id, session?.id || "");
    const agentError = w.resourceErrors?.agent !== adapter.models.get(w.id)?.error ? w.resourceErrors?.agent : '';
    const readingSessions = !w.resourceChecked?.agent && !agentError;
    const conversationError = session?.error || agentError;
    const readingConversation = !!w.resourceLoading?.agent || !!session?.loading;
    const initialConversation = !session?.messages.length && !conversationError && (readingSessions || !!session && !session.checkedAt);
    const draftImages = imageDrafts.get(draftKey(w, session?.id || ""));
    const imageWaiting = draftImages.length > 0 && (!w.resourceChecked?.agent || session?.loading && !session.checkedAt || draftImages.some(image => image.reading));
    const webCommand = !view.literalSlash ? /^\/([^\s]+)/.exec(draft.trimStart())?.[1] || '' : '';
    const webDraft = webCommands.includes(webCommand);
    const webSubmissionBlocked = webCommand === 'new' ? adapter.sessionCreations.has(w.id) : adapter.chatSubmissions.has(w.id);
    const stopAndSend = supported && active && !activeUnconfirmed && !webDraft;
    const stopPending = [...actions.records.values()].some(r => r.work === w.id && r.action === 'cancel-run' && r.pending);
    const sendDisabled = !adapter.project(w).usable || deleting || imageWaiting || !webDraft && (!draft.trim() && !draftImages.length || activeUnconfirmed || active && !stopAndSend || !modelReady) || webDraft && webSubmissionBlocked;
    const slashCommand = draft.trimStart().startsWith('/') && !view.literalSlash;
    const commandDirectory = adapter.commands.get(w.id);
    const commandValid = !slashCommand || adapter.chatCapabilities.get(w.id) === 5 && !!commandDirectory?.confirmed && !commandDirectory.error && commandDirectory.items.some(command => command.command === `/${webCommand}`);
    const imageValid = !draftImages.length || !adapter.imageInputReason(w.id, view.session) && !slashCommand;
    const showStopAndSend = stopAndSend && !sendDisabled && commandValid && imageValid && !checkingActive && !stopPending && !activeRun?.cancellationRequested && activeRun?.status !== 'cancelling';
    const stopControl = activeRun && !activeUnconfirmed && adapter.project(w).usable ? btn(icon('stop', ICON.control), 'cancel-run', 'icon-button quiet chat-stop', `${runButtonTarget(activeRun.id, activeRun.sessionId)} aria-label="${esc(t('execution.cancelRun'))}" data-ui-tip="${esc(t('execution.cancelRun'))}" ${stopPending || activeRun.cancellationRequested || activeRun.status === 'cancelling' ? 'disabled aria-busy="true"' : ''}`) : '';
    // The Run wait belongs to the assistant reply it will produce. Its source is
    // the same confirmed live Run that owns Activity waits: the Work's own readback
    // first, then a confirmed, non-interrupted observation. An interrupted
    // observation stops the wait instead of animating over an unknown state.
    const liveReplyRun = session ? (w.run?.sessionId === session.id && w.run ? w.run : observed?.confirmed && !observed.error && observed.run?.sessionId === session.id ? observed.run : undefined) : undefined;
    const replyRun = liveReplyRun && !liveReplyRun.error && ['accepted', 'running', 'cancelling'].includes(liveReplyRun.status) && !busy ? liveReplyRun : undefined;
    // A reply status belongs to the last message of its own Run. A Run with
    // no messages yet gets a standalone slot in the conversation.
    const replySlot = replyRun && session && !session.messages.some(message => message.runId === replyRun.id) ? replyStatusMarkup(w, session.id, replyRun) : '';
    return `<section class="agent-panel ${focus ? "focused" : ""}"><div class="agent-header"><span class="agent-title">${icon('spark', ICON.control)}<span class="session-identity" title="${esc(sessionDisplayName(w, session))}">${readingSessions && !session ? '<i class="session-name-skeleton skeleton-fill" aria-hidden="true"></i>' : esc(sessionDisplayName(w, session))}</span></span><div>${btn(icon("clock", ICON.control), "sessions", "icon-button quiet", `id="sessions-trigger" aria-label="${esc(t('agent.sessions'))}" data-ui-tip="${readingConversation || readingSessions ? esc(t('agent.readingConversations')) : esc(t('agent.sessions'))}" ${readingConversation || readingSessions ? 'aria-busy="true" data-read-busy="true"' : ''}`)}${agentLayoutControls(w)}<span id="agent-command-mount" data-ui-leaf></span></div></div>${view.layout === "chat-only" && view.fullscreenError ? feedback(esc(view.fullscreenError), "warning") : ""}<div class="messages" id="messages" data-reading-key="${esc(draftKey(w, session?.id || ""))}">${conversationError ? readFailure(t('agent.conversationReadFailed'), conversationError, 'retry-conversation', readingConversation) : ''}${session ? conversationHistoryControls(w, session) : ''}${initialConversation ? readPlaceholder(t('agent.loadingConversation'), 'conversation') : !session?.messages.length && conversationError ? '' : !session?.messages.length ? `<div class="chat-welcome"><span class="chat-symbol">${icon("spark", ICON.display)}</span><h2>${t('chat.welcomeTitle')}</h2><p>${t('chat.welcomeBody')}</p><button data-action="suggest-message">${t('chat.suggestBuild')} ${icon("chevron", ICON.inline)}</button><button data-action="suggest-files">${t('chat.suggestFiles')} ${icon("chevron", ICON.inline)}</button></div>` : messageMarkup(w, session.id, session.messages, replyRun, messageFormRenderer(w, session))}${replySlot}${session ? unmatchedExecutions(w, session.id, session.messages) : ""}</div><div class="composer-wrap">${view.scrollPinned ? "" : btn(`${icon("down", ICON.inline)} ${t('chat.backToLatest')}`, "scroll-bottom", "back-latest")}${submissionMarkup(w)}${sessionRecoveryProblems.has(w.id) ? feedback(esc(sessionRecoveryProblems.get(w.id)), 'warning') : ''}${replacement?.phase === 'failed' ? feedback(t('sessions.replacementFailed'), 'warning', btn(t('sessions.newCompact'), 'new-session', 'small')) : ''}${deleting ? feedback(t('sessions.deleteChecking'), "warning") : ""}${activeUnconfirmed && !checkingActive ? feedback(esc(observed?.error || t('chat.statusUnconfirmed')), observed?.error ? "warning" : "info", btn(t('chat.checkStatus'), "check-active-run", "small")) : ""}${busy ? feedback(activeRun.source?.kind === "service" ? t('chat.runFromService', { name: esc(activeRun.source.serviceName || "") }) : t('chat.runOtherSession'), "warning", btn(t('chat.viewActiveRun'), "active-run", "small", runButtonTarget(activeRun.id, activeRun.sessionId))) : ""}<div class="composer${composerExpanded ? ' expanded' : ''}">${imageDraftMarkup(w, draftKey(w, session?.id || ""))}<div class="composer-text-wrap"><textarea id="composer" class="${fieldClass}" data-draft-key="${esc(composerKey)}" rows="2" ${deleting ? 'readonly aria-readonly="true"' : ''} placeholder="${esc(t('chat.composerPlaceholder'))}" aria-label="${esc(t('chat.composerAria'))}">${textareaContent(draft)}</textarea>${btn(icon(composerExpanded ? "composer-collapse" : "composer-expand", ICON.control), "toggle-composer-editor", "icon-button quiet composer-expand", `data-ui-tip="${esc(t(composerExpanded ? 'chat.collapseEditor' : 'chat.expandEditor'))}" aria-label="${esc(t(composerExpanded ? 'chat.collapseEditor' : 'chat.expandEditor'))}" aria-expanded="${composerExpanded}" aria-controls="composer"`)}</div>${composerExpanded ? `<div class="composer-expand-hint"><span>${t('chat.composerLines', { count: draft.split("\n").length })}</span><span>${t('chat.editorHint')}</span></div>` : ''}<div class="composer-bottom"><div class="composer-options">${btn(icon("composer-attachment", ICON.control), "add-chat-images", "icon-button quiet", `data-ui-tip="${esc(t('chat.addImages'))}" aria-label="${esc(t('chat.addImages'))}" ${deleting ? 'disabled' : ''}`)}${modelComposer(w, session?.id || "")}</div><div class="composer-actions">${btn(icon("more", ICON.control), "chat-input-options", "icon-button quiet chat-input-options", `data-ui-tip="${esc(t('chat.inputOptions'))}" aria-label="${esc(t('chat.inputOptions'))}" aria-haspopup="dialog" aria-expanded="${view.modal === 'chat-input-options'}"`)}${stopControl}${btn(showStopAndSend ? icon('stop-send', ICON.control) : checkingActive ? pendingDots() : icon("send", ICON.control), "send-message", `primary send-button${showStopAndSend ? " stop-and-send" : ""}${checkingActive ? " is-reading" : ""}`, `aria-label="${checkingActive ? esc(t('chat.checkingStatus')) : showStopAndSend ? esc(t('chat.stopAndSend')) : esc(t('chat.sendMessage'))}" data-ui-tip="${checkingActive ? esc(t('chat.checkingStatus')) : showStopAndSend ? esc(t('chat.stopAndSend')) : esc(t('chat.sendMessage'))}" ${checkingActive ? `aria-busy="true" data-read-busy="true"` : ''} ${stopAndSend ? `data-cancel-run-id="${esc(activeRun.id)}"` : ""} ${sendDisabled ? "disabled" : ""}`)}</div>${commandPalette(w, draft)}</div></div>${modelFeedback(w, session?.id || "")}<div class="composer-caption${draft.trimStart().startsWith("/") ? ' slash-mode' : ''}" id="composer-help">${draft.trimStart().startsWith("/") ? btn(view.literalSlash ? t('chat.commandMode') : t('chat.sendAsText'), "toggle-slash-mode", "text-button", `aria-pressed="${view.literalSlash}"`) : ""}${draft.trimStart().startsWith("/") && !view.literalSlash ? t('chat.commandHint') : t('chat.enterHint')}</div></div></section>`;
}
function modelComposer(w, sessionId) {
    const { name, thinking, state, initialLoading } = chatSettings(w, sessionId);
    const trigger = (kind, label) => {
        const model = kind === 'model';
        const id = model ? 'response-settings-trigger' : 'thinking-settings-trigger';
        const loading = view.modal === 'chat-response-settings' ? esc(t('chat.loadingResponseSettings')) : `<span class="pending-icon-slot" aria-hidden="true">${pendingDots()}</span>`;
        const content = initialLoading ? loading : `${model ? icon('spark', ICON.inline) : ''}<span class="${model ? 'response-model-name' : 'response-thinking'}">${esc(label)}</span>${icon('down', ICON.inline)}`;
        const title = model ? state.ref === null ? t('chat.titleWithDefault', { name, thinking }) : t('chat.title', { name, thinking }) : `${t('response.thinking')}: ${thinking}`;
        const aria = `${t(model ? 'response.model' : 'response.thinking')}: ${initialLoading ? t('chat.loadingResponseSettingsAria') : label}`;
        return btn(content, model ? 'open-chat-settings' : 'open-thinking-settings', `quiet response-settings-trigger ${kind}-picker`, `id="${id}" data-ui-tip="${esc(title)}" aria-label="${esc(aria)}" ${initialLoading ? 'aria-busy="true"' : ''} aria-haspopup="dialog"`);
    };
    return trigger('model', name) + trigger('thinking', thinking);
}
function sessionDisplayName(w, session) {
    if (!session)
        return w.resourceErrors?.agent ? t('chat.sessionsUnavailable') : !w.resourceChecked?.agent ? t('agent.loadingConversations') : t('chat.noSessionYet');
    return sessionLabel(session, w.sessions.findIndex(item => item.id === session.id));
}
function modelDisplayName(model) {
    if (!model)
        return t('model.unavailable');
    return /^Runtime(?: model)? revision\b/i.test(model.label || '') ? model.model || t('model.workModel') : model.label || model.model || t('model.workModel');
}
function capturedDefaultName(model) {
    const label = modelDisplayName(model);
    return model.model && label !== model.model ? `${label} (${model.model})` : label;
}
function chatSettings(w, sessionId) {
    const catalog = adapter.models.get(w.id), state = adapter.modelSelection(w.id, sessionId), session = w.sessions.find(s => s.id === sessionId);
    const model = state.ref === null ? catalog?.defaultModel : catalog?.models.find(m => m.modelRef === state.ref);
    if (!catalog?.confirmed && !catalog?.error && (catalog?.loading || !w.resourceChecked?.agent) && state.phase === 'clean')
        return { catalog, state, model, name: t('model.loadingModels'), thinking: t('thinking.loading'), editable: false, thinkingEditable: false, status: t('model.loadingModels'), initialLoading: true, recovery: undefined };
    const name = model ? (state.ref === null ? capturedDefaultName(model) : modelDisplayName(model)) : session?.modelPreference?.modelRef === state.ref ? (state.ref === null && session.modelPreference ? capturedDefaultName(session.modelPreference) : modelDisplayName(session.modelPreference)) : state.ref === null ? t('chat.workDefault') : t('model.unavailable');
    const capability = adapter.chatCapabilities.get(w.id), levels = model?.thinkingLevels;
    const profiles = capability === 5 ? model?.compatibleThinkingProfiles ?? [] : [];
    const canThink = capability === 5 && (!!levels?.length || model?.thinkingAvailability === 'unknown' || !!profiles.length);
    const thinking = state.profile ? thinkingName(state.thinking) : capability === 0 ? t('thinking.unavailable') : canThink ? thinkingName(state.thinking) : t('thinking.unconfirmed');
    const editable = state.phase !== 'unknown' && !!catalog?.confirmed && !catalog.error;
    const thinkingEditable = editable && canThink && !(profiles.length === 0 && levels?.length === 1 && levels[0] === state.thinking && !state.profile && !state.needsThinkingConfirmation);
    const status = [];
    if (state.phase === 'saving')
        status.push(t('chat.saving'));
    else if (state.phase === 'unknown')
        status.push(t('chat.unconfirmedSentence'));
    else if (state.phase === 'dirty' && sessionId)
        status.push(t('chat.notSaved'));
    if (state.error && state.phase !== 'clean')
        status.push(state.error);
    if (catalog?.loading)
        status.push(t('model.loadingModels'));
    if (catalog?.error)
        status.push(`${t('model.unconfirmedWithError')} ${catalog.error}`);
    else if (catalog?.confirmed && !catalog.defaultModel && !catalog.models.length)
        status.push(catalog.defaultUnavailableReason || t('model.noneAvailable'));
    else if (catalog?.confirmed && !catalog.defaultModel && state.ref === null)
        status.push(catalog.defaultUnavailableReason || t('model.defaultUnavailable'));
    else if (!catalog?.confirmed && !catalog?.loading)
        status.push(t('model.unconfirmed'));
    if (!catalog?.confirmed || catalog.error)
        status.push(t('model.lastKnown'));
    else if (session?.chatAvailability === 'unconfirmed')
        status.push(t('model.unconfirmed'));
    else if (session?.chatAvailability === 'unavailable')
        status.push(t('chat.sessionUnavailable'));
    else if (!model || session?.modelPreference?.availability === 'unavailable')
        status.push(t('model.savedUnavailable'));
    if (capability === 0)
        status.push(t('thinking.unavailableInWork'));
    else if (catalog?.confirmed && !catalog.error && !canThink)
        status.push(t('thinking.capabilitiesUnconfirmed'));
    else if (!profiles.length && levels?.length === 1 && levels[0] === 'off')
        status.push(t('thinking.notSupported'));
    if (!sessionId)
        status.push(t('chat.forNewSession'));
    const recovery = session?.chatAvailability === 'unconfirmed' ? { label: t('chat.checkChatSettings'), action: 'check-session-model' } : session?.chatAvailability === 'unavailable' ? { label: t('agent.sessions'), action: 'sessions' } : state.phase === 'unknown' ? { label: t('chat.checkChatSettings'), action: 'check-session-model' } : !catalog?.loading && (catalog?.error || !catalog?.confirmed) ? { label: t('model.retryModels'), action: 'load-models' } : state.phase === 'dirty' && sessionId && !state.needsThinkingConfirmation ? { label: t('chat.retrySettings'), action: 'save-model' } : undefined;
    return { catalog, state, model, name, thinking, editable, thinkingEditable, profiles, status: status.join(' '), recovery };
}
function modelFeedback(w, sessionId, inPanel = false) {
    const settings = chatSettings(w, sessionId);
    const { recovery, catalog, state, initialLoading } = settings;
    const status = settings.status;
    const busy = state.phase === 'saving' || !!catalog?.loading;
    if (initialLoading && !inPanel)
        return '';
    const live = inPanel || view.modal !== 'chat-response-settings';
    const compatibility = inPanel && !catalog?.error ? (catalog?.unavailableModels ?? []).map(model => `<p>${esc(model.label)}: ${esc(model.recovery)}</p>`).join('') : '';
    return `<div class="options-status" ${inPanel ? 'id="response-settings-status"' : ''} ${live ? 'role="status"' : ''}>${busy && live ? pendingStatus(status, 'load-models save-model check-session-model') : esc(status)}${recovery?.action === 'sessions' ? `<span>${t('chat.sessionsHint')}</span>` : recovery ? btn(recovery.label, recovery.action, 'text-button') : ''}${compatibility}</div>`;
}
function chatSettingsContextCurrent() {
    const r = route();
    return view.modal === 'chat-response-settings' && view.data.epoch === String(adapter.identityEpoch) && r[0] === 'work' && r[1] === view.data.workId && view.session === view.data.sessionId && view.tab === view.data.tab && view.layout !== 'service-only';
}
function focusChatSettings() {
    const dialog = root.querySelector('#modal');
    if (!dialog)
        return;
    const option = view.data.expanded ? (dialog.querySelector('[role=option][aria-selected=true]:not([disabled])') || dialog.querySelector('[role=option]:not([disabled])')) : null;
    const recovery = dialog.querySelector('.options-status .button:not([disabled])');
    (option || recovery || dialog).focus({ preventScroll: true });
}
function openChatPicker(kind, entry) {
    const work = current();
    if (!work)
        return;
    const composer = root.querySelector('#composer');
    view.commandDismissed = view.drafts[draftKey(work)] || '';
    focusReturn = entry || (kind ? '#composer' : '#response-settings-trigger');
    openModal('chat-response-settings', { workId: work.id, sessionId: view.session, epoch: String(adapter.identityEpoch), tab: view.tab, source: kind && !entry ? 'command' : 'summary', entry: entry || '#response-settings-trigger', expanded: kind || 'model', caretStart: String(composer?.selectionStart ?? 0), caretEnd: String(composer?.selectionEnd ?? 0) });
    focusChatSettings();
}
function confirmPendingChatCommand() {
    const command = pendingWebCommand;
    if (!command?.pair || !command.workId || !['model', 'thinking'].includes(command.kind))
        return;
    const state = adapter.modelSelection(command.workId, command.sessionId || '');
    if (!state.needsThinkingConfirmation && (state.phase === 'clean' || !command.sessionId && state.phase === 'dirty') && state.ref === command.pair.ref && state.thinking === command.pair.thinking && state.profile === command.pair.profile)
        consumeWebSelection(command.kind);
}
function submissionMarkup(w) {
    const intent = adapter.sessionCreations.get(w.id);
    return intent ? feedback(`${esc(intent.error || t('chat.waitingAcceptance'))}<details class="chat-submission-details"><summary>${t('chat.submissionDetails')}</summary><p>${t('chat.submissionOriginalKey', { kind: esc(intent.kind) })} <code>${esc(intent.key)}</code></p></details>`, 'warning', btn(t('chat.checkOriginalSubmission'), 'check-session-creation', 'small')) : '';
}
function layoutButton(symbol, label, action, extra = '') {
    return btn(icon(symbol, ICON.control), action, 'icon-button quiet', `data-ui-tip="${esc(label)}" aria-label="${esc(label)}" ${extra}`);
}
function focusControls(w) {
    const standalone = route()[0] === 'app', focused = view.layout !== 'workspace', chat = view.layout === 'chat-only';
    const service = activeService(w);
    const available = !!service && service.observed === 'Ready' && !!adapter.serviceEntryUrl(w.id, service.id, view.port) && adapter.serviceEmbed(w.id, service.id, view.port) !== 'denied';
    return focused ? `${chat ? layoutButton('arrow', t('focus.restoreLayout'), 'restore-layout') : !standalone ? layoutButton('panel-right', view.layout === 'service-chat' ? t('focus.hideChat') : t('focus.showChat'), 'focus-toggle-chat', `aria-pressed="${view.layout === 'service-chat'}"`) : ''}${layoutButton('close', t('focus.exitFocus'), 'exit-service-focus')}${!chat && available ? layoutButton('focus', t(document.fullscreenElement === root ? 'focus.exitFullscreen' : 'focus.browserFullscreen'), 'service-fullscreen') : ''}${view.layout === 'service-only' && w.run ? `<small class="focus-run-status">${t(w.run.error ? 'focus.runNeedsAttention' : 'focus.runStatus', { status: esc(stateText(w.run.status)) })}</small>` : ''}` : layoutButton('focus', t('focus.focus'), 'service-focus', `aria-pressed="false" ${available ? '' : 'disabled'}`);
}
function agentLayoutControls(w) {
    if (view.layout === 'chat-only')
        return layoutButton('arrow', t('focus.restoreLayout'), 'restore-layout');
    return layoutButton('focus', t('focus.focusChat'), 'focus-chat', 'aria-pressed="false"');
}
function captureLayoutReturn(anchor) {
    return { workId: current()?.id || '', tab: view.tab, layout: view.layout === 'chat-only' ? 'workspace' : view.layout, anchor, selector: focusKey(anchor) };
}
function resetWorkspaceFocus() {
    view.layout = 'workspace';
    workspaceReturn = undefined;
    chatReturn = undefined;
    view.fullscreenError = '';
}
function restoreLayoutFocus(target) {
    const candidate = target?.anchor?.isConnected ? target.anchor : target?.selector ? root.querySelector(target.selector) : null;
    const visible = (node) => node && !!node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden';
    if (visible(candidate))
        candidate.focus({ preventScroll: true });
    else {
        // Sidebar shortcuts have their own keyboard handler. Keep focus in the
        // workspace so Escape can leave the current layout after hiding Chat.
        const controls = '[data-action=restore-layout],[data-action=exit-service-focus],[data-action=focus-chat],[data-action=service-focus],[data-action^=tab-]';
        const fallback = [...root.querySelectorAll(controls)].find(node => visible(node) && !node.closest('#desktop-sidebar-slot'));
        fallback?.focus({ preventScroll: true });
    }
}
function enterWorkspaceFocus(mode, anchor) {
    if (view.layout === mode) {
        closeModal();
        return;
    }
    areaChoice++;
    if (!workspaceReturn)
        workspaceReturn = captureLayoutReturn(anchor);
    if (mode === 'chat-only' && view.layout !== 'chat-only')
        chatReturn = captureLayoutReturn(anchor);
    view.layout = mode;
    closeModal();
    render();
    restoreLayoutFocus();
}
function restoreChatLayout() {
    if (view.layout !== 'chat-only')
        return;
    const target = chatReturn;
    view.layout = target?.layout || 'workspace';
    chatReturn = undefined;
    if (view.layout === 'workspace') {
        workspaceReturn = undefined;
        view.fullscreenError = '';
    }
    render();
    restoreLayoutFocus(target);
}
async function exitWorkspaceFocus() {
    if (view.layout === 'workspace' && document.fullscreenElement !== root)
        return true;
    const epoch = adapter.identityEpoch, origin = location.hash, choice = areaChoice, target = workspaceReturn;
    const valid = () => epoch === adapter.identityEpoch && origin === location.hash && choice === areaChoice && target === workspaceReturn;
    if (document.fullscreenElement === root) {
        try {
            await document.exitFullscreen();
            if (!valid())
                return false;
            if (document.fullscreenElement === root)
                throw new Error();
        }
        catch {
            if (valid()) {
                view.fullscreenError = t('focus.fullscreenCloseFailed');
                render();
            }
            return false;
        }
    }
    if (!valid())
        return false;
    if (target)
        view.tab = target.tab;
    resetWorkspaceFocus();
    render();
    restoreLayoutFocus(target);
    return true;
}
function nonmodalDialog() {
    return overlayRole(view.modal) !== 'modal';
}
const requestBody = () => root.querySelector('#request-inspector .work-inspector-body');
function focusVisible(selector) {
    if (!selector)
        return false;
    const control = [...root.querySelectorAll(selector)].find(node => node.getClientRects().length && !node.closest('[inert]') && !node.matches(':disabled, [aria-disabled="true"]'));
    control?.focus({ preventScroll: true });
    return !!control;
}
let runInspection;
function activeRunInspection() {
    const nav = runInspection;
    const work = current();
    return nav && adapter.state.signedIn && nav.epoch === adapter.identityEpoch && nav.route === location.hash
        && work?.id === nav.workId && !work.accessRevoked && nav.area === areaChoice
        && nav.sessionChoice === sessionChoice && nav.sourceSession === view.session ? nav : undefined;
}
function closeRunInspector(restoreFocus = true) {
    const nav = activeRunInspection();
    runInspection = undefined;
    if (!nav || !restoreFocus)
        return;
    render();
    restoreComposerSelection(nav.selection);
    if (focusVisible(nav.launcher))
        return;
    for (const fallback of ['#composer', '#workspace-chat [data-action="agent-menu"]', '[data-action="toggle-workspace-chat"]', '[data-action="focus-toggle-chat"]', '[data-action="exit-service-focus"]', '[data-work-command="header"] button']) {
        if (focusVisible(fallback))
            break;
    }
}
function runButtonTarget(runId, sessionId) {
    return `data-run-id="${esc(runId)}" data-session="${esc(sessionId)}"`;
}
function openRunInspector(work, runId, sessionId, launcher) {
    if (!runId || !sessionId || view.modal || document.querySelector('dialog:modal') || adapter.coreGate.blocked
        || current()?.id !== work.id || work.accessRevoked || route()[0] !== 'work' || route()[2] === 'settings' || workAreaPending(work.id))
        return;
    const previous = activeRunInspection();
    if (previous?.target.runId === runId && previous.target.sessionId === sessionId) {
        focusVisible('#run-inspector-title');
        return;
    }
    rememberChatPosition();
    closeRequests(false);
    inspector = undefined;
    const target = { runId, sessionId, pending: false };
    const nav = runInspection = previous ? { ...previous, target } : {
        epoch: adapter.identityEpoch, route: location.hash, workId: work.id, area: areaChoice, sourceSession: view.session, sessionChoice,
        launcher: launcher ? `.shared-chat ${launcher}` : `.shared-chat [data-action="run-details"][data-run-id="${CSS.escape(runId)}"][data-session="${CSS.escape(sessionId)}"]`,
        selection: composerSelection, target,
    };
    void readInspectedRun(nav);
    const body = root.querySelector('#run-inspector .work-inspector-body');
    if (body)
        body.scrollTop = 0;
    focusVisible('#run-inspector-title');
}
async function readInspectedRun(nav) {
    const target = nav.target;
    const selected = () => activeRunInspection() === nav && !adapter.coreGate.blocked;
    if (!selected())
        return;
    target.pending = true;
    target.error = undefined;
    render();
    try {
        const read = await adapter.loadRunDetails(nav.workId, target.runId, true, target.sessionId, selected);
        if (read && selected())
            target.denied = false;
    }
    catch (error) {
        if (!selected())
            return;
        target.error = error;
        target.denied = error instanceof DesktopError && [401, 403].includes(error.httpStatus || 0);
    }
    finally {
        if (activeRunInspection() === nav) {
            target.pending = false;
            render();
        }
    }
    if (selected() && !target.denied)
        void adapter.loadTemporaryCleanups(nav.workId, 'run', target.runId).catch(() => undefined);
}
function backToRequests() {
    const nav = activeRequests();
    if (!nav?.detail || !nav.list)
        return;
    nav.detail = undefined;
    render();
    const body = requestBody();
    if (body)
        body.scrollTop = nav.list.scroll;
    if (!focusVisible(nav.list.focus))
        focusVisible('#pi-service-filter');
}
function closeRequests(restoreFocus = true) {
    const nav = activeRequests();
    if (!nav)
        return;
    if (restoreFocus && nav.detail && nav.list) {
        backToRequests();
        return;
    }
    requestNavigation = undefined;
    if (!restoreFocus)
        return;
    if (nav.origin) {
        openModal(nav.origin.modal, nav.origin.data);
        const body = root.querySelector('#modal .modal-body');
        if (body)
            body.scrollTop = nav.origin.scroll;
        focusVisible(`#modal ${nav.entry}`);
    }
    else {
        render();
        restoreComposerSelection(nav.selection);
        if (!focusVisible(nav.entry))
            focusVisible('[data-action="toggle-workspace-chat"], [data-action="focus-toggle-chat"], [data-action="exit-service-focus"]');
    }
}
function showRequestDetail(nav, id) {
    const detail = { id };
    nav.detail = detail;
    render();
    const body = requestBody();
    if (body)
        body.scrollTop = 0;
    focusVisible('#request-inspector-title');
    return detail;
}
async function readRequestDetail(nav, detail, more = false) {
    const selected = () => activeRequests() === nav && nav.detail === detail && !adapter.coreGate.blocked;
    try {
        const result = await adapter.loadRequest(nav.workId, detail.id, more);
        if (!selected() || !result)
            throw new ViewChanged();
        if (!more)
            detail.error = undefined;
    }
    catch (error) {
        if (!selected())
            throw new ViewChanged();
        if (!(error instanceof ViewChanged))
            detail.error = describeError(error);
        throw error;
    }
}
function captureRequestFile(path, focus) {
    const navigation = activeRequests();
    if (!navigation?.detail)
        return;
    return { navigation, path, directory: view.path, layout: view.layout, workspaceReturn, chatReturn,
        scroll: requestBody()?.scrollTop ?? 0, expanded: [...root.querySelectorAll('#request-inspector details[open][data-request-section]')].map(node => node.dataset.requestSection), focus };
}
function requestInspectorMarkup(w, nav) {
    const iconButton = (symbol, action, label) => btn(icon(symbol, ICON.control), action, 'icon-button quiet', `aria-label="${esc(label)}" data-ui-tip="${esc(label)}"`);
    const controls = {
        icon: icon('note', ICON.control),
        back: nav.detail && nav.list ? iconButton('arrow', 'back-pi-requests', t('pi.back')) : '',
        close: iconButton('close', 'close-requests', t(nav.detail ? 'pi.closeDetail' : 'pi.closeList')),
    };
    const sourceLabel = (source) => source.kind === 'service' ? t('run.sourceService', { name: source.serviceName || t('run.automatic') }) : t('run.sourceChat');
    if (!nav.detail && nav.list) {
        const { serviceName } = nav.list;
        const page = adapter.requestPage(w.id, serviceName);
        const rows = (page?.items ?? []).map(request => ({
            id: request.requestId, goal: request.goal, source: sourceLabel(request.source),
            updated: t('pi.updated', { time: formatDateTime(request.updatedAt) }),
            status: badge(request.state, requestStateLabel(request.state)), historical: request.disposition !== 'live',
            feedback: adapter.requestReadErrors.has(`${w.id}:${request.requestId}`) ? feedback(esc(adapter.requestReadErrors.get(`${w.id}:${request.requestId}`)), 'warning') : '',
        }));
        const label = page?.loading ? t('pi.reading') : t('pi.refresh');
        const refresh = `${busyIcon(!!page?.loading, 'refresh')}<span class="sr-only">${esc(label)}</span>`;
        return requestListInspector({ workName: w.name, serviceName, sources: w.services.map(item => item.name), rows,
            filterAction: btn(refresh, 'refresh-pi-requests', 'icon-button quiet', `id="refresh-pi-requests" aria-label="${esc(label)}" data-ui-tip="${esc(label)}" ${page?.loading ? 'aria-busy="true" aria-disabled="true"' : ''}`),
            forwardIcon: icon('chevron', ICON.inline),
            feedback: page?.error ? `<div class="request-read-error">${feedback(esc(page.error), 'warning', btn(t('common.retry'), 'refresh-pi-requests', 'quiet small', 'id="retry-pi-requests"'))}</div>` : '',
            emptyOrLoading: page?.error ? '' : page?.checkedAt ? `<p class="request-empty">${t(serviceName ? 'pi.emptySource' : 'pi.empty')}</p>` : readPlaceholder(t('pi.reading')),
            more: page?.nextCursor ? btn(t('pi.more'), 'next-pi-requests', 'quiet small', page.loading ? 'aria-disabled="true"' : '') : '',
        }, controls);
    }
    if (!nav.detail)
        return '';
    const { id, error } = nav.detail;
    const key = `${w.id}:${id}`;
    const detail = adapter.requestDetails.get(key);
    const request = detail?.request;
    const checkStatus = btn(t('pi.checkStatus'), 'pi-request-detail', 'small', `data-id="${esc(id)}"`);
    if (!request) {
        const problem = error || adapter.requestReadErrors.get(key);
        return requestDetailInspector({ requestId: id, body: problem ? feedback(esc(problem), 'warning') : readPlaceholder(t('pi.readingOne')), actions: problem ? checkStatus : '' }, controls);
    }
    const retry = adapter.requestRetries.get(key);
    const cancellation = adapter.requestCancellation(w.id, id);
    const responses = adapter.requestResponses.get(key);
    const waiting = ['waiting_result', 'waiting_apply'].includes(request.state);
    const live = request.disposition === 'live';
    const editable = !!nav.list && live && adapter.project(w).usable;
    const state = requestStateLabel(request.state);
    const problem = error || (detail.readError ? t('pi.statusNotConfirmed', { error: detail.readError }) : '');
    const status = live && !problem && !request.error && cancellation?.phase !== 'unknown' && ['pending', 'running', 'cancelling'].includes(request.state) ? pendingStatus(state) : badge(request.state, state);
    const cancellationStatus = cancellation ? feedback(cancellation.phase === 'accepted' ? `${t('pi.cancelAccepted')}${cancellation.error ? ` ${esc(cancellation.error)}` : ''}`
        : cancellation.phase === 'unknown' ? `${t('pi.cancelUnknown')} ${esc(cancellation.error)}` : t('pi.requestingCancellation'), cancellation.phase === 'unknown' || cancellation.error ? 'warning' : 'info') : '';
    const executions = request.runIds.map((runId, index) => {
        const run = responses?.runs.find(item => item.id === runId);
        return `<details class="request-execution" data-request-section="run:${esc(runId)}" data-message-key="request-run:${esc(runId)}"><summary>${t('pi.executionNumber', { index: index + 1 })} ${run ? badge(run.status) : `<span>${t('common.notConfirmed')}</span>`}</summary>
      ${run ? `${runFacts(run)}${responses?.checked[run.id] ? `<small>${t('pi.lastConfirmed')} ${esc(formatDateTime(responses.checked[run.id]))}</small>` : ''}
        ${run.finalText ? `<div class="request-text chat-markdown">${renderChatMarkdown(run.finalText, { workId: w.id })}</div>` : `<p>${t('pi.noReply')}</p>`}${run.error ? feedback(esc(run.error), 'warning') : ''}`
            : `<p>${t(responses?.loading ? 'pi.readingExecution' : 'pi.executionUnconfirmed')}</p>`}</details>`;
    }).join('');
    const evidence = detail.evidence.items.map((item) => `<article class="capability"><strong>${esc(item.kind)} · ${t(item.verified ? 'pi.verified' : 'pi.observed')}</strong><p>${esc(item.summary)}</p>
    <small>${esc(item.observedAt)} · ${esc(item.objectRef)}${item.stateVersion ? ` · ${t('pi.state', { value: esc(item.stateVersion) })}` : ''}${item.codeVersion ? ` · ${t('pi.code', { value: esc(item.codeVersion) })}` : ''}</small></article>`).join('');
    const body = `<div class="request-overview"><div class="request-overview-heading"><h3>${esc(request.goal)}</h3>${status}</div>
    <p>${esc(sourceLabel(request.source))} · ${esc(t('pi.updated', { time: formatDateTime(request.updatedAt) }))}</p>${detail.checkedAt ? `<small>${t('pi.lastConfirmed')} ${esc(formatDateTime(detail.checkedAt))}</small>` : ''}</div>
    ${problem ? feedback(esc(problem), 'warning') : ''}${!live ? `<p class="muted">${t('pi.historical')}</p>` : ''}
    <section class="request-result"><h3>${t('pi.resultHeading')}</h3>
      ${request.result ? `<p class="request-text">${esc(request.result)}</p>` : ''}
      ${waiting && request.waitRef ? feedback(`${t('pi.waitingFor', { kind: esc(request.waitRef.kind) })}<small>${t('pi.deadline', { time: esc(request.waitRef.deadlineAt) })}</small>`, 'warning') : ''}
      ${request.error ? feedback(esc(request.error.message), 'warning') : ''}
      ${!request.result && (!waiting || !request.waitRef) && !request.error ? `<p>${t('pi.noResult')}</p>` : ''}
      ${cancellationStatus}${retry ? feedback(esc(retry.error || t('pi.retryUnknown')), 'warning') : ''}
    </section>
    ${responses?.visibleLoading ? pendingStatus(t('pi.readingExecutions'), 'pi-request-detail') : ''}
    <details class="request-executions" data-request-section="executions"><summary>${t('pi.executions')} <span>${request.runIds.length}</span></summary>
      ${executions || `<p>${t('pi.noRun')}</p>`}<p class="muted">${t('pi.successNote')}</p></details>
    ${responses?.errors.map(message => feedback(esc(message), 'warning')).join('') || ''}
    <details class="request-evidence" data-request-section="evidence"><summary>${t('pi.evidenceHeading')}</summary>
      <p>${t('pi.requestId')} <code>${esc(id)}</code></p>${request.waitRef ? `<p>${t('pi.waitReference')} <code>${esc(request.waitRef.id)}</code></p>` : ''}
      ${evidence || `<p>${t('pi.noEvidence')}</p>`}${detail.evidence.nextCursor ? btn(t('pi.moreEvidence'), 'next-pi-evidence', 'small') : ''}</details>`;
    const retryButton = editable && ['failed', 'cancelled', 'needs_attention'].includes(request.state) ? btn(t('pi.retryNew'), 'retry-pi-request', 'small', retry ? 'disabled' : '') : '';
    const cancelButton = editable && requestCancellable(request) ? btn(t(request.state === 'cancelling' ? 'execution.cancelling' : 'pi.cancelRequest'), 'cancel-pi-request', 'danger small', request.state === 'cancelling' || cancellation ? 'disabled' : '') : '';
    return requestDetailInspector({ requestId: id, body, actions: checkStatus + retryButton + cancelButton }, controls);
}
function requestStateLabel(state) {
    const keys = { pending: 'request.pending', running: 'request.running', waiting_result: 'request.waitingResult', waiting_apply: 'request.waitingApply', needs_attention: 'request.needsAttention', completed: 'request.completed', cancelled: 'request.cancelled', cancelling: 'request.cancelling', failed: 'request.failed' };
    return keys[state] ? t(keys[state]) : state;
}
function activityBusy(w, sessionId, messages) {
    const observed = adapter.activeRuns.get(w.id);
    const liveRun = w.run?.sessionId === sessionId ? w.run : observed?.confirmed && !observed.error && observed.run?.sessionId === sessionId ? observed.run : undefined;
    return !!liveRun && !liveRun.error && ['accepted', 'running', 'cancelling'].includes(liveRun.status) && messages.some(message => message.runId === liveRun.id && message.tool?.status === 'Running');
}
function matchingRun(w, runId, sessionId, preferDetails = false) {
    const observed = adapter.activeRuns.get(w.id);
    const details = adapter.runDetails.get(`${w.id}:${runId}`);
    const candidates = [w.run, observed?.confirmed ? observed.run : undefined,
        w.sessions.find(session => session.id === sessionId)?.runs?.find(run => run.id === runId), details];
    const matching = candidates.filter((run) => run?.id === runId && run.sessionId === sessionId);
    if (!preferDetails || details?.id !== runId || details.sessionId !== sessionId)
        return matching[0];
    const live = matching.find(run => run !== details && (run.cursor > details.cursor
        || run === w.run && !['accepted', 'running', 'cancelling'].includes(run.status) && ['accepted', 'running', 'cancelling'].includes(details.status)));
    if (!live)
        return details;
    // A completed details read supplies metadata, but must not freeze a newer live observation.
    return { ...details, status: live.status, cursor: Math.max(details.cursor, live.cursor), finished: live.finished ?? details.finished,
        error: live.error, executionError: live.executionError, errorCode: live.errorCode, errorRetryable: live.errorRetryable };
}
function terminalHistoryRun(work, runId, sessionId) {
    const run = work.run;
    // The adapter can reread only its original observation slot, not the active Run projection.
    if (!work.accessRevoked && run?.id === runId && run.sessionId === sessionId && run.historyRecovery
        && !['accepted', 'running', 'cancelling'].includes(run.status))
        return run;
}
function runHistoryProblem(run) {
    return run?.error !== run?.executionError ? run?.error : undefined;
}
function runHistoryResource(runId, sessionId) {
    return `run-history:${JSON.stringify([sessionId, runId])}`;
}
function canResumeRun(w, run) {
    return !w.accessRevoked && run.id === w.run?.id && run.sessionId === w.run.sessionId
        && !terminalHistoryRun(w, run.id, run.sessionId)
        && ['interrupted', 'accepted', 'running', 'cancelling'].includes(w.run.status)
        && (!!w.run.error || w.run.status === 'interrupted');
}
function executionMarkup(w, sessionId, runId) {
    const current = matchingRun(w, runId, sessionId);
    const original = terminalHistoryRun(w, runId, sessionId);
    const run = original || observedRunProblems(w, sessionId).find(item => item.id === runId) || current;
    const reason = run?.error || run?.executionError;
    const target = runButtonTarget(runId, sessionId), label = esc(t('execution.runDetails'));
    const summary = run && ['failed', 'cancelled', 'interrupted'].includes(run.status)
        ? badge(t('execution.runStatus', { status: stateText(run.status) })) : !run ? `<span>${t('execution.execution')}</span>` : '';
    // Normal progress belongs to the reply; failures retain their original Run.
    return `<div class="message-execution" data-message-key="${esc(`${adapter.identityEpoch}:${w.id}:${sessionId}:execution:${runId}`)}"><div class="execution-summary">${summary}${btn(icon('info', ICON.control), 'run-details', 'icon-button quiet', `${target} aria-label="${label}" data-ui-tip="${label}" aria-controls="run-inspector"`)}</div>${reason ? feedback(esc(reason), 'warning') : ''}${modelFailureHelp(run)}${current && canResumeRun(w, current) ? btn(t('execution.resume'), 'resume-run', 'text-button', target) : ''}</div>`;
}
function modelFailureHelp(run) {
    if (!run || !['MODEL_AUTHENTICATION_FAILED', 'MODEL_PERMISSION_DENIED'].includes(run.errorCode ?? ''))
        return '';
    if (adapter.state.core.role !== 'admin')
        return `<p class="muted">${t('merge.askAdmin')}</p>`;
    return adapter.hosted ? `<p class="muted">${t('merge.hostedAdminBefore')} <strong>${t('account.settings')}</strong>${t('merge.hostedAdminAfter')}</p>` : `<p class="muted">${t('merge.localAdmin')}</p>`;
}
function unmatchedExecutions(w, sessionId, messages) {
    const bound = new Set(activityGroups(messages).flatMap(group => group.messages.map(message => message.runId)).filter(Boolean));
    const runs = [...(w.sessions.find(session => session.id === sessionId)?.runs || [])];
    const problems = observedRunProblems(w, sessionId);
    if (w.run?.sessionId === sessionId && !runs.some(run => run.id === w.run.id))
        runs.push(w.run);
    const active = adapter.activeRuns.get(w.id);
    if (active?.confirmed && active.run?.sessionId === sessionId && !runs.some(run => run.id === active.run.id))
        runs.push(active.run);
    const missing = [...runs, ...problems.filter(run => !runs.some(item => item.id === run.id))].filter(run => !bound.has(run.id));
    if (!missing.length)
        return '';
    const current = missing.filter(run => run.error || run.executionError || ['accepted', 'running', 'cancelling', 'failed', 'interrupted'].includes(run.status)), history = missing.filter(run => !current.includes(run));
    return `<div class="unmatched-executions">${current.map(run => executionMarkup(w, sessionId, run.id)).join('')}${history.length ? `<details><summary>${t('execution.sessionExecutions', { count: history.length })}</summary>${history.map(run => executionMarkup(w, sessionId, run.id)).join('')}</details>` : ''}</div>`;
}
function workspaceChatToggle(w) {
    if (route()[0] === 'app' || view.layout !== 'workspace' || !['Services', 'Files'].includes(view.tab))
        return '';
    const panels = workspacePanels.get(w.id), hidden = !activeRequests() && !activeRunInspection() && (workspaceIsNarrow() ? !panels.narrowChat : panels.collapsed);
    return layoutButton('panel-right', hidden ? t('focus.showChat') : t('focus.hideChat'), 'toggle-workspace-chat', `aria-expanded="${!hidden}" aria-controls="workspace-chat"`);
}
let preserveChatReading = false;
function captureChatAnchor(messages) {
    const viewport = messages.getBoundingClientRect();
    let anchor;
    for (const node of messages.querySelectorAll('[data-message-key], [data-activity-key]')) {
        const rect = node.getBoundingClientRect();
        if (!node.getClientRects().length || rect.bottom <= viewport.top || rect.top >= viewport.bottom)
            continue;
        if (!anchor) {
            anchor = node;
            continue;
        }
        // Keep a visible header; when it is above the viewport, follow the visible
        // tool or raw preview inside it instead of anchoring the whole Activity.
        if (!anchor.contains(node) || anchor.getBoundingClientRect().top >= viewport.top)
            break;
        anchor = node;
    }
    if (!anchor)
        return;
    const source = anchor.dataset.sourceKey;
    const fragments = source ? [...messages.querySelectorAll('[data-message-key], [data-activity-key]')]
        .filter(node => node.dataset.sourceKey === source)
        .map(node => node.dataset.messageKey ?? node.dataset.activityKey ?? '') : [];
    return { key: anchor.dataset.messageKey ?? anchor.dataset.activityKey,
        offset: anchor.getBoundingClientRect().top - viewport.top, source, fragments, text: readingSnippet(messages) };
}
/** The first visible characters let a split saved block keep the exact prose
 * the reader was looking at, rather than the old node's top edge. */
function readingSnippet(messages) {
    const viewport = messages.getBoundingClientRect();
    const range = document.caretRangeFromPoint?.(viewport.left + 24, viewport.top + 2);
    const node = range?.startContainer;
    if (!node)
        return;
    const text = (node.textContent ?? '').slice(range.startOffset, range.startOffset + 64).trim();
    return text.length >= 8 ? text : undefined;
}
function scrollToSnippet(messages, snippet, candidates) {
    const viewport = messages.getBoundingClientRect();
    for (const node of candidates) {
        if (!node.getClientRects().length)
            continue;
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        let textNode;
        while ((textNode = walker.nextNode())) {
            const value = textNode.nodeValue ?? '', at = value.indexOf(snippet);
            if (at < 0)
                continue;
            const range = document.createRange();
            range.setStart(textNode, at);
            range.setEnd(textNode, Math.min(value.length, at + snippet.length));
            const rect = range.getBoundingClientRect();
            if (!rect.height)
                continue;
            messages.scrollTop += rect.top - viewport.top - 2;
            return true;
        }
    }
    return false;
}
function restoreChatAnchor(messages, anchor) {
    if (!anchor?.key)
        return;
    const keyed = [...messages.querySelectorAll('[data-message-key], [data-activity-key]')];
    const match = (node) => node.dataset.messageKey === anchor.key || node.dataset.activityKey === anchor.key;
    const sourced = anchor.source ? keyed.filter(node => node.dataset.sourceKey === anchor.source) : [];
    // Relocate prose only when verified source fragments changed. Ordinary streaming,
    // layout and stable split history retain the original node's exact pixel offset.
    const fragments = sourced.map(node => node.dataset.messageKey ?? node.dataset.activityKey ?? '');
    if (anchor.text && readingFragmentsChanged(anchor.key, anchor.fragments ?? [], fragments)
        && scrollToSnippet(messages, anchor.text, sourced))
        return;
    let node = keyed.find(node => match(node) && node.getClientRects().length);
    if (!node && sourced.length) {
        const viewport = messages.getBoundingClientRect();
        node = sourced.find(candidate => candidate.getClientRects().length && candidate.getBoundingClientRect().bottom > viewport.top);
    }
    if (node)
        messages.scrollTop += node.getBoundingClientRect().top - messages.getBoundingClientRect().top - anchor.offset;
}
function rememberChatPosition() {
    const messages = root.querySelector('#messages');
    if (!messages?.clientHeight || !messages.dataset.readingKey)
        return;
    chatReading.set(messages.dataset.readingKey, { scroll: messages.scrollTop, pinned: view.scrollPinned, anchor: view.scrollPinned ? undefined : captureChatAnchor(messages) });
}
function restoreChatPosition() {
    const messages = root.querySelector('#messages');
    if (!messages?.clientHeight)
        return;
    const saved = chatReading.get(messages.dataset.readingKey || '');
    if (!saved)
        return;
    messages.scrollTop = saved.pinned ? messages.scrollHeight : saved.scroll;
    if (!saved.pinned)
        restoreChatAnchor(messages, saved.anchor);
}
function applyWorkspaceSizing() {
    const layout = root.querySelector('.service-workspace'), separator = root.querySelector('#workspace-splitter'), work = current();
    if (!layout || !separator || !work)
        return;
    const geometry = splitGeometry(layout.clientWidth, workspacePanels.get(work.id).ratio);
    layout.style.setProperty('--service-size', `${geometry.service}px`);
    separator.setAttribute('aria-valuenow', String(Math.round(geometry.ratio * 100)));
    separator.setAttribute('aria-valuemin', String(Math.round(geometry.minimum / geometry.available * 100)));
    separator.setAttribute('aria-valuemax', String(Math.round(geometry.maximum / geometry.available * 100)));
    separator.setAttribute('aria-valuetext', t('work.splitValue', { service: Math.round(geometry.ratio * 100), chat: 100 - Math.round(geometry.ratio * 100) }));
}
/** Presentation for internal tool status identifiers; comparisons keep the raw values. */
function toolStatusText(status) {
    return status === 'Result not confirmed' ? t('activity.resultUnconfirmed') // i18n-exempt: internal tool status identifier
        : status === 'Running' ? t('activity.running')
            : status === 'Completed' ? t('activity.completed')
                : status === 'Failed' ? t('activity.statusFailed')
                    : status || '';
}
function replyStatusMarkup(w, sessionId, run) {
    const label = run.cancellationRequested || run.status === 'cancelling' ? t('execution.cancelling') : t('chat.waitingReply');
    return `<span class="reply-slot" role="status" aria-busy="true" aria-label="${esc(label)}" data-run-id="${esc(run.id)}">${pendingDots()}</span>`;
}
function messageSubmissionMarkup(w, message) {
    const submission = message.submission;
    if (!submission || submission.phase === 'accepted')
        return '';
    const label = submission.phase === 'sending' ? (submission.stopping ? t('chat.stoppingPreviousRun') : t('chat.sending')) : submission.phase === 'unknown' ? t('chat.sendUnknown') : t('chat.sendFailed');
    const attributes = `aria-label="${esc(label)}" data-ui-tip="${esc(label)}"`;
    if (submission.phase === 'sending')
        return `<span class="message-submission sending" role="status" tabindex="0" ${attributes}>${icon('send-pending', ICON.control)}</span>`;
    return `<span class="message-submission ${submission.phase}">${btn(icon(submission.phase === 'failed' ? 'send-failed' : 'send-unknown', ICON.control), 'chat-submission', 'icon-button quiet', `${attributes} data-submission-key="${esc(submission.key)}" data-session="${esc(w.sessions.find(s => s.messages.includes(message))?.id || '')}" aria-haspopup="dialog"`)}</span>`;
}
function inlineReplyTail(html, tail) {
    return /<\/(?:p|li|h[1-6])>\s*(?:<\/(?:ul|ol|blockquote)>\s*)*$/.test(html) ? html.replace(/(<\/(?:p|li|h[1-6])>)(\s*(?:<\/(?:ul|ol|blockquote)>\s*)*)$/, `${tail}$1$2`) : html + tail;
}
function messageHistoryMarkup(sessionId, message) {
    if (!message.historyIncomplete && !message.historyOrderUnconfirmed && !message.historyRecoveryUnconfirmed)
        return '';
    if (message.submission && message.submission.phase !== 'accepted')
        return '';
    const label = t('chat.historyStatus');
    return btn(icon('send-unknown', ICON.control), 'chat-history-status', 'icon-button quiet message-history-status', `data-id="${esc(message.id || '')}" data-session="${esc(sessionId)}" data-run-id="${esc(message.runId || '')}" aria-label="${esc(label)}" data-ui-tip="${esc(label)}" aria-haspopup="dialog"`);
}
const chatFormDrafts = new Map();
let renderedChatForm;
function eligibleChatFormMessage(w, sessionId, message) {
    if (message.role !== 'assistant' || message.tool || !message.historyStored || !message.id || !message.runId
        || message.historyIncomplete || message.historyOrderUnconfirmed || message.historyRecoveryUnconfirmed)
        return false;
    const run = w.run?.id === message.runId ? w.run : w.sessions.find(session => session.id === sessionId)?.runs?.find(item => item.id === message.runId);
    return run?.sessionId === sessionId && run.status === 'succeeded';
}
function chatFormSource(w, sessionId) {
    const session = w.sessions.find(item => item.id === sessionId);
    const message = session?.messages.at(-1);
    if (view.session !== sessionId || !session || !session.checkedAt || session.loading || session.error
        || !message || !eligibleChatFormMessage(w, sessionId, message))
        return;
    const operation = adapter.sessionManagement.operation(w.id, sessionId);
    if (operation?.kind === 'delete' && operation.phase !== 'failed')
        return;
    const supported = adapter.cancelAndSendCapabilities.get(w.id) === 1;
    const observation = adapter.activeRuns.get(w.id);
    const active = supported ? observation?.run : w.run;
    const idle = (!supported || !!observation?.confirmed && !observation.error)
        && (!active || !['accepted', 'running', 'cancelling'].includes(active.status));
    const id = `chat-form-${encodeURIComponent(JSON.stringify([adapter.identityEpoch, w.id, sessionId, message.runId, message.id]))}`;
    const canSend = idle && !adapter.coreGate.blocked && adapter.project(w).usable && adapter.modelReady(w.id, sessionId)
        && !adapter.chatSubmissions.has(w.id);
    return { id, draftKey: draftKey(w, sessionId), workId: w.id, sessionId, text: message.text, canSend };
}
function messageFormRenderer(w, session) {
    const source = chatFormSource(w, session.id);
    const latest = session.messages.at(-1);
    return (message) => {
        if (!eligibleChatFormMessage(w, session.id, message))
            return;
        return (fields) => {
            if (!source || message !== latest)
                return renderChatForm(fields, esc);
            renderedChatForm = { source, fields };
            const draft = chatFormDrafts.get(source.draftKey);
            return renderChatForm(fields, esc, { ...source, answers: draft?.id === source.id ? draft.answers : undefined });
        };
    };
}
function messageMarkup(w, sessionId, messages, replyRun, formForMessage) {
    const scope = `${adapter.identityEpoch}:${w.id}:${sessionId}`;
    const groups = activityGroups(messages, activityLayouts.get(scope)), anchors = executionAnchors(groups), seenAuthors = new Set();
    activityLayouts.set(scope, groups.filter(group => group.activity));
    const toolWait = replyRun ? groups.findLastIndex(group => group.activity && group.messages.some(m => m.runId === replyRun.id && m.tool?.status === 'Running')) : -1;
    const textWait = replyRun && toolWait < 0 ? groups.findLastIndex(group => group.messages.some(m => m.runId === replyRun.id && m.role === 'assistant' && !m.tool && !!m.text)) : -1;
    const wait = replyRun ? replyStatusMarkup(w, sessionId, replyRun) : '';
    return groups.map((group, index) => {
        const execution = (anchors.get(index) || []).map(id => `${replyRun?.id === id && toolWait < 0 && textWait < 0 ? wait : ''}${executionMarkup(w, sessionId, id)}`).join('');
        const key = `${scope}:${group.key}`;
        if (group.activity) {
            const running = group.messages.some(m => m.tool?.status === 'Running'), failures = group.messages.filter(m => m.tool?.status === 'Failed'), unknown = group.messages.some(m => m.tool?.status?.includes('confirmed'));
            const busy = activityBusy(w, sessionId, group.messages);
            const activityState = failures.length ? t('activity.needsAttention') : running ? t('activity.running') : unknown ? t('activity.resultUnconfirmed') : t('activity.completed');
            const summary = group.messages.length === 1 ? `${esc(group.messages[0]?.tool?.name)} <small>${esc(activityState)}</small>` : t('activity.summaryMany', { count: group.messages.length, state: activityState });
            return `<details class="activity" data-message-key="${esc(key)}" data-activity-key="${esc(key)}" ${expandedActivity.get(key) ? 'open' : ''} aria-busy="${busy}"><summary>${icon('terminal', ICON.inline)} ${summary}${busy && failures.length ? t('activity.stillRunning') : ''}${toolWait === index ? wait : ''}${failures.length ? `${t('activity.failedCount', { count: failures.length })}<small class="activity-error">${esc(failures[0]?.tool?.content?.slice(0, 160) || t('activity.toolFailed'))}</small>` : ''}</summary>${group.messages.map(m => {
                const toolKey = `${scope}:tool:${JSON.stringify([m.runId ?? null, m.tool?.id ?? m.id])}`;
                const rawKey = `${toolKey}:raw`;
                return `<details class="tool-event" data-message-key="${esc(toolKey)}" data-activity-key="${esc(toolKey)}" ${expandedActivity.get(toolKey) ? 'open' : ''}><summary>${esc(m.tool?.name)} · ${esc(toolStatusText(m.tool?.status))}</summary>${m.historyIncomplete ? `<small class="history-partial">${t('activity.partialResult')}</small>` : ''}<div class="tool-result-preview">${esc((m.tool?.content || '').slice(0, 600))}${(m.tool?.content?.length || 0) > 600 ? '…' : ''}</div><details class="tool-raw" data-activity-key="${esc(rawKey)}" ${expandedActivity.get(rawKey) ? 'open' : ''}><summary>${t('chat.rawToolResult')}</summary><pre>${esc(m.tool?.content)}</pre></details></details>`;
            }).join('')}</details>${messageHistoryMarkup(sessionId, group.messages.find(m => m.historyIncomplete || m.historyOrderUnconfirmed || m.historyRecoveryUnconfirmed) || group.messages[0])}${execution}`;
        }
        return group.messages.map((m, messageIndex) => {
            const author = m.role === 'assistant' && (!m.runId || !seenAuthors.has(m.runId));
            if (m.runId && m.role === 'assistant')
                seenAuthors.add(m.runId);
            const form = formForMessage?.(m);
            let body = m.role === 'assistant' && !m.historyIncomplete ? renderChatMarkdown(m.text, { workId: w.id, form }) : esc(m.text);
            if (textWait === index && messageIndex === group.messages.length - 1)
                body = inlineReplyTail(body, wait);
            const readingSource = messageReadingSource(m);
            return `<div class="message ${m.role}" data-message-key="${esc(key)}"${readingSource ? ` data-source-key="${esc(readingSource)}"` : ''}>${author ? `<div class="message-author">${icon('spark', ICON.inline)} piwork</div>` : ''}<div class="message-text${m.role === 'assistant' ? ' chat-markdown' : ''}">${body}</div>${m.images?.length ? `<div class="chat-message-images">${m.images.map(image => historyImageMarkup(w, sessionId, m.runId, image)).join('')}</div>` : ''}${m.pendingImages?.length ? `<div class="chat-message-images">${m.pendingImages.map(image => `<img class="pending-chat-image" src="data:${esc(image.mimeType)};base64,${esc(image.data)}" alt="${esc(t('imagePreview.alt'))}">`).join('')}</div>` : ''}${messageSubmissionMarkup(w, m)}${messageHistoryMarkup(sessionId, m)}${m.source ? `<button class="source-chip" data-action="open-source" data-path="${esc(m.source)}">${busyIcon(fileReadPending(m.source), "file", ICON.inline)} ${esc(m.source)}</button>` : ''}</div>`;
        }).join('') + execution;
    }).join('');
}
const webCommands = ['new', 'resume', 'model', 'thinking', 'settings'];
function paletteToken(draft) { const match = /^(\s*)\/([^\s]*)/.exec(draft); return match && view.commandCaret >= match[1].length + 1 && view.commandCaret <= match[0].length ? match[2] : undefined; }
function commandChoices(w, draft) {
    if (view.literalSlash || view.commandDismissed === draft || paletteToken(draft) === undefined)
        return [];
    const query = paletteToken(draft).toLowerCase();
    const directory = adapter.commands.get(w.id);
    return [...webCommands.map(name => ({ command: `/${name}`, kind: 'web', description: { new: t('command.new'), resume: t('command.resume'), model: t('command.model'), thinking: t('command.thinking'), settings: t('command.settings') }[name] || '', sourceName: 'Desktop' })), ...(directory?.confirmed && !directory.error ? directory.items : [])].filter(command => command.command.slice(1).toLowerCase().includes(query)).slice(0, 30);
}
function commandPalette(w, draft) {
    const items = commandChoices(w, draft);
    if (view.literalSlash || view.commandDismissed === draft || paletteToken(draft) === undefined)
        return '';
    if (!adapter.commands.has(w.id) && adapter.chatCapabilities.has(w.id))
        queueMicrotask(() => { if (!adapter.commands.has(w.id))
            void adapter.loadCommands(w.id); });
    view.commandIndex = Math.min(view.commandIndex, Math.max(0, items.length - 1));
    const directory = adapter.commands.get(w.id);
    return `<div class="command-palette menu-list" role="listbox" aria-label="${esc(t('command.paletteAria'))}">${items.map((command, index) => `${index === 0 || items[index - 1]?.kind !== command.kind ? `<small>${esc(command.kind === 'web' ? t('command.groupWorkspace') : command.kind === 'skill' ? t('command.groupSkills') : t('command.groupTemplates'))}</small>` : ''}<button class="button" data-action="choose-command" data-command="${esc(command.command)}" role="option" aria-selected="${index === view.commandIndex}"><strong>${esc(command.command)}</strong><span>${esc(command.description)}</span><small>${esc(command.sourceName)}</small></button>`).join('')}${directory?.loading ? pendingStatus(t('command.loading'), 'load-commands') : directory?.error ? `<p role="status">${esc(directory.error)} ${btn(t('common.retry'), 'load-commands', 'text-button')}</p>` : directory?.confirmed && !directory.items.length ? `<p>${t('command.none')}</p>` : ''}${!items.length ? `<p>${t('command.noMatch')}</p>` : ''}</div>`;
}
function fillCommand(command) {
    const work = current();
    if (!work)
        return;
    const key = draftKey(work), draft = view.drafts[key] || '';
    textDraftRevisions.set(key, (textDraftRevisions.get(key) || 0) + 1);
    view.drafts[key] = draft.replace(/^(\s*)\/[^\s]*/, `$1${command}`) + (/\s/.test(draft.trimStart()) ? '' : ' ');
    view.commandIndex = 0;
    render();
    const input = root.querySelector('#composer');
    if (input) {
        input.value = view.drafts[key];
        input.focus();
        const position = (/^\s*\/[^\s]*/.exec(input.value)?.[0].length ?? input.value.length) + 1;
        view.commandCaret = Math.min(position, input.value.length);
        input.setSelectionRange(view.commandCaret, view.commandCaret);
    }
}
function fileReadPending(path) {
    return [...actions.records.values()].some(record => record.pending && record.work === current()?.id && record.view === location.hash && ['open-file', 'open-source', 'retry-file-preview'].includes(record.action || '') && record.resource === path);
}
function fileRefreshButton(w, idleLabel = t('files.refresh')) {
    const record = [...actions.records.values()].filter(item => ['refresh-files', 'file-path'].includes(item.action || '') && item.work === w.id && (item.resource === (view.file || view.path) || item.origin === (view.file || view.path)) && item.view === location.hash).sort((a, b) => b.token - a.token)[0];
    const pending = !!record?.pending || !!adapter.directories.get(`${w.id}:${view.path}`)?.loading;
    const label = pending ? (record && Date.now() - record.started >= 10000 ? t('files.stillReading') : t('files.reading')) : idleLabel;
    return btn(pending && !!adapter.directories.get(`${w.id}:${view.path}`)?.checkedAt ? pendingDots() : icon('refresh', ICON.control), 'refresh-files', `icon-button quiet file-refresh ${pending ? 'is-reading' : ''}`, `aria-label="${label}" data-ui-tip="${label}" ${pending ? 'aria-disabled="true" aria-busy="true" data-read-busy="true"' : ''}`);
}
function files(w) {
    if (view.file)
        return fileTarget(w);
    const directory = adapter.directories.get(`${w.id}:${view.path}`);
    const filesError = directory?.error || (!directory && view.path === '/' ? w.resourceErrors?.files : '') || (adapter.state.scenario === 'files-failed' ? t('files.capabilityUnreachable') : '');
    const initialRead = !directory?.checkedAt && !filesError;
    const list = w.files.filter((x) => {
        const parent = x.path.slice(0, x.path.lastIndexOf("/")) || "/";
        return parent === view.path;
    });
    // Only the current table's validated listing can retire invisible selection.
    // Original mutation results and unknown locks remain independent owners.
    view.selected = confirmedDirectorySelection(view.selected, list.map(file => file.path), directory);
    const upload = filesUploadState();
    // Helpers stay out of the idle path: with no upload the trigger is the plain menu button.
    const uploadLabel = upload ? uploadTriggerLabel(upload) : t('files.moreActions');
    const addAction = `<div class="file-add-anchor${upload ? ' uploading' : ''}">${btn(upload ? uploadTriggerMarkup(upload) : icon('more', ICON.control), 'file-add', 'icon-button quiet', `id="file-add-trigger" aria-label="${esc(uploadLabel)}" data-ui-tip="${esc(uploadLabel)}" aria-haspopup="menu" aria-expanded="${!!fileActionsContext}" aria-controls="file-actions" ${upload ? 'aria-busy="true" data-pending-action="upload-input confirm-upload-overwrite confirm-install"' : ''}`)}${fileActionsContext ? `<div id="file-actions" class="file-actions-menu compact-menu" role="menu" aria-label="${esc(t('files.actionsMenu'))}">${btn(`${icon('upload', ICON.control)} ${t('files.upload')}`, 'upload', '', 'role="menuitem" tabindex="-1"')}${btn(`${icon('folder', ICON.control)} ${t('files.newFolder')}`, 'new-folder', '', 'role="menuitem" tabindex="-1"')}<div class="file-actions-separator" role="separator"></div>${btn(`${icon('external', ICON.control)} ${t('files.connectWebdav')}`, 'webdav', '', 'role="menuitem" tabindex="-1"')}${upload ? `<div class="file-upload-detail" role="status" aria-live="polite" data-upload-detail>${uploadDetailMarkup(upload)}</div>` : ''}</div>` : ''}</div>`;
    const receipt = [...actions.records.values()].find(record => record.work === w.id && record.origin === view.path && record.kind === 'files' && record.resultTone === 'success' && record.result && !record.blocked && record.refresh !== 'failed' && (record.visibleUntil || 0) > Date.now());
    const toolbarActions = view.selected.length
        ? `<span class="selection-count" role="status">${t('files.selectedCount', { count: view.selected.length })}</span>${btn(icon("copy", ICON.control), "file-copy", "icon-button quiet", `aria-label="${esc(t('files.copySelected'))}" data-ui-tip="${esc(t('files.copySelected'))}"`)}${btn(icon("move", ICON.control), "file-move", "icon-button quiet", `aria-label="${esc(t('files.moveSelected'))}" data-ui-tip="${esc(t('files.moveSelected'))}"`)}${btn(icon("trash", ICON.control), "file-delete", "icon-button quiet danger", `aria-label="${esc(t('files.deleteSelected'))}" data-ui-tip="${esc(t('files.deleteSelected'))}"`)}${upload ? addAction : btn(icon("close", ICON.control), "clear-selection", "icon-button quiet", `aria-label="${esc(t('files.clearSelection'))}" data-ui-tip="${esc(t('files.clearSelection'))}"`)}`
        : `${fileRefreshButton(w)}${addAction}`;
    return `${filesRestoreNotice ? feedback(esc(filesRestoreNotice), "warning") : ""}${filesError ? readFailure(t('files.couldNotRead', { path: view.path }), filesError, "refresh-files", !!directory?.loading) : ""}<div class="files-toolbar"><div class="breadcrumbs"><button data-action="file-path" data-path="/">${icon("folder", ICON.control)} ${t('files.workspace')}</button>${view.path
        .split("/")
        .filter(Boolean)
        .map((p, i, a) => `${icon("chevron", ICON.inline)}<button data-action="file-path" data-path="/${esc(a.slice(0, i + 1).join("/"))}">${esc(p)}</button>`)
        .join("")}</div><div class="actions file-toolbar-actions">${toolbarActions}<span class="file-receipt" data-file-receipt role="status">${receipt ? `${icon('check', ICON.inline)}<span class="sr-only">${esc(receipt.result)}</span>` : ''}</span></div></div><div class="object-action-status" data-files-feedback>${fileDropProblems.has(filesFeedbackKey(w.id, view.path)) ? `<p role="status">${esc(fileDropProblems.get(filesFeedbackKey(w.id, view.path)))}</p>` : ''}</div><div class="file-drop-area" data-file-drop-area>${initialRead ? readPlaceholder(t('files.loadingPath', { path: view.path })) : !directory?.checkedAt && filesError ? '' : list.length ? `<div class="file-table"><div class="file-head"><span></span><span>${t('files.colName')}</span><span>${t('files.colSize')}</span><span>${t('files.colModified')}</span><span></span></div>${list.map((f) => `<div class="file-row"><label class="file-select-hit"><input type="checkbox" class="${checkboxClass}" aria-label="${esc(t('files.selectName', { name: f.name }))}" data-file-select="${esc(f.path)}" ${view.selected.includes(f.path) ? "checked" : ""}></label><button class="file-name" data-action="open-file" data-path="${esc(f.path)}">${busyIcon(fileReadPending(f.path), f.kind === "directory" ? "folder" : f.kind === "special" ? "terminal" : "file", ICON.control)}<span>${esc(f.name)}<small>${f.kind === "special" ? t('files.kindSpecial') : f.kind === "directory" ? t('files.kindFolder') : f.preview?.kind === "text" ? t('files.kindText') : f.preview?.kind === "image" ? t('files.kindImage') : f.preview?.kind === "download-only" ? t('files.kindDownloadOnly') : t('files.kindFile')}</small></span></button><span>${f.kind === "directory" || f.kind === "special" ? "—" : size(f.size)}</span><span>${esc(f.modified)}</span><span data-ui-leaf data-file-command="${esc(f.path)}"></span></div>`).join("")}</div>` : empty("folder", t('files.emptyTitle'), t('files.emptyBody'), btn(t('files.upload'), "upload", "primary"))}<div class="file-drop-overlay" data-file-drop-overlay aria-hidden="true" hidden>${icon("upload", ICON.display)}<strong>${t('files.dropHere')}</strong><span class="file-drop-path" data-file-drop-path></span></div></div>${transferResults()}`;
}
function fileTargetBackLink() {
    return btn(`${icon("arrow", ICON.inline)}<span>${t('files.backToFiles')}</span>`, "close-file", "quiet small file-target-back", `aria-label="${esc(t('files.backToFiles'))}"`);
}
function fileTarget(w) {
    const path = view.file, f = w.files.find(item => item.path === path);
    const name = f?.name || path.slice(path.lastIndexOf('/') + 1) || path;
    const source = fileSourceReturn && fileSourceReturn.navigation.epoch === adapter.identityEpoch && fileSourceReturn.navigation.workId === w.id
        && fileSourceReturn.path === path;
    const writes = [...actions.records.values()].filter(item => item.work === w.id && item.resource === path && ['save-file', 'dirty-save'].includes(item.action || ''));
    const unconfirmed = view.fileWriteUncertain || writes.some(item => item.blocked);
    const savedCheck = writes.find(item => item.result && !item.blocked && !item.error && item.resultTone !== 'error' && item.resultTone !== 'unknown' && (item.refresh === 'failed' || item.refresh === 'refreshing'));
    const savedState = view.fileEditable && (view.fileStatus === 'ready' || dirty())
        ? `<span class="file-save-state">${badge(unconfirmed ? t('common.notConfirmed') : dirty() ? t('editor.unsaved') : t('editor.saved'))}</span>` : '';
    const toolbar = `<div class="files-toolbar file-target-toolbar">${fileTargetBackLink()}<div class="file-target-heading" title="${esc(path)}"><strong>${esc(name)}</strong><span class="mono muted">${esc(path)}</span></div><div class="actions file-toolbar-actions">${savedState}${source ? btn(`${icon('arrow', ICON.inline)} ${t('files.backToRequest')}`, 'back-to-file-source', 'quiet small') : ''}${fileRefreshButton(w, t('files.refreshFile'))}</div></div>`;
    const retry = `${btn(t('common.retry'), "retry-file-preview", "small")}${btn(t('files.backToFiles'), "close-file", "primary")}`;
    if (view.fileStatus === 'loading' || !f && view.fileStatus === 'idle')
        return `${toolbar}${readPlaceholder(t('files.readingName', { name }), 'file')}`;
    if (view.fileStatus === 'missing')
        return `${toolbar}${dirty() ? feedback(t('files.unsavedDraftKept'), 'warning') : ''}${empty("file", t('files.notFound'), t('files.notInWorkspaceMaybeMoved', { path: esc(path) }), retry)}`;
    if (view.fileStatus === 'unavailable')
        return `${toolbar}${feedback(esc(view.fileError || t('files.cannotOpenNow')), 'warning', retry)}`;
    if (view.fileStatus === 'error')
        return `${toolbar}${feedback(esc(view.fileError || t('files.couldNotReadFile')), 'warning', retry)}`;
    if (!f)
        return `${toolbar}${empty("file", t('files.notFound'), t('files.notInWorkspace', { path: esc(path) }), retry)}`;
    if (f.kind === 'special')
        return `${toolbar}${empty("terminal", t('files.specialTitle'), t('files.specialBody'), fileTargetBackLink())}`;
    const preview = f.preview;
    const keepDraft = view.fileEditable && (dirty() || view.fileReread !== null || view.fileWriteUncertain);
    if (keepDraft || preview?.kind === 'text')
        return `${toolbar}${savedCheck ? savedCheck.refresh === 'failed' ? feedback(esc(actions.message(savedCheck)), 'warning', btn(t('editor.rereadSaved'), 'refresh-files', 'small')) : `<p role="status" class="file-version-check">${t('save.savedConfirming')}</p>` : ''}<div class="object-action-status" data-files-feedback></div>${textEditor(f)}`;
    if (preview?.kind === 'image')
        return `${toolbar}${imagePreview(f, preview)}`;
    if (preview?.kind === 'download-only')
        return `${toolbar}${downloadOnlyPreview(f, preview)}`;
    return `${toolbar}${readPlaceholder(t('files.readingName', { name }), 'file')}`;
}
function imagePreview(f, preview) {
    const label = preview.mimeType === 'image/png' ? t('files.imagePng') : preview.mimeType === 'image/jpeg' ? t('files.imageJpeg') : t('files.imageWebp');
    return `<figure class="file-image-preview"><img src="${esc(preview.url)}" alt="${esc(f.name)}"><figcaption>${esc(label)} · ${preview.width}×${preview.height} · ${size(f.size)}${f.modified ? ` · ${esc(f.modified)}` : ''}</figcaption></figure><div class="editor-footer"><span>${t('files.readOnlyPreview')}</span><div class="actions">${btn(t('files.downloadFile'), "download-file", "primary", `data-path="${esc(f.path)}"`)}</div></div>`;
}
function downloadOnlyPreview(f, preview) {
    const reason = preview.reason === 'oversized'
        ? t('files.oversized')
        : preview.reason === 'document'
            ? t('files.document')
            : preview.reason === 'unsupported'
                ? t('files.unsupported')
                : t('files.notUtf8');
    const details = `${size(f.size)}${f.modified ? ` · ${esc(f.modified)}` : ''}`;
    return empty("file", t('files.downloadToOpen'), `${esc(reason)} ${details}. ${t('files.savedAvailable')}`, btn(`${icon("download", ICON.inline)} ${t('files.downloadFile')}`, "download-file", "primary", `data-path="${esc(f.path)}"`));
}
const decodePaths = (value) => value ? JSON.parse(value) : [];
const size = (n) => n >= 1048576
    ? `${(n / 1048576).toFixed(1)} MiB`
    : n >= 1024
        ? `${(n / 1024).toFixed(1)} KB`
        : `${n} B`;
/** Keep untrusted server prose out of the primary result while retaining safe codes. */
function transferResultMessage(result) {
    const { message, code } = transferResultSummary(result);
    return code ? esc(message) + ' <code>' + esc(code) + '</code>' : esc(message);
}
function transferResults() {
    const work = current();
    const latest = work ? fileResultEvidence.get(filesFeedbackKey(work.id, view.path)) || [] : [];
    const locked = work ? unknownFiles.reviewSnapshot(work.id).locks.flatMap(lock => lock.paths) : [];
    const results = [...latest.filter(item => item.status !== 'unknown' || locked.includes(item.path)), ...[...new Set(locked)].filter(path => !latest.some(item => item.path === path && item.status === 'unknown')).map(path => ({ path, status: 'unknown', message: t('fileResults.unknownMessage') }))];
    return results.some(result => result.status !== "succeeded")
        ? `<section class="transfer-results"><h3>${t('transfer.results')} <span>${results.some((r) => r.status !== "succeeded") ? t('transfer.someNeedAttention') : ""}</span></h3>${results.map((r) => `<div class="transfer-row">${icon(r.status === "succeeded" ? "check" : "info", ICON.inline)}<code>${esc(r.path)}</code><span>${transferResultMessage(r)}</span></div>`).join("")}${results.some((r) => r.status === "unknown") ? btn(t('transfer.refreshToVerify'), "refresh-files", "small") : ""}</section>`
        : "";
}
function textEditor(f) {
    const editable = view.fileEditable;
    const reread = view.fileReread?.preview?.kind === 'text' ? view.fileReread.preview.content : null;
    const rereadOther = !!view.fileReread && view.fileReread.preview?.kind !== 'text';
    return `${editable ? `${!view.fileBaseline ? view.fileUnprotected ? feedback(t('save.unprotected'), "warning") : feedback(t('editor.noModificationTime'), "warning", btn(t('editor.allowUnprotected'), "allow-unprotected-file", "small")) : ""}${view.fileWriteUncertain ? feedback(t('editor.previousWriteReview'), "warning", btn(t('editor.rereadSaved'), "refresh-files", "small")) : ""}${rereadOther ? feedback(t('editor.noLongerEditable'), "warning", btn(t('editor.downloadSaved'), "download-file", "small", `data-path="${esc(f.path)}"`)) : ""}${reread !== null ? `<section class="file-reread"><h3>${t('editor.currentSavedVersion')}</h3><pre>${esc(reread)}</pre>${btn(t('editor.overwriteReread'), "use-reread-version", "small")}</section>` : ""}<textarea id="file-editor" class="${cn(fieldClass, 'file-editor')}" spellcheck="false" aria-label="${esc(t('editor.editName', { name: f.name }))}">${textareaContent(view.fileDraft)}</textarea><div class="editor-footer"><span>${t('editor.footer', { size: size(new TextEncoder().encode(view.fileDraft).length) })}</span><div class="actions">${btn(t('editor.downloadSaved'), "download-file", "quiet", `data-path="${esc(f.path)}"`)}${btn(t('editor.discard'), "discard-file", "quiet", dirty() ? "" : "disabled")}${btn(t('editor.saveFile'), "save-file", "primary", dirty() ? "" : "disabled")}</div></div>` : empty("file", t('files.downloadToOpen'), t('editor.editorLimit'), btn(`${icon("download", ICON.inline)} ${t('files.downloadFile')}`, "download-file", "primary", `data-path="${esc(f.path)}"`))}`;
}
const workSettingsTabs = [
    { tab: 'Skills', id: 'settings-tab-skills', label: 'settings.tabSkills', glyph: 'note' },
    { tab: 'Pi Packages', id: 'settings-tab-packages', label: 'settings.tabPackages', glyph: 'grid' }, // i18n-exempt: internal Settings tab identity.
    { tab: 'AGENTS.md', id: 'settings-tab-agents', label: 'settings.tabAgents', glyph: 'file' },
];
function settingsFrame(w, status, actionsMarkup, body, { ready = true, checkingSave = false } = {}) {
    const refreshLabel = esc(t(checkingSave ? 'settings.checkSavedState' : 'settings.refreshStatus'));
    const tabs = workSettingsTabs.map(({ tab, id, label, glyph }) => {
        const selected = tab === view.settingsTab;
        return btn(`${icon(glyph, ICON.inline)}<span>${esc(t(label))}</span>`, 'settings-section', selected ? 'tab active' : 'tab', `id="${id}" role="tab" aria-selected="${selected}" aria-controls="settings-panel" tabindex="${selected ? 0 : -1}" data-tab="${tab}" ${ready ? '' : 'disabled'}`);
    }).join('');
    const activeTab = workSettingsTabs.find(({ tab }) => tab === view.settingsTab) ?? workSettingsTabs[0];
    return `<main class="settings-page" data-settings-category="${esc(activeTab.tab)}">
    <header class="settings-heading settings-layout">
      <h1 class="settings-title">${t('settings.title')}</h1>
      <div class="settings-tabs" role="tablist" aria-label="${esc(t('settings.title'))}">${tabs}</div>
      <div class="settings-savebar">${status}${actionsMarkup}${checkingSave
        ? btn(`${icon('refresh', ICON.inline)} ${refreshLabel}`, 'refresh-config', 'small secondary')
        : btn(icon('refresh', ICON.control), 'refresh-config', 'icon-button quiet', `aria-label="${refreshLabel}" data-ui-tip="${refreshLabel}"`)}</div>
    </header>
    <div id="settings-panel" role="tabpanel" aria-labelledby="${activeTab.id}" class="settings-content">${serviceNotice(w)}<div class="object-action-status" data-config-feedback></div>${body}</div>
  </main>`;
}
function settingsFileState(w, mode, dirty, matches) {
    const writes = settingsWriteRecords(w.id).filter(item => {
        const patch = settingsSaveEvidence.get(item)?.patch;
        return !!patch && matches(patch);
    });
    const state = writes.some(item => item.blocked) ? 'unknown' : writes.some(item => item.pending) ? 'saving' : dirty ? 'unsaved' : 'saved';
    const label = state === 'unknown' ? 'settings.saveNotConfirmed' : state === 'saving' ? 'actions.savingSettings' : state === 'unsaved' ? 'settings.unsavedChanges' : 'settings.fileSaved';
    return `<span class="settings-file-state" data-file-state="${state}">${editorSaveMode(mode)} · <span role="status">${t(label)}</span></span>`;
}
function settingsPage(w) {
    const configurationError = w.resourceErrors?.configuration;
    const confirmed = !!w.resourceChecked?.configuration;
    const settingsOperations = adapter.state.operations.filter(item => item.workId === w.id && /^(apply|package):/.test(operationKind(item.checkedKind || item.kind)));
    if (!confirmed && !view.configDirty) {
        const state = configurationError ? 'error' : 'loading';
        const status = `<div id="settings-status" class="settings-status" data-configuration-read="${state}"><span role="status">${t(configurationError ? 'common.notConfirmed' : 'actions.readingSettings')}</span></div>`;
        return settingsFrame(w, status, '', `<div class="settings-section">${settingsTaskRows(settingsOperations)}${configurationError ? feedback(esc(configurationError), 'warning') : readPlaceholder(t('settings.loading'))}</div>`, { ready: false });
    }
    if (!view.config)
        view.config = settingsConfiguration(w.config);
    const c = view.config, pending = w.config.pendingApply === true;
    const applyRecord = [...actions.records.values()].filter(item => item.work === w.id && item.action === 'apply-config').sort((a, b) => b.token - a.token)[0];
    const applyOperations = settingsOperations.filter(item => operationKind(item.checkedKind || item.kind) === 'apply:configuration');
    const unfinishedApply = applyOperations.filter(item => !['succeeded', 'failed', 'superseded'].includes(item.state));
    const applyOperation = applyRecord?.businessId ? applyOperations.find(item => item.id === applyRecord.businessId) : unfinishedApply.length === 1 ? unfinishedApply[0] : undefined;
    const applying = !!applyRecord?.pending || unfinishedApply.some(item => ['accepted', 'pending', 'preparing', 'running'].includes(item.state));
    const applyBusy = !!applyRecord?.pending || unfinishedApply.some(operationBusy);
    const retiredApply = new Set(applyOperations.filter(item => settingsApplyRecovered(w, item.state === 'failed', false, Date.parse(item.updated || item.created || ''))).map(item => item.id));
    const recordFailureResolved = applyRecord && settingsFailureWithdrawn(applyRecord);
    const applyError = (!recordFailureResolved && applyRecord?.error) || (applyOperation?.state === 'failed' && !retiredApply.has(applyOperation.id) ? applyOperation.error || t('settings.applyFailed') : '');
    const unknown = !!applyRecord?.blocked || unfinishedApply.some(item => item.state === 'unknown');
    const writes = settingsWriteRecords(w.id);
    const saving = writes.some(item => item.pending);
    const saveUnknown = writes.some(item => item.blocked);
    const status = settingsStatus({ dirty: view.configDirty, confirmed: !!w.resourceChecked?.configuration,
        configurationError: !!configurationError, pendingApply: w.config.pendingApply, activeNull: w.config.active === null,
        saving, saveUnknown, applying, applyWaiting: applying && !applyBusy, applyUnknown: unknown,
        applyFailed: !!applyError, runtimeFailed: w.status === 'Failed' });
    const saveLabel = t(status.save === 'unknown' ? 'settings.saveNotConfirmed' : status.save === 'saving' ? 'actions.savingSettings' : status.save === 'unsaved' ? 'settings.unsavedChanges' : 'settings.fileSaved');
    const applicationLabel = t(status.application === 'unknown' ? 'settings.applyNotConfirmed' : status.application === 'waiting' ? 'settings.applyPaused' : status.application === 'applying' ? 'settings.applying' : status.application === 'unconfirmed' ? 'common.notConfirmed' : status.application === 'never-applied' ? 'settings.neverApplied' : status.application === 'pending' ? 'settings.savedNotApplied' : 'settings.configInUse');
    const projection = adapter.project(w);
    const failedSettled = w.status === 'Failed' && !w.statusError && !w.accessRevoked && projection.operationIds.every(id => ['succeeded', 'failed', 'superseded'].includes(adapter.getOperation(id)?.state ?? 'unknown'));
    const canApply = status.canApply && (projection.usable || projection.exportable || failedSettled);
    const manualSaving = writes.some(item => item.pending && item.action === 'save-config' && item.owner?.id !== 'settings-status');
    const draftActions = view.configDirty && !saving || manualSaving
        ? `${btn(t('settings.discardChanges'), 'discard-config', 'small quiet', saving || saveUnknown ? 'disabled' : '')}${btn(t('settings.saveChanges'), 'save-config', 'small primary', saving || saveUnknown ? 'disabled' : '')}` : '';
    const applyReason = esc(t(view.configDirty ? 'settings.saveDraftBeforeApply' : saveUnknown ? 'settings.checkOriginalSave' : 'settings.applyDisabledTitle'));
    const applyAction = confirmed && !configurationError && pending ? (canApply ? btn(t('settings.applyChanges'), 'apply-config', 'small') : `<span class="disabled-tip-owner" data-ui-tip="${applyReason}">${btn(t('settings.applyChanges'), 'apply-config', 'small', `disabled data-ui-tip="${applyReason}"`)}</span>`) : '';
    const originalApply = applyOperation && (applying || unknown || applyError) ? `<div class="settings-operation-link">${btn(t('quick.checkStatus'), 'check-task-operation', 'quiet small', `data-id="${esc(applyOperation.id)}"`)}${btn(t('common.details'), 'operation', 'quiet small', `data-id="${esc(applyOperation.id)}"`)}</div>` : '';
    // An explicit refresh already shows its wait on the button. Background reads
    // have no remaining trigger; reserve their place beside the confirmed facts.
    const refreshing = [...actions.records.values()].some(item => item.work === w.id && item.action === 'refresh-config' && item.pending);
    const readingInStatus = !!w.resourceLoading?.configuration && !refreshing;
    const readLabel = t('actions.readingSettings');
    const readStatus = readingInStatus ? pendingStatus(readLabel) : `<span class="pending-status invisible" aria-hidden="true"><span class="pending-slot"></span><span>${esc(readLabel)}</span></span>`;
    const statusMarkup = `<div id="settings-status" class="settings-status ${status.steady ? 'configuration-compact' : 'configuration-state'}" data-save-state="${status.save}" data-application-state="${status.application}"><div class="settings-status-facts" role="status">${status.steady ? icon('check', ICON.inline) : ''}<span>${esc(saveLabel)}</span>${status.application === 'applied' && status.save !== 'saved' ? '' : `<span>${esc(applicationLabel)}</span>`}${applyError ? `<span class="settings-status-error">${t('settings.applyFailed')}</span>` : ''}</div>${readStatus}${originalApply}</div>`;
    const tasks = settingsTaskRows(applyOperations.filter(item => item.id !== applyOperation?.id), retiredApply);
    const confirmedSave = configurationError && writes.some(record => record.result && !record.blocked && record.refresh === 'failed' && String(record.refreshErrorMessage?.() || record.refreshError) === String(configurationError));
    const warning = configurationError ? feedback(`${confirmedSave ? `${esc(t('save.settingsSaved'))} · ` : ''}${esc(configurationError)} ${t('settings.configPreserved')}`, 'warning') : '';
    const unsavedRecord = applyOperation?.localRecordSaved === false ? alertMarkup('warning', `${t('recovery.recordNotSaved')}`, { classes: 'settings-record-warning', urgent: false }) : '';
    const content = view.settingsTab === 'Skills' ? skillsSettings(w, c) : view.settingsTab === 'Pi Packages' ? packagesSettings(w, c) : agentsSettings(w, c); // i18n-exempt: internal Settings tab identities.
    return settingsFrame(w, statusMarkup, draftActions + applyAction, `${warning || unsavedRecord || tasks ? `<div class="settings-page-feedback">${warning}${unsavedRecord}${tasks}</div>` : ''}${content}`, { checkingSave: saveUnknown });
}
function agentsSettings(w, c) {
    const mode = importedAgentsDrafts.has(c) ? 'manual' : 'auto';
    const state = settingsFileState(w, mode, c.agents !== w.config.agents, patch => patch.agentsMd !== undefined);
    return `<section class="settings-section settings-agents">
    <div class="section-heading"><div><h2>${t('settings.tabAgents')}</h2><p>${t('settings.agentsBody')}</p></div>${btn(`${icon('upload', ICON.inline)} ${t('settings.importFile')}`, 'import-agents', 'secondary')}</div>
    <div class="settings-editor-field field"><label class="sr-only" for="agents-editor">${t('settings.tabAgents')}</label>${markdownField('agents-editor', `<textarea id="agents-editor" class="${cn(fieldClass, 'code-editor')}" rows="16" spellcheck="false">${textareaContent(c.agents)}</textarea>`, c.agents, true, state)}</div>
    <details class="details-box"><summary>${t('settings.currentActiveContent')}</summary><pre>${esc(w.config.active?.agentsMd ?? t('settings.noActiveConfig'))}</pre></details>
  </section>`;
}
/** The catalog check's own trigger owns the wait; only a real failure stays local. */
function catalogButton() {
    const loading = adapter.catalog.skills.loading || adapter.catalog.packages.loading;
    const confirmed = adapter.catalog.skills.confirmed && adapter.catalog.packages.confirmed && !adapter.catalog.skills.error && !adapter.catalog.packages.error;
    const checked = !loading && confirmed && [...actions.records.values()].some(record => record.action === 'check-catalog' && !record.pending && !record.error && !record.blocked && record.refresh === '' && actions.visible(record));
    const label = loading ? t('settings.checkingSkillsCatalog') : t('settings.checkCatalog');
    return btn(`<span class="button-pending-content${loading || checked ? ' is-pending' : ''}"><span>${esc(t('settings.checkCatalog'))}</span>${loading ? `<span class="button-pending-indicator">${pendingDots()}</span>` : checked ? `<span class="button-pending-indicator" role="status">${esc(t('settings.catalogChecked'))}</span>` : ''}</span>`, 'check-catalog', 'quiet small', loading ? `aria-busy="true" data-pending-action="check-catalog" data-ui-tip="${esc(label)}"` : '');
}
function catalogFeedback(name) {
    const status = adapter.catalog[name];
    return status.error ? feedback(`${esc(status.error)} ${t('settings.catalogPreserved')}`, 'warning') : '';
}
function settingsSkillName(c) {
    if (view.settingsSkill && c.skills.includes(view.settingsSkill))
        return view.settingsSkill;
    return c.skills[0] ?? "";
}
function settingsFilePath(c, skillName) {
    const info = settingsListedFiles(c, skillName) ?? [];
    if (view.settingsFile && info.some((file) => file.path === view.settingsFile))
        return view.settingsFile;
    return info.find((file) => file.editable)?.path ?? info[0]?.path ?? "";
}
const SKILL_DIRECTORY_FILES = 2048;
const SKILL_FILE_BYTES = 8 * 1024 * 1024;
const SKILL_DIRECTORY_BYTES = 32 * 1024 * 1024;
/** Browser preflight for WCFG-EDIT-009 / SKM-004. Core repeats every check. */
function skillDirectorySelection(files) {
    if (!files.length)
        return {};
    const roots = new Set(files.map(file => (file.webkitRelativePath || '').split('/')[0]));
    if (roots.size !== 1)
        return { problem: 'path' };
    const name = [...roots][0];
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name))
        return { problem: 'name' };
    let total = 0;
    const entries = [];
    const seen = new Set();
    for (const file of files) {
        const relative = (file.webkitRelativePath || '').slice(name.length + 1);
        if (!relative || relative.startsWith('/') || relative.includes('\\') || relative.length > 4096 || relative.split('/').length > 64)
            return { problem: 'path' };
        if (relative.split('/').some(part => !part || part === '.' || part === '..') || [...relative].some(char => char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f))
            return { problem: 'path' };
        if (seen.has(relative))
            return { problem: 'path' };
        seen.add(relative);
        total += file.size;
        entries.push({ file, path: relative });
    }
    if (entries.length > SKILL_DIRECTORY_FILES || entries.some(entry => entry.file.size > SKILL_FILE_BYTES) || total > SKILL_DIRECTORY_BYTES)
        return { problem: 'limit' };
    if (!seen.has('SKILL.md'))
        return { problem: 'manifest' };
    entries.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
    return { directory: { name, files: entries, size: total } };
}
function coreSkillCandidates(c) {
    const installed = new Set(c.skills);
    return adapter.getCoreSkills().filter(entry => !installed.has(entry.id));
}
const skillDirectories = new WeakMap();
function skillDirectory(config) {
    const name = settingsSkillName(config);
    const existing = skillDirectories.get(config);
    if (existing?.name === name)
        return existing;
    const directory = { name, collapsed: false, folders: new Set() };
    skillDirectories.set(config, directory);
    return directory;
}
function skillsSettings(w, c) {
    const writeBlocked = settingsWriteRecords(w.id).some(item => item.pending || item.blocked);
    const addButton = (style, control, label = t('settings.add')) => btn(`${icon('plus', ICON.inline)} ${esc(label)}`, 'open-add-skill', style, `data-control="${control}" aria-label="${esc(t('settings.addSkill'))}" ${writeBlocked || view.addSkillSubmitting ? 'disabled' : ''}`);
    const canUndo = lastRemovedWorkId === w.id && w.config.skills.includes(lastRemovedSkill) && !c.skills.includes(lastRemovedSkill);
    const removalSaving = settingsRemovalSaving(w.id, lastRemovedSkill);
    const undoMarkup = canUndo ? `<div class="settings-undo"><span>${t('settings.skillRemovedDraft', { name: esc(lastRemovedSkill) })}</span>${btn(t('settings.undoRemove'), 'undo-remove-skill', 'quiet small', removalSaving ? 'disabled' : '')}</div>` : '';
    if (!c.skills.length) {
        const emptyEditor = empty('note', t('settings.noSkillsTitle'), t('settings.noSkillsBody'), addButton('primary small', 'skill-empty-add', t('settings.addSkill')), 'settings-skills-empty');
        return `<section class="settings-section"><div class="section-heading"><h2>${t('settings.skillsTitle')}</h2><div class="settings-object-actions">${catalogButton()}${addButton('small', 'skill-list-add')}</div></div>${catalogFeedback('skills')}${undoMarkup}${emptyEditor}</section>`;
    }
    const skillName = settingsSkillName(c);
    const info = settingsListedFiles(c, skillName) ?? [];
    const path = settingsFilePath(c, skillName);
    const file = info.find(item => item.path === path);
    const text = settingsLoadedText(c, skillName, path);
    const query = view.skillSearch.trim().toLowerCase();
    const visibleSkills = c.skills.filter(name => !query || name.toLowerCase().includes(query));
    const directory = skillDirectory(c);
    const draft = settingsDraft(c);
    const objects = visibleSkills.map(name => {
        const current = name === skillName;
        const expanded = current && !directory.collapsed;
        const label = esc(name);
        const dirty = settingsSkillDirty(draft, name)
            ? `<span class="dirty-dot" aria-label="${esc(t('settings.unsavedChanges'))}"></span>` : '';
        const files = expanded ? skillFiles(info.map(item => ({
            path: item.path,
            disabledReason: item.editable ? undefined : t(`settings.fileNotEditableShort.${item.reason ?? 'binary'}`),
        })), {
            scope: 'settings',
            active: path,
            folders: directory.folders,
            dirty: filePath => settingsFileDirty(draft, name, filePath),
            unsaved: t('settings.unsavedChanges'),
            escape: esc,
        }) : '';
        return `<div class="skill-group">
      <button type="button" class="object-item skill-root" data-action="settings-skill" data-skill="${label}" data-skill-name="${label}"
        title="${label}" aria-current="${current}" aria-expanded="${expanded}">${skillRootLabel(label)}${dirty}</button>
      ${files ? `<ul class="skill-files" aria-label="${label} · ${esc(t('settings.file'))}">${files}</ul>` : ''}
    </div>`;
    }).join('');
    const noMatch = `<p class="muted settings-no-match" data-skill-no-match role="status">${t('settings.skillSearchNoMatch')}</p>`;
    const menuLabel = esc(t('settings.skillActions'));
    const menu = `<details class="skill-menu" data-menu-work="${esc(w.id)}" data-menu-skill="${esc(skillName)}" data-menu-epoch="${adapter.identityEpoch}"><summary id="settings-skill-actions" class="button icon-button quiet" aria-label="${menuLabel}" data-ui-tip="${menuLabel}" aria-haspopup="menu" aria-expanded="false">${icon('more', ICON.control)}</summary><div class="menu-list" role="menu" aria-label="${menuLabel}"><div class="settings-menu-target"><strong>${esc(skillName)}</strong><span>${esc(w.name)}</span></div>${btn(t('common.details'), 'skill-detail', 'menu-item', `role="menuitem" tabindex="-1" data-id="${esc(skillName)}"`)}${btn(t('settings.removeFromWork'), 'remove-skill', 'menu-item danger', `role="menuitem" tabindex="-1" data-id="${esc(skillName)}"`)}</div></details>`;
    const fileState = file && text !== undefined ? settingsFileState(w, 'auto', settingsFileDirty(settingsDraft(c), skillName, path), patch => !!patch.skillFiles?.some(target => target.skillName === skillName && target.path === path)) : '';
    const read = settingsSkillReads.get(c);
    const currentRead = read?.skill === skillName && (!read.path || read.path === path) ? read : undefined;
    const fileMessage = file && !file.editable ? t(`settings.fileNotEditableShort.${file.reason ?? 'binary'}`) : currentRead?.error ? currentRead.error : currentRead ? t('actions.readingSettings') : t('settings.fileNotRead');
    const editor = file && text !== undefined ? `<div class="settings-editor-field field" id="settings-file-${encodeURIComponent(JSON.stringify([w.id, skillName, path]))}"><label class="sr-only" for="skill-file-editor">${esc(path)}</label>${markdownField('skill-file-editor', `<textarea id="skill-file-editor" class="${cn(fieldClass, 'code-editor')}" rows="16" spellcheck="false">${textareaContent(text)}</textarea>`, text, /\.md$/i.test(path))}</div>` : `<div class="settings-file-empty" data-file-read="${file && !file.editable ? 'read-only' : currentRead?.error ? 'error' : currentRead ? 'loading' : 'unread'}"><p class="muted" role="status">${esc(fileMessage)}</p>${(!file || file.editable) && (!currentRead || currentRead.error) ? btn(t('settings.readFile'), 'settings-file', 'quiet small', `data-path="${esc(path)}"`) : ''}</div>`;
    return `<div class="settings-columns skill-browser">
    <section class="settings-objects skill-navigator">
      <div class="section-heading settings-objects-heading"><h2>${t('settings.skillsTitle')}</h2>${addButton('primary small', 'skill-list-add', t('settings.addSkill'))}</div>
      <label class="search settings-search">${icon('search', ICON.inline)}<input id="settings-skill-search" class="${fieldClass}" value="${esc(view.skillSearch)}" placeholder="${esc(t('settings.skillSearchPlaceholder'))}" aria-label="${esc(t('settings.skillSearchPlaceholder'))}"></label>
      <div class="object-list skill-tree" data-skill-objects>${objects || noMatch}</div>
      <div class="settings-catalog-tools">${catalogButton()}</div>
    </section>
    <section class="settings-editor">
      <div class="section-heading settings-skill-heading skill-heading">
        <h2 class="skill-path" title="${esc([skillName, path].filter(Boolean).join('/'))}">${skillPath(skillName, path, esc)}</h2>
        <span class="skill-load-state">${w.config.skills.includes(skillName) ? skillState(w, skillName, 'loaded') : t('settings.savedNotApplied')}</span>
        ${menu}
      </div>
      ${editor}
      ${fileState ? `<div class="skill-save-state"><span>${/\.md$/i.test(path) ? 'Markdown · ' : ''}UTF-8</span>${fileState}</div>` : ''}
    </section>
  </div>
  ${catalogFeedback('skills')}${undoMarkup}`;
}
function packagesSettings(w, c) {
    const packageRead = w.resourceErrors?.packages ? feedback(t('package.observationUnavailable', { error: esc(w.resourceErrors.packages) }), 'warning') : '';
    const refreshPackages = btn(`<span class="button-pending-content${w.resourceLoading?.packages ? ' is-pending' : ''}"><span>${esc(t('settings.refreshPackageStatus'))}</span>${w.resourceLoading?.packages ? `<span class="button-pending-indicator">${pendingDots()}</span>` : ''}</span>`, 'refresh-packages', 'quiet small', w.resourceLoading?.packages ? 'disabled aria-busy="true"' : '');
    return `<section class="settings-section settings-packages"><div class="section-heading"><div><h2>${t('settings.packagesTitle')}</h2><p>${t('settings.packagesBody')}</p></div><div class="settings-object-actions">${refreshPackages}${btn(`${icon("plus", ICON.inline)} ${t('settings.installPackage')}`, "install-package", "primary small")}</div></div>${packageRead}${settingsTaskRows(adapter.state.operations.filter(op => op.workId === w.id && operationKind(op.checkedKind || op.kind).startsWith('package:')))}<div class="capability-list package-list">${c.packages.length ? c.packages.map(p => {
        const id = `data-id="${esc(p.name)}"`;
        const label = `${t('common.details')} · ${esc(p.name)}`;
        const source = p.source && p.source !== 'Saved Work copy' ? `${esc(p.source)} · ` : ''; // i18n-exempt: stored placeholder, already described by the selection status
        return `<article class="capability package-capability">
      <button type="button" class="package-identity" data-action="package-detail" ${id} aria-label="${label}" aria-haspopup="dialog">
        <span class="capability-icon">${icon("grid", ICON.display)}</span>
        <span class="package-copy">
          <span class="package-title"><strong>${esc(p.name)}</strong>${badge(p.enabled ? 'Enabled' : 'Disabled')}</span>
          <span class="package-status">${source}${esc(packageStatus(w, p.name))}</span>
        </span>
        <span class="package-details">${t('common.details')}</span>
      </button>
      <div class="package-actions">
        ${btn(p.enabled ? t('settings.disable') : t('settings.enable'), 'toggle-package', 'quiet small', id)}
        ${btn(t('settings.updateSource'), 'update-package', 'quiet small', id)}
        ${btn(t('settings.remove'), 'remove-package', 'small danger', id)}
      </div>
    </article>`;
    }).join('') : empty("grid", t('settings.noPackagesTitle'), t('settings.noPackagesBody'))}${catalogFeedback("packages")}<div class="catalog-heading"><h3>${t('settings.availableFromCore')}</h3><div class="catalog-actions">${catalogButton()}</div></div>${adapter
        .getPackages()
        .filter(p => !c.packages.some(installed => installed.name === p.name))
        .map((p) => `<div class="catalog-row package-catalog-row"><span class="capability-icon">${icon("grid", ICON.display)}</span><div class="package-copy"><strong>${esc(p.name)}</strong>${p.description || p.version ? `<p>${[p.description, p.version].filter(Boolean).map(value => esc(value)).join(' · ')}</p>` : ''}</div>${btn(t('settings.installPackage'), "install-core-package", "small", `data-id="${esc(p.name)}" data-work-id="${esc(w.id)}" ${adapter.catalog.packages.error || !adapter.catalog.packages.confirmed ? "disabled" : ""}`)}</div>`)
        .join("")}</div></section>`;
}
function requestCancellable(request) { return canCancelPiRequest(request, true) || request.disposition === 'live' && request.state === 'cancelling'; }
function runFacts(run, className = '') {
    return `<dl${className ? ` class="${className}"` : ''}><dt>${t('run.status')}</dt><dd>${badge(run.status)}</dd><dt>${t('run.actualModel')}</dt><dd>${esc(modelDisplayName(run.actualModel))}</dd><dt>${t('run.thinking')}</dt><dd>${esc(thinkingName(run.thinkingLevel === undefined ? 'off' : run.thinkingLevel))}</dd><dt>${t('run.source')}</dt><dd>${esc(run.source?.kind === 'service' ? t('run.sourceService', { name: run.source.serviceName || t('run.automatic') }) : run.source?.kind === 'chat' ? t('run.sourceChat') : t('run.sourceUnknown'))}${run.source?.requestId ? ` · ${t('run.request')} <code>${esc(run.source.requestId)}</code>` : ''}${run.source?.phase ? ` · ${esc(run.source.phase)}` : ''}</dd><dt>${t('run.submitted')}</dt><dd>${esc(run.created || t('common.unavailable'))}</dd>${run.finished ? `<dt>${t('run.finished')}</dt><dd>${esc(run.finished)}</dd>` : ''}</dl>`;
}
function runInspectorMarkup(work, target) {
    const { runId, sessionId, pending, error, denied } = target;
    const run = denied ? undefined : matchingRun(work, runId, sessionId, true);
    const active = adapter.confirmedActiveRun(work.id);
    const cancellation = [...actions.records.values()].find(record => record.work === work.id && record.action === 'cancel-run' && record.resource === `run:${runId}`);
    const cancellable = run && active?.id === runId && active.sessionId === sessionId && ['accepted', 'running', 'cancelling'].includes(run.status);
    const cancelling = !!cancellation?.pending || !!active?.cancellationRequested || !!run?.cancellationRequested || active?.status === 'cancelling' || run?.status === 'cancelling';
    const cancel = cancellable ? btn(t(cancelling ? 'execution.cancelling' : 'execution.cancelRun'), 'cancel-run', 'danger', `${runButtonTarget(runId, sessionId)} ${cancelling ? 'disabled aria-busy="true"' : ''}`) : '';
    const history = denied ? [] : (work.sessions.find(session => session.id === sessionId)?.runs ?? [])
        .filter(item => item.id !== runId && item.sessionId === sessionId && (!run?.created || !item.created || (Date.parse(item.created) || 0) <= (Date.parse(run.created) || 0)));
    const loading = t('actions.readingRunDetails');
    const readStatus = pending ? run ? pendingStatus(loading) : readPlaceholder(loading)
        : error ? feedback(esc(t(run ? 'runDetails.readFailedRetained' : 'runDetails.unconfirmed')) + `<p>${esc(describeError(error))}</p>`, 'warning', btn(t('common.retry'), 'retry-run-details', 'quiet small'))
            : !run ? `<p role="status">${t('runDetails.unconfirmed')}</p>` : '';
    const original = denied ? undefined : terminalHistoryRun(work, runId, sessionId);
    const retained = denied ? undefined : observedRunProblems(work, sessionId).find(item => item.id === runId);
    const runError = original?.error || original?.executionError || retained?.error || retained?.executionError || run?.error || run?.executionError;
    const historyReading = !!actions.records.get(`read:${work.id}:${runHistoryResource(runId, sessionId)}:recheck-run-history`)?.pending;
    const historyCheck = original && (historyReading || runHistoryProblem(original)) ? btn(t(historyReading ? 'actions.readingRunHistory' : 'chat.recheckHistory'), 'recheck-run-history', 'text-button', `${runButtonTarget(runId, sessionId)} data-work-id="${esc(work.id)}" ${historyReading ? 'aria-busy="true" aria-disabled="true" data-read-busy="true"' : pending ? 'disabled' : ''}`) : '';
    const resume = run && canResumeRun(work, run) ? btn(t('execution.resume'), 'resume-run', 'text-button', runButtonTarget(runId, sessionId)) : '';
    const problem = runError ? feedback(esc(runError), 'warning') : '';
    const facts = run ? `${runFacts(run, 'work-inspector-properties')}${problem}${modelFailureHelp(run)}${historyCheck || resume}${temporaryCleanupMarkup(work.id, 'run', runId)}` : problem;
    const technical = run ? `<details class="inspector-disclosure"><summary>${t('runDetails.technical')}</summary><dl class="work-inspector-properties"><dt>${t('runDetails.runId')}</dt><dd><code>${esc(run.id)}</code></dd><dt>${t('runDetails.sessionId')}</dt><dd><code>${esc(run.sessionId)}</code></dd><dt>${t('runDetails.cursor')}</dt><dd>${run.cursor}</dd></dl></details>` : '';
    const earlier = history.length ? `<details class="inspector-disclosure"><summary>${t('runDetails.earlier')}</summary>${history.map(item => `<p>${btn(`${esc(stateText(item.status))} · ${esc(item.created || t('runDetails.timeUnavailable'))} · ${esc(modelDisplayName(item.actualModel))}`, 'run-details', 'text-button', runButtonTarget(item.id, sessionId))}</p>`).join('')}</details>` : '';
    const title = t('execution.runDetails'), close = esc(t('runDetails.close'));
    return inspectorPanel({ id: 'run-inspector', title, leading: icon('info', ICON.control),
        close: btn(icon('close', ICON.control), 'close-run-inspector', 'icon-button quiet', `aria-label="${close}" data-ui-tip="${close}"`),
        body: `<div id="run-inspection-${esc(encodeURIComponent(JSON.stringify([work.id, sessionId, runId])))}">${readStatus}${facts}${technical}${earlier}${cancel && cancellation?.error ? feedback(esc(cancellation.error), 'warning') : ''}<p class="muted">${t('runDetails.note')}</p></div>`, footer: cancel,
    });
}
function dismissAnchoredOverlay() {
    if (!anchoredOverlay(view.modal))
        return;
    if (view.modal === 'chat-response-settings' && pendingWebCommand && ['model', 'thinking'].includes(pendingWebCommand.kind) && !pendingWebCommand.pair)
        pendingWebCommand = undefined;
    const trigger = overlayAnchor ? root.querySelector(overlayAnchor) : null;
    trigger?.setAttribute('aria-expanded', 'false');
    trigger?.removeAttribute('aria-controls');
    const dialog = root.querySelector('#modal');
    modalChoice++;
    view.modal = '';
    view.modalError = '';
    view.modalNameError = null;
    dialog?.close();
    dialog?.remove();
}
function positionOverlay(dialog) {
    const anchor = overlayAnchor ? root.querySelector(overlayAnchor) : null;
    if (!anchor?.getClientRects().length || overlayContext !== `${adapter.identityEpoch}:${location.hash}:${view.tab}:${view.path}`) {
        dismissAnchoredOverlay();
        return;
    }
    dialog.style.maxHeight = 'calc(100dvh - 16px)';
    const rect = overlayAnchorBounds(view.modal, anchor.getBoundingClientRect(), { width: innerWidth, height: innerHeight });
    if (!rect) {
        dismissAnchoredOverlay();
        return;
    }
    const placed = overlayPlacement(rect, dialog.getBoundingClientRect(), { width: innerWidth, height: innerHeight }, dialog.classList.contains('works-connection-popover') ? 'end' : 'start');
    dialog.style.left = `${placed.left}px`;
    dialog.style.top = `${placed.top}px`;
    dialog.style.maxHeight = `${placed.maxHeight}px`;
}
function positionSessionRowMenu(dialog) {
    if (view.modal !== 'sessions' || !view.data.sessionMenu)
        return;
    const trigger = dialog.querySelector(`[data-action="toggle-session-menu"][data-session="${CSS.escape(view.data.sessionMenu)}"]`);
    const menu = dialog.querySelector('.session-row-menu');
    if (!trigger?.getClientRects().length || !menu)
        return;
    const placed = overlayPlacement(trigger.getBoundingClientRect(), menu.getBoundingClientRect(), { width: innerWidth, height: innerHeight });
    menu.style.left = `${placed.left}px`;
    menu.style.top = `${placed.top}px`;
    menu.style.maxHeight = `${placed.maxHeight}px`;
    menu.style.visibility = 'visible';
}
function exportPanelInput(task, target) {
    const original = task.data.flowId ? exportFlows.get(task.data.flowId) : undefined;
    const matched = original?.identityEpoch === task.epoch && original.workId === task.data.workId ? original : undefined;
    const flow = !task.data.snapshotId || task.data.snapshotId === matched?.snapshotId ? matched : undefined;
    const selectedID = task.data.snapshotId || flow?.snapshotId;
    const known = selectedID ? adapter.getSnapshot(selectedID) : undefined;
    const snapshot = known?.workId === task.data.workId ? known : undefined;
    return {
        work: target, flow, snapshot,
        transfer: snapshot ? adapter.downloads.get(snapshot.id) : undefined,
        activeFlow: target ? exportFlows.forWork(target.id) : undefined,
        snapshots: target ? adapter.state.snapshots.filter(value => value.workId === target.id) : [],
        snapshotQuery: task.query,
    };
}
function operationListPanel(task, work) {
    const filter = task.data.filter || 'all';
    const scope = `${adapter.state.core.address} · ${adapter.state.core.account}`;
    const operations = adapter.state.operations.filter(op => work && op.scope === scope && op.workId === work.id &&
        (filter === 'all' || adapter.operationNeedsAttention(op) === (filter === 'current')));
    const records = adapter.operationRecords;
    const retry = records.error || !records.receipt ? btn(t('common.retry'), 'retry-known-operations', 'quiet', records.reading ? 'disabled aria-busy="true"' : '') : '';
    const description = work ? `<p class="operation-history-summary"><strong class="operation-history-work">${esc(work.name)}</strong><span>${esc(t('history.explanation'))}</span></p>` : `<p>${esc(t('recovery.workTasksBody'))}</p>`;
    const filters = work ? `<div class="operation-history-filters" role="group" aria-label="${esc(t('history.title'))}">${[['all', 'history.all'], ['current', 'history.current'], ['history', 'history.completed']].map(([value, key]) => btn(t(key), 'history-filter', 'small quiet', `data-filter="${value}" aria-pressed="${filter === value}"`)).join('')}</div>` : '';
    const rows = operations.map(op => {
        const time = op.created || op.terminalHint?.checkedAt || '';
        return `<button class="operation-record" data-action="operation" data-id="${esc(op.id)}"><span class="operation-record-main"><strong class="operation-record-title">${esc(operationAction(op))}</strong>${badge(op.terminalHint?.state || op.state)}</span><small class="history-record-meta">${time ? `<time datetime="${esc(time)}">${esc(formatDateTime(time) || time)}</time>` : esc(t('runDetails.timeUnavailable'))}${op.terminalHint ? ` · ${esc(t('history.previousResult'))}` : ''}</small></button>`;
    }).join('');
    const emptyList = records.error ? '' : records.receipt ? `<p class="muted">${esc(t('recovery.noWorkTasks'))}</p>` : readPlaceholder(t('quick.checkStatus'), 'list');
    const error = records.error ? `<p class="action-recovery" role="status">${esc(records.error)}</p>` : '';
    return { title: t(work ? 'history.title' : 'ops.related'), body: `${description}${filters}${error}<div class="operation-list">${rows || emptyList}</div>`, footer: retry };
}
function operationDetailPanel(task) {
    const op = adapter.getOperation(task.data.id);
    const id = esc(task.data.id);
    const check = (label) => btn(label, 'check-operation', 'quiet small', `data-id="${id}"`);
    if (!op)
        return { title: t('ops.operationId'), body: `${task.checking ? readPlaceholder(t('actions.checkingOperation')) : `<p>${esc(t('ops.notKnown'))}</p>`}<p><code>${id}</code></p>`, footer: task.checking ? '' : check(t('quick.checkStatus')) };
    const kind = operationKind(op.checkedKind || op.kind), start = importStarts.get(op.id);
    let title = operationAction(op);
    const originalStart = start ? `<dt>${t('ops.originalStart')}</dt><dd><code>${esc(start.startId || start.phase)}</code></dd>` : '';
    const work = adapter.getWork(op.workId);
    const currentFacts = op.action && work ? `<div class="operation-work-status">${t('ops.workLine', { status: workStatus(work) + quickAction(work, false) })}</div>` : '';
    const previousResult = op.terminalHint ? `<p class="operation-history-summary">${esc(stateText(op.terminalHint.state || 'unknown'))} · ${esc(t('history.previousResult'))}</p>` : phase(op);
    const created = op.created ? `<p class="operation-history-summary"><time datetime="${esc(op.created)}">${esc(formatDateTime(op.created) || op.created)}</time></p>` : '';
    const observation = op.observationError && !task.error ? `<p class="action-recovery" role="status">${t('ops.observationInterrupted', { error: esc(op.observationError) })}</p>` : '';
    let body = `${previousResult}${created}${importNameFeedback(op)}${currentFacts}${op.state === 'unknown' && !observation ? `<p>${esc(t('ops.unknownNote'))}</p>` : ''}${operationFailure(op)}${observation}${op.localRecordSaved === false ? `<p>${esc(t('ops.localSaveFailed'))}</p>` : ''}${operationTechnicalDetails(op, originalStart)}`;
    if (kind === 'transfer:import' && op.state === 'succeeded') {
        const stopped = work?.status === 'Stopped' && work.desired === 'stopped' && !work.statusError;
        title = t(start ? 'ops.importStartProgress' : stopped ? 'ops.importNotStarted' : 'ops.importedWork');
        body = `<p>${t(start ? 'ops.importStartBody' : stopped ? 'ops.importStoppedBody' : 'ops.importDoneBody')}</p>${start ? controlMarkup(workControls.get(op.workId)) : ''}${body}`;
    }
    const pause = !op.terminalHint && !['succeeded', 'failed', 'superseded'].includes(op.state)
        ? btn(t(adapter.operationPaused(op.id) ? 'ops.resume' : 'ops.pause'), adapter.operationPaused(op.id) ? 'resume-operation' : 'pause-operation', 'small', `data-id="${id}"`) : '';
    const next = op.state === 'succeeded' && kind === 'transfer:import' ? importExitButtons(op) : op.state === 'succeeded' && kind === 'work:create' && work && adapter.project(work).usable ? workLink(t('quick.openWork'), op.workId, 'primary')
        : op.snapshotId ? btn(t('ops.viewSnapshot'), 'view-snapshot', 'primary', `data-id="${esc(op.snapshotId)}" data-work-id="${esc(op.workId)}"`) : '';
    return { title, body, footer: check(t(adapter.operationNeedsAttention(op) ? 'quick.checkStatus' : 'history.recheck')) + pause + next };
}
function taskInspectorMarkup() {
    const task = activeTaskInspection();
    if (!task)
        return '';
    const work = task.data.workId ? adapter.getWork(task.data.workId) : undefined;
    const panel = task.name === 'operations' ? operationListPanel(task, work)
        : task.name === 'operation' ? operationDetailPanel(task)
            : task.name === 'export-recovery' ? renderExportRecoveryPanel(exportPanelInput(task, work))
                : task.name === 'export' ? renderExportPanel(exportPanelModel(exportPanelInput(task, work)))
                    : renderLogExportPanel(adapter.logExport, { size: formatNumber, time: formatDateTime });
    const kind = { operations: 'operation-list-inspector', operation: 'operation-detail-inspector', 'export-recovery': 'export-recovery-panel', export: 'export-panel', 'log-export': 'log-export-panel' }[task.name];
    const nested = task.parent || task.origin || inspector || activeRequests() || activeRunInspection();
    const glyph = task.name === 'operations' ? 'clock' : task.name === 'operation' ? 'info' : 'download';
    const label = t(nested ? 'inspector.closeAndBack' : 'inspector.close', { title: panel.title });
    return inspectorPanel({ id: 'task-inspector', kind, title: panel.title, leading: icon(glyph, ICON.control),
        close: btn(icon(nested ? 'arrow' : 'close', ICON.control), 'close-task-inspector', 'icon-button quiet', `aria-label="${esc(label)}" data-ui-tip="${esc(label)}"`),
        body: `${task.error ? alertMarkup('error', `${esc(task.error)}`, { classes: 'task-inspector-error', urgent: false }) : ''}${panel.body}`,
        footer: panel.footer });
}
function selectedCorePackage() {
    const name = view.data.updateTarget || view.installName;
    return adapter.getPackages().some(item => item.name === name) ? name : '';
}
function packageSourceReady() {
    if (view.installType === 'Core')
        return !!selectedCorePackage();
    if (view.installType === 'npm' || view.installType === 'Git')
        return !!view.installSource.trim();
    return !!view.installSource && packageFiles.length > 0;
}
function workReadAlertMarkup(work, failure) {
    const recovery = adapter.project(work).action;
    const next = recovery === 'start' ? 'workReadAlert.start' : recovery === 'retry' ? 'workReadAlert.retry' : recovery === 'check' ? 'workReadAlert.check' : 'workReadAlert.readAgain';
    const description = t('workReadAlert.reason', { name: `<strong>${esc(work.name)}</strong>` });
    const request = `GET /_desktop/api/works/${encodeURIComponent(work.id)}/history-capabilities`;
    return `<dialog id="modal" class="desktop-dialog-surface desktop-dialog-layout work-read-alert" aria-modal="true" aria-labelledby="modal-title" aria-describedby="work-read-alert-description"><header class="desktop-dialog-header"><h2 class="desktop-dialog-title" id="modal-title"><span class="work-read-alert-icon" aria-hidden="true">${icon('alert', ICON.control)}</span><span>${esc(t('workReadAlert.title'))}</span></h2>${btn(icon('close', ICON.control), 'close-modal', 'desktop-dialog-close', `aria-label="${esc(t('modal.closeDialog'))}" data-ui-tip="${esc(t('modal.closeDialog'))}" autofocus`)}</header><div class="desktop-dialog-body"><p id="work-read-alert-description">${description} ${esc(t(next))}</p><details><summary>${esc(t('diag.title'))}</summary><dl><dt>${esc(t('workReadAlert.response'))}</dt><dd>${failure.status} · <code>${esc(failure.code)}</code></dd><dt>${esc(t('workReadAlert.request'))}</dt><dd><code>${esc(request)}</code></dd></dl></details></div></dialog>`;
}
function modalMarkup() {
    const w = adapter.getWork(view.data.workId || view.data.id || route()[1] || "");
    const target = w || current();
    if (view.modal === 'work-read-alert') {
        const failure = currentWorkReadFailure(w);
        return w && failure ? workReadAlertMarkup(w, failure) : '';
    }
    let title = "", body = "", footer = "";
    const cancel = () => btn(t('common.cancel'), "close-modal");
    switch (view.modal) {
        case 'chat-history-status': {
            const sessionId = view.data.sessionId;
            const original = adapter.getWork(view.data.workId);
            const message = original?.sessions.find(s => s.id === sessionId)?.messages.find(m => (m.id || '') === view.data.messageId && (m.runId || '') === view.data.runId);
            const facts = [message?.historyIncomplete ? t('chat.partialMessage') : '', message?.historyOrderUnconfirmed ? t('chat.orderUnconfirmed') : '', message?.historyRecoveryUnconfirmed ? t('chat.outputUnconfirmed') : ''].filter(Boolean);
            title = t('chat.historyStatus');
            body = facts.map(fact => `<p>${esc(fact)}</p>`).join('') || `<p>${esc(t('chat.historyUpdated'))}</p>`;
            footer = `${original && message && adapter.project(original).usable ? btn(t('chat.recheckHistory'), 'reload-history', 'primary', `data-session="${esc(sessionId)}"`) : ''}`;
            break;
        }
        case 'chat-submission': {
            const sessionId = view.data.sessionId, key = view.data.submissionKey;
            const message = target?.sessions.find(s => s.id === sessionId)?.messages.find(m => m.submission?.key === key);
            const submission = message?.submission;
            title = t(submission?.phase === 'unknown' ? 'chat.sendUnknown' : submission?.phase === 'sending' ? 'chat.sending' : 'chat.sendFailed');
            body = submission ? `<p>${esc(submission.error || title)}</p>${submission.phase === 'failed' && !adapter.canRetryChatSubmission(target.id, sessionId, key) ? `<p>${esc(t('chat.retryUnavailable'))}</p>` : ''}` : `<p>${esc(t('chat.retryUnavailable'))}</p>`;
            footer = `${target && submission?.phase === 'unknown' ? btn(t('chat.checkOriginalSubmission'), 'check-chat-submission', 'primary') : ''}${target && submission?.phase === 'failed' && adapter.canRetryChatSubmission(target.id, sessionId, key) ? btn(t('chat.retryMessage'), 'retry-chat-submission', 'primary', `data-submission-key="${esc(key)}" data-session="${esc(sessionId)}" ${adapter.chatSubmissions.has(target.id) ? 'disabled' : ''}`) : ''}`;
            break;
        }
        case 'chat-response-settings': {
            if (!target)
                break;
            const { catalog, state, model, editable, thinkingEditable } = chatSettings(target, view.data.sessionId || '');
            const expanded = view.data.expanded, levels = expanded === 'thinking';
            title = t(levels ? 'response.thinking' : 'response.model');
            const levelOptions = adapter.getThinkingOptions(target.id, view.data.sessionId || '').map(option => ({ value: option.level ?? 'normal', name: thinkingName(option.level), note: '', selected: state.thinking === option.level }));
            const options = !editable || levels && !thinkingEditable ? [] : levels ? levelOptions :
                [...(catalog?.defaultModel ? [catalog.defaultModel] : []), ...(catalog?.models || []).filter(m => m.modelRef !== null)].map(m => ({ value: m.modelRef || '', name: m.modelRef === null ? capturedDefaultName(m) : modelDisplayName(m), note: m.modelRef === null ? t('response.useWorkDefault') : m.model + ' · ' + m.provider + ' · ' + m.modelRef.slice(-8), selected: m.modelRef === state.ref }));
            body = `<div id="response-${expanded}-options" class="menu-list chat-picker-menu" role="listbox" aria-label="${levels ? t('response.thinkingLevels') : t('response.models')}" aria-describedby="response-settings-status">${options.map(option => btn(`<span>${esc(option.name)}${option.note ? `<small>${esc(option.note)}</small>` : ''}</span>${option.selected ? icon('check', ICON.control) : ''}`, 'choose-chat-setting', '', `role="option" aria-selected="${option.selected}" data-option-value="${esc(option.value)}" data-kind="${expanded}"`)).join('')}</div>${modelFeedback(target, view.data.sessionId || '', true)}`;
            footer = '';
            break;
        }
        case 'chat-input-options':
            title = t('chat.inputOptions');
            body = `<label class="check-row"><input id="include-identity" type="checkbox" ${view.includeIdentity ? 'checked' : ''}> ${t('inputOptions.includeIdentity')}</label>${current() && (view.drafts[draftKey(current())] || '').trimStart().startsWith('/') && !view.literalSlash ? `<p class="muted">${t('inputOptions.commandsNote')}</p>` : ''}<p class="muted">${t('inputOptions.ordinaryNote')}</p><details><summary>${t('inputOptions.whatIncluded')}</summary><p>${t('inputOptions.identityOnly')}</p></details>`;
            break;
        case "connection":
            if (overlayAnchor === '#works-core-trigger')
                return worksConnectionPanel();
            title = t('connection.title');
            body = `<dl class="connection-properties"><dt>${t('term.core')}</dt><dd>${esc(adapter.state.core.address)}</dd><dt>${t('connection.lastChecked')}</dt><dd>${esc(adapter.state.lastChecked ? formatDateTime(adapter.state.lastChecked) : t('text.notProvided'))}</dd></dl><div class="connection-status-list">${[[t('term.core'), adapter.status.health], [t('term.runtime'), adapter.status.readiness], [t('connection.services'), adapter.status.service], [t('connection.files'), adapter.status.files]].map(([name, state]) => `<div class="connection-status-row"><span>${name}</span>${badge(state?.available ? name === t('term.runtime') && state.value?.ready === false ? t(coreRuntimeUnavailable() ? 'conn.runtimeUnavailable' : 'conn.runtimeNotReady') : t('connection.available') : state ? t('connection.unavailable') : t('common.notConfirmed'))}</div>`).join('')}</div><p class="muted">${t('connection.separate')}</p>`;
            if (adapter.statusReadError || adapter.connectionCheck.error)
                body += feedback(esc(adapter.statusReadError || adapter.connectionCheck.error), 'warning');
            footer = `${adapter.hosted ? '' : btn(t('account.switchCore'), "switch-core")}${btn(t('connection.check'), "check-connection", "primary")}`;
            break;
        case "switch-core":
            title = t('account.switchCore');
            body = `<p>${t('switchCore.body')}</p><label class="field">${t('switchCore.address')}<input id="auth-core" value="${esc(view.coreAddress)}"></label><p class="muted">${t('switchCore.clears')}</p>${defaultCorePreferences()}`;
            footer = `${cancel()}${btn(t('switchCore.connect'), "confirm-switch-core", "primary")}`;
            break;
        case "works-tasks": {
            // The same original-task entry survives an unavailable record list.
            const records = adapter.operationRecords;
            const recovery = !!records.error || view.data.recordsRecovery === 'true';
            title = t('recovery.pendingTasks');
            body = `${records.error ? `<p class="action-recovery" role="status">${esc(records.error)}</p>` : ''}${orphanTaskList() || (!records.error && records.receipt ? `<p class="muted">${t('recovery.noWorkTasks')}</p>` : '')}`;
            footer = `${recovery ? btn(t('recovery.findWorkTask'), 'find-work-task', 'quiet', 'data-recovery-scope="original-task"') : ''}${records.error ? btn(`<span class="button-pending-content${records.reading ? ' is-pending' : ''}"><span>${t('common.retry')}</span>${records.reading ? `<span class="button-pending-indicator">${pendingDots()}</span>` : ''}</span>`, 'retry-known-operations', 'quiet', records.reading ? 'disabled aria-busy="true"' : '') : ''}`;
            break;
        }
        case "new-work":
            title = t('works.newWork');
            body = `<p>${t('create.body')}</p><label class="field">${t('workInfo.name')}<input id="create-name" class="${fieldClass}" placeholder="${esc(t('create.namePlaceholder'))}" value="${esc(view.createName)}" aria-label="${esc(t('workInfo.name'))}" ${currentNameError() ? 'aria-invalid="true" aria-describedby="create-name-error"' : ""} autofocus required maxlength="120">${nameFieldError("create-name-error")}</label><button class="advanced-toggle" data-action="toggle-create-advanced" aria-expanded="${view.createAdvanced}" aria-controls="create-advanced">${icon(view.createAdvanced ? "down" : "chevron", ICON.inline)} ${t('create.advanced')} <span>${t('create.optional')}</span></button>${view.createAdvanced
                ? `<div id="create-advanced" class="advanced-form"><label class="field">${t('create.skills')}<select id="create-skill-mode" class="${fieldClass}">${[
                    ["defaults", t('create.useDefaults')],
                    ["choose", t('create.choose')],
                    ["none", t('create.none')],
                ]
                    .map(([v, l]) => `<option value="${v}" ${view.createSkillMode === v ? "selected" : ""}>${l}</option>`)
                    .join("")}</select></label>${view.createSkillMode === "choose"
                    ? adapter
                        .getSkills()
                        .map((s) => `<label class="check-row"><input type="checkbox" class="${checkboxClass}" data-create-skill="${esc(s.id)}" ${view.createSkills.includes(s.id) ? "checked" : ""}>${esc(s.name)}</label>`)
                        .join("")
                    : ""}<label class="field">${t('create.packages')}<select id="create-package-mode" class="${fieldClass}">${[
                    ["defaults", t('create.useDefaults')],
                    ["choose", t('create.choose')],
                    ["none", t('create.none')],
                ]
                    .map(([v, l]) => `<option value="${v}" ${view.createPackageMode === v ? "selected" : ""}>${l}</option>`)
                    .join("")}</select></label>${view.createPackageMode === "choose"
                    ? adapter
                        .getPackages()
                        .map((p) => `<label class="check-row"><input type="checkbox" class="${checkboxClass}" data-create-package="${esc(p.name)}" ${view.createPackages.includes(p.name) ? "checked" : ""}>${esc(p.name)}</label>`)
                        .join("")
                    : ""}<div class="create-agents-heading"><label for="create-agents">AGENTS.md</label>${btn(`${icon('upload', ICON.inline)} ${t('create.importAgents')}`, "create-import-agents", "small quiet")}</div><div class="field">${markdownField('create-agents', `<textarea id="create-agents" class="${fieldClass}" rows="3" aria-label="AGENTS.md" placeholder="${esc(t('create.agentsPlaceholder'))}">${textareaContent(view.createAgents)}</textarea>`, view.createAgents)}</div></div>`
                : ""}`;
            footer = `${cancel()}${btn(t('create.submit'), "create-work", "primary", createSubmissionBlocked(actions.records.values(), view.createName) ? "disabled" : "")}`;
            break;
        case "delete-work":
            title = t('deleteWork.title', { name: esc(target?.name) });
            body = `<p>${t('deleteWork.body')}</p><p>${t('deleteWork.differs')}</p><label class="check-row"><input id="delete-confirm" class="${checkboxClass}" type="checkbox" ${view.deleteConfirmed ? "checked" : ""}>${t('deleteWork.ack')}</label>`;
            footer = `${cancel()}${btn(t('workMenu.delete'), "confirm-delete", "danger-solid", `data-id="${target?.id}" ${view.deleteConfirmed ? "" : "disabled"}`)}`;
            break;
        case "sessions": {
            title = t('agent.sessions');
            const capability = target ? adapter.sessionManagement?.capabilities.get(target.id) : undefined;
            const capable = !!capability?.confirmed && capability.supported;
            const capabilityNote = capability?.error ? t('sessions.managementReadFailed') : capability?.confirmed && !capability.supported ? t('sessions.managementUnavailable') : !capability?.confirmed ? t('sessions.managementChecking') : '';
            const rows = target?.sessions.map(s => {
                const selected = s.id === view.session, menu = view.data.sessionMenu === s.id;
                const operation = adapter.sessionManagement?.operation(target.id, s.id);
                const locked = !!operation && operation.phase !== 'failed';
                const observed = adapter.activeRuns?.get(target.id)?.run;
                const busy = [target.run, observed].some(run => run?.sessionId === s.id && ['accepted', 'running', 'cancelling'].includes(run.status));
                const controls = menu ? `<div class="session-row-menu" role="menu" aria-label="${esc(t('sessions.manage', { name: sessionDisplayName(target, s) }))}">${locked ? `<p class="session-menu-hint" role="status">${t(operation?.phase === 'pending' ? 'sessions.operationPending' : 'sessions.operationUnknown')}</p>${btn(t('sessions.checkOperation'), 'check-session-operation', 'quiet', `role="menuitem" data-session="${esc(s.id)}"`)}` :
                    btn(`${icon('edit', ICON.control)} ${t('sessions.rename')}`, 'rename-session', 'quiet', `role="menuitem" data-session="${esc(s.id)}"`) +
                        btn(`${icon('spark', ICON.control)} ${t('sessions.autoName')}`, 'auto-name-session', 'quiet', `role="menuitem" data-session="${esc(s.id)}" ${s.autoNameState === 'pending' ? 'disabled' : ''}`) +
                        btn(`${icon('trash', ICON.control)} ${t('sessions.delete')}`, 'delete-session', 'quiet danger', `role="menuitem" data-session="${esc(s.id)}" ${busy ? `disabled data-ui-tip="${esc(t('sessions.deleteBusy'))}"` : ''}`) +
                        (busy ? `<p class="session-menu-hint">${t('sessions.deleteBusy')}</p>` : '') +
                        (operation?.phase === 'failed' || s.autoNameState === 'failed' ? `<p class="session-menu-hint" role="status">${t('sessions.operationFailed')}</p>` : '')}</div>` : '';
                return `<div class="session-choice-row${selected ? ' selected' : ''}" role="presentation"><button role="option" aria-selected="${selected}" data-action="select-session" data-id="${esc(s.id)}" class="session-choice ${selected ? 'selected' : ''}"><span class="session-choice-main">${icon("chat", ICON.control)}<span class="session-choice-copy"><span class="session-choice-title">${esc(sessionDisplayName(target, s))}</span>${target.run?.sessionId === s.id ? badge(target.run.status) : ""}${s.autoNameState === 'pending' ? `<small role="status">${t('sessions.naming')}</small>` : ''}${observedRunProblems(target, s.id).length && !selected ? `<small>${t('focus.runNeedsAttention')}</small>` : ''}</span></span>${selected ? `<span class="session-choice-check" aria-hidden="true">${icon("check", ICON.control)}</span>` : ''}</button>${btn(icon('more', ICON.control), 'toggle-session-menu', 'icon-button quiet session-more', `data-session="${esc(s.id)}" aria-label="${esc(t('sessions.manage', { name: sessionDisplayName(target, s) }))}" data-ui-tip="${esc(t('sessions.manage', { name: sessionDisplayName(target, s) }))}" aria-haspopup="menu" aria-expanded="${menu}" ${!capable ? 'disabled' : ''}`)}${controls}</div>`;
            }).join('');
            body = `<p class="session-picker-context">${t('sessions.context', { name: `<strong>${esc(target?.name)}</strong>` })}</p><div class="session-list" role="listbox" aria-label="${esc(t('agent.sessions'))}" aria-busy="${!!target?.resourceLoading?.agent}">${rows || (target?.resourceLoading?.agent ? readPlaceholder(t('agent.loadingConversations')) : target?.resourceErrors?.agent ? "" : `<p>${t('sessions.none')}</p>`)}</div>${target?.resourceErrors?.agent ? readFailure(t('sessions.readFailed'), target.resourceErrors.agent, "retry-conversation", !!target.resourceLoading?.agent) : ""}${capabilityNote ? `<p class="session-capability-note" role="status">${esc(capabilityNote)}${capability?.error ? ` ${btn(t('common.retry'), 'check-session-capabilities', 'quiet small')}` : ''}</p>` : ''}<p class="session-picker-note">${t('sessions.note')}</p>`;
            break;
        }
        case 'session-rename': {
            const session = target?.sessions.find(s => s.id === view.data.sessionId), operation = target && adapter.sessionManagement.operation(target.id, view.data.sessionId);
            const locked = !!operation && operation.phase !== 'failed';
            title = t('sessions.renameTitle');
            body = `<p>${t('sessions.renameHelp')}</p><label class="field">${t('sessions.nameLabel')}<input id="session-name" maxlength="120" value="${esc(view.formName)}" aria-label="${esc(t('sessions.nameLabel'))}" ${locked ? 'disabled' : ''}></label>${locked ? feedback(t(operation?.phase === 'unknown' ? 'sessions.operationUnknown' : 'sessions.operationPending'), 'warning', btn(t('sessions.checkOperation'), 'check-session-operation', 'small', `data-session="${esc(view.data.sessionId)}"`)) : ''}`;
            footer = `${cancel()}${btn(t('sessions.saveName'), 'save-session-name', 'primary', `data-session="${esc(view.data.sessionId)}" ${!session || locked || !view.formName.trim() ? 'disabled' : ''}`)}`;
            break;
        }
        case 'session-delete': {
            const session = target?.sessions.find(s => s.id === view.data.sessionId), operation = target && adapter.sessionManagement.operation(target.id, view.data.sessionId);
            const locked = !!operation && operation.phase !== 'failed';
            title = t('sessions.deleteTitle');
            const draft = target && ((view.drafts[draftKey(target, view.data.sessionId)] || '').trim() || imageDrafts.get(draftKey(target, view.data.sessionId)).length);
            body = `<p>${t('sessions.deleteBody', { name: `<strong>${esc(session ? sessionDisplayName(target, session) : view.data.sessionId)}</strong>` })}</p><p>${t('sessions.deleteDetails')}</p>${draft ? `<p>${t('sessions.deleteDraft')}</p>` : ''}${locked ? feedback(t(operation?.phase === 'unknown' ? 'sessions.operationUnknown' : 'sessions.operationPending'), 'warning', btn(t('sessions.checkOperation'), 'check-session-operation', 'small', `data-session="${esc(view.data.sessionId)}"`)) : ''}`;
            footer = `${cancel()}${btn(t('sessions.delete'), 'confirm-delete-session', 'danger-solid', `data-session="${esc(view.data.sessionId)}" ${!session || locked ? 'disabled' : ''}`)}`;
            break;
        }
        case "about-piwork": {
            const info = adapter.about;
            const loading = info.localLoading || info.coreLoading;
            title = t('account.about');
            body = `<div class="about-intro"><img src="/desktop/piwork-logo.svg" alt="" width="52" height="52"><div><strong>Piwork</strong><p>${esc(t('about.intro'))}</p></div></div>
        ${productInfoMarkup('Desktop', info.local, info.localLoading, info.localError)}
        ${productInfoMarkup(t('term.core'), info.core, info.coreLoading, info.coreError, info.coreChecked)}`;
            const refresh = btn(`<span class="button-pending-content${loading ? ' is-pending' : ''}"><span>${esc(t('about.refresh'))}</span>${loading ? `<span class="button-pending-indicator">${pendingDots()}</span>` : ''}</span>`, 'refresh-about', 'quiet', loading ? `aria-busy="true" data-pending-action="refresh-about about-piwork" data-ui-tip="${esc(t('about.loading'))}"` : '');
            footer = `<a class="about-releases" href="https://github.com/pphboy/piwork/releases" target="_blank" rel="noopener noreferrer">${esc(t('product.allReleases'))}</a>${refresh}`;
            break;
        }
        case 'chat-image-preview':
            title = t('imagePreview.title');
            body = `${target && !adapter.project(target).usable ? `<p class="muted">${t('imagePreview.previous')}</p>` : ''}<img class="chat-image-preview" src="${esc(view.data.url)}" alt="${esc(t('imagePreview.alt'))}">`;
            break;
        case 'service-picker': {
            title = t('work.tabServices');
            body = target
                ? `<div class="service-inspector-grid service-inspector-grid-list"><div class="service-inspector-list">${servicePickerList(target, activeService(target))}${unassignedServiceTasks(target)}</div></div>`
                : `<div class="service-picker-list" role="listbox" aria-label="${esc(t('service.listAria'))}"><p>${t('service.noneDefined')}</p></div>`;
            footer = '';
            break;
        }
        case "service-details": {
            const s = target?.services.find((s) => s.id === view.data.serviceId);
            const fromPicker = view.data.fromPicker === 'true';
            title = s ? esc(s.name) : t('service.removed');
            const detail = s
                ? serviceDetails(s, target)
                : `${target ? controlMarkup(serviceControl(target, view.data.serviceId)) + serviceTaskList(target, view.data.serviceId) : ""}<p>${t('service.removedBody')}</p>${target ? temporaryCleanupMarkup(target.id, 'service', view.data.serviceId) : ''}`;
            body = fromPicker && target
                ? `<div class="service-inspector-grid" data-mode="detail"><div class="service-inspector-list">${servicePickerHeading(target)}${servicePickerList(target, activeService(target), view.data.serviceId)}${unassignedServiceTasks(target)}</div><div class="service-inspector-detail">${detail}</div></div>`
                : detail;
            footer = fromPicker ? '' : `${btn(`${icon('arrow', ICON.inline)} ${t('service.backToServices')}`, "manage-services", "quiet")}`;
            break;
        }
        case "service-control": {
            const s = target?.services.find((s) => s.id === view.data.serviceId);
            title = t(view.data.control === "remove" ? 'serviceControl.removeTitle' : 'serviceControl.stopTitle', { name: esc(s?.name) });
            body =
                view.data.control === "remove"
                    ? `<p>${t('serviceControl.removeBody')}</p>`
                    : `<p>${t('serviceControl.stopBody')}</p>`;
            footer = `${cancel()}${btn(view.data.control === "remove" ? t('serviceControl.remove') : t('serviceControl.stop'), "confirm-service-control", "danger-solid")}`;
            break;
        }
        case "upload-overwrite": {
            const review = uploadReview(modalTransfers), paths = (rows) => rows.map(row => `<code>${esc(row.path)}</code>`).join(', ');
            title = t('upload.title');
            body = `${review.overwrite.length ? `<p>${t('upload.overwrite', { paths: paths(review.overwrite) })}</p>` : ''}${review.retry.length ? `<p>${t('upload.retry', { paths: paths(review.retry) })}</p>` : ''}${review.unknown.length ? `<p>${t('upload.unknown')}</p>` : ''}`;
            footer = `${cancel()}${review.retry.length ? btn(t('upload.retryButton'), 'confirm-upload-overwrite', 'primary', 'data-upload-mode="retry"') : ''}${review.overwrite.length ? btn(t('upload.overwriteButton'), 'confirm-upload-overwrite', 'danger', 'data-upload-mode="overwrite"') : ''}`;
            break;
        }
        case "new-folder":
            title = t('files.newFolder');
            body = `<p>${t('folder.inside', { path: `<code>${esc(view.path)}</code>` })}</p><label class="field">${t('folder.name')}<input id="form-name" value="${esc(view.formName)}" placeholder="${esc(t('folder.placeholder'))}"></label>`;
            footer = `${cancel()}${btn(t('folder.create'), "confirm-folder", "primary")}`;
            break;
        case "file-transfer":
            title = `${t(view.data.transfer === "rename" ? 'fileMenu.rename' : view.data.transfer === "copy" ? 'common.copy' : 'fileMenu.move')} ${decodePaths(view.data.paths).length > 1 ? t('transfer.selectedItems') : t('transfer.item')}`;
            body = `<div class="path-list">${decodePaths(view.data.paths)
                .map((p) => `<code>${esc(p)}</code>`)
                .join("")}</div>${view.data.transfer === "rename"
                ? `<label class="field">${t('transfer.newName')}<input id="form-name" value="${esc(view.formName)}" placeholder="${esc(t('transfer.namePlaceholder'))}"></label>`
                : `<label class="field">${t('transfer.destination')}<select id="form-destination"><option value="/">${t('transfer.workspaceRoot')}</option>${target?.files
                    .filter((f) => f.kind === "directory")
                    .map((f) => `<option value="${esc(f.path)}" ${view.formDestination === f.path ? "selected" : ""}>${esc(f.path)}</option>`)
                    .join("")}</select></label>`}<p class="muted">${t('transfer.destinationNote')}</p>${view.formOverwrite ? feedback(t('transfer.overwriteWarning', { path: `<code>${esc(view.data.overwritePath)}</code>` }), "warning") : ""}`;
            footer = `${cancel()}${btn(view.formOverwrite ? t('transfer.overwrite') : view.data.transfer === "copy" ? t('transfer.copyHere') : view.data.transfer === "rename" ? t('fileMenu.rename') : t('transfer.moveHere'), "confirm-transfer", view.formOverwrite ? "danger-solid" : "primary", fileAttempt?.ledger.hasResults ? "disabled" : "")}`;
            break;
        case "file-delete":
            title = t('deleteFiles.title');
            body = `<p>${t('deleteFiles.body')}</p><div class="path-list">${decodePaths(view.data.paths)
                .map((p) => `<code>${esc(p)}</code>`)
                .join("")}</div><p class="danger-text">${t('deleteFiles.warning')}</p>`;
            footer = `${cancel()}${btn(t('deleteFiles.confirm'), "confirm-file-delete", "danger-solid", fileAttempt?.ledger.hasResults ? "disabled" : "")}`;
            break;
        case "dirty-file":
            title = t('dirtyFile.title');
            body = `<p>${t('dirtyFile.body', { path: `<code>${esc(view.file)}</code>` })}</p><p>${t('dirtyFile.note')}</p>`;
            footer = `${btn(t('dirty.keepEditing'), "close-modal")}${btn(t('editor.discard'), "dirty-discard", "danger")}${btn(t('editor.saveFile'), "dirty-save", "primary")}`;
            break;
        case "dirty-settings":
            title = t('dirtySettings.title');
            body =
                `<p>${t('dirtySettings.body')}</p>`;
            footer = `${btn(t('dirty.keepEditing'), "close-modal")}${btn(t('editor.discard'), "dirty-config-discard", "danger")}${btn(t('settings.saveChanges'), "dirty-config-save", "primary")}`;
            break;
        case "webdav":
            title = t('files.connectWebdav');
            body = `<p>${t('webdav.note')}</p><ol class="steps"><li>${t('webdav.step1', { command: '<code>piwork-cli proxy</code>' })}</li><li>${t('webdav.step2')}</li><li>${t('webdav.step3')}</li></ol><label class="field">${t('webdav.address')}<code class="copy-field">http://127.0.0.1:&lt;printed-port&gt;/works/${esc(target?.id)}/files/</code></label><p class="muted">${t('webdav.footnote')}</p>`;
            break;
        case "skill-detail": {
            title = esc(view.data.id || t('term.skill'));
            body = `<p class="muted">${esc(target?.name ?? '')}</p><dl><dt>${t('skillDetail.loaded')}</dt><dd>${target ? skillState(target, view.data.id, 'loaded') : t('common.notConfirmed')}</dd><dt>${t('skillDetail.visible')}</dt><dd>${target ? skillState(target, view.data.id, 'modelVisible') : t('common.notConfirmed')}</dd></dl><p class="muted">${t('skillDetail.note')}</p>`;
            break;
        }
        case "remove-package-confirm":
            title = t('package.removeTitle');
            body = `<p>${t('package.removeBody', { name: esc(view.data.id) })}</p>`;
            footer = `${cancel()}${btn(t('package.removeButton'), "confirm-remove-package", "danger")}`;
            break;
        case "package-detail": {
            const p = adapter.getPackages().find((x) => x.name === view.data.id);
            const entry = target?.packageEntries?.find(p => p.name === view.data.id);
            title = esc(view.data.id);
            body = `${target?.resourceErrors?.packages ? feedback(t('package.observationUnavailable', { error: esc(target.resourceErrors.packages) }), "warning") : ""}${view.data.id === "piwork-brain" ? `<p>${t('package.editableSource', { path: '<code>.pi/packages/piwork-brain/</code>' })}</p>${btn(t('package.openBrain'), "open-source", "small", 'data-path="/.pi/packages/piwork-brain/brain.md"')}${brainCandidateDetails(entry)}` : `<pre class="code-editor">${esc(JSON.stringify(entry ?? p ?? { name: view.data.id }, null, 2))}</pre>`}<p class="muted">${t('package.statesNote')}</p>`;
            footer = `${target ? btn(t('package.refresh'), "refresh-package-detail", "small") : ""}`;
            break;
        }
        case "add-skill": {
            const work = target, config = view.config;
            if (!work || !config) {
                body = `<p>${t('common.notConfirmed')}</p>`;
                break;
            }
            const status = adapter.catalog.skills;
            const candidates = coreSkillCandidates(config);
            const submitting = view.addSkillSubmitting;
            const disabled = submitting ? 'disabled' : '';
            const catalogBody = status.error
                ? `<div class="catalog-error">${feedback(esc(t('settings.addCoreFailed')), 'warning')}<details><summary>${t('common.details')}</summary><p>${esc(status.error)}</p></details>${btn(t('common.retry'), 'retry-catalog', 'small', disabled)}</div>`
                : status.loading
                    ? `<p class="muted" role="status" aria-busy="true">${t('settings.checkingSkillsCatalog')}</p>`
                    : !status.confirmed
                        ? `<p class="muted">${t('common.notConfirmed')} ${btn(t('common.retry'), 'retry-catalog', 'small', disabled)}</p>`
                        : candidates.length
                            ? candidates.map((candidate, index) => `<label class="catalog-row"><input id="add-skill-${esc(candidate.id)}" type="checkbox" data-add-skill="${esc(candidate.id)}" ${view.addSkillSelected.includes(candidate.id) ? 'checked' : ''} ${index === 0 && !submitting ? 'autofocus' : ''} ${disabled}><span><strong>${esc(candidate.name)}</strong></span></label>`).join('')
                            : `<p class="muted">${esc(t(adapter.getCoreSkills().length ? 'settings.addCoreAllAdded' : 'settings.addCoreEmpty'))}</p>`;
            const directory = view.addSkillDirectory;
            const count = view.addSkillSelected.length;
            const directorySummary = directory ? t(directory.files.length === 1 ? 'settings.skillDirectorySummarySingle' : 'settings.skillDirectorySummary', {
                name: directory.name, count: String(directory.files.length), size: size(directory.size),
            }) : '';
            const error = view.addSkillError ? feedback(esc(view.addSkillError), 'warning') : '';
            const coreError = count > 0 && !directory;
            const chooseDirectory = btn(`${icon('upload', ICON.inline)} ${t(directory ? 'settings.changeSkillDirectory' : 'settings.chooseSkillDirectory')}`, 'choose-skill-directory', 'small', `${disabled} ${(status.error || status.loading || !status.confirmed || !candidates.length) && !submitting ? 'autofocus' : ''}`);
            title = t('settings.addSkill');
            body = `<p class="muted">${t('settings.addSkillBody')}</p>
        <section class="settings-add-source"><h3>${t('settings.addFromCore')}</h3>${catalogBody}${coreError ? error : ''}</section>
        <section class="settings-add-source"><h3>${t('settings.addFromComputer')}</h3>
          <div class="settings-directory-choice">${directorySummary ? `<p>${esc(directorySummary)}</p>` : ''}${chooseDirectory}</div>${coreError ? '' : error}
        </section>`;
            const ready = !submitting && !view.addSkillError && !settingsWriteRecords(work.id).some(item => item.blocked) && (!!directory !== (count > 0));
            const label = directory || count <= 1 ? t('settings.addSkill') : t('settings.addSelectedSkills', { count: String(count) });
            const upload = directory && adapter.uploadProgress.get(work.id);
            const waiting = upload && upload.scope === 'skill' ? upload.phase : t('settings.addingSkill');
            const submitLabel = submitting ? pendingStatus(waiting, 'confirm-add-skill') : esc(label);
            footer = `${btn(t('common.cancel'), 'close-modal', '', disabled)}
        ${btn(submitLabel, 'confirm-add-skill', 'primary', `${ready ? '' : 'disabled'} ${submitting ? 'aria-busy="true"' : ''}`)}`;
            break;
        }
        case "install-package": {
            const coreName = selectedCorePackage();
            const corePackages = adapter.getPackages().filter(item => !view.data.updateTarget || item.name === view.data.updateTarget);
            title = view.data.update ? t('package.updateTitle') : t('package.installTitle');
            body = `${uploadProgressMarkup()}<p>${t('package.chooseSource')}</p><label class="field">${t('package.sourceType')}<select id="install-type">${["Core", "npm", "Git", "Local directory", "ZIP"].map((option) => `<option ${view.installType === option ? "selected" : ""}>${option}</option>`).join("")}</select></label>${view.installType === "Core"
                ? `<label class="field">${t('package.currentCoreCopy')}<select id="install-name" ${corePackages.length ? '' : 'disabled'}>${coreName ? '' : `<option value="" disabled selected>${t(corePackages.length ? 'package.chooseCorePackage' : 'package.noCorePackage')}</option>`}${corePackages
                    .map((p) => `<option ${coreName === p.name ? "selected" : ""}>${esc(p.name)}</option>`)
                    .join("")}</select></label>`
                : view.installType === "npm" || view.installType === "Git"
                    ? `<label class="field">${view.installType === "npm" ? t('package.npmReference') : t('package.gitSource')}<input id="install-source" value="${esc(view.installSource)}" placeholder="${view.installType === "npm" ? "@scope/package@version" : esc(t('package.gitPlaceholder'))}"></label>`
                    : `<div class="file-drop">${icon("upload", ICON.display)}<strong>${view.installSource ? esc(view.installSource) : (view.installType === "ZIP" ? t('package.selectZip') : t('package.selectDirectory'))}</strong>${btn(t('package.chooseLocal'), "choose-package-source")}</div>${view.installType === "Local directory" ? feedback(t('package.directoryWarning'), "warning") : ""}`}<p class="muted">${t('package.installNote')}</p>`;
            footer = `${cancel()}${btn(view.data.update ? t('package.updateButton') : t('settings.installPackage'), "confirm-install", "primary", packageSourceReady() ? '' : 'disabled')}`;
            break;
        }
        case "import": {
            title = t('import.title');
            const context = adapter.inspectionContext;
            const importOp = context?.operationId ? adapter.getOperation(context.operationId) : undefined;
            if (importOp) {
                const imported = adapter.getWork(importOp.workId), start = importStarts.get(importOp.id);
                const stopped = imported?.status === 'Stopped' && imported.desired === 'stopped' && !imported.statusError;
                if (importOp.state === 'succeeded')
                    title = start ? t('ops.importStartProgress') : stopped ? t('ops.importNotStarted') : t('ops.importedWork');
                body = `${importOp.state === 'succeeded' ? `<p>${start ? t('ops.importStartBody') : stopped ? t('ops.importStoppedBody') : t('ops.importDoneBody')}</p>` : phase(importOp)}${importNameFeedback(importOp)}${start ? `<dl><dt>${t('ops.originalImport')}</dt><dd><code>${esc(importOp.id)}</code></dd><dt>${t('ops.originalStart')}</dt><dd>${start.startId ? `<code>${esc(start.startId)}</code>` : esc(start.phase)}</dd></dl>${controlMarkup(workControls.get(importOp.workId))}` : ''}${operationFailure(importOp)}${importOp.observationError ? feedback(t('ops.observationInterrupted', { error: esc(importOp.observationError) }), 'warning') : ''}${importOp.localRecordSaved === false ? feedback(t('ops.localSaveFailed'), 'warning') : ''}`;
                footer = `${btn(t('common.details'), 'operation', '', `data-id="${esc(importOp.id)}"`)}${btn(t('quick.checkStatus'), 'check-operation', '', `data-id="${esc(importOp.id)}"`)}${!['succeeded', 'failed', 'superseded'].includes(importOp.state) ? btn(adapter.operationPaused(importOp.id) ? t('ops.resume') : t('ops.pause'), adapter.operationPaused(importOp.id) ? 'resume-operation' : 'pause-operation', '', `data-id="${esc(importOp.id)}"`) : ''}${importOp.state === 'succeeded' ? importExitButtons(importOp) : ''}`;
                break;
            }
            const unsubmitted = !context || context.importState === 'unsubmitted';
            const locked = !!context && context.importState !== 'unsubmitted';
            // The name field keeps its value and stays editable through an in-flight
            // request and a rejected name; only a new submission is gated.
            const nameField = adapter.inspection
                ? `<label class="field">${t('import.workName')} <span>${t('create.optional')}</span><input id="import-name" class="${fieldClass}" value="${esc(view.importName)}" aria-label="${t('import.workName')}" aria-describedby="import-name-help${currentNameError() ? ' import-name-error' : ''}" ${currentNameError() ? 'aria-invalid="true"' : ""} placeholder="${t('import.namePlaceholder')}"><span id="import-name-help">${t('import.nameHelp')}</span>${nameFieldError("import-name-error", true)}</label>`
                : '';
            // The submitted import keeps its own identity and recovery path: the
            // dialog never offers a second submission or a package replacement, and
            // never grows a searchable list of past imports. The known Operation ID
            // is the only recovery entry, so it stays directly reachable.
            const submitted = locked
                ? context?.importState === 'submitting'
                    ? (importTransferMarkup() || feedback(t('import.stage.submitting')))
                    : context?.importState === 'unknown'
                        ? feedback(context.operationId ? t('import.unknownWithId', { id: `<code>${esc(context.operationId)}</code>` }) : t('import.unknown'), 'warning', context.operationId ? btn(t('import.openOriginal'), 'operation', 'small', `data-id="${esc(context.operationId)}"`) : '')
                        : feedback(context?.operationId ? t('import.submittedWithId', { id: `<code>${esc(context.operationId)}</code>` }) : t('import.submitted'), 'warning', context?.operationId ? btn(t('import.openOriginal'), 'operation', 'small', `data-id="${esc(context.operationId)}"`) : '')
                : '';
            // Cleanup of an abandoned local transfer must remain actionable from
            // inside this dialog; the root banner sits behind the modal backdrop.
            const cleanups = [...adapter.cleanupPending]
                .map(([id, pending]) => feedback(`${esc(pending.message)} <code>${esc(id)}</code>`, "warning", btn(t('standalone.retryCleanup'), "retry-inspection-cleanup", "small", `data-id="${esc(id)}"`))).join('');
            body = `<p>${adapter.hosted ? t('import.hostedBody') : t('import.localBody', { package: '<code>.work</code>' })}</p><div class="file-drop">${icon("upload", ICON.display)}<strong>${esc(view.inspectFilename || t('import.choosePackage'))}</strong>${btn(t('import.chooseFile'), "choose-work-file", "", locked ? "disabled" : "")}</div>${cleanups}${locked ? '' : importTransferMarkup()}${importResultMarkup()}${nameField}${submitted}`;
            footer = `${cancel()}${adapter.inspection && (unsubmitted || context?.importState === 'submitting') ? btn(adapter.state.signedIn ? t('import.title') : t(adapter.privateAccess ? 'auth.connectToCore' : 'import.signIn'), adapter.state.signedIn ? "confirm-import" : "import-sign-in", "primary", context?.importState === 'submitting' ? 'disabled' : '') : ""}`;
            break;
        }
    }
    const role = overlayRole(view.modal);
    if (role === 'menu') {
        // Command rows get a menu role only when they do not already carry one;
        // language rows keep their radio-menu semantics.
        body = body.replaceAll('<div class="menu-list', '<div role="group" class="menu-list').replace(/<button (?![^>]*\brole=)/g, '<button role="menuitem" tabindex="-1" ');
        return `<dialog id="modal" role="menu" aria-label="${title}" class="modal anchored-overlay command-dropdown compact-menu"><div class="dropdown-title">${title}</div><div class="modal-body">${view.modalError ? feedback(esc(view.modalError), 'warning') : ''}${body}</div></dialog>`;
    }
    if (view.modal === 'chat-response-settings') {
        return `<dialog id="modal" tabindex="-1" aria-modal="false" aria-labelledby="modal-title" class="modal anchored-overlay chat-response-settings compact-response-picker ${view.data.expanded === 'thinking' ? 'thinking-options' : 'model-options'}"><div id="modal-title" class="dropdown-title">${title}</div><div class="modal-body">${view.modalError ? feedback(esc(view.modalError), 'warning') : ''}${body}</div></dialog>`;
    }
    const submissionError = view.modal === 'chat-submission' ? target?.sessions.find(s => s.id === view.data.sessionId)?.messages.find(m => m.submission?.key === view.data.submissionKey)?.submission?.error : undefined;
    // Anchored menus/popovers and edge drawers keep their own presentation.
    const centeredDialog = role === 'modal';
    const compact = (name) => centeredDialog || role === 'drawer' && ['header', 'title', 'close', 'footer'].includes(name) ? ` desktop-dialog-${name}` : '';
    const serviceFromPicker = view.modal === 'service-details' && view.data.fromPicker === 'true';
    return `<dialog id="modal" ${['delete-work', 'file-delete', 'dirty-settings', 'dirty-file', 'upload-overwrite'].includes(view.modal) ? 'role="alertdialog"' : ''} aria-modal="${!nonmodalDialog()}" aria-labelledby="modal-title" class="modal${compact('surface')}${compact('layout')} ${role === 'popover' ? 'anchored-overlay selection-popover' : role === 'drawer' ? 'inspector-drawer' : ''} ${view.modal === 'import' || view.modal === 'delete-work' ? 'operation-confirmation' : view.modal === 'add-skill' || view.modal === 'package-detail' ? 'settings-task-dialog' : ''} ${view.modal === 'new-folder' || view.modal === 'file-transfer' && view.data.transfer === 'rename' ? 'modal-name' : ''} ${view.modal === "new-work" ? "modal-create" : ""} ${view.modal === 'chat-response-settings' ? 'chat-response-settings' : ''} ${view.modal === 'sessions' ? 'session-picker' : ''} ${view.modal === 'service-picker' ? 'compact-service-picker' : view.modal === 'service-details' ? 'compact-service-details' : view.modal === 'connection' ? 'compact-info-pop' : ''} ${serviceFromPicker ? 'service-inspector-split' : ''} ${['chat-submission', 'chat-history-status'].includes(view.modal) ? 'chat-submission-popover' : ''} ${["import", "manage-services", "service-details"].includes(view.modal) ? "wide" : ""}"><div class="modal-head${compact('header')}">${serviceFromPicker ? btn(`${icon('arrow', ICON.control)}<span class="sr-only">${t('service.backToServices')}</span>`, 'back-service-list', 'quiet service-detail-back', `aria-label="${esc(t('service.backToServices'))}" data-ui-tip="${esc(t('service.backToServices'))}"`) : ''}<h2 id="modal-title" class="${compact('title').trim()}" ${view.modal === 'service-details' ? 'tabindex="-1"' : ''}>${title}</h2>${view.modal === "sessions" ? btn(`${icon("plus", ICON.inline)} ${t('sessions.newCompact')}`, "new-session", "session-new-compact", `aria-label="${esc(t('chat.newSession'))}"`) : ""}${btn(icon("close", ICON.control), "close-modal", `icon-button quiet${compact('close')}`, `aria-label="${t('modal.closeDialog')}" data-ui-tip="${t('modal.closeDialog')}" ${view.modal === 'add-skill' && view.addSkillSubmitting ? 'disabled' : ''}`)}</div><div class="modal-body${compact('body')}">${view.modalError && view.modalError !== submissionError && view.modal !== "new-work" && !(view.modal === 'sessions' && view.modalError === target?.resourceErrors?.agent) ? feedback(esc(view.modalError), "warning") : ""}${body}${["file-transfer", "file-delete", "new-folder", "upload-overwrite"].includes(view.modal) ? fileModalResults() : ""}<div class="modal-action-status" data-action-status-slot>${view.modal === "new-work" && view.modalError ? feedback(esc(view.modalError), "warning") : ""}</div></div>${footer ? `<div class="modal-footer${compact('footer')}">${footer}</div>` : ""}</dialog>`;
}
function importExitButtons(op) {
    const work = adapter.getWork(op.workId), start = importStarts.get(op.id);
    const allow = importCanStart(op, work, work ? adapter.project(work).action : '', !!start);
    return `${work ? workLink(t('import.viewWork'), work.id) : ''}${allow ? btn(t('import.startAndOpen'), 'start-import-open', 'primary', `data-id="${esc(op.workId)}" data-import-id="${esc(op.id)}"`) : start && work && controlReady(workControls.get(work.id), work) ? btn(t('quick.openWork'), 'open-work', 'primary', `data-id="${esc(work.id)}"`) : ''}`;
}
/** Safe technical fields are text only; a correlation id never links to another Operation. */
function serviceDiagnostics(s) {
    const diagnostic = s.diagnostic;
    if (!diagnostic)
        return '';
    const rows = [
        diagnostic.code ? `<dt>${t('diag.errorCode')}</dt><dd><code>${esc(diagnostic.code)}</code></dd>` : '',
        diagnostic.stage ? `<dt>${t('diag.stage')}</dt><dd><code>${esc(diagnostic.stage)}</code></dd>` : '',
        diagnostic.exitCode !== undefined ? `<dt>${t('diag.exitCode')}</dt><dd><code>${diagnostic.exitCode}</code></dd>` : '',
        diagnostic.remediation ? `<dt>${t('diag.remediation')}</dt><dd>${esc(diagnostic.remediation)}</dd>` : '',
        diagnostic.correlationId ? `<dt>${t('diag.correlationId')}</dt><dd><code>${esc(diagnostic.correlationId)}</code></dd>` : '',
        diagnostic.retryable !== undefined ? `<dt>${t('diag.retryable')}</dt><dd>${diagnostic.retryable ? t('diag.yes') : t('diag.no')}</dd>` : '',
        diagnostic.cause?.message ? `<dt>${t('merge.originalFailure')}</dt><dd>${esc(diagnostic.cause.message)}${diagnostic.cause.exitCode !== undefined ? ` · ${t('merge.exitCodeValue', { code: diagnostic.cause.exitCode })}` : ''}</dd>` : '',
    ].join('');
    return rows ? `<details class="service-diagnostics"><summary>${t('diag.title')}</summary><dl class="property-list">${rows}</dl></details>` : '';
}
function serviceExplanation(s) {
    if (s.temporary?.mode === 'once' && s.observed === 'Failed')
        return `<div class="service-explanation"><h3>${serviceFailureTitle(s)}</h3><p>${s.temporary.exitCode !== undefined ? t('merge.onceFailedCode', { code: s.temporary.exitCode }) : t('merge.onceFailedUnknown')}</p>${s.enabled && s.diagnostic?.message ? `<p>${esc(s.diagnostic.message)}</p>` : ''}</div>`;
    if (s.observed === 'Failed')
        return `<div class="service-explanation"><h3>${serviceFailureTitle(s)}</h3><p>${esc(serviceFailureReason(s))}</p>${s.diagnostic?.remediation ? '' : `<p>${t('service.checkLogs')}</p>`}</div>`;
    if (!s.enabled || s.observed !== 'Ready')
        return `<div class="service-explanation"><h3>${t('service.stateLine', { name: esc(s.name), state: s.enabled ? esc(stateText(s.observed.toLowerCase())) : t('service.disabled') })}</h3><p>${esc(serviceUnavailableReason(s))}</p>${s.enabled && s.diagnostic?.message ? `<p>${esc(s.diagnostic.message)}</p>` : ''}</div>`;
    return '';
}
function temporaryCleanupMarkup(workId, kind, ref) {
    const state = adapter.temporaryCleanups.get(`${workId}:${kind}:${ref}`);
    if (!state)
        return '';
    const refresh = btn(`<span class="button-pending-content${state.loading ? ' is-pending' : ''}"><span>${esc(t('merge.refreshCleanup'))}</span>${state.loading ? `<span class="button-pending-indicator">${pendingDots()}</span>` : ''}</span>`, 'refresh-temporary-cleanups', 'small', `data-kind="${kind}" data-ref="${esc(ref)}" ${state.loading ? 'disabled aria-busy="true"' : ''}`);
    const warning = state.error ? `<div class="cleanup-read-error">${feedback(esc(state.error), 'warning')}</div>` : '';
    if (state.loading && !state.checkedAt)
        return `<section class="service-explanation"><h3>${t('merge.cleanupTitle')}</h3>${readPlaceholder(t('merge.checkingCleanup'), 'service')}${refresh}</section>`;
    if (state.error && !state.checkedAt)
        return `<section class="service-explanation"><h3>${t('merge.cleanupTitle')}</h3><p>${t('merge.cleanupUnconfirmed')}</p>${warning}${refresh}</section>`;
    if (!state.items.length)
        return kind === 'service' ? `<section class="service-explanation"><h3>${t('merge.cleanupTitle')}</h3><p>${t('merge.noCleanup')}</p>${warning}${refresh}</section>` : '';
    const labels = { requested: t('merge.requested'), running: t('merge.inProgress'), pending: t('merge.waitingRetry'), completed: t('merge.confirmedComplete') };
    const reasons = { DOCKER_UNAVAILABLE: t('merge.dockerUnavailable'), TEMPORARY_CREATE_UNCONFIRMED: t('merge.createUnconfirmed'), WORK_OPERATION_FAILED: t('merge.cleanupStepFailed'), DIAGNOSTIC_PERSIST_FAILED: t('merge.cleanupPersistFailed') };
    const triggers = { 'run-succeeded': t('merge.runSucceeded'), 'run-failed': t('merge.runFailed'), 'run-cancelled': t('merge.runCancelled'), 'run-interrupted': t('merge.agentInterrupted'), 'agent-replaced': t('merge.agentReplaced'), 'work-stop': t('merge.workStopped'), 'work-delete': t('merge.workDeleted'), 'core-shutdown': t('merge.coreShutdown'), explicit: t('merge.explicitRequest') };
    const stages = { request: t('merge.cleanupRequested'), inspect: t('merge.inspectInstance'), stop: t('merge.stopInstance'), remove: t('merge.removeInstance'), release: t('merge.releaseCapacity'), retry: t('merge.retry'), logs: t('merge.archiveOutput') };
    const outcomes = { started: t('merge.started'), succeeded: t('merge.confirmed'), failed: t('merge.failed'), unconfirmed: t('merge.notConfirmed') };
    const items = state.items.map(item => `<article><p><strong>${esc(item.serviceId)}</strong> · ${esc(labels[item.state] || t('merge.statusNotConfirmed'))} · ${esc(stages[item.stage] || item.stage)}</p><p>${t('merge.triggeredBy', { event: esc(triggers[item.trigger] || t('merge.unconfirmedEvent')) })}</p>${item.errorCode ? `<p>${esc(reasons[item.errorCode] || t('merge.reasonUnconfirmed'))}</p>` : ''}${item.logState === 'unavailable' ? `<p>${t('merge.outputUnavailable')}</p>` : item.logState === 'partial' ? `<p>${t('merge.outputPartial')}</p>` : ''}${item.operationId ? btn(t('merge.viewOperation'), 'check-operation', 'text-button', `data-id="${esc(item.operationId)}"`) : ''}<details><summary>${t('merge.cleanupLog')}${item.truncated ? t('merge.olderEntries') : ''}</summary>${item.events.map(event => `<p>${esc(event.at)} · ${esc(stages[event.stage] || event.stage)} · ${esc(outcomes[event.outcome] || event.outcome)}${event.code ? ` · ${esc(event.code)}` : ''}</p>`).join('')}</details></article>`).join('');
    return `<section class="service-explanation"><h3>${t('merge.cleanupTitle')}</h3>${items}${warning}${state.truncated ? `<p>${t('merge.olderRecords')}</p>` : ''}${refresh}</section>`;
}
function servicePickerList(w, selected, inspectedId = '') {
    return `<div class="service-picker-list" role="listbox" aria-label="${esc(t('service.listAria'))}">${w.services.filter(item => item.observed !== 'Removed').map(item => {
        const selectable = item.ports.length > 0, current = item.id === selected?.id, inspected = item.id === inspectedId;
        return `<div class="service-picker-row${current ? ' selected' : ''}" data-current="${current}" data-inspected="${inspected}">
      ${btn(`${icon(selectable ? 'grid' : 'terminal', ICON.control)}<span class="service-choice-copy"><span title="${esc(item.name)}">${esc(item.name)}</span>${selectable ? '' : `<small>${t('service.noWebEntry')}</small>`}</span>${badge(item.enabled ? item.observed : 'Disabled')}<span class="choice-check">${current ? `${icon('check', ICON.control)}<span class="sr-only">${t('service.currentApp')}</span>` : ''}</span>`, 'select-service', 'quiet service-choice', `role="option" aria-selected="${current}" data-id="${esc(item.id)}" ${selectable ? '' : 'disabled'}`)}
      ${btn(`${icon('inspect', ICON.inline)}<span class="service-details-text">${t('common.details')}</span>`, 'service-details', 'quiet service-manage service-details-action', `data-id="${esc(item.id)}" aria-label="${esc(t('service.inspectNamed', { name: item.name }))}" ${inspected ? 'aria-current="true"' : ''}`)}
    </div>`;
    }).join('') || `<p>${t('service.noneDefined')}</p>`}</div>`;
}
function servicePickerHeading(w) {
    const count = w.services.filter(item => item.observed !== 'Removed').length;
    return `<div class="service-list-heading">${icon('grid', ICON.inline)}<span>${t('work.tabServices')}</span><span class="service-list-count">${count}</span></div>`;
}
function serviceLogMarkup(s, w) {
    const logs = adapter.serviceLogs(w.id, s.id), loading = !!logs?.loading, error = logs?.error || '';
    const notice = error
        ? alertMarkup('warning', `<span class="service-log-notice-text" title="${esc(error)}">${esc(error)}</span>${btn(t('service.retryLogs'), 'refresh-logs', 'small service-log-retry')}`, {
            classes: 'service-log-notice has-error', icon: icon('alert', ICON.inline),
        })
        : loading
            ? `<div class="service-log-notice is-loading" role="status" aria-busy="true">${pendingDots()}<span class="service-log-notice-text">${esc(t('service.readingLogs', { name: s.name }))}</span></div>`
            : `<div class="service-log-notice is-empty" aria-hidden="true"></div>`;
    const body = !logs?.checkedAt && !error
        ? readPlaceholder(t('service.readingLogs', { name: s.name }), 'rows')
        : `<pre class="logs" tabindex="0" aria-label="${esc(t('service.logTitle'))}">${esc(logs?.value?.text ?? logs?.value?.reason ?? t('service.noLogs'))}</pre>`;
    const refresh = btn(`<span class="button-pending-content${loading ? ' is-pending' : ''}"><span>${icon("refresh", ICON.inline)} ${t('service.refreshLogs')}</span>${loading ? `<span class="button-pending-indicator">${pendingDots()}</span>` : ''}</span>`, "refresh-logs", "small", loading ? `aria-busy="true" data-pending-action="refresh-logs" data-pending-label="${esc(t('service.readingLogs', { name: s.name }))}" data-ui-tip="${esc(t('service.readingLogs', { name: s.name }))}"` : "");
    return `<section class="service-logs" aria-label="${esc(t('service.logTitle'))}">
    <div class="logs-heading"><h3>${icon('note', ICON.inline)} ${esc(t('service.logTitle'))}</h3>${refresh}</div>
    ${notice}
    <div class="service-log-body">${body}</div>
    <p class="log-meta">${esc(logs?.value?.status ?? t('service.notRetrieved'))} · ${t('service.collected', { time: esc(logs?.value?.collectedAt ?? t('text.notProvided')) })} · ${logs?.value?.truncated ? t('service.truncated') : t('service.bounded')}. ${t('service.notLive')}</p>
  </section>`;
}
function serviceDetails(s, w) {
    const control = serviceControl(w, s.id);
    const blocked = serviceControlBlocked(w, s.id), blockReason = blocked ? `data-ui-tip="${esc(t('action.checkServiceControl'))}"` : '';
    const op = control?.operationId ? adapter.getOperation(control.operationId) : undefined, port = s.ports.includes(view.port) ? view.port : s.ports[0];
    const open = serviceCompletionReady(op, w.id, adapter.project(w).usable, s, port) ? btn(t('service.open'), 'open-controlled-service', 'primary', `data-service-id="${esc(s.id)}" data-port="${port}"`) : '';
    const currentService = route()[0] === 'app' ? w.services.find(item => item.id === route()[2]) : activeService(w);
    const entryChoice = s.ports.length > 1 && currentService?.id === s.id
        ? `<label class="field service-entry-choice">${t('service.webEntry')}<select id="port-select" data-service-id="${esc(s.id)}" ${!adapter.project(w).usable || !s.enabled || s.observed !== 'Ready' ? 'disabled' : ''}>${s.ports.map(item => `<option value="${item}" ${item === port ? 'selected' : ''}>${t('service.port', { port: item })}</option>`).join('')}</select></label>` : '';
    const ordinaryControls = s.temporary ? '' : `${btn(t('service.start'), "service-action", "small", `data-control="start" data-id="${esc(s.id)}" ${!adapter.project(w).usable || s.observed === "Ready" || blocked ? "disabled" : ""} ${blockReason}`)}${btn(t('service.stop'), "service-action", "small", `data-control="stop" data-id="${esc(s.id)}" ${!adapter.project(w).usable || !s.enabled || blocked ? "disabled" : ""} ${blockReason}`)}${btn(t('service.restart'), "service-action", "small", `data-control="restart" data-id="${esc(s.id)}" ${!adapter.project(w).usable || !s.enabled || s.observed !== "Ready" || blocked ? "disabled" : ""} ${blockReason}`)}${btn(t('service.retryAction'), "service-action", "small", `data-control="retry" data-id="${esc(s.id)}" ${!adapter.project(w).usable || !s.enabled || s.observed !== "Failed" || blocked ? "disabled" : ""} ${blockReason}`)}`;
    const temporaryFacts = s.temporary ? `<dt>${icon('clock', ICON.inline)}<span>${t('merge.lifetime')}</span></dt><dd>${t('merge.runTemporary')} · ${esc(s.temporary.mode)}</dd>${s.temporary.exitCode !== undefined ? `<dt>${icon('terminal', ICON.inline)}<span>${t('diag.exitCode')}</span></dt><dd>${s.temporary.exitCode}</dd>` : ''}` : '';
    return `<div class="service-inspection-detail" data-service-id="${esc(s.id)}">${controlMarkup(control)}${serviceTaskList(w, s.id)}<div class="service-detail-lead">${open}${entryChoice}</div>${serviceExplanation(s)}<dl class="property-list service-facts"><dt>${icon('globe', ICON.inline)}<span>${t('service.domain')}</span></dt><dd class="property-value-action"><code>${esc(s.domain)}</code>${btn(icon("copy", ICON.control), "copy", "icon-button quiet", `data-copy="${esc(s.domain)}" aria-label="${esc(t('service.copyDomain'))}" data-ui-tip="${esc(t('service.copyDomain'))}"`)}</dd><dt>${icon('server', ICON.inline)}<span>${t('service.declaredPortsTitle')}</span></dt><dd>${s.ports.length ? s.ports.join(", ") : t('service.noPorts')}</dd><dt>${icon('check', ICON.inline)}<span>${t('service.enabled')}</span></dt><dd>${s.enabled ? t('service.enabledPersists') : t('service.disabledPersists')}</dd><dt>${icon('info', ICON.inline)}<span>${t('service.observed')}</span></dt><dd>${badge(s.observed)}</dd>${temporaryFacts}</dl>${serviceDiagnostics(s)}${s.temporary ? temporaryCleanupMarkup(w.id, 'service', s.id) : ''}<div class="service-controls">${ordinaryControls}${btn(t('service.remove'), "service-action", "small danger", `data-control="remove" data-id="${esc(s.id)}" ${!adapter.project(w).usable || blocked ? "disabled" : ""} ${blockReason}`)}</div>${serviceLogMarkup(s, w)}</div>`;
}
let focusReturn = "";
function focusKey(el) {
    if (!el)
        return "";
    if (el.id)
        return "#" + CSS.escape(el.id);
    const action = el.dataset.action;
    if (action)
        return `[data-action="${CSS.escape(action)}"]${el.dataset.id ? `[data-id="${CSS.escape(el.dataset.id)}"]` : ""}${el.dataset.skill ? `[data-skill="${CSS.escape(el.dataset.skill)}"]` : ""}${el.dataset.path ? `[data-path="${CSS.escape(el.dataset.path)}"]` : ""}${el.dataset.runId ? `[data-run-id="${CSS.escape(el.dataset.runId)}"]` : ""}${el.dataset.session ? `[data-session="${CSS.escape(el.dataset.session)}"]` : ""}${el.dataset.submissionKey ? `[data-submission-key="${CSS.escape(el.dataset.submissionKey)}"]` : ""}${el.dataset.control ? `[data-control="${CSS.escape(el.dataset.control)}"]` : ""}${el.dataset.optionValue !== undefined ? `[data-option-value="${CSS.escape(el.dataset.optionValue)}"]` : ''}`;
    return "";
}
async function guard(next) {
    if (dirty()) {
        pendingNav = next;
        openModal("dirty-file");
    }
    else if (settingsNeedGuard()) {
        pendingNav = next;
        openModal("dirty-settings");
    }
    else
        await next();
}
function runAndShow(op) {
    openModal("operation", { id: op.id });
}
function reviewOperation(op, check) {
    if (!check || !actions.current(check) || !op.checkedWorkId || op.state === 'unknown')
        return;
    for (const original of actions.records.values()) {
        if (original.blocked && original.work === op.checkedWorkId && original.businessId === op.id)
            actions.review(original);
    }
}
function targetWork(el) {
    if (el.dataset.workId)
        return adapter.getWork(el.dataset.workId);
    const task = el.closest('#task-inspector') ? activeTaskInspection() : undefined;
    if (task)
        return adapter.getWork(task.data.workId || (task.name === 'operation' ? adapter.getOperation(task.data.id)?.workId : '') || '');
    return (adapter.getWork(el.dataset.id || (view.modal ? view.data.workId || view.data.id : '') || route()[1]) || current());
}
function assertFileAdmission(workId, targets) {
    const work = adapter.getWork(workId);
    if (!work || !adapter.project(work).usable)
        throw new Error(t('fileResults.notReady'));
    const conflict = unknownFiles.conflict(workId, targets);
    if (conflict)
        throw new Error(t('fileResults.earlierUnknown', { paths: conflict.paths.join(t('fileResults.pathJoin')) }));
}
function retainFileResults(workId, targets, rows, record) {
    const normalized = new FileMutationResults(targets);
    normalized.record(targets, rows);
    const results = [...normalized.results];
    if (results.some(result => result.status === 'unknown')) {
        for (const target of targets) {
            const belongs = (path) => [target.source, target.destination].some(root => root && (path === root || path.startsWith(root + '/')));
            if (results.some(result => result.status === 'unknown' && belongs(result.path)))
                unknownFiles.add(workId, target, record);
        }
        if (record && actions.current(record))
            record.blocked = true;
    }
    const directory = record?.origin || view.path;
    if (!['save-file', 'dirty-save'].includes(record?.action || ''))
        rememberFileResults(workId, directory, results);
    adapter.state.transfers = results;
    adapter.transfersByWork.set(workId, results);
    return results;
}
function rememberFileResults(workId, directory, results) {
    const key = filesFeedbackKey(workId, directory);
    const paths = new Set(results.map(result => result.path));
    const previous = (fileResultEvidence.get(key) || []).filter(result => !paths.has(result.path));
    const evidence = results.some(result => result.status !== 'succeeded') ? previous.concat(results) : previous.filter(result => result.status !== 'succeeded');
    if (evidence.length)
        fileResultEvidence.set(key, evidence);
    else
        fileResultEvidence.delete(key);
}
function confirmFileAttempt(record, results) {
    if (!record || !actions.current(record))
        return;
    // Only retainFileResults binds a lock to an actually submitted unknown path.
    // A cumulative summary must not copy an earlier unknown into a later retry.
    record.resultTone = results.some(result => result.status === 'unknown') ? 'unknown'
        : results.length && results.every(result => result.status === 'succeeded') ? 'success' : 'error';
    actions.confirm(record, new LocalizedMessage('fileResults.summary', { confirmed: results.filter(result => result.status === 'succeeded').length, review: results.filter(result => result.status !== 'succeeded').length }));
}
async function performFileAttempt(attempt, targets, record) {
    const epoch = adapter.identityEpoch, origin = viewKey();
    if (record) {
        const original = [...attempt.feedbackRecords].find(candidate => actions.current(candidate) && candidate.notificationProjection !== 'ledger-secondary');
        if (original && original !== record)
            record.notificationProjection = 'ledger-secondary';
        attempt.feedbackRecords.add(record);
    }
    const confirmTransfer = (results) => { for (const original of attempt.feedbackRecords)
        confirmFileAttempt(original, results); };
    for (const target of targets) {
        if (epoch !== adapter.identityEpoch || origin !== viewKey())
            throw new ViewChanged();
        assertFileAdmission(attempt.workId, [target]);
        const rows = await adapter.transfer(attempt.workId, attempt.operation, [target.source], target.destination, attempt.overwrite);
        if (epoch !== adapter.identityEpoch)
            throw new ViewChanged();
        const retained = retainFileResults(attempt.workId, [target], rows, record);
        attempt.ledger.record([target], retained);
        attempt.selected.delete(target.source);
        const combined = [...attempt.ledger.results];
        rememberFileResults(attempt.workId, record?.origin || view.path, combined);
        adapter.state.transfers = combined;
        adapter.transfersByWork.set(attempt.workId, combined);
        if (fileAttempt === attempt)
            modalTransfers = combined;
        if (origin !== viewKey()) {
            confirmTransfer(combined);
            throw new ViewChanged();
        }
        render();
    }
    const results = [...attempt.ledger.results];
    confirmTransfer(results);
    const feedbackOwner = [...attempt.feedbackRecords].find(candidate => actions.current(candidate) && candidate.notificationProjection !== 'ledger-secondary');
    if (feedbackOwner)
        void actions.refresh(feedbackOwner, () => adapter.loadDirectory(attempt.workId, view.path));
    if (results.length && results.every(result => result.status === 'succeeded')) {
        view.selected = [];
        closeModal();
    }
    else {
        view.modalError = t('fileResults.review');
        render();
    }
}
function fileModalResults() {
    let rows = fileAttempt ? fileAttempt.ledger.results : modalTransfers;
    if (!rows.length && current()) {
        // A modal can close without resolving its original mutation. Bring the
        // original path evidence and read-only recovery back into the new panel.
        const sources = ['file-transfer', 'file-delete'].includes(view.modal) ? decodePaths(view.data.paths) : [];
        const name = view.formName.trim(), validRename = !!name && !['.', '..'].includes(name) && !/[\\/\x00-\x1f\x7f]/.test(name);
        const targets = sources.map(source => ({ source, ...(view.modal === 'file-transfer' ? {
                destination: view.data.transfer === 'rename'
                    ? (validRename ? joinPath(source.slice(0, source.lastIndexOf('/')) || '/', name) : source)
                    : joinPath(view.formDestination, source.split('/').pop()),
            } : {}) }));
        const locks = [...new Set(targets.map(target => unknownFiles.conflict(current().id, [target])).filter(lock => !!lock))];
        rows = locks.flatMap(lock => lock.paths.map(path => ({ path, status: 'unknown', message: t('fileResults.unknownMessage') })));
    }
    if (!rows.length)
        return '';
    const eligible = fileAttempt?.ledger.retryTargets(fileAttempt.ledger.targets.map(target => target.source)) || [];
    return `<section class="transfer-results"><h3>${t('fileResults.title')}</h3>${rows.map(row => `<div class="transfer-row"><code>${esc(row.path)}</code><span>${esc(stateText(row.status))} · ${transferResultMessage(row)}</span></div>`).join('')}${eligible.map(target => `<label class="check-row"><input type="checkbox" data-retry-source="${esc(target.source)}" ${fileAttempt?.selected.has(target.source) ? 'checked' : ''}> ${t('fileResults.retry', { path: esc(target.source) })}</label>`).join('')}${eligible.length ? btn(t('fileResults.retrySelected'), 'retry-selected-files', 'small', fileAttempt?.selected.size ? '' : 'disabled') : ''}${rows.some(row => row.status === 'unknown') ? feedback(t('fileResults.unknown'), 'warning', btn(t('fileResults.refresh'), 'refresh-files', 'small')) : ''}</section>`;
}
async function saveFile(record) {
    const w = current();
    if (!w)
        return false;
    if (view.fileWriteUncertain)
        throw new Error(t('save.reread'));
    assertFileAdmission(w.id, [{ source: view.file }]);
    const content = view.fileDraft;
    const path = view.file, key = location.hash, epoch = adapter.identityEpoch;
    const result = await adapter.saveFile(w.id, path, content, view.fileBaseline, view.fileUnprotected, confirmed => {
        if (epoch !== adapter.identityEpoch)
            return;
        if (record && actions.current(record)) {
            if (!confirmed.modified)
                record.refresh = 'refreshing';
            actions.confirm(record, new LocalizedMessage('save.savedShort'));
        }
        if (key === location.hash && view.file === path) {
            view.fileOriginal = content;
            view.fileBaseline = confirmed.modified || '';
        }
    });
    if (epoch !== adapter.identityEpoch)
        throw new ViewChanged();
    retainFileResults(w.id, [{ source: path }], [result], record);
    if (result.status !== 'succeeded')
        confirmFileAttempt(record, [result]);
    if (record) {
        record.refresh = result.versionReadback === 'unconfirmed' ? 'failed' : '';
        record.refreshError = result.versionReadback === 'unconfirmed' ? result.message : undefined;
        record.refreshFailedAt = result.versionReadback === 'unconfirmed' ? Date.now() : undefined;
    }
    if (key !== location.hash || path !== view.file)
        throw new ViewChanged();
    if (result.status === "succeeded") {
        view.fileOriginal = content;
        view.fileBaseline = result.modified ?? "";
        view.fileUnprotected = false;
        view.fileReread = null;
        return true;
    }
    view.fileWriteUncertain = result.status === "unknown" || result.httpStatus === 412;
    view.modalError = result.message;
    return false;
}
function settingsApplyRecovered(work, originalFailed, unknown, originalStarted) {
    return settingsApplyFailureResolved({ originalFailed, unknown, originalStarted,
        pendingApply: work.config.pendingApply, configurationError: !!work.resourceErrors?.configuration || !!work.statusError,
        workFailed: work.status === 'Failed', runtimeReady: work.config.runtime?.state === 'ready',
        checkedAt: work.resourceChecked?.configuration });
}
function settingsFacts(config) {
    return { skills: config.skills, packages: config.packages.map(({ name, enabled }) => ({ name, enabled })), agentsMd: config.agents };
}
function settingsConfiguration(config) {
    return { ...structuredClone(config), fieldBaseline: structuredClone(settingsFacts(config)) };
}
function settingsDraft(config) {
    return { fieldBaseline: config.fieldBaseline, skills: config.skills, packages: config.packages, agents: config.agents, files: config.files, baselines: config.baselines, fileInfo: config.fileInfo };
}
function applySettingsDraft(config, draft) {
    config.fieldBaseline = draft.fieldBaseline;
    config.skills = draft.skills;
    config.packages = draft.packages.map((item) => ({ name: item.name, enabled: item.enabled, source: item.source ?? 'Saved Work copy' })); // i18n-exempt: Pi Package source 协议值
    config.agents = draft.agents;
    config.files = draft.files;
    config.baselines = draft.baselines;
    config.fileInfo = draft.fileInfo;
}
function rebaseSettingsConfiguration(work) {
    if (!view.config || view.configWorkId !== work.id)
        return;
    const draft = rebaseSettingsDraft(settingsDraft(view.config), settingsFacts(work.config));
    applySettingsDraft(view.config, draft);
    view.configDirty = settingsDraftDirty(draft, settingsFacts(work.config));
}
const settingsSkillReads = new WeakMap();
async function loadSettingsSkill(w, skillName, requestedPath) {
    const draft = view.config;
    if (!draft || view.configWorkId !== w.id || current()?.id !== w.id)
        return;
    const read = { skill: skillName, path: requestedPath };
    settingsSkillReads.set(draft, read);
    try {
        await readSettingsSkill(w, skillName, requestedPath);
    }
    catch (error) {
        if (error instanceof ViewChanged)
            throw error;
        read.error = describeError(error);
        throw error;
    }
    finally {
        if (settingsSkillReads.get(draft) === read && !read.error)
            settingsSkillReads.delete(draft);
        if (view.config === draft && route()[2] === 'settings')
            render();
    }
}
/** Read only the selected text, retaining every loaded file draft. */
async function readSettingsSkill(w, skillName, requestedPath) {
    const epoch = adapter.identityEpoch;
    let observedFiles = false;
    const ownsDraft = () => epoch === adapter.identityEpoch && current()?.id === w.id && view.configWorkId === w.id && !!view.config;
    if (!ownsDraft())
        return;
    if (view.settingsSkill !== skillName)
        view.settingsFile = '';
    view.settingsSkill = skillName;
    if (requestedPath !== undefined)
        view.settingsFile = requestedPath;
    // Retire the previous editable DOM before a pending read can yield input.
    render();
    if (!settingsListedFiles(view.config, skillName)) {
        const listing = await adapter.readWorkSkill(w.id, skillName);
        observedFiles = true;
        if (!ownsDraft())
            return;
        view.config.fileInfo[skillName] = Array.isArray(listing.skillFiles) ? listing.skillFiles : [];
    }
    const config = view.config;
    if (view.settingsSkill !== skillName || !config.skills.includes(skillName))
        return;
    const path = requestedPath ?? settingsFilePath(config, skillName);
    const directory = skillDirectory(config);
    directory.collapsed = false;
    revealSkillPath(directory.folders, path);
    if (view.settingsSkill === skillName)
        view.settingsFile = path;
    const file = settingsListedFiles(config, skillName)?.find(item => item.path === path);
    render();
    if (file?.editable && settingsLoadedText(config, skillName, path) === undefined) {
        const texts = await adapter.readWorkSkillTexts(w.id, [{ skillName, path }]);
        observedFiles = true;
        if (!ownsDraft())
            return;
        const text = texts.find((item) => item.skillName === skillName && item.path === path)?.text;
        if (typeof text !== 'string')
            throw new Error(t('settings.fileReadIncomplete'));
        // A second selection or a late read may not replace an existing draft.
        if (settingsLoadedText(view.config, skillName, path) === undefined) {
            view.config.files[skillName] = { ...view.config.files[skillName], [path]: text };
            view.config.baselines[skillName] = { ...view.config.baselines[skillName], [path]: text };
        }
    }
    if (ownsDraft()) {
        if (observedFiles)
            retireAddedSkillReadback(w.id, skillName, epoch);
        view.configDirty = settingsDraftDirty(settingsDraft(view.config), settingsFacts(w.config));
        render();
    }
}
function retireAddedSkillReadback(workId, skillName, epoch) {
    for (const original of settingsWriteRecords(workId)) {
        const evidence = settingsSaveEvidence.get(original);
        if (original.action !== 'confirm-add-skill' || !actions.current(original) || !original.result || original.pending || original.blocked || original.error || original.refresh !== 'failed' || evidence?.epoch !== epoch || !evidence.patch.addSkills?.includes(skillName))
            continue;
        // Fresh reading of the confirmed Work copy retires only its read failure.
        actions.retireConfirmedRefresh(original);
    }
}
const settingsSaveEvidence = new WeakMap();
const withdrawnSettingsFailures = new WeakSet();
function settingsFailureWithdrawn(record) {
    if (withdrawnSettingsFailures.has(record))
        return true;
    const evidence = settingsSaveEvidence.get(record), w = current();
    if (record.action === 'apply-config' && w && w.id === record.work && settingsApplyRecovered(w, !!record.error || adapter.getOperation(record.businessId ?? '')?.state === 'failed', !!record.blocked, record.started)) {
        withdrawnSettingsFailures.add(record);
        return true;
    }
    if (!evidence || evidence.epoch !== adapter.identityEpoch || !['save-config', 'dirty-config-save'].includes(record.action ?? '') || !record.error || record.pending || record.blocked || record.refresh === 'failed' || !w || w.id !== evidence.workId || view.configWorkId !== w.id || !view.config || w.resourceErrors?.configuration)
        return false;
    const patch = buildSettingsPatch(settingsDraft(view.config), settingsFacts(w.config));
    if (!settingsPatchTargetsWithdrawn(evidence.patch, patch))
        return false;
    withdrawnSettingsFailures.add(record);
    return true;
}
function settingsWriteRecords(workId) {
    return [...actions.records.values()].filter(item => item.work === workId && ['save-config', 'dirty-config-save', 'confirm-add-skill'].includes(item.action ?? ''));
}
// Undo can match the old baseline while a different value is still being
// written. Keep the owning draft until the write settles and it is rebased.
function settingsNeedGuard() {
    return view.configDirty || !!view.config && settingsWriteRecords(view.configWorkId).some(record => record.pending && record.action !== 'confirm-add-skill' && settingsSaveEvidence.get(record)?.epoch === adapter.identityEpoch);
}
function settingsRemovalSaving(workId, name) {
    return settingsWriteRecords(workId).some(record => (record.pending || record.blocked) && settingsSaveEvidence.get(record)?.patch.removeSkills?.includes(name));
}
async function checkUnknownSettings(w) {
    const unknown = settingsWriteRecords(w.id).filter(item => item.blocked);
    if (!unknown.length)
        return false;
    for (const original of unknown) {
        const evidence = settingsSaveEvidence.get(original);
        if (!evidence || evidence.epoch !== adapter.identityEpoch)
            throw new Error(t('settings.checkOriginalSave'));
        const files = (evidence.patch.skillFiles ?? []).map(({ skillName, path }) => ({ skillName, path }));
        const read = await adapter.readWorkSettings(evidence.workId, files);
        if (evidence.epoch !== adapter.identityEpoch || current()?.id !== w.id || !actions.current(original))
            throw new ViewChanged();
        if (evidence.importedDirectory) {
            const name = evidence.importedDirectory;
            const exists = read.desired.skills.includes(name);
            rebaseSettingsConfiguration(w);
            original.phase = new LocalizedMessage(exists ? 'settings.importCheckFound' : 'settings.importCheckNotFound', { name });
            continue;
        }
        if (!settingsPatchMatchesRead(evidence.patch, read))
            throw new Error(t('settings.savedStateDifferent'));
        if (view.config && view.configWorkId === w.id) {
            if (original.action === 'confirm-add-skill')
                for (const name of evidence.patch.addSkills ?? []) {
                    if (!view.config.skills.includes(name))
                        view.config.skills.push(name);
                }
            applySettingsDraft(view.config, confirmSettingsPatch(settingsDraft(view.config), evidence.patch));
            if (evidence.patch.agentsMd === view.config.agents)
                importedAgentsDrafts.delete(view.config);
            rebaseSettingsConfiguration(w);
        }
        original.successFeedback = 'owner';
        actions.review(original, new LocalizedMessage('settings.savedStateConfirmed'));
    }
    render();
    return true;
}
const importedAgentsDrafts = new WeakSet();
async function saveConfig(record, target) {
    const w = current();
    if (!w || !view.config)
        return false;
    if (settingsWriteRecords(w.id).some(item => item.blocked)) {
        throw new Error(t('settings.checkOriginalSave'));
    }
    rebaseSettingsConfiguration(w);
    const patch = target ? buildSettingsAutoSavePatch(settingsDraft(view.config), settingsFacts(w.config), target) : buildSettingsPatch(settingsDraft(view.config), settingsFacts(w.config));
    if (settingsPatchEmpty(patch)) {
        view.configDirty = settingsDraftDirty(settingsDraft(view.config), settingsFacts(w.config));
        render();
        return true;
    }
    const key = location.hash, epoch = adapter.identityEpoch;
    if (record)
        settingsSaveEvidence.set(record, { workId: w.id, epoch, patch: structuredClone(patch) });
    const owner = view.config;
    // Explicit Save includes the queued edits. On failure, later edits to the
    // same fields also remain local until the user chooses to retry.
    if (!target)
        cancelSubmittedAutoSaves(owner, patch);
    try {
        await adapter.saveWorkSettings(w.id, patch);
    }
    catch (error) {
        cancelSubmittedAutoSaves(owner, patch);
        throw error;
    }
    if (epoch !== adapter.identityEpoch || current()?.id !== w.id || view.configWorkId !== w.id || view.config !== owner)
        throw new ViewChanged();
    const draft = confirmSettingsPatch(settingsDraft(view.config), patch);
    applySettingsDraft(view.config, draft);
    if (!target && patch.agentsMd !== undefined && view.config.agents === patch.agentsMd)
        importedAgentsDrafts.delete(view.config);
    rebaseSettingsConfiguration(w);
    if (record) {
        record.successFeedback = 'owner';
        actions.confirm(record, new LocalizedMessage('save.settingsSaved'));
        settingsSaveReadback.bind(record, { identity: feedbackIdentity(), workId: w.id, readRevision: w.configurationReadRevision });
        void actions.refresh(record, () => adapter.loadConfiguration(w.id));
    }
    if (key !== location.hash)
        throw new ViewChanged();
    return true;
}
// Queue individual direct-edit sources, serializing through the existing action lock.
// Never retry a rejected or uncertain write without an explicit user action.
const autoSettingsQueue = new Map();
let autoSettingsTimer;
let autoSettingsRunning = false;
function cancelSubmittedAutoSaves(draft, patch) {
    for (const [key, item] of autoSettingsQueue) {
        if (item.draft !== draft)
            continue;
        const target = item.target;
        if (target.kind === 'agents' && patch.agentsMd !== undefined ||
            target.kind === 'package' && patch.packageFlags?.some(flag => flag.name === target.name) ||
            target.kind === 'skill-file' && patch.skillFiles?.some(file => file.skillName === target.skillName && file.path === target.path)) {
            autoSettingsQueue.delete(key);
        }
    }
}
function scheduleSettingsAutoSave(target) {
    const w = current(), draft = view.config;
    if (!w || !draft || target.kind === 'agents' && importedAgentsDrafts.has(draft))
        return;
    if (settingsWriteRecords(w.id).some(record => record.blocked))
        return;
    autoSettingsQueue.set(JSON.stringify([w.id, target]), { target, work: w.id, epoch: adapter.identityEpoch, draft });
    clearTimeout(autoSettingsTimer);
    autoSettingsTimer = setTimeout(() => void drainSettingsAutoSave(), 600);
}
async function drainSettingsAutoSave() {
    if (autoSettingsRunning || composition)
        return;
    const entry = autoSettingsQueue.entries().next().value;
    if (!entry)
        return;
    const [key, item] = entry;
    if (item.epoch !== adapter.identityEpoch || current()?.id !== item.work || view.config !== item.draft) {
        autoSettingsQueue.delete(key);
        void drainSettingsAutoSave();
        return;
    }
    if (settingsWriteRecords(item.work).some(record => record.blocked)) {
        autoSettingsQueue.clear();
        return;
    }
    const status = root.querySelector('#settings-status');
    if (!status) {
        autoSettingsQueue.clear();
        return;
    }
    const intent = actionIntent(status, 'save-config');
    if (!intent)
        return;
    if (actions.conflict(intent)) {
        autoSettingsTimer = setTimeout(() => void drainSettingsAutoSave(), 600);
        return;
    }
    autoSettingsQueue.delete(key);
    autoSettingsRunning = true;
    try {
        await dispatchAction(status, async (record) => { await saveConfig(record, item.target); }, intent);
    }
    catch {
        // The action owns the failure and saveConfig already retired this target.
    }
    finally {
        autoSettingsRunning = false;
        render();
        if (autoSettingsQueue.size)
            autoSettingsTimer = setTimeout(() => void drainSettingsAutoSave(), 600);
    }
}
function validateConfigDraft() {
    return !!view.config;
}
async function handleAction(action, el, record, requestEntry, owner = el) {
    if (el.dataset.taskChoice && (!activeTaskInspection() || Number(el.dataset.taskChoice) !== taskChoice))
        throw new ViewChanged();
    if (adapter.coreGate.blocked && !coreSafeAction(action))
        throw new Error(t('coreGate.actionBlocked'));
    const ownedView = () => record?.kind === 'identity' ? location.hash : record && ['lifecycle', 'transfer'].includes(record.kind) ? `${location.hash}:${modalChoice}` : viewKey();
    const stay = async (pending) => { const key = ownedView(), modal = view.modal; const value = await pending; if (key !== ownedView() || record?.kind === 'identity' && !!view.modal && view.modal !== modal)
        throw new ViewChanged(); return value; };
    // Every Service log entry point reads the snapshot the bounded log area owns;
    // the adapter publishes failures there and keeps the previous snapshot. Only a
    // view change still aborts the entry action.
    const readServiceLogs = async (workId, serviceId) => {
        try {
            await stay(adapter.readLogs(workId, serviceId));
        }
        catch (error) {
            if (error instanceof ViewChanged)
                throw error;
        }
    };
    const accept = (op) => {
        if (record) {
            record.businessId = op.id;
            record.successFeedback = 'owner';
            retainOperationFeedback(record, op);
            actions.confirm(record, new LocalizedMessage('action.accepted', { id: op.id }));
            if (op.workId && !(operationKind(op.kind) === 'transfer:import' && !['succeeded', 'failed', 'superseded'].includes(op.state)))
                void actions.refresh(record, () => op.kind === 'Delete Work' ? adapter.listWorks() : adapter.loadWork(op.workId)); // i18n-exempt: server operation kind
        }
    };
    const show = (op) => { accept(op); runAndShow(op); };
    const filesConfirmed = (results) => {
        if (record) {
            confirmFileAttempt(record, results);
            record.blocked = results.some(result => result.status === 'unknown');
            if (currentWork)
                void actions.refresh(record, () => adapter.loadDirectory(currentWork.id, view.path));
        }
        if (results.some(result => result.status !== 'succeeded')) {
            view.modalError = t('fileResults.someNotConfirmed');
            render();
            return false;
        }
        return true;
    };
    const retireSessionDelete = (work, sessionId, operation) => {
        const snapshot = operation ? sessionDeletionDrafts.get(operation) : undefined;
        if (snapshot) {
            if ((textDraftRevisions.get(snapshot.key) || 0) === snapshot.revision && (view.drafts[snapshot.key] || '') === snapshot.text) {
                delete view.drafts[snapshot.key];
                textDraftRevisions.delete(snapshot.key);
            }
            imageDrafts.consume(snapshot.key, snapshot.images);
            sessionDeletionDrafts.delete(operation);
        }
        const replacement = sessionReplacement;
        if (!replacement || replacement.workId !== work.id || replacement.sessionId !== sessionId)
            return;
        if (replacement.epoch !== adapter.identityEpoch || replacement.route !== location.hash
            || replacement.choice !== sessionChoice || current()?.id !== work.id || view.session !== sessionId) {
            if (sessionReplacement === replacement)
                sessionReplacement = undefined;
            return;
        }
        view.session = '';
        replacement.choice = ++sessionChoice;
        replacement.phase = 'creating';
        const sameSelection = () => sessionReplacement === replacement && replacement.epoch === adapter.identityEpoch
            && replacement.route === location.hash && replacement.choice === sessionChoice
            && current()?.id === work.id && !view.session;
        void adapter.newSession(work.id).then(created => {
            if (!sameSelection())
                return;
            view.session = created;
            sessionReplacement = undefined;
            render();
            void adapter.loadSession(work.id, created).catch(() => undefined);
        }).catch(() => {
            if (!sameSelection())
                return;
            replacement.phase = adapter.sessionCreations.has(work.id) ? 'unknown' : 'failed';
            render();
        });
    };
    const w = targetWork(el);
    const currentWork = current();
    const createOriginalSession = () => {
        const pending = adapter.newSession(currentWork.id);
        const intent = adapter.sessionCreations.get(currentWork.id);
        if (record && intent?.kind === 'session')
            record.businessId = `submission:${intent.key}`;
        return pending;
    };
    const readCreatedSession = (sessionId) => {
        if (!currentWork)
            return;
        // Activate the selection before starting a paged read: render's activation
        // retires reads from the previously selected Session.
        render();
        void adapter.loadSession(currentWork.id, sessionId).catch(() => undefined);
    };
    const createAndSelectSession = async () => {
        const sessionId = await stay(createOriginalSession());
        view.session = sessionId;
        if (sessionReplacement?.workId === currentWork?.id)
            sessionReplacement = undefined;
        readCreatedSession(sessionId);
        return sessionId;
    };
    const s = currentWork ? activeService(currentWork) : undefined;
    if (currentWork && !adapter.project(currentWork).usable && ['new-session', 'retry-chat-submission', 'send-message', 'apply-config', 'service-action', 'confirm-service-control', 'save-file', 'dirty-save', 'confirm-upload-overwrite', 'confirm-folder', 'confirm-transfer', 'confirm-file-delete', 'retry-selected-files', 'cancel-pi-request', 'retry-pi-request'].includes(action))
        throw new Error(t('fileResults.notReadyRuntime'));
    switch (action) {
        case 'filter-works': {
            const key = el.dataset.filter;
            if (route()[0] === 'works' && (key === 'all' || Object.hasOwn(projectWorks(adapter.state.works).counts, key))) {
                view.worksFilter = key;
                render();
            }
            break;
        }
        case 'reset-work-filters':
            view.worksFilter = 'all';
            view.search = '';
            render();
            root.querySelector('#search')?.focus({ preventScroll: true });
            break;
        case 'language': {
            const key = el.dataset.languageTrigger || 'topbar';
            const trigger = root.querySelector(`[data-language-trigger="${key}"]`) || el;
            languagePicker.open(trigger, {
                restoreFocus: () => root.querySelector(`[data-language-trigger="${key}"]`) || root.querySelector('[data-action="account"]'),
            });
            break;
        }
        case 'save-default-core':
            await adapter.savePreferences(view.coreAddress || adapter.state.core.address);
            break;
        case 'clear-default-core':
            await adapter.savePreferences(null);
            break;
        case 'read-default-core':
            await adapter.loadPreferences();
            break;
        case 'open-chat-settings':
            openChatPicker('model', '#response-settings-trigger');
            break;
        case 'open-thinking-settings':
            openChatPicker('thinking', '#thinking-settings-trigger');
            break;
        case 'chat-input-options':
            openModal('chat-input-options');
            break;
        case 'chat-submission':
            if (currentWork)
                openModal('chat-submission', { workId: currentWork.id, sessionId: el.dataset.session || '', submissionKey: el.dataset.submissionKey || '' });
            break;
        case 'chat-history-status':
            if (currentWork)
                openModal('chat-history-status', { workId: currentWork.id, sessionId: el.dataset.session || '', messageId: el.dataset.id || '', runId: el.dataset.runId || '' });
            break;
        case 'retry-chat-submission': {
            if (!currentWork)
                break;
            const key = el.dataset.submissionKey, sessionId = el.dataset.session, snapshot = chatDraftSnapshots.get(key);
            const epoch = adapter.identityEpoch, origin = viewKey();
            if (record)
                record.businessId = `submission:${key}`;
            if (snapshot)
                pendingImageSubmissions.set(currentWork.id, snapshot);
            try {
                await stay(adapter.retryChatSubmission(currentWork.id, sessionId, key).then(result => {
                    retainAcceptedChatRun(currentWork.id, sessionId, result, epoch);
                    if (snapshot)
                        consumeImageSubmission(currentWork.id, snapshot);
                    return result;
                }));
                chatDraftSnapshots.delete(key);
                closeModal();
            }
            catch (error) {
                if (error instanceof ViewChanged || epoch !== adapter.identityEpoch)
                    throw new ViewChanged();
                const message = currentWork.sessions.find(s => s.id === sessionId)?.messages.find(m => m.submission?.previousKeys?.includes(key));
                const next = message?.submission?.key;
                if (next) {
                    if (record)
                        record.businessId = `submission:${next}`;
                    // Retain the original attempt's recovery data even after navigation.
                    if (snapshot) {
                        chatDraftSnapshots.delete(key);
                        chatDraftSnapshots.set(next, snapshot);
                        while (chatDraftSnapshots.size > 16)
                            chatDraftSnapshots.delete(chatDraftSnapshots.keys().next().value);
                    }
                    if (origin === viewKey() && view.modal === 'chat-submission' && view.data.workId === currentWork.id && view.data.sessionId === sessionId && view.data.submissionKey === key)
                        view.data.submissionKey = next;
                }
                if (!adapter.chatSubmissions.has(currentWork.id) && pendingImageSubmissions.get(currentWork.id) === snapshot)
                    pendingImageSubmissions.delete(currentWork.id);
                throw error;
            }
            if (record)
                record.successFeedback = 'owner';
            break;
        }
        case 'choose-chat-setting': {
            if (!currentWork || !chatSettingsContextCurrent())
                break;
            const kind = el.dataset.kind;
            const { state, catalog, editable, thinkingEditable } = chatSettings(currentWork, view.session);
            if (!editable || kind === 'thinking' && !thinkingEditable)
                break;
            if (kind === 'model') {
                const ref = el.dataset.optionValue || null, model = ref === null ? catalog?.defaultModel : catalog?.models.find(m => m.modelRef === ref);
                if (!model)
                    break;
                if (ref !== state.ref)
                    adapter.selectModel(currentWork.id, view.session, ref);
            }
            else {
                const selected = el.dataset.optionValue || 'normal';
                adapter.selectThinkingLevel(currentWork.id, view.session, selected === 'normal' ? null : selected);
            }
            if (pendingWebCommand && pendingWebCommand.kind === kind) {
                const state = adapter.modelSelection(currentWork.id, view.session);
                Object.assign(pendingWebCommand, { workId: currentWork.id, sessionId: view.session, pair: { ref: state.ref, thinking: state.thinking, profile: state.profile } });
            }
            confirmPendingChatCommand();
            closeModal();
            break;
        }
        case 'back-service-list': {
            const inspected = view.data.serviceId || '';
            const list = root.querySelector('#modal .service-picker-list');
            if (list?.getClientRects().length)
                serviceListScroll = list.scrollTop;
            modalChoice++;
            view.modal = 'service-picker';
            view.data = {};
            view.modalError = '';
            render();
            const next = root.querySelector('#modal .service-picker-list');
            if (next)
                next.scrollTop = serviceListScroll;
            root.querySelector(`#modal [data-action="service-details"][data-id="${CSS.escape(inspected)}"]`)?.focus({ preventScroll: true });
            break;
        }
        case 'manage-services':
        case 'service-picker':
            openModal('service-picker');
            root.querySelector('#modal [aria-selected=true]')?.focus();
            break;
        case 'select-service': {
            const service = currentWork?.services.find(item => item.id === el.dataset.id && item.ports.length && item.observed !== 'Removed');
            if (!currentWork || !service)
                break;
            await stay(selectServiceTarget(currentWork, service, service.ports[0]));
            break;
        }
        case 'toggle-workspace-chat': {
            if (activeRunInspection()) {
                closeRunInspector();
                break;
            }
            if (activeRequests()) {
                closeRequests();
                break;
            }
            if (!currentWork || !['Services', 'Files'].includes(view.tab) || view.layout !== 'workspace')
                break;
            const panels = workspacePanels.get(currentWork.id);
            if (workspaceIsNarrow())
                panels.narrowChat = !panels.narrowChat;
            else
                panels.collapsed = !panels.collapsed;
            render();
            [...root.querySelectorAll('[data-action="toggle-workspace-chat"]')].find(node => node.getClientRects().length)?.focus({ preventScroll: true });
            break;
        }
        case 'reset-workspace-split':
            if (currentWork && route()[0] === 'work' && route()[2] !== 'settings') {
                workspacePanels.get(currentWork.id).ratio = .7;
                closeModal();
                render();
                root.querySelector('#workspace-splitter')?.focus();
            }
            break;
        case 'back-pi-requests':
            backToRequests();
            break;
        case 'close-requests':
            closeRequests();
            break;
        case 'service-focus':
            enterWorkspaceFocus(route()[0] === 'app' ? 'service-only' : 'service-chat', el);
            break;
        case 'focus-toggle-chat':
            if (activeRunInspection()) {
                closeRunInspector();
                break;
            }
            if (activeRequests()) {
                closeRequests();
                break;
            }
            if (view.layout === 'service-chat' || view.layout === 'service-only') {
                view.layout = view.layout === 'service-chat' ? 'service-only' : 'service-chat';
                render();
                if (view.layout === 'service-chat')
                    focusVisible('#composer');
                else
                    restoreLayoutFocus();
            }
            break;
        case 'restore-layout':
            restoreChatLayout();
            break;
        case 'exit-service-focus':
            await exitWorkspaceFocus();
            break;
        case 'service-fullscreen':
            try {
                if (document.fullscreenElement === root)
                    await document.exitFullscreen();
                else if (root.requestFullscreen)
                    await root.requestFullscreen();
                else
                    throw new Error();
                view.fullscreenError = '';
            }
            catch {
                view.fullscreenError = document.fullscreenElement === root ? t('action.fullscreenClose') : t('action.fullscreenOpen');
            }
            render();
            break;
        case 'choose-command':
            fillCommand(el.dataset.command);
            break;
        case 'load-commands':
            if (currentWork)
                await adapter.loadCommands(currentWork.id);
            break;
        case 'toggle-slash-mode':
            view.literalSlash = !view.literalSlash;
            render();
            break;
        case 'check-session-creation':
        case 'check-chat-submission': {
            if (!currentWork)
                break;
            const epoch = adapter.identityEpoch;
            const originalChoice = sessionChoice, originalRoute = location.hash;
            const creating = action === 'check-session-creation';
            const intent = (creating ? adapter.sessionCreations : adapter.chatSubmissions).get(currentWork.id);
            const original = intent && { work: currentWork.id, key: intent.key, kind: intent.kind, sessionId: intent.sessionId };
            // Acceptance can remove the icon and its anchored popover before the read
            // resolves. Commit the original draft/lock readback before view guards.
            const recovery = creating ? adapter.recoverSessionCreation(currentWork.id) : adapter.recoverChatSubmission(currentWork.id);
            await stay(recovery.then(result => {
                if (!result || epoch !== adapter.identityEpoch)
                    return result;
                if (result.kind === 'run') {
                    retainAcceptedChatRun(currentWork.id, result.run.sessionId, result.run.runId, epoch);
                    const submitted = pendingImageSubmissions.get(currentWork.id);
                    if (submitted && submitted.epoch === epoch)
                        consumeImageSubmission(currentWork.id, submitted);
                }
                if (result.kind === 'session' && result.session.deletedAt) {
                    if (sessionReplacement?.workId === currentWork.id && originalChoice === sessionChoice && originalRoute === location.hash) {
                        sessionReplacement.phase = 'failed';
                    }
                    sessionRecoveryProblems.set(currentWork.id, new LocalizedMessage('sessions.deletedBeforeRecovery'));
                }
                else if (result.kind === 'session' && originalChoice === sessionChoice && originalRoute === location.hash && current()?.id === currentWork.id) {
                    view.session = result.session.sessionId;
                    sessionReplacement = undefined;
                    readCreatedSession(view.session);
                }
                for (const old of actions.records.values()) {
                    if (!original || !actions.current(old) || !acceptedChatSubmissionOwns(old, original, result))
                        continue;
                    old.notificationProjection = 'chat-submission-owner';
                    old.businessId = result.kind === 'run' ? result.run.runId : result.session.sessionId;
                    actions.review(old);
                }
                return result;
            }));
            if (view.modal === 'chat-submission' && !adapter.chatSubmissions.has(currentWork.id))
                closeModal();
            render();
            break;
        }
        case "close-modal":
            closeModal();
            break;
        case 'close-task-inspector':
            closeTaskInspector();
            break;
        case "back-works":
            await guard(() => {
                rememberWork();
                view.modal = "";
                view.file = "";
                view.config = null;
                location.hash = "/works";
            });
            break;
        case "back-work":
            await guard(() => {
                view.modal = "";
                view.configDirty = false;
                view.config = null;
                const workId = currentWork?.id || w?.id;
                if (workId)
                    navigateWorkRead(`/work/${encodeURIComponent(workId)}`, record?.owner);
                render();
            });
            break;
        case "open-work":
            if (w) {
                closeModal();
                await openWork(w, record);
            }
            break;
        case "clear-search":
            view.search = "";
            render();
            root.querySelector('#search')?.focus({ preventScroll: true });
            break;
        case 'check-task-operation': {
            const op = await stay(adapter.checkOperation(el.dataset.id));
            reviewOperation(op, record);
            const kind = operationKind(op.checkedKind || op.kind), target = op.workId ? adapter.getWork(op.workId) : undefined;
            await Promise.allSettled([adapter.listWorks(), ...(target ? [adapter.refreshWorkStatus(target.id)] : []), ...(target && kind === 'apply:configuration' ? [adapter.loadConfiguration(target.id)] : []), ...(target && kind.startsWith('package:') ? [adapter.loadPackages(target.id)] : [])]);
            render();
            break;
        }
        case 'dismiss-completed-operation':
            await adapter.dismissCompletedOperation(el.dataset.id);
            render();
            break;
        case "new-work":
            if (createDraft.open())
                resetCreateFields();
            openModal('new-work');
            break;
        case "connection":
            openModal(action, {}, el.id === 'works-core-trigger' ? root.querySelector('#works-core-trigger') ?? undefined : undefined);
            break;
        case "import":
        case "webdav":
            openModal(action);
            break;
        case "file-add": {
            if (fileActionsContext) {
                closeFileActions(true);
                break;
            }
            fileActionsContext = fileActionsKey();
            render();
            root.querySelector('#file-actions [role=menuitem]')?.focus();
            break;
        }
        case "works-tasks":
            openModal('works-tasks', { recordsRecovery: adapter.operationRecords.error ? 'true' : '' });
            break;
        case 'work-read-alert':
            if (!view.modal && w && currentWorkReadFailure(w))
                openModal(action, { workId: w.id }, workMenuLauncher(w.id));
            break;
        case "work-info": {
            if (!w)
                break;
            closeTaskInspector(false);
            rememberChatPosition();
            closeRequests(false);
            closeRunInspector(false);
            inspector = { id: w.id, route: location.hash, launcher: `[data-work-command="${el.dataset.menuScope === 'work-header' ? 'header' : 'row'}"][data-work-id="${CSS.escape(w.id)}"] button`, selection: route()[0] === 'work' && currentWork?.id === w.id ? composerSelection : undefined };
            render();
            root.querySelector('#work-inspector-title')?.focus({ preventScroll: true });
            break;
        }
        case 'close-work-inspector':
            closeWorkInspector();
            break;
        case "delete-work":
        case "stop-work":
            openModal(action, { id: w?.id || "" });
            break;
        case 'sessions':
            openModal('sessions', { id: w?.id || '' });
            if (currentWork) {
                void adapter.sessionManagement.loadCapabilities(currentWork.id);
                await stay(adapter.loadSessions(currentWork.id));
            }
            break;
        case 'check-session-capabilities':
            if (currentWork)
                await adapter.sessionManagement.loadCapabilities(currentWork.id);
            break;
        case 'toggle-session-menu': {
            if (!currentWork || view.modal !== 'sessions')
                break;
            const sessionId = el.dataset.session || '';
            if (!currentWork.sessions.some(s => s.id === sessionId))
                break;
            view.data.sessionMenu = view.data.sessionMenu === sessionId ? '' : sessionId;
            render();
            if (view.data.sessionMenu)
                root.querySelector('#modal .session-row-menu [role=menuitem]:not([disabled])')?.focus({ preventScroll: true });
            break;
        }
        case 'rename-session':
        case 'delete-session': {
            if (!currentWork)
                break;
            const sessionId = el.dataset.session || '', session = currentWork.sessions.find(s => s.id === sessionId);
            if (!session)
                break;
            openModal(action === 'rename-session' ? 'session-rename' : 'session-delete', { workId: currentWork.id, sessionId, epoch: String(adapter.identityEpoch), name: sessionDisplayName(currentWork, session) });
            break;
        }
        case 'save-session-name':
        case 'confirm-delete-session':
        case 'auto-name-session': {
            if (!currentWork)
                break;
            const work = currentWork, sessionId = el.dataset.session || view.data.sessionId || '', epoch = adapter.identityEpoch;
            if (!work.sessions.some(s => s.id === sessionId))
                break;
            const kind = action === 'save-session-name' ? 'rename' : action === 'confirm-delete-session' ? 'delete' : 'auto-name';
            const originalModal = view.modal;
            const replacement = kind === 'delete' && view.session === sessionId
                ? { workId: work.id, sessionId, epoch, route: location.hash, choice: sessionChoice, phase: 'deleting' }
                : undefined;
            if (replacement)
                sessionReplacement = replacement;
            const draftKeyForSession = draftKey(work, sessionId);
            const draft = { key: draftKeyForSession, text: view.drafts[draftKeyForSession] || '', revision: textDraftRevisions.get(draftKeyForSession) || 0, images: imageDrafts.capture(draftKeyForSession) };
            const pending = adapter.sessionManagement.start(work.id, sessionId, kind, kind === 'rename' ? view.formName : undefined);
            const operation = adapter.sessionManagement.operation(work.id, sessionId);
            if (operation && kind === 'delete')
                sessionDeletionDrafts.set(operation, draft);
            if (record && operation)
                record.businessId = `session-operation:${operation.key}`;
            let result;
            try {
                result = await pending;
            }
            catch (error) {
                if (replacement && sessionReplacement === replacement && (!operation || operation.phase === 'failed'))
                    sessionReplacement = undefined;
                throw error;
            }
            if (epoch !== adapter.identityEpoch)
                return;
            if (kind === 'delete' && result?.deletedAt)
                retireSessionDelete(work, sessionId, operation);
            if (record && kind === 'auto-name' && adapter.sessionManagement.operation(work.id, sessionId)?.phase === 'pending')
                actions.confirm(record, new LocalizedMessage('sessions.operationPending'));
            if (view.modal === originalModal && current()?.id === work.id && (view.data.sessionId === sessionId || view.data.sessionMenu === sessionId)) {
                if (originalModal === 'session-rename' || originalModal === 'session-delete')
                    closeModal();
                else
                    render();
            }
            break;
        }
        case 'check-session-operation': {
            if (!currentWork)
                break;
            const work = currentWork, sessionId = el.dataset.session || view.data.sessionId || '', epoch = adapter.identityEpoch;
            const operation = adapter.sessionManagement.operation(work.id, sessionId);
            if (!operation)
                break;
            const result = await adapter.sessionManagement.check(work.id, sessionId);
            if (epoch !== adapter.identityEpoch)
                return;
            const remaining = adapter.sessionManagement.operation(work.id, sessionId);
            if (result && (!remaining || remaining.phase === 'failed')) {
                for (const old of actions.records.values())
                    if (actions.current(old) && old.work === work.id && old.businessId === `session-operation:${operation.key}`)
                        actions.review(old);
                if (operation.kind === 'delete' && result.deletedAt)
                    retireSessionDelete(work, sessionId, operation);
                if (['session-rename', 'session-delete'].includes(view.modal) && view.data.sessionId === sessionId && !remaining)
                    closeModal();
                else
                    render();
            }
            break;
        }
        case "switch-core":
            void adapter.loadPreferences();
            openModal("switch-core");
            break;
        case "retry-session":
            await stay(adapter.initialize());
            if (adapter.state.sessionState === 'ready' && !adapter.signInUnknown) {
                for (const previous of actions.records.values())
                    if (previous.action === 'sign-in' && previous.error)
                        actions.retireSignIn(previous);
                if (!adapter.state.signedIn)
                    await stay(adapter.loadPreferences());
            }
            break;
        case "check-sign-in":
            try {
                await stay(adapter.checkSignInOutcome());
                if (!adapter.signInUnknown)
                    for (const previous of actions.records.values())
                        actions.retireSignIn(previous);
            }
            catch (error) {
                if (!adapter.signInUnknown)
                    throw error;
                // The original credential owner projects this readonly recovery failure.
            }
            break;
        case "sign-in": {
            const account = root.querySelector("#auth-account")?.value ?? "";
            const password = root.querySelector("#auth-password")?.value ?? "";
            const core = view.coreAddress || adapter.state.core.address, authView = viewKey();
            try {
                await stay(adapter.signIn(core, account, password));
            }
            catch (error) {
                // A confirmed local rejection may itself refresh the anonymous CSRF
                // generation. Keep only this non-sensitive reason, never the old request.
                if (error instanceof DesktopError && ['LOCAL_AUTH_REQUIRED', 'LOCAL_CSRF_OR_AUTH_REQUIRED'].includes(error.code) &&
                    authView === viewKey() && !adapter.state.signedIn && adapter.state.sessionState === 'ready' &&
                    adapter.state.core.address === core && view.authAccount === account) {
                    const owner = root.querySelector('.auth-main [data-action="sign-in"]');
                    if (owner)
                        controlFeedback.set(owner, () => describeError(error), 'error');
                    return;
                }
                throw error;
            }
            finally {
                const input = root.querySelector('#auth-password');
                if (input)
                    input.value = '';
            }
            if (importSignInSuspended && adapter.inspection) {
                importSignInSuspended = false;
                openModal("import");
            }
            else {
                importSignInSuspended = false;
                closeModal();
            }
            if (['work', 'app'].includes(route()[0]))
                await loadRoute();
            break;
        }
        case "import-sign-in":
            importSignInSuspended = true;
            view.modal = "";
            render();
            break;
        case "sign-out": {
            const result = await stay(adapter.signOut());
            if (adapter.hosted) {
                location.assign("/login");
                break;
            }
            view.drafts = {};
            textDraftRevisions.clear();
            imageDrafts.clear();
            pendingImageSubmissions.clear();
            chatDraftSnapshots.clear();
            imageDraftErrors.clear();
            view.config = null;
            view.configDirty = false;
            view.file = "";
            expandedComposerDrafts.clear();
            closeModal();
            if (result.credentialCleared !== false && !result.remoteRevocationConfirmed)
                signOutProblem = { epoch: adapter.identityEpoch, message: new LocalizedMessage('action.signedOutUnconfirmed') };
            break;
        }
        case "confirm-switch-core":
            await stay(adapter.switchCore(view.coreAddress));
            view.drafts = {};
            textDraftRevisions.clear();
            imageDrafts.clear();
            pendingImageSubmissions.clear();
            chatDraftSnapshots.clear();
            imageDraftErrors.clear();
            view.config = null;
            view.configDirty = false;
            closeModal();
            break;
        case "retry-works":
            await stay(adapter.listWorks());
            break;
        case 'retry-services':
            if (currentWork)
                await stay(adapter.loadServices(currentWork.id));
            break;
        case 'load-earlier-history':
        case 'reload-history':
            if (currentWork && (el.dataset.session || view.session))
                await adapter.loadEarlierHistory(currentWork.id, el.dataset.session || view.session, action === 'reload-history');
            break;
        case 'retry-conversation':
            if (view.modal === 'sessions' && view.modalError === currentWork?.resourceErrors?.agent)
                view.modalError = '';
            if (currentWork) {
                const selected = view.session;
                await stay(adapter.loadSessions(currentWork.id));
                if (selected && selected !== currentWork.sessions[0]?.id && currentWork.sessions.some(session => session.id === selected))
                    await stay(adapter.loadSession(currentWork.id, selected));
            }
            break;
        case "retry-known-operations":
            await stay(adapter.recoverOperations());
            break;
        case "check-connection":
            await stay(adapter.checkConnection());
            break;
        case "start-work":
            if (w)
                await submitWorkStart(w, record);
            break;
        case 'start-import-open': {
            const op = adapter.getOperation(el.dataset.importId || '');
            const importedWork = op && adapter.getWork(op.workId);
            if (!importCanStart(op, importedWork, importedWork ? adapter.project(importedWork).action : '', !!op && importStarts.has(op.id)))
                throw new Error(t('action.checkImported'));
            const intent = { workId: importedWork.id, importId: op.id, epoch: adapter.identityEpoch, origin: location.hash, choice: modalChoice, task: activeTaskInspection(), selection: `${areaChoice}:${serviceChoice}:${sessionChoice}:${fileChoice}`, consumed: false, phase: 'pending' };
            importStarts.set(op.id, intent);
            await submitWorkStart(importedWork, record, intent);
            advanceImportStarts();
            break;
        }
        case 'check-work-progress':
            if (w) {
                const control = workControl(w);
                if (control?.operationId)
                    await adapter.checkOperation(control.operationId);
                const checked = await adapter.refreshWorkStatus(w.id);
                await adapter.listWorks();
                if (checked?.id === w.id && checked.desired === 'running' && ['Ready', 'Degraded'].includes(checked.status) && control?.phase === 'unknown') {
                    control.phase = 'reviewed';
                    control.error = '';
                    for (const original of actions.records.values())
                        if (original.work === w.id && original.blocked && ['start-work', 'start-import-open'].includes(original.action || ''))
                            actions.review(original);
                }
                if (record && control?.operationId)
                    reviewOperation(adapter.getOperation(control.operationId), record);
                render();
            }
            break;
        case 'check-service-progress': {
            const serviceId = el.dataset.serviceId || view.data.serviceId, target = w, epoch = adapter.identityEpoch;
            if (target) {
                const control = serviceControl(target, serviceId);
                if (control?.operationId)
                    await adapter.checkOperation(control.operationId);
                await adapter.loadServices(target.id);
                if (epoch !== adapter.identityEpoch || adapter.getWork(target.id) !== target)
                    throw new ViewChanged();
                const checked = target.services.find(service => service.id === serviceId);
                const resolved = control?.phase === 'unknown' && !target.resourceErrors?.services && adapter.project(target).usable && (['start Service', 'restart Service', 'retry Service'].includes(control.action) && checked?.enabled && checked.observed === 'Ready' ||
                    control.action === 'stop Service' && checked?.enabled === false && checked.observed === 'Stopped' ||
                    control.action === 'remove Service' && !checked);
                if (resolved && control) {
                    control.phase = 'reviewed';
                    control.error = '';
                    for (const original of actions.records.values())
                        if (original.work === target.id && original.kind === 'service' && original.resource === `service:${serviceId}` && original.blocked)
                            actions.review(original);
                }
                render();
            }
            break;
        }
        case 'check-service-operation': {
            const target = adapter.getWork(el.dataset.workId || ''), epoch = adapter.identityEpoch;
            const op = await stay(adapter.checkOperation(el.dataset.id));
            if (!target || op.workId !== target.id || epoch !== adapter.identityEpoch)
                throw new ViewChanged();
            await adapter.loadServices(target.id);
            if (epoch !== adapter.identityEpoch || adapter.getWork(target.id) !== target)
                throw new ViewChanged();
            reviewOperation(op, record);
            render();
            break;
        }
        case 'open-controlled-service': {
            if (!currentWork)
                break;
            const serviceId = el.dataset.serviceId, service = currentWork.services.find(item => item.id === serviceId);
            const control = serviceControls.get(`${currentWork.id}:${serviceId}`), op = control?.operationId && adapter.getOperation(control.operationId), port = Number(el.dataset.port);
            if (!serviceCompletionReady(op || undefined, currentWork.id, adapter.project(currentWork).usable, service, port))
                throw new Error(t('action.checkServiceReadiness'));
            await guard(async () => {
                areaChoice++;
                serviceChoice++;
                view.tab = 'Services';
                view.service = serviceId;
                view.port = port;
                if (route()[0] === 'app') {
                    history.replaceState(null, '', `#/app/${encodeURIComponent(currentWork.id)}/${encodeURIComponent(serviceId)}/${port}`);
                    lastRoute = location.hash;
                }
                closeModal();
                await adapter.ensureServiceEntry(currentWork.id, serviceId, port);
                render();
            });
            break;
        }
        case "confirm-stop":
            if (w && (view.data.exportAfterStop || el.dataset.exportStop))
                beginExport(w, true, record, root.querySelector(overlayAnchor || ':not(*)') ?? undefined);
            else if (w)
                show(await stay(adapter.lifecycle(w.id, "stop")));
            break;
        case "confirm-delete":
            if (w) {
                const op = await stay(adapter.lifecycle(w.id, "delete"));
                // Acceptance is displayed before any associated list refresh.
                history.replaceState(null, "", location.pathname + location.search + "#/works");
                lastRoute = location.hash;
                show(op);
            }
            break;
        case "retry-work-read":
            await loadRoute({ launcher: record?.owner });
            break;
        case 'work-operations':
        case 'work-current-tasks':
            if (w)
                openTaskInspector('operations', { workId: w.id, filter: 'current' }, menuEntryForWork(el, w.id));
            break;
        case 'history-filter': {
            const task = activeTaskInspection();
            if (task?.name === 'operations') {
                task.data.filter = el.dataset.filter || 'all';
                render();
            }
            break;
        }
        case 'work-history':
        case 'find-work-task':
            if (el.dataset.recoveryScope === 'original-task' && view.modal === 'works-tasks')
                openTaskInspector('operations', {});
            else if (w)
                openTaskInspector('operations', { workId: w.id });
            break;
        case "check-work": {
            if (!w)
                break;
            const originals = [...actions.records.values()].filter(original => original.blocked && original.kind === 'lifecycle' && original.work === w.id && original.resource === w.id);
            const ids = adapter.project(w).operationIds;
            const op = ids.length === 1 ? await stay(adapter.checkOperation(ids[0])) : undefined;
            const checked = await stay(adapter.refreshWorkStatus(w.id));
            if (record && actions.current(record) && checked?.id === w.id) {
                for (const original of originals) {
                    const started = ['start-work', 'start-import-open'].includes(original.action || '') && checked.desired === 'running' && ['Ready', 'Degraded'].includes(checked.status);
                    const stopped = original.action === 'confirm-stop' && checked.desired === 'stopped' && checked.status === 'Stopped';
                    if (started || stopped) {
                        actions.review(original);
                        const control = workControls.get(w.id);
                        if (control?.phase === 'unknown') {
                            control.phase = 'reviewed';
                            control.error = '';
                        }
                    }
                }
            }
            if (op) {
                reviewOperation(op, record);
                openModal('operation', { id: op.id });
            }
            else {
                if (ids.length > 1)
                    openModal('operations', { workId: w.id, filter: 'current' });
                if (ids.length === 0)
                    controlFeedback.set(owner, new LocalizedMessage('action.workChecked'));
            }
            break;
        }
        case "toggle-create-advanced":
            view.createAdvanced = !view.createAdvanced;
            render();
            break;
        case "create-work": {
            if (!view.createName.trim()) {
                view.modalError = t('create.enterName');
                render();
                break;
            }
            const config = {};
            if (view.createSkillMode !== "defaults")
                config.skills =
                    view.createSkillMode === "none" ? [] : [...view.createSkills];
            if (view.createPackageMode !== "defaults")
                config.packages =
                    view.createPackageMode === "none"
                        ? []
                        : view.createPackages.map((name) => ({
                            name,
                            enabled: true,
                            source: "Core copy",
                        }));
            if (view.createAgents)
                config.agents = view.createAgents;
            if (record)
                latestCreateToken = record.token;
            const token = createDraft.capture(), origin = ownedView(), epoch = adapter.identityEpoch;
            const op = await adapter.createWork(view.createName.trim(), config);
            if (epoch !== adapter.identityEpoch)
                throw new ViewChanged();
            if (op.id && op.workId)
                createDraft.accept(token);
            if (record) {
                record.businessId = op.id;
                record.successFeedback = 'owner';
                retainOperationFeedback(record, op);
                actions.confirm(record, new LocalizedMessage('action.accepted', { id: op.id }));
            }
            if (origin !== ownedView())
                throw new ViewChanged();
            show(op);
            break;
        }
        case "settings":
            if (!await exitWorkspaceFocus())
                break;
            if (w) {
                await guard(async () => {
                    navigateWorkRead(`/work/${encodeURIComponent(w.id)}/settings`, record?.owner);
                    if (record)
                        record.view = location.hash;
                    render();
                    // The Alert is independent of this settings read: opening or closing it
                    // must not invalidate initialization. Only the settings context owns it.
                    const epoch = adapter.identityEpoch, destination = location.hash, section = settingsSectionChoice;
                    const configuration = await adapter.loadConfiguration(w.id);
                    if (epoch !== adapter.identityEpoch || destination !== location.hash || current()?.id !== w.id ||
                        section !== settingsSectionChoice || view.configDirty)
                        return;
                    view.config = settingsConfiguration(configuration);
                    view.configWorkId = w.id;
                    view.configDirty = false;
                    consumeWebSelection("settings");
                    view.settingsSkill = w.config.skills?.[0] ?? "";
                    view.settingsFile = "";
                    lastRemovedSkill = "";
                    if (view.settingsSkill)
                        await loadSettingsSkill(w, view.settingsSkill);
                    render();
                });
            }
            break;
        case 'toggle-composer-editor': {
            if (!currentWork)
                break;
            const key = root.querySelector('#composer')?.dataset.draftKey;
            if (!key)
                break;
            if (expandedComposerDrafts.has(key))
                expandedComposerDrafts.delete(key);
            else
                expandedComposerDrafts.add(key);
            render();
            root.querySelector('#composer')?.focus({ preventScroll: true });
            break;
        }
        case "tab-Services":
        case "tab-Files":
            if (!await exitWorkspaceFocus())
                break;
            await guard(async () => {
                closeRequests(false);
                closeRunInspector(false);
                areaChoice++;
                fileChoice++;
                filesRestoreNotice = "";
                fileListReturn = undefined;
                if (currentWork && view.file)
                    adapter.releaseFilePreview(currentWork.id, view.file);
                if (view.file)
                    clearFileTarget();
                fileSourceReturn = undefined;
                view.tab = action.slice(4);
                view.modal = "";
                view.file = "";
                render();
                if (action === "tab-Services" && currentWork) {
                    await stay(adapter.loadServices(currentWork.id));
                    const service = activeService(currentWork);
                    if (service) {
                        view.service = service.id;
                        view.port = service.ports.includes(view.port) ? view.port : service.ports[0] || 0;
                        if (view.port && service.observed === "Ready") {
                            if (record)
                                record.sourceContext = `entry:${currentWork.id}:${service.id}:${view.port}`;
                            await stay(adapter.ensureServiceEntry(currentWork.id, service.id, view.port));
                        }
                    }
                }
                if (action === "tab-Files" && currentWork)
                    await stay(adapter.loadDirectory(currentWork.id, view.path));
                view.tab = action.slice(4);
                view.modal = "";
                view.file = "";
                view.fileStatus = "idle";
                if (route()[2] && currentWork)
                    navigateWorkRead(`/work/${encodeURIComponent(currentWork.id)}`, record?.owner);
                render();
            });
            break;
        case "focus-chat":
            if (route()[0] === 'work' && route()[2] !== 'settings')
                enterWorkspaceFocus('chat-only', el);
            break;
        case "select-session":
            sessionChoice++;
            if (sessionReplacement?.workId === currentWork?.id)
                sessionReplacement = undefined;
            view.session = el.dataset.id;
            consumeWebSelection('resume');
            closeModal();
            render();
            if (currentWork)
                await stay(adapter.loadSession(currentWork.id, view.session));
            break;
        case "new-session":
            if (currentWork) {
                sessionChoice++;
                const replacement = sessionReplacement?.workId === currentWork.id ? sessionReplacement : undefined;
                if (replacement) {
                    replacement.choice = sessionChoice;
                    replacement.phase = 'creating';
                }
                try {
                    view.session = await createAndSelectSession();
                }
                catch (error) {
                    if (replacement && sessionReplacement === replacement)
                        replacement.phase = adapter.sessionCreations.has(currentWork.id) ? 'unknown' : 'failed';
                    throw error;
                }
                if (record) {
                    record.businessId = view.session;
                    actions.confirm(record, new LocalizedMessage('action.sessionCreated'));
                }
                closeModal();
                render();
            }
            break;
        case "suggest-message":
        case "suggest-files":
            if (currentWork) {
                if (!view.session)
                    view.session = await createAndSelectSession();
                textDraftRevisions.set(draftKey(currentWork), (textDraftRevisions.get(draftKey(currentWork)) || 0) + 1);
                view.drafts[draftKey(currentWork)] =
                    action === "suggest-message"
                        ? t('suggest.notes')
                        : t('suggest.files');
                render();
                root.querySelector("#composer")?.focus();
            }
            break;
        case 'pi-requests': {
            if (!currentWork || !requestEntry || view.modal || activeRequests() || route()[0] !== 'work' || route()[2] === 'settings')
                break;
            rememberChatPosition();
            closeRunInspector(false);
            inspector = undefined;
            requestNavigation = { epoch: adapter.identityEpoch, route: location.hash, workId: currentWork.id, tab: view.tab,
                list: { serviceName: '', scroll: 0, focus: '' }, entry: requestEntry, selection: composerSelection };
            render();
            focusVisible('#request-inspector-title');
            await readRequestPage(currentWork.id, '', record);
            break;
        }
        case 'refresh-pi-requests':
        case 'next-pi-requests': {
            const list = requestList();
            if (currentWork && list)
                await readRequestPage(currentWork.id, list.serviceName, record, action === 'next-pi-requests');
            break;
        }
        case 'pi-request-detail': {
            const id = el.dataset.id;
            if (!currentWork || !id)
                break;
            let nav = activeRequests();
            const list = requestList();
            if (view.modal === 'package-detail' && el.dataset.requestOrigin === 'package') {
                const origin = { modal: view.modal, data: { ...view.data }, scroll: root.querySelector('#modal .modal-body')?.scrollTop ?? 0 };
                closeRunInspector(false);
                inspector = undefined;
                nav = requestNavigation = { epoch: adapter.identityEpoch, route: location.hash, workId: currentWork.id, tab: view.tab, entry: focusKey(el), origin };
                view.modal = '';
                modalChoice++;
                showRequestDetail(nav, id);
            }
            else if (nav && list && !view.modal) {
                list.scroll = requestBody()?.scrollTop ?? 0;
                list.focus = focusKey(el);
                showRequestDetail(nav, id);
            }
            const detail = nav?.detail;
            if (!nav || !detail || detail.id !== id)
                break;
            const selected = () => activeRequests() === nav && nav.detail === detail && !adapter.coreGate.blocked;
            try {
                const pendingRetry = nav.list ? adapter.requestRetries.get(`${currentWork.id}:${id}`) : undefined;
                if (pendingRetry) {
                    const result = await adapter.checkRequestRetry(currentWork.id, id);
                    if (!selected())
                        throw new ViewChanged();
                    if (result) {
                        for (const old of actions.records.values())
                            if (old.blocked && old.work === currentWork.id && old.action === 'retry-pi-request' && old.resource === `request:${id}` && old.businessId === pendingRetry.submissionKey)
                                actions.review(old);
                        await readRequestDetail(nav, showRequestDetail(nav, result.requestId));
                        break;
                    }
                }
                await readRequestDetail(nav, detail);
                for (const old of actions.records.values())
                    if (old.blocked && old.work === currentWork.id && old.action === 'cancel-pi-request' && old.resource === `request:${id}`)
                        actions.review(old);
            }
            catch (error) {
                if (error instanceof ViewChanged)
                    throw error;
                if (!selected())
                    throw new ViewChanged();
                detail.error = describeError(error);
                throw error;
            }
            break;
        }
        case 'next-pi-evidence': {
            const nav = activeRequests();
            if (nav?.detail)
                await readRequestDetail(nav, nav.detail, true);
            break;
        }
        case 'cancel-pi-request': {
            const nav = activeRequests();
            const id = nav?.detail?.id;
            if (!currentWork || !nav?.list || !id || view.modal)
                break;
            const request = adapter.requestDetails.get(`${currentWork.id}:${id}`)?.request;
            if (!canCancelPiRequest(request, adapter.project(currentWork).usable) || adapter.requestCancellation(currentWork.id, id))
                throw new Error(t('pi.checkLiveRequest'));
            await adapter.cancelRequest(currentWork.id, id);
            break;
        }
        case 'retry-pi-request': {
            const nav = activeRequests();
            const detail = nav?.detail;
            if (!currentWork || !nav?.list || !detail || view.modal)
                break;
            try {
                const result = await adapter.retryRequest(currentWork.id, detail.id);
                if (activeRequests() !== nav || nav.detail !== detail || view.modal)
                    throw new ViewChanged();
                await readRequestDetail(nav, showRequestDetail(nav, result.requestId));
            }
            catch (error) {
                if (record && actions.current(record))
                    record.businessId = adapter.requestRetries.get(`${currentWork.id}:${detail.id}`)?.submissionKey;
                throw error;
            }
            break;
        }
        case "load-models":
            if (currentWork) {
                const error = adapter.models.get(currentWork.id)?.error;
                await stay(adapter.loadModels(currentWork.id).then(() => {
                    if (adapter.getWork(currentWork.id) === currentWork && error && currentWork.resourceErrors?.agent === error)
                        delete currentWork.resourceErrors.agent;
                }));
            }
            break;
        case "save-model":
            if (currentWork && view.session)
                await stay(adapter.saveModel(currentWork.id, view.session));
            break;
        case "check-session-model": {
            if (!currentWork || !view.session)
                break;
            const epoch = adapter.identityEpoch, choice = modalChoice, sessionId = view.session, error = view.modalError;
            await stay(adapter.checkSessionModel(currentWork.id, sessionId));
            if (epoch === adapter.identityEpoch && choice === modalChoice && sessionId === view.session &&
                chatSettingsContextCurrent() && view.modalError === error &&
                adapter.modelSelection(currentWork.id, sessionId).phase === 'clean')
                view.modalError = '';
            break;
        }
        case 'open-core-settings':
            if (canOpenCoreSettings() && (route()[0] === 'works' || route()[0] === 'work' && currentWork && !currentWork.accessRevoked)) {
                coreReturn = { epoch: adapter.identityEpoch, href: location.pathname + location.search + location.hash };
                if (view.modal)
                    closeModal();
                navigate('#/core/runtime');
            }
            break;
        case 'retry-core-settings':
            coreSettingsError = '';
            render();
            break;
        case "about-piwork":
            openModal('about-piwork');
            adapter.loadAbout();
            break;
        case "refresh-about":
            adapter.loadAbout();
            break;
        case "check-image-support":
            if (currentWork)
                await stay(adapter.refreshImageCapabilities(currentWork.id));
            break;
        case "add-chat-images":
            root.querySelector('#chat-image-input')?.click();
            break;
        case "remove-chat-image":
            if (currentWork)
                imageDrafts.remove(draftKey(currentWork), el.dataset.id);
            break;
        case "retry-chat-image":
        case "preview-chat-image": {
            const session = currentWork?.sessions.find(s => s.id === el.dataset.session), image = session?.messages.flatMap(m => m.runId === el.dataset.run ? m.images ?? [] : []).find(i => i.imageIndex === Number(el.dataset.index));
            if (currentWork && session && image) {
                if (action === 'retry-chat-image')
                    adapter.retryHistoryImage(currentWork.id, session.id, el.dataset.run, image);
                else {
                    const state = adapter.imageLoads.get(adapter.historyImageKey(currentWork.id, session.id, el.dataset.run, image.imageIndex));
                    if (state?.url)
                        openModal('chat-image-preview', { url: state.url });
                }
            }
            break;
        }
        case "send-message":
            if (currentWork) {
                const cancelRunId = el.dataset.cancelRunId;
                const originalKey = draftKey(currentWork);
                const text = view.drafts[originalKey] || "";
                const images = imageDrafts.capture(originalKey), textRevision = textDraftRevisions.get(originalKey) || 0, error = imageDraftErrors.get(originalKey);
                if (images.length) {
                    const reason = adapter.imageInputReason(currentWork.id, view.session);
                    if (reason)
                        throw new Error(reason);
                }
                if (images.length && text.trimStart().startsWith('/') && !view.literalSlash)
                    throw new Error(t('chat.imagesText'));
                if (text.trimStart().startsWith('/') && !view.literalSlash) {
                    const match = /^\/([^\s]+)(?:\s+([\s\S]*))?$/.exec(text.trim());
                    const name = match?.[1] || '';
                    if (webCommands.includes(name)) {
                        if (match?.[2]?.trim())
                            throw new Error(t('chat.commandNoArgs'));
                        if (name === 'new') {
                            view.session = await createAndSelectSession();
                        }
                        else if (name === 'resume') {
                            pendingWebCommand = { key: originalKey, text, kind: 'resume' };
                            openModal('sessions');
                            await stay(adapter.loadSessions(currentWork.id));
                            return;
                        }
                        else if (name === 'model' || name === 'thinking') {
                            pendingWebCommand = { key: originalKey, text, kind: name };
                            openChatPicker(name);
                            return;
                        }
                        else if (name === 'settings') {
                            pendingWebCommand = { key: originalKey, text, kind: name };
                            await handleAction('settings', el);
                            return;
                        }
                        if (view.drafts[originalKey] === text)
                            view.drafts[originalKey] = '';
                        render();
                        return;
                    }
                    if (adapter.chatCapabilities.get(currentWork.id) !== 5)
                        throw new Error(t('chat.resourceUnavailable'));
                    const directory = adapter.commands.get(currentWork.id);
                    if (!directory?.confirmed || directory.error || !directory.items.some(command => command.command === `/${name}`))
                        throw new Error(t('chat.unknownCommand'));
                }
                if (!view.session) {
                    view.session = await createAndSelectSession();
                    render();
                    await stay(adapter.saveModel(currentWork.id, view.session));
                }
                adapter.selectedService = view.service;
                const submission = { key: originalKey, destinationKey: draftKey(currentWork), text, textRevision, images, epoch: adapter.identityEpoch, error };
                pendingImageSubmissions.set(currentWork.id, submission);
                let submittedRunId = "";
                try {
                    const sending = adapter.send(currentWork.id, view.session, text, view.includeIdentity, text.trimStart().startsWith("/") && !view.literalSlash ? "command" : "text", images.map(i => i.input), cancelRunId);
                    const attemptKey = adapter.chatSubmissions.get(currentWork.id)?.key;
                    if (attemptKey) {
                        if (record)
                            record.businessId = `submission:${attemptKey}`;
                        chatDraftSnapshots.set(attemptKey, submission);
                        while (chatDraftSnapshots.size > 16)
                            chatDraftSnapshots.delete(chatDraftSnapshots.keys().next().value);
                    }
                    submittedRunId = await stay(sending.then(result => {
                        const accepted = currentWork.run;
                        if (accepted?.id === result)
                            retainAcceptedChatRun(currentWork.id, accepted.sessionId, result, submission.epoch);
                        consumeImageSubmission(currentWork.id, submission);
                        if (attemptKey)
                            chatDraftSnapshots.delete(attemptKey);
                        return result;
                    }));
                }
                catch (error) {
                    if (!adapter.chatSubmissions.has(currentWork.id))
                        pendingImageSubmissions.delete(currentWork.id);
                    throw error;
                }
                pendingImageSubmissions.delete(currentWork.id);
                if (record) {
                    record.businessId = submittedRunId;
                    record.successFeedback = 'owner';
                    actions.confirm(record, new LocalizedMessage('chat.messageAccepted'));
                }
                view.scrollPinned = true;
                render();
                const composer = root.querySelector("#composer");
                if (composer && composer.value === text)
                    composer.value = view.drafts[draftKey(currentWork)] || "";
            }
            break;
        case 'cancel-run': {
            const { runId, session } = el.dataset;
            if (!currentWork || !runId || !session || !await stay(adapter.cancelRun(currentWork.id, runId, session)))
                throw new ViewChanged();
            if (record) {
                record.businessId = runId;
                record.successFeedback = 'owner';
                actions.confirm(record, new LocalizedMessage('action.cancellationRequested'));
            }
            break;
        }
        case 'resume-run': {
            if (!currentWork)
                break;
            const { runId, session } = el.dataset;
            if (!runId || !session)
                break;
            const original = currentWork.run;
            if (original?.id !== runId || original.sessionId !== session) {
                openRunInspector(currentWork, runId, session, focusKey(el));
                break;
            }
            if (!canResumeRun(currentWork, original))
                break;
            await stay(adapter.resumeRunConnection(currentWork.id));
            if (record) {
                record.businessId = original.id;
                actions.confirm(record, new LocalizedMessage('action.reconnected'));
            }
            break;
        }
        case 'active-run':
        case 'run-details':
            if (currentWork && el.dataset.runId && el.dataset.session)
                openRunInspector(currentWork, el.dataset.runId, el.dataset.session, focusKey(el));
            break;
        case 'close-run-inspector':
            closeRunInspector();
            break;
        case 'recheck-run-history': {
            const nav = activeRunInspection();
            const { runId, session, workId } = el.dataset;
            if (!nav || !currentWork || nav.workId !== workId || nav.target.runId !== runId || nav.target.sessionId !== session
                || nav.target.denied || nav.target.pending || !runId || !session || !record || !actions.current(record))
                break;
            const original = terminalHistoryRun(currentWork, runId, session);
            if (!runHistoryProblem(original))
                break;
            // historyRecovery keeps this on the original GET/history path. The adapter owns the outcome.
            await adapter.resumeRunConnection(currentWork.id).catch(() => undefined);
            break;
        }
        case 'retry-run-details': {
            const nav = activeRunInspection();
            if (nav && !nav.target.pending) {
                focusVisible('#run-inspector-title');
                await readInspectedRun(nav);
            }
            break;
        }
        case "refresh-temporary-cleanups":
            if (currentWork && (el.dataset.kind === 'run' || el.dataset.kind === 'service') && el.dataset.ref)
                await stay(adapter.loadTemporaryCleanups(currentWork.id, el.dataset.kind, el.dataset.ref));
            break;
        case "check-active-run":
            if (currentWork)
                await stay(adapter.loadActiveRun(currentWork.id, true));
            break;
        case "scroll-bottom":
            view.scrollPinned = true;
            render();
            break;
        case "open-source":
            if (currentWork) {
                const path = el.dataset.path;
                const link = filesDeepLink(currentWork.id, path);
                if (!link) {
                    controlFeedback.set(owner, new LocalizedMessage('action.invalidFileRef'), 'warning');
                    break;
                }
                sourceGuardReturn = (dirty() || settingsNeedGuard()) && view.modal ? { epoch: adapter.identityEpoch, route: location.hash, modal: view.modal, data: { ...view.data }, focus: focusKey(el) } : undefined;
                const section = el.closest('[data-request-section]')?.dataset.requestSection;
                const sourceScope = section ? `#request-inspector [data-request-section="${CSS.escape(section)}"]` : '#request-inspector';
                const linkFocus = el.matches('a.chat-file-link') ? `${sourceScope} a.chat-file-link[data-path="${CSS.escape(path)}"]` : focusKey(el);
                const source = captureRequestFile(path, linkFocus);
                await guard(async () => {
                    sourceGuardReturn = undefined;
                    const epoch = adapter.identityEpoch;
                    // Leave focus first so Files is actually visible before any read starts.
                    if (!await exitWorkspaceFocus() || epoch !== adapter.identityEpoch || current()?.id !== currentWork.id)
                        return;
                    fileSourceReturn = source;
                    closeRequests(false);
                    if (!source?.navigation.origin) {
                        view.config = null;
                        view.configDirty = false;
                    }
                    areaChoice++;
                    fileChoice++;
                    view.modal = "";
                    modalChoice++;
                    view.tab = "Files";
                    view.path = parentDirectory(path);
                    clearFileTarget();
                    history.replaceState(null, "", location.pathname + location.search + link);
                    lastRoute = location.hash;
                    render();
                    // The target shell owns loading and failure; only the current target reads.
                    await openFile(currentWork, path).catch(error => { if (!(error instanceof ViewChanged))
                        render(); });
                });
            }
            break;
        case "copy":
            await copy(owner, el.dataset.copy || "");
            break;
        case "copy-domain":
            if (s)
                await copy(owner, s.domain);
            break;
        case "copy-local":
        case "open-app":
        case "open-window":
            if (!currentWork || !s || route()[0] === 'work' && (view.tab !== 'Services' || route()[2] === 'settings'))
                break;
            if (el.dataset.linkWork && (el.dataset.linkWork !== currentWork.id || el.dataset.linkService !== s.id || el.dataset.linkPort !== String(view.port)))
                break;
            {
                const problem = serviceLinkProblem(currentWork, s, view.port);
                if (problem)
                    throw new Error(problem);
            }
            if (action === 'copy-local') {
                await copy(owner, adapter.localLink(currentWork.id, s.id, view.port), new LocalizedMessage(adapter.hosted ? 'service.accessCopied' : 'service.localCopied'));
                break;
            }
            {
                const opened = window.open('about:blank', '_blank', action === 'open-window' ? 'width=1120,height=820' : undefined);
                if (!opened) {
                    view.serviceOpenError = t('service.blockedWindow');
                    render();
                    throw new Error(view.serviceOpenError);
                }
                opened.opener = null;
                view.serviceOpenError = '';
                if (adapter.serviceEmbed(currentWork.id, s.id, view.port) === "denied") {
                    try {
                        opened.location.href = await stay(adapter.directServiceURL(currentWork.id, s.id, view.port));
                    }
                    catch (error) {
                        opened.close();
                        throw error;
                    }
                    closeModal();
                    break;
                }
                opened.location.href = adapter.localLink(currentWork.id, s.id, view.port);
                closeModal();
            }
            break;
        case 'retry-service-entry':
            if (currentWork && s)
                await stay(adapter.ensureServiceEntry(currentWork.id, s.id, view.port, true));
            break;
        case 'check-preview':
            if (currentWork && s)
                await stay(adapter.serviceFrameLoaded(currentWork.id, s.id, view.port));
            break;
        case "service-details": {
            const fromPicker = view.modal === 'service-picker' || (view.modal === 'service-details' && view.data.fromPicker === 'true');
            openModal("service-details", { serviceId: el.dataset.id, ...(fromPicker ? { fromPicker: 'true' } : {}) });
            if (currentWork) {
                void adapter.loadTemporaryCleanups(currentWork.id, 'service', el.dataset.id).catch(() => undefined);
                await readServiceLogs(currentWork.id, el.dataset.id);
            }
            break;
        }
        case 'operation-service-logs': {
            const op = adapter.getOperation(el.dataset.id);
            const service = op && currentWork && op.workId === currentWork.id && operationRelatedService(op);
            if (!currentWork || !service)
                break;
            openModal('service-details', { serviceId: service.id });
            await readServiceLogs(currentWork.id, service.id);
            break;
        }
        case "service-action": {
            const control = el.dataset.control;
            if (control === "stop" || control === "remove")
                openModal("service-control", { serviceId: el.dataset.id, control });
            else if (currentWork)
                await submitServiceControl(currentWork, el.dataset.id, control, record);
            break;
        }
        case "confirm-service-control":
            if (currentWork)
                await submitServiceControl(currentWork, view.data.serviceId, view.data.control, record);
            break;
        case "refresh-logs":
            if (currentWork)
                await readServiceLogs(currentWork.id, view.data.serviceId);
            render();
            break;
        case "refresh-files":
            if (currentWork) {
                const epoch = adapter.identityEpoch, snapshot = unknownFiles.reviewSnapshot(currentWork.id), origin = ownedView();
                const directories = [...new Set([view.path, ...snapshot.directories])], read = [];
                const previousFile = view.file, previousFileStatus = view.fileStatus, previousFileChoice = fileChoice;
                const originalRead = { identity: epoch, view: origin, choice: previousFileChoice, path: previousFile || view.path };
                const requireOriginalRead = () => {
                    if (fileReadContextCurrent(originalRead, {
                        identity: adapter.identityEpoch, view: ownedView(), choice: fileChoice, path: view.file || view.path,
                    }))
                        return;
                    if (record && actions.current(record))
                        actions.discardRead(record);
                    throw new ViewChanged();
                };
                if (view.file) {
                    view.fileStatus = "loading";
                    render();
                }
                try {
                    for (const directory of directories) {
                        await adapter.loadDirectory(currentWork.id, directory);
                        requireOriginalRead();
                        read.push(directory);
                    }
                }
                catch (error) {
                    requireOriginalRead();
                    // No preview read began. Keep the original preview/draft instead of an endless spinner.
                    if (epoch === adapter.identityEpoch && origin === ownedView() && view.file === previousFile && fileChoice === previousFileChoice && view.fileStatus === 'loading')
                        view.fileStatus = previousFileStatus;
                    throw error;
                }
                const reviewed = unknownFiles.completeReview(snapshot, read);
                for (const identity of reviewed.actions) {
                    const original = actions.records.get(identity.key);
                    if (original && original.token === identity.token && original.generation === identity.generation)
                        actions.review(original);
                }
                if (origin !== ownedView())
                    throw new ViewChanged();
                const openPath = view.file;
                if (openPath) {
                    const keepDraft = dirty() || view.fileWriteUncertain;
                    try {
                        const fresh = await adapter.readFile(currentWork.id, openPath);
                        requireOriginalRead();
                        if (fresh.kind === "directory") {
                            view.path = fresh.path;
                            view.file = "";
                            view.fileStatus = "idle";
                            view.selected = [];
                        }
                        else if (keepDraft) {
                            // The draft and its original save baseline stay independent of the reread.
                            view.fileReread = { ...fresh };
                            view.fileStatus = "ready";
                        }
                        else
                            applyFilePreview(fresh);
                        if (fresh.kind === 'file' && fresh.modified)
                            for (const write of actions.records.values()) {
                                if (write.work === currentWork.id && write.resource === openPath && ['save-file', 'dirty-save'].includes(write.action || '') && write.refresh === 'failed')
                                    actions.retireConfirmedRefresh(write);
                            }
                    }
                    catch (error) {
                        if (error instanceof DOMException && error.name === 'AbortError') {
                            requireOriginalRead();
                            view.fileStatus = "unavailable";
                            view.fileError = t('fileRead.interrupted');
                        }
                        else {
                            requireOriginalRead();
                            const status = error instanceof DesktopError ? error.httpStatus : undefined;
                            view.fileStatus = missingFileTarget(status) ? "missing"
                                : status && [401, 403, 502, 503, 504].includes(status) ? "unavailable" : "error";
                            view.fileError = error instanceof Error ? error.message : String(error);
                        }
                    }
                }
            }
            render();
            break;
        case "file-path":
            await guard(async () => {
                const choice = ++fileChoice;
                filesRestoreNotice = "";
                fileListReturn = undefined;
                if (currentWork)
                    await stay(adapter.loadDirectory(currentWork.id, el.dataset.path));
                if (choice !== fileChoice)
                    throw new ViewChanged();
                view.path = el.dataset.path;
                view.file = "";
                view.fileStatus = "idle";
                fileSourceReturn = undefined;
                view.selected = [];
                render();
            });
            break;
        case "open-file":
            if (currentWork) {
                const path = el.dataset.path || view.data.path;
                const panel = root.querySelector('#workspace-main');
                fileListReturn = !view.file && panel ? { epoch: adapter.identityEpoch, workId: currentWork.id, path: view.path, scroll: panel.scrollTop } : undefined;
                fileSourceReturn = undefined;
                await guard(async () => {
                    view.modal = "";
                    await stay(openFile(currentWork, path));
                    render();
                });
            }
            break;
        case "close-file":
            await guard(async () => {
                const work = currentWork;
                const leaving = view.file;
                const listReturn = fileListReturn;
                fileListReturn = undefined;
                if (work && leaving)
                    adapter.releaseFilePreview(work.id, leaving);
                clearFileTarget();
                fileSourceReturn = undefined;
                if (work) {
                    const original = view.path;
                    if (isFilesRoute(route())) {
                        history.replaceState(null, "", location.pathname + location.search + `#/work/${encodeURIComponent(work.id)}`);
                        lastRoute = location.hash;
                    }
                    if (adapter.project(work).retainWorkspace)
                        await showDirectoryOrAncestor(work, original);
                }
                render();
                if (work && listReturn && listReturn.epoch === adapter.identityEpoch && listReturn.workId === current()?.id &&
                    listReturn.path === view.path && view.tab === 'Files' && !view.file) {
                    const panel = root.querySelector('#workspace-main');
                    if (panel)
                        panel.scrollTop = listReturn.scroll;
                }
            });
            break;
        case "retry-file-preview":
            if (currentWork && view.file)
                await openFile(currentWork, view.file);
            break;
        case 'back-to-file-source': {
            const source = fileSourceReturn;
            if (!currentWork || !source || source.navigation.epoch !== adapter.identityEpoch || source.navigation.workId !== currentWork.id || source.path !== view.file)
                break;
            await guard(() => {
                if (fileSourceReturn !== source)
                    return;
                fileSourceReturn = undefined;
                adapter.releaseFilePreview(currentWork.id, view.file);
                clearFileTarget();
                view.tab = source.navigation.tab;
                view.path = source.directory;
                view.layout = source.layout;
                workspaceReturn = source.workspaceReturn;
                chatReturn = source.chatReturn;
                view.modal = '';
                modalChoice++;
                history.replaceState(null, '', location.pathname + location.search + source.navigation.route);
                lastRoute = location.hash;
                requestNavigation = source.navigation;
                render();
                for (const section of source.expanded) {
                    const details = root.querySelector(`#request-inspector details[data-request-section="${CSS.escape(section)}"]`);
                    if (details)
                        details.open = true;
                }
                const body = requestBody();
                if (body)
                    body.scrollTop = source.scroll;
                if (!focusVisible(source.focus))
                    focusVisible('#request-inspector-title');
            });
            break;
        }
        case "discard-file":
            view.fileDraft = view.fileOriginal;
            render();
            break;
        case "allow-unprotected-file":
            view.fileUnprotected = true;
            render();
            break;
        case "use-reread-version":
            if (view.fileReread?.preview?.kind === "text") {
                view.fileBaseline = fileVersion(view.fileReread.modified);
                view.fileOriginal = view.fileReread.preview.content;
                view.fileUnprotected = false;
                view.fileWriteUncertain = false;
                view.fileReread = null;
                render();
            }
            break;
        case "save-file":
            await stay(saveFile(record));
            break;
        case "dirty-discard":
            view.fileDraft = view.fileOriginal;
            view.modal = "";
            await pendingNav?.();
            pendingNav = null;
            render();
            break;
        case "dirty-save":
            if (await stay(saveFile(record))) {
                view.modal = "";
                await pendingNav?.();
                pendingNav = null;
                render();
            }
            break;
        case "clear-selection":
            view.selected = [];
            render();
            break;
        case "new-folder":
            openModal("new-folder");
            focusNameField(0, 0);
            break;
        case "confirm-upload-overwrite":
            if (currentWork) {
                if (!pendingUploadTarget || pendingUploadTarget.epoch !== adapter.identityEpoch || pendingUploadTarget.workId !== currentWork.id || pendingUploadTarget.directory !== view.path)
                    throw new Error(t('upload.targetChanged'));
                const overwrite = el.dataset.uploadMode === 'overwrite', review = uploadReview(modalTransfers), eligible = overwrite ? review.overwrite : review.retry;
                const directory = pendingUploadTarget.directory, files = pendingUploadFiles.filter(file => eligible.some(row => row.path === joinPath(directory, file.name))), targets = files.map(file => ({ source: joinPath(directory, file.name) }));
                if (!files.length)
                    throw new Error(t('upload.noEligible'));
                const epoch = adapter.identityEpoch, origin = viewKey();
                assertFileAdmission(currentWork.id, targets);
                const rows = await adapter.upload(currentWork.id, directory, files, overwrite);
                if (epoch !== adapter.identityEpoch)
                    throw new ViewChanged();
                const results = retainFileResults(currentWork.id, targets, rows, record);
                confirmFileAttempt(record, results);
                if (origin !== viewKey())
                    throw new ViewChanged();
                modalTransfers = [...modalTransfers.filter(row => !targets.some(target => target.source === row.path)), ...results];
                pendingUploadFiles = pendingUploadFiles.filter(file => modalTransfers.some(row => row.path === joinPath(directory, file.name) && row.status !== 'succeeded'));
                if (!pendingUploadFiles.length && modalTransfers.length && modalTransfers.every(row => row.status === 'succeeded')) {
                    closeModal();
                }
                else {
                    view.modalError = t('upload.review');
                    render();
                }
            }
            break;
        case "confirm-folder":
            if (currentWork) {
                const path = joinPath(view.path, validateName(view.formName)), targets = [{ source: path }];
                const epoch = adapter.identityEpoch, origin = viewKey();
                assertFileAdmission(currentWork.id, targets);
                const results = await adapter.transfer(currentWork.id, 'mkdir', ['new-folder'], path);
                if (epoch !== adapter.identityEpoch)
                    throw new ViewChanged();
                const retained = retainFileResults(currentWork.id, targets, results, record);
                confirmFileAttempt(record, retained);
                if (origin !== viewKey())
                    throw new ViewChanged();
                modalTransfers = retained;
                if (filesConfirmed(retained)) {
                    closeModal();
                }
            }
            break;
        case "file-rename":
        case "file-copy":
        case "file-move": {
            const paths = el.dataset.path ? [el.dataset.path] : view.selected;
            if (!paths.length)
                throw Error(t('files.selectFirst'));
            openModal("file-transfer", {
                paths: JSON.stringify(paths),
                transfer: action.slice(5),
            });
            if (action === 'file-rename') {
                const initial = renameField(paths[0], currentWork?.files.find(file => file.path === paths[0])?.kind === 'directory');
                view.formName = initial.value;
                render();
                focusNameField(initial.selectionStart, initial.selectionEnd);
            }
            break;
        }
        case "confirm-transfer":
            if (currentWork) {
                if (fileAttempt?.ledger.hasResults)
                    throw new Error(t('fileResults.retryOnly'));
                const paths = decodePaths(view.data.paths);
                const targets = paths.map(source => ({ source, destination: view.data.transfer === 'rename'
                        ? joinPath(source.slice(0, source.lastIndexOf('/')) || '/', validateName(view.formName))
                        : joinPath(view.formDestination, source.split('/').pop()) }));
                assertFileAdmission(currentWork.id, targets);
                const conflicts = targets.map(target => target.destination).filter(path => currentWork.files.some(file => file.path === path));
                if (conflicts.length && !view.formOverwrite) {
                    view.formOverwrite = true;
                    view.data.overwritePath = conflicts.join(', ');
                    render();
                    break;
                }
                const attempt = { workId: currentWork.id, operation: view.data.transfer === 'copy' ? 'copy' : 'move', overwrite: view.formOverwrite, ledger: new FileMutationResults(targets), selected: new Set(), feedbackRecords: new Set() };
                fileAttempt = attempt;
                await performFileAttempt(attempt, targets, record);
            }
            break;
        case 'retry-selected-files':
            if (fileAttempt && currentWork?.id === fileAttempt.workId) {
                const attempt = fileAttempt, targets = attempt.ledger.retryTargets([...attempt.selected]);
                if (!targets.length)
                    throw new Error(t('fileResults.retrySelect'));
                await performFileAttempt(attempt, targets, record);
            }
            break;
        case "file-delete": {
            const paths = el.dataset.path ? [el.dataset.path] : view.selected;
            if (!paths.length)
                throw Error(t('files.selectFirst'));
            openModal("file-delete", { paths: JSON.stringify(paths) });
            break;
        }
        case "confirm-file-delete":
            if (currentWork) {
                if (fileAttempt?.ledger.hasResults)
                    throw new Error(t('fileResults.retryOnly'));
                const targets = decodePaths(view.data.paths).map(source => ({ source }));
                assertFileAdmission(currentWork.id, targets);
                const attempt = { workId: currentWork.id, operation: 'delete', overwrite: false, ledger: new FileMutationResults(targets), selected: new Set(), feedbackRecords: new Set() };
                fileAttempt = attempt;
                await performFileAttempt(attempt, targets, record);
            }
            break;
        case "upload":
            if (!currentWork || !adapter.project(currentWork).usable)
                throw new Error(t('upload.confirmWork'));
            uploadPickerTarget = { epoch: adapter.identityEpoch, workId: currentWork.id, directory: view.path };
            root.querySelector("#upload-input")?.click();
            break;
        case "download-file": {
            if (currentWork) {
                downloadURL(adapter.fileURL(currentWork.id, el.dataset.path || view.file));
                const trigger = owner.closest('[role="menu"]') && el.dataset.path
                    ? root.querySelector(`[data-file-command="${CSS.escape(el.dataset.path)}"] [data-action="file-menu"]`) : owner;
                if (trigger)
                    controlFeedback.set(trigger, new LocalizedMessage('download.startedBrowser'));
            }
            break;
        }
        case "settings-section":
            if (!validateConfigDraft())
                break;
            if (view.settingsTab !== el.dataset.tab)
                settingsSectionChoice++;
            view.settingsTab = el.dataset.tab;
            render();
            break;
        case "settings-folder":
            if (view.config) {
                const path = el.dataset.path;
                toggleFolder(skillDirectory(view.config).folders, path);
                render();
                root.querySelector(`[data-action="settings-folder"][data-path="${CSS.escape(path)}"]`)?.focus();
            }
            break;
        case "settings-skill":
            if (currentWork && view.config) {
                const directory = skillDirectory(view.config);
                if (directory.name === el.dataset.skill && settingsListedFiles(view.config, directory.name)) {
                    directory.collapsed = !directory.collapsed;
                    render();
                    break;
                }
                settingsSectionChoice++;
                await stay(loadSettingsSkill(currentWork, el.dataset.skill));
            }
            break;
        case "settings-file":
            if (currentWork && view.config) {
                settingsSectionChoice++;
                await stay(loadSettingsSkill(currentWork, settingsSkillName(view.config), el.dataset.path || undefined));
            }
            break;
        case "open-add-skill": {
            const work = current();
            if (!work || !view.config)
                break;
            view.addSkillSelected = [];
            view.addSkillDirectory = undefined;
            view.addSkillError = '';
            view.addSkillSubmitting = false;
            openModal("add-skill", { workId: work.id }, root.querySelector(focusKey(el)) ?? undefined);
            if (!adapter.catalog.skills.confirmed && !adapter.catalog.skills.loading)
                void adapter.checkCatalog().catch(() => undefined);
            break;
        }
        case "retry-catalog":
            await stay(adapter.checkCatalog());
            render();
            break;
        case "choose-skill-directory":
            root.querySelector("#skill-directory-input")?.click();
            break;
        case "confirm-add-skill": {
            const work = current();
            if (!work || !view.config || view.addSkillSubmitting)
                break;
            if (settingsWriteRecords(work.id).some(item => item.blocked && item !== record))
                throw new Error(t('settings.checkOriginalSave'));
            const directory = view.addSkillDirectory;
            const names = directory ? [directory.name] : view.addSkillSelected.slice();
            if (!names.length || (directory && view.addSkillError) || (directory && view.addSkillSelected.length))
                throw new Error(t('settings.skillDirectoryMixed'));
            if (record)
                settingsSaveEvidence.set(record, { workId: work.id, epoch: adapter.identityEpoch, patch: { addSkills: names }, importedDirectory: directory?.name });
            view.addSkillSubmitting = true;
            render();
            try {
                if (directory)
                    await stay(adapter.importWorkSkill(work.id, directory));
                else
                    await stay(adapter.addWorkSkills(work.id, names));
            }
            catch (error) {
                if (error instanceof ViewChanged)
                    throw error;
                const unknown = error instanceof DesktopError && ['RESULT_UNKNOWN', 'INVALID_RESPONSE'].includes(error.code);
                view.addSkillError = unknown ? t('settings.addSkillUnknown') : error instanceof Error ? error.message : String(error);
                throw error;
            }
            finally {
                view.addSkillSubmitting = false;
            }
            if (record) {
                record.successFeedback = 'owner';
                actions.confirm(record, new LocalizedMessage('settings.savedStateConfirmed'));
                // The dialog closes on confirmation; the surviving add control owns
                // any follow-up file-read failure.
                const addOwner = root.querySelector('[data-action="open-add-skill"]');
                if (addOwner) {
                    record.owner = addOwner;
                    record.anchor = focusKey(addOwner);
                }
            }
            for (const name of names)
                if (!view.config.skills.includes(name))
                    view.config.skills.push(name);
            applySettingsDraft(view.config, confirmSettingsPatch(settingsDraft(view.config), { addSkills: names }));
            rebaseSettingsConfiguration(work);
            view.addSkillSelected = [];
            view.addSkillDirectory = undefined;
            view.addSkillError = '';
            closeModal();
            if (record)
                await actions.refresh(record, () => loadSettingsSkill(work, names[0], 'SKILL.md'));
            else
                await loadSettingsSkill(work, names[0], 'SKILL.md');
            break;
        }
        case "remove-skill":
            if (view.config) {
                lastRemovedSkill = el.dataset.id;
                lastRemovedWorkId = currentWork?.id ?? '';
                view.config.skills = view.config.skills.filter((name) => name !== lastRemovedSkill);
                view.configDirty = settingsDraftDirty(settingsDraft(view.config), settingsFacts(currentWork?.config ?? view.config));
                render();
                focusSkillControl(root, '[data-action="undo-remove-skill"]');
            }
            break;
        case "undo-remove-skill":
            if (view.config && currentWork && lastRemovedWorkId === currentWork.id && currentWork.config.skills.includes(lastRemovedSkill) && !settingsRemovalSaving(currentWork.id, lastRemovedSkill) && !view.config.skills.includes(lastRemovedSkill)) {
                view.config.skills.push(lastRemovedSkill);
                view.configDirty = settingsDraftDirty(settingsDraft(view.config), settingsFacts(currentWork?.config ?? view.config));
                const restored = lastRemovedSkill;
                lastRemovedSkill = "";
                render();
                focusSkillControl(root, `[data-action="settings-skill"][data-skill="${CSS.escape(restored)}"]`);
            }
            break;
        case "save-config":
            await stay(saveConfig(record));
            break;
        case "discard-config":
            if (currentWork) {
                view.config = settingsConfiguration(currentWork.config);
                view.configWorkId = currentWork.id;
                view.configDirty = false;
                view.settingsSkill = view.config.skills?.[0] ?? "";
                view.settingsFile = "";
                lastRemovedSkill = "";
                if (view.settingsSkill)
                    await stay(loadSettingsSkill(currentWork, view.settingsSkill));
                else
                    render();
            }
            break;
        case "dirty-config-discard":
            view.configDirty = false;
            view.config = null;
            view.modal = "";
            await pendingNav?.();
            pendingNav = null;
            render();
            break;
        case "dirty-config-save":
            if (await stay(saveConfig(record))) {
                view.modal = "";
                await pendingNav?.();
                pendingNav = null;
                render();
            }
            break;
        case "apply-config":
            if (currentWork) {
                if (!currentWork.resourceChecked?.configuration || currentWork.config.pendingApply !== true || !configurationReadAllowsApply(currentWork.resourceErrors?.configuration))
                    throw new Error(t('common.notConfirmed'));
                const origin = ownedView(), epoch = adapter.identityEpoch;
                const op = await adapter.applyConfiguration(currentWork.id);
                if (epoch !== adapter.identityEpoch || record && !actions.current(record))
                    throw new ViewChanged();
                // The accepted object survives navigation; only opening its view is conditional.
                accept(op);
                if (origin !== ownedView())
                    throw new ViewChanged();
                render();
            }
            break;
        case 'refresh-packages':
            if (currentWork)
                await stay(adapter.loadPackages(currentWork.id));
            break;
        case "refresh-config":
            if (currentWork) {
                if (await stay(checkUnknownSettings(currentWork)))
                    break;
                await stay(adapter.loadConfiguration(currentWork.id));
                if (!settingsNeedGuard()) {
                    view.config = settingsConfiguration(currentWork.config);
                    view.configWorkId = currentWork.id;
                    const selected = settingsSkillName(view.config);
                    if (selected)
                        await stay(loadSettingsSkill(currentWork, selected));
                    else {
                        view.settingsSkill = "";
                        view.settingsFile = "";
                    }
                }
                else
                    rebaseSettingsConfiguration(currentWork);
                render();
            }
            break;
        case "clear-skills":
            if (view.config) {
                view.config.skills = [];
                view.configDirty = true;
                render();
            }
            break;
        case "check-catalog":
            await stay(adapter.checkCatalog());
            // Each failed catalog keeps its own reason and read-only recovery.
            break;
        case "skill-detail": {
            const trigger = root.querySelector('#settings-skill-actions');
            const menu = trigger?.closest('details');
            if (!trigger || !menu)
                break;
            menu.open = false;
            openModal(action, { id: el.dataset.id }, trigger);
            break;
        }
        case "package-detail":
            if (currentWork && !currentWork.accessRevoked)
                openModal(action, { id: el.dataset.id, workId: currentWork.id }, owner);
            break;
        case "refresh-package-detail":
            if (currentWork)
                await stay(adapter.loadPackages(currentWork.id));
            break;
        case "install-core-package":
        case "install-package": {
            const work = current();
            if (!work || action === 'install-core-package' && el.dataset.workId !== work.id)
                break;
            view.installSource = "";
            if (action === 'install-core-package')
                view.installType = 'Core';
            view.installName = action === 'install-core-package' ? el.dataset.id : adapter.getPackages()[0]?.name ?? "";
            packageFiles = [];
            openModal("install-package", { workId: work.id });
            break;
        }
        case "update-package":
            view.installName = el.dataset.id;
            view.installSource = "";
            packageFiles = [];
            openModal("install-package", {
                update: "true",
                updateTarget: el.dataset.id,
            });
            break;
        case "toggle-package":
            if (view.config) {
                const p = view.config.packages.find((p) => p.name === el.dataset.id);
                if (p) {
                    p.enabled = !p.enabled;
                    scheduleSettingsAutoSave({ kind: 'package', name: p.name });
                }
                view.configDirty = true;
                render();
            }
            break;
        case "remove-package":
            openModal("remove-package-confirm", { id: el.dataset.id });
            break;
        case "confirm-remove-package":
            if (currentWork) {
                accept(await stay(adapter.removePackage(currentWork.id, view.data.id)));
                if (!settingsNeedGuard())
                    view.config = null;
                closeModal();
            }
            break;
        case "choose-package-source":
            root
                .querySelector(view.installType === "ZIP"
                ? "#package-zip-input"
                : "#package-directory-input")
                ?.click();
            break;
        case "confirm-install":
            if (currentWork) {
                if (!packageSourceReady())
                    throw Error(t('package.chooseSourceError'));
                const name = view.data.updateTarget || (view.installType === 'Core' ? selectedCorePackage() : view.installSource);
                accept(await stay(adapter.installPackage(currentWork.id, name, `${view.installType}: ${view.installType === "Core" ? "current Core copy" : view.installSource}`, packageFiles, view.data.updateTarget)));
                if (!settingsNeedGuard())
                    view.config = null;
                closeModal();
            }
            break;
        case "import-agents":
        case "create-import-agents":
            root
                .querySelector(action === "create-import-agents" ? "#create-agents-input" : "#agents-input")
                ?.click();
            break;
        case "choose-work-file":
            root.querySelector("#work-file-input")?.click();
            break;
        case "check-inspection-import":
            await stay(adapter.checkInspectionImport());
            break;
        case "retry-inspection-cleanup":
            await stay(adapter.cleanupInspection(el.dataset.id));
            break;
        case "confirm-import":
            accept(await stay(adapter.importWork(view.importName.trim())));
            break;
        case 'export-logs':
            if (!adapter.state.signedIn || adapter.state.core.role !== 'admin')
                break;
            adapter.recoverLogExport();
            if (!adapter.logExport)
                adapter.startLogExport();
            openTaskInspector('log-export', {}, root.querySelector(focusReturn || ':not(*)') ?? undefined);
            break;
        case 'export-logs-again':
            if (activeTaskInspection()?.name === 'log-export')
                adapter.startLogExport();
            break;
        case 'retry-log-export':
            if (activeTaskInspection()?.name === 'log-export')
                adapter.retryLogExportSameKey();
            break;
        case 'check-log-export':
            if (activeTaskInspection()?.name === 'log-export') {
                // The adapter retains the error on the original result; never project it twice.
                await adapter.checkLogExport(false);
            }
            break;
        case 'download-log-export':
            if (activeTaskInspection()?.name === 'log-export' && adapter.logExport && logExportDownloadable(adapter.logExport))
                adapter.deliverLogExport();
            break;
        case 'export':
        case 'prepare-export':
            if (w)
                beginExport(w, false, record, menuEntryForWork(el, w.id));
            break;
        case 'show-export-progress': {
            const flow = exportFlows.get(el.dataset.id);
            if (flow && flow.identityEpoch === adapter.identityEpoch && flow.workId === el.dataset.workId)
                openExportFlow(flow);
            break;
        }
        case 'find-previous-export':
            if (w)
                openTaskInspector('export-recovery', { workId: w.id, flowId: exportFlows.forWork(w.id)?.id || '' });
            break;
        case 'view-snapshot': {
            const source = activeTaskInspection(), choice = taskChoice, epoch = adapter.identityEpoch;
            const snap = await stay(adapter.fetchSnapshot(el.dataset.id, true, el.dataset.workId));
            if (source !== activeTaskInspection() || choice !== taskChoice || epoch !== adapter.identityEpoch || !record?.owner?.isConnected || view.modal)
                throw new ViewChanged();
            openTaskInspector('export-recovery', { workId: snap.workId, snapshotId: snap.id, flowId: source?.data.flowId || exportFlows.forWork(snap.workId)?.id || '', returnToRail: 'true' }, record.owner);
            break;
        }
        case 'download-work': {
            const snap = adapter.getSnapshot(el.dataset.id);
            const owner = activeTaskInspection();
            if (!snap || owner?.name !== 'export-recovery' || snap.workId !== owner.data.workId)
                throw new Error(t('export.checkSnapshot'));
            openExportFlow(exportFlows.start(snap.workId, { mode: 'existing', snapshotId: snap.id }), record);
            break;
        }
        case 'check-export-flow': {
            const controls = exportFlows;
            await controls.check(el.dataset.id);
            break;
        }
        case 'pause-export-flow': {
            const controls = exportFlows;
            controls.pause(el.dataset.id);
            break;
        }
        case 'resume-export-flow': {
            const controls = exportFlows;
            await controls.resume(el.dataset.id);
            break;
        }
        case 'save-export-file': {
            const flowId = activeTaskInspection()?.data.flowId;
            const originalFlow = flowId ? exportFlows.get(flowId) : undefined;
            const delivered = await saveExportFile(el.dataset.id, {
                get identityEpoch() { return adapter.identityEpoch; },
                fetchSnapshot: id => stay(adapter.fetchSnapshot(id)),
                checkTransfer: id => stay(adapter.checkDownload(id)),
                currentSnapshot: id => adapter.getSnapshot(id),
                currentTransfer: id => adapter.downloads.get(id),
                deliver: url => downloadURL(url),
            });
            if (originalFlow)
                exportFlows.confirmDelivery(originalFlow.id, delivered.snapshotId, delivered.transferId, delivered.identityEpoch);
            break;
        }
        case 'check-download': {
            const id = el.dataset.id;
            await stay(adapter.checkDownload(id));
            const job = adapter.downloads.get(id);
            if (record && actions.current(record) && job?.ready)
                for (const original of actions.records.values()) {
                    if (original.kind === 'transfer' && original.work === record.work && original.action === 'download-work' && original.resource === id && original.businessId === job.transferId)
                        actions.review(original);
                }
            adapter.observeDownload(id);
            break;
        }
        case 'operation': {
            const id = el.dataset.id;
            const original = adapter.getOperation(id);
            const source = activeTaskInspection();
            const fromPackage = view.modal === 'package-detail' && owner.closest('#modal');
            const workId = fromPackage ? view.data.workId : source && el.dataset.taskChoice ? source.data.workId : undefined;
            if (workId && original && original.workId !== workId)
                throw new ViewChanged();
            openTaskInspector('operation', { id, ...(workId ? { workId } : {}) }, fromPackage ? owner : undefined);
            const task = activeTaskInspection();
            if (task?.name === 'operation' && (!original || original.terminalHint))
                await readInspectorOperation(task);
            break;
        }
        case 'pause-operation':
            adapter.pauseOperation(el.dataset.id);
            render();
            break;
        case 'resume-operation':
        case 'check-operation': {
            const task = el.dataset.taskChoice ? activeTaskInspection() : undefined;
            const op = task?.name === 'operation' ? await readInspectorOperation(task) : await stay(adapter.checkOperation(el.dataset.id));
            if (op) {
                if (action === 'resume-operation')
                    adapter.resumeOperation(op.id);
                else
                    reviewOperation(op, record);
            }
            break;
        }
        case 'lookup-snapshot': {
            const owner = activeTaskInspection();
            const workId = owner?.data.workId, query = owner?.query.trim();
            if (owner?.name !== 'export-recovery' || !workId || workId !== el.dataset.workId)
                throw new ViewChanged();
            const snap = await adapter.fetchSnapshot(query || '', true, workId);
            if (activeTaskInspection() !== owner || owner.query.trim() !== query || (record && !actions.current(record)))
                throw new ViewChanged();
            if (!snap)
                throw Error(t('export.snapshotMissing'));
            owner.data = { ...owner.data, snapshotId: snap.id };
            owner.error = '';
            render();
            break;
        }
    }
}
function joinPath(parent, name) {
    return (parent === "/" ? "" : parent) + "/" + name;
}
function validateName(name) {
    const result = name.trim();
    if (!validLocalName(result))
        throw Error(t('name.noPathSeparators'));
    return result;
}
function focusNameField(start, end) {
    const choice = modalChoice, epoch = adapter.identityEpoch;
    queueMicrotask(() => {
        if (choice !== modalChoice || epoch !== adapter.identityEpoch)
            return;
        const field = root.querySelector('#modal #form-name');
        if (!field)
            return;
        field.value = view.formName;
        field.focus({ preventScroll: true });
        field.setSelectionRange(start, end);
    });
}
/**
 * The Work name appears only after inspection succeeds. Focus it once for that
 * transfer, and never again: a later progress render must not take focus back
 * from a control the user moved to, and a replaced package owns its own focus.
 * Focus still sitting on the dialog itself, its close button or the package
 * picker is the dialog's own default, not a user decision.
 */
let importNameFocusedFor = '';
let importAwaitingName = false;
let importFocusInteracted = false;
const importFocusDefaults = ['close-modal', 'choose-work-file'];
function focusImportNameOnce() {
    const transfer = adapter.inspectionTransfer;
    if (!transfer || !adapter.inspection || importNameFocusedFor === transfer)
        return;
    const dialog = root.querySelector('#modal');
    const field = dialog?.querySelector('#import-name');
    if (!dialog || !field || !field.getClientRects().length || field.disabled)
        return;
    importNameFocusedFor = transfer;
    importAwaitingName = false;
    if (importFocusInteracted)
        return;
    const active = document.activeElement;
    const defaultFocus = active instanceof HTMLElement && importFocusDefaults.includes(active.dataset.action || '');
    if (active && active !== document.body && active !== root && active !== dialog && !defaultFocus)
        return;
    field.focus({ preventScroll: true });
}
// Ephemeral reading position for a single list-to-preview navigation.
let fileListReturn;
function clearFileTarget() {
    view.file = "";
    view.fileStatus = "idle";
    view.fileError = "";
    view.fileDraft = "";
    view.fileOriginal = "";
    view.fileBaseline = "";
    view.fileEditable = false;
    view.fileReread = null;
    view.fileUnprotected = false;
    view.fileWriteUncertain = false;
    filesRestoreNotice = "";
}
async function showDirectoryOrAncestor(w, start) {
    const original = start || "/";
    let path = original;
    for (;;) {
        try {
            await adapter.loadDirectory(w.id, path);
            view.path = path;
            break;
        }
        catch (error) {
            if (!missingFileTarget(error.httpStatus) || path === "/") {
                view.path = path;
                break;
            }
            path = parentDirectory(path);
        }
    }
    if (path !== original)
        filesRestoreNotice = t('files.folderUnavailableMoved', { path });
}
function applyFilePreview(f) {
    view.file = f.path;
    const text = f.preview?.kind === "text" ? f.preview.content : "";
    view.fileDraft = text;
    view.fileOriginal = text;
    view.fileEditable = f.preview?.kind === "text";
    view.fileBaseline = fileVersion(f.modified);
    view.fileReread = null;
    view.fileUnprotected = false;
    view.fileWriteUncertain = false;
    view.fileStatus = "ready";
    view.fileError = "";
}
async function openFile(w, path) {
    const key = viewKey(), epoch = adapter.identityEpoch, choice = ++fileChoice;
    // A retry or explicit reopen of the same editable target must not discard a
    // draft that the failed read never proved stale.
    const keepDraft = view.file === path && view.fileEditable && (dirty() || view.fileWriteUncertain || view.fileReread !== null);
    if (view.file !== path) {
        view.fileDraft = "";
        view.fileOriginal = "";
        view.fileBaseline = "";
        view.fileEditable = false;
        view.fileReread = null;
        view.fileUnprotected = false;
        view.fileWriteUncertain = false;
    }
    view.file = path;
    view.fileStatus = 'loading';
    view.fileError = '';
    render();
    try {
        await adapter.readFile(w.id, path);
        if (key !== viewKey() || epoch !== adapter.identityEpoch || choice !== fileChoice)
            throw new ViewChanged();
        const f = w.files.find((f) => f.path === path);
        if (!f)
            throw new DesktopError('FILE_NOT_FOUND', t('files.noLongerInWorkspace'), 404);
        if (f.kind === "directory") {
            fileListReturn = undefined;
            view.path = f.path;
            view.file = "";
            view.fileStatus = "idle";
            view.selected = [];
            return;
        }
        view.path = f.path.slice(0, f.path.lastIndexOf("/")) || "/";
        if (keepDraft) {
            view.fileReread = { ...f };
            view.fileStatus = "ready";
        }
        else
            applyFilePreview(f);
    }
    catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
            if (epoch !== adapter.identityEpoch || choice !== fileChoice || view.file !== path)
                throw new ViewChanged();
            // Work stop or an external cancel without a newer target: never keep
            // claiming the target is still loading.
            view.fileStatus = "unavailable";
            view.fileError = t('fileRead.interrupted');
            throw error;
        }
        if (key !== viewKey() || epoch !== adapter.identityEpoch || choice !== fileChoice)
            throw new ViewChanged();
        const status = error instanceof DesktopError ? error.httpStatus : undefined;
        view.fileStatus = missingFileTarget(status) ? "missing"
            : status && [401, 403, 502, 503, 504].includes(status) ? "unavailable" : "error";
        view.fileError = error instanceof Error ? error.message : String(error);
        if (!keepDraft)
            view.fileEditable = false;
        throw error;
    }
}
async function copy(owner, text, successMessage = new LocalizedMessage('clipboard.copied')) {
    const epoch = adapter.identityEpoch, origin = viewKey();
    const currentOwner = () => epoch === adapter.identityEpoch && origin === viewKey() && owner.isConnected;
    try {
        await navigator.clipboard.writeText(text);
        if (currentOwner())
            controlFeedback.set(owner, successMessage);
    }
    catch {
        if (currentOwner())
            controlFeedback.set(owner, new LocalizedMessage('clipboard.unavailable', { value: text }), 'error');
    }
}
function createFormOwnsFeedback(record) {
    return view.modal === 'new-work' && record.action === 'create-work' &&
        !!record.owner?.isConnected && !!record.owner.closest('#modal.modal-create');
}
function taskActionOwnsFeedback(record) {
    // The original button may have disappeared when the outcome was rendered.
    return !!record.anchor?.startsWith('#task-inspector ') && ['lookup-snapshot', 'view-snapshot', 'save-export-file', 'download-work', 'check-download', 'check-operation', 'resume-operation', 'check-export-flow', 'resume-export-flow', 'retry-known-operations', 'start-import-open'].includes(record.action || '');
}
function visibleActionRecord(record) {
    if (taskActionOwnsFeedback(record) && !record.pending)
        return false;
    if (view.modal === 'add-skill' && view.addSkillError && record.action === 'confirm-add-skill' && record.work === view.data.workId)
        return false;
    if (record.kind === 'configuration' && settingsFailureWithdrawn(record))
        return false;
    if (record.key.startsWith('file-input:') && record.kind === 'read' && (record.sourceContext !== viewKey() || !record.resource || fileSelections.get(record.resource) !== Number(record.key.split(':').at(-1))))
        return false;
    if (['save-config', 'dirty-config-save'].includes(record.action ?? '') && record.successFeedback === 'owner' && !record.pending && !record.error && !record.blocked && record.refresh !== 'failed')
        return false;
    if (record.action === 'save-config' && record.owner?.id === 'settings-status' && record.pending && !record.error && !record.blocked)
        return false;
    if (!record.pending && createFormOwnsFeedback(record) && (view.modalError || currentNameError()))
        return false;
    if (record.action === 'sign-in' && adapter.signInUnknown || record.action === 'retry-session' && startupSessionVisible())
        return false;
    if (record.action === 'create-work' && !createFormOwnsFeedback(record) || record.action === 'confirm-import' && !view.modal && !record.pending && !record.error)
        return false;
    if (record.kind === 'files' && !record.pending && (record.resultTone === 'unknown' || record.resultTone === 'error') && record.result && !record.error)
        return false;
    if (record.kind === 'files' && record.result && record.refresh === 'failed' && ['save-file', 'dirty-save'].includes(record.action || ''))
        return false;
    if (record.kind === 'configuration' && record.refresh === 'failed' && current()?.id === record.work && current()?.resourceErrors?.configuration && String(record.refreshErrorMessage?.() || record.refreshError) === String(current()?.resourceErrors?.configuration))
        return false;
    if (record.notificationProjection === 'chat-submission-owner' || record.notificationProjection === 'ledger-secondary')
        return false;
    if (['check-connection', 'retry-known-operations'].includes(record.action || '') && record.error)
        return false;
    if (record.action === 'pi-requests')
        return false;
    if (['refresh-pi-requests', 'next-pi-requests'].includes(record.action || ''))
        return !!requestList() && record.work === current()?.id && record.sourceContext === `requests:${requestList()?.serviceName}` && !record.error;
    if (['pi-request-detail', 'next-pi-evidence', 'cancel-pi-request', 'retry-pi-request'].includes(record.action || ''))
        return record.work === current()?.id && record.resource === `request:${activeRequests()?.detail?.id}` && !record.error;
    if (['send-message', 'retry-chat-submission'].includes(record.action || '') && record.businessId) {
        const work = adapter.getWork(record.work || '');
        if (work?.sessions.some(session => session.messages.some(m => m.runId === record.businessId || record.businessId === `submission:${m.submission?.key}` || m.submission?.previousKeys?.some(key => record.businessId === `submission:${key}`))))
            return false;
    }
    if (record.action === 'cancel-run' && !record.error && !record.blocked || record.action === 'recheck-run-history')
        return false;
    if (record.kind === 'service' && record.pending && !record.error && view.modal === 'service-details'
        && record.work === current()?.id && record.resource === `service:${view.data.serviceId}`
        && serviceControls.get(`${record.work}:${view.data.serviceId}`)?.phase === 'pending')
        return false;
    const operation = record.businessId && adapter.getOperation(record.businessId);
    if (route()[0] === 'works' && record.kind === 'lifecycle' && operation && ['succeeded', 'failed', 'superseded'].includes(operation.state) && !operation.observationError && !record.blocked && !record.pending && record.refresh !== 'failed' && record.refresh !== 'refreshing')
        return false;
    if (record.kind === 'read' && record.action === 'retry-works' && record.error && adapter.worksError)
        return false;
    if (record.kind === 'read' && record.action === 'open-source')
        return record.work === current()?.id && (record.sourceContext === `${view.tab}:${view.session}:${view.modal}` || view.tab === 'Files' && record.resource === view.file);
    if (record.kind === 'read' && ['tab-Files', 'refresh-files', 'file-path', 'open-file', 'open-source', 'retry-file-preview'].includes(record.action || '')) {
        if (record.work !== current()?.id || view.tab !== 'Files')
            return false;
        if (['file-path', 'open-file', 'open-source', 'retry-file-preview'].includes(record.action || ''))
            return record.resource === (view.file || view.path) || record.origin === (view.file || view.path);
        if (record.resource !== (view.file || view.path))
            return false;
        if (record.error && !view.file) {
            const directory = adapter.directories.get(`${record.work}:${view.path}`);
            return (directory ? directory.error : current()?.resourceErrors?.files) !== record.error;
        }
        return true;
    }
    if (record.kind === 'read' && ['sessions', 'select-session', 'retry-conversation', 'check-active-run'].includes(record.action || '')) {
        const work = current();
        if (record.work !== work?.id || record.action !== 'sessions' && record.resource !== view.session)
            return false;
        if (!record.error)
            return true;
        const error = record.action === 'check-active-run' ? adapter.activeRuns.get(work.id)?.error
            : record.action === 'sessions' ? work?.resourceErrors?.agent
                : work?.sessions.find(session => session.id === view.session)?.error || work?.resourceErrors?.agent;
        return error === record.error;
    }
    return !record.resource?.startsWith('service:') || record.resource === `service:${view.data.serviceId || (current() ? activeService(current())?.id : view.service)}${record.kind === 'service' ? '' : `:${view.port}`}`;
}
function actionObjectSlot(record) {
    const work = current();
    if (record.work && (record.work !== work?.id || work.accessRevoked))
        return null;
    if (record.action === 'sign-out')
        return root.querySelector('.auth-main');
    if (record.key.startsWith('file-input:') && record.sourceContext === viewKey() && record.resource && fileSelections.get(record.resource) === Number(record.key.split(':').at(-1))) {
        if (record.resource === 'agents-input')
            return root.querySelector('[data-config-feedback]');
        if (record.resource !== 'upload-input')
            return root.querySelector('#modal [data-action-status-slot]');
    }
    if (record.kind === 'files' && view.tab === 'Files' && route()[2] !== 'settings' && (view.file ? record.resource === view.file : record.origin === view.path))
        return root.querySelector('[data-files-feedback]');
    if (route()[2] === 'settings' && (record.kind === 'configuration' || record.action === 'refresh-config'))
        return root.querySelector('[data-config-feedback]');
    if (record.kind === 'read' && record.action === 'refresh-files' && view.tab === 'Files' && record.resource === (view.file || view.path))
        return root.querySelector('[data-files-feedback]');
    return null;
}
function observeCurrentPage() {
    const [area, id] = route(), w = adapter.getWork(id || '');
    const settings = route()[2] === 'settings';
    const showService = area === 'app' || area === 'work' && !settings && view.tab === 'Services' && view.layout !== 'chat-only';
    const panels = w ? workspacePanels.get(w.id) : undefined;
    const nav = activeRequests();
    const list = nav?.detail ? undefined : nav?.list;
    const showChat = area === 'work' && !nav && !settings && (!!activeRunInspection() || view.layout !== 'service-only'
        && (view.layout === 'chat-only' || view.tab === 'Chat' || (workspaceIsNarrow() ? !!panels?.narrowChat || view.layout === 'service-chat' : view.layout === 'service-chat' || !panels?.collapsed)));
    adapter.observePage(id || '', document.visibilityState === 'visible', showChat, showService && w ? activeService(w)?.name || '' : '', nav?.detail?.id || '', !!list, list?.serviceName || '', area === 'works');
}
let fileActionsContext = '';
let lastRemovedSkill = '';
let lastRemovedWorkId = '';
function fileActionsKey() { return `${adapter.identityEpoch}:${location.hash}:${view.tab}:${view.path}`; }
function closeFileActions(restore = false) {
    if (!fileActionsContext)
        return;
    fileActionsContext = '';
    render();
    if (restore)
        root.querySelector('#file-add-trigger')?.focus({ preventScroll: true });
}
function render() {
    if (requestNavigation && !activeRequests())
        requestNavigation = undefined;
    if (runInspection && !activeRunInspection())
        runInspection = undefined;
    if (globalPalette && (!ownsPalette() || !paletteAvailable()))
        closeGlobalPalette(false);
    // Keep the neutral placeholder under a newly opened overlay, then resolve it
    // when the overlay closes rather than changing the area beneath the user.
    if (!view.modal && !activeRequests() && !activeRunInspection() && pendingWorkArea?.resume) {
        const resume = pendingWorkArea.resume;
        pendingWorkArea.resume = undefined;
        resume();
    }
    if (view.modal === 'work-read-alert' && (view.data.workId !== current()?.id || !currentWorkReadFailure(current()))) {
        view.modal = '';
        lastFocus = null;
        modalChoice++;
    }
    renderedChatForm = undefined;
    if (fileActionsContext && (fileActionsContext !== fileActionsKey() || view.modal || view.selected.length && !filesUploadState() || !adapter.state.signedIn))
        fileActionsContext = '';
    if (current()?.id === selectionWorkId)
        rememberWork();
    observeCurrentPage();
    const active = document.activeElement;
    const activeKey = focusKey(active);
    const focusedRun = active?.closest('#run-inspector') ? activeRunInspection() : undefined;
    const focusedTask = active?.closest('#task-inspector') ? activeTaskInspection() : undefined;
    const settingsFocusChoice = chatSettingsContextCurrent() && active?.closest('#modal') ? modalChoice : undefined;
    const selection = active && "selectionStart" in active ? active.selectionStart : null;
    const selectionEnd = active && 'selectionEnd' in active ? active.selectionEnd : selection;
    const messages = root.querySelector("#messages");
    const scroll = messages?.scrollTop || 0;
    const readingAnchor = messages && !view.scrollPinned ? captureChatAnchor(messages) : undefined;
    if (!preserveChatReading && messages?.clientHeight && messages.dataset.readingKey)
        chatReading.set(messages.dataset.readingKey, { scroll, pinned: view.scrollPinned, anchor: readingAnchor });
    const modalScroll = root.querySelector(".modal-body, #modal > .desktop-dialog-body")?.scrollTop || 0;
    const r = route();
    if (inspector && (inspector.route !== location.hash || !adapter.state.signedIn || adapter.getWork(inspector.id)?.accessRevoked))
        inspector = undefined;
    if (taskInspection && !activeTaskInspection())
        taskInspection = undefined;
    updateRecentWorks();
    // One place decides the browser title (and <html lang>) from the current route.
    const titleWork = (r[0] === 'work' || r[0] === 'app') ? adapter.getWork(r[1]) : undefined;
    if (!adapter.state.signedIn || adapter.state.scenario === "cli-closed")
        applyDocumentTitle(t('doc.connect'));
    else if (r[0] === 'app')
        applyDocumentTitle(titleWork ? t('doc.app', { name: titleWork.name }) : t('doc.works'));
    else if (r[0] === 'work')
        applyDocumentTitle(titleWork ? r[2] === 'settings' ? t('doc.workSettings', { name: titleWork.name }) : t('doc.work', { name: titleWork.name }) : t('doc.works'));
    else
        applyDocumentTitle(t('doc.works'));
    if (workspaceReturn && (workspaceReturn.workId !== r[1] || !['work', 'app'].includes(r[0])))
        resetWorkspaceFocus();
    root.classList.toggle('workspace-page', ['work', 'app'].includes(r[0]) && !!current() && r[2] !== 'settings');
    root.dataset.layout = view.layout;
    root.classList.toggle('service-focused', view.layout !== 'workspace');
    root.classList.toggle('chat-focused', view.layout === 'chat-only');
    const gate = adapter.coreGate;
    const retainedCoreView = gate.blocked && lastAdmittedView === `${adapter.identityEpoch}:${location.hash}` && !!lastAdmittedHTML && ["work", "app"].includes(r[0]);
    let html = "";
    if (adapter.state.scenario === "cli-closed")
        html = `${topbar()}<main class="auth-main">${empty("terminal", adapter.hosted ? t('standalone.serverClosed') : t('standalone.desktopClosed'), adapter.hosted ? t('standalone.serverClosedBody') : t('standalone.desktopClosedBody'), "")}</main>`;
    else if (startupSessionVisible())
        html = startupShell({ logoUrl: '/desktop/piwork-logo.svg', message: t('startup.opening'),
            pending: adapter.state.sessionState === 'loading', error: adapter.state.sessionError,
            retry: { label: t('auth.retry'), action: 'retry-session' },
            home: { label: t('work.backToWorks'), href: '/' } });
    else if (!adapter.state.signedIn)
        html = signIn();
    else if (gate.blocked && !(r[0] === 'core' && canOpenCoreSettings()))
        html = retainedCoreView ? coreRecoveryHTML() : coreStartupPage();
    else if (r[0] === "app") {
        const w = adapter.getWork(r[1]);
        if (w) {
            view.service = r[2];
            view.port = Number(r[3]);
            html = `${workHeader(w, true)}<div class="standalone-label">${t('standalone.windowNote')}</div>${directoryWithInspector(`<main class="standalone-app">${!adapter.project(w).retainWorkspace ? `${view.layout !== 'workspace' ? `<div class="focus-unavailable"><b>${esc(w.name)}</b>${focusControls(w)}</div>` : ''}${workState(w)}` : services(w)}</main>`, taskInspectorMarkup() || (inspector?.id === w.id ? inspectorMarkup(w) : ''))}`;
        }
        else
            html = standaloneWorkUnavailable(r);
    }
    else if (r[0] === 'core') {
        html = canOpenCoreSettings() ? `<div id="core-settings-slot"><div id="core-settings-mount" data-ui-leaf></div>${coreSettingsError ? feedback(esc(coreSettingsError), 'error', btn(t('common.retry'), 'retry-core-settings', 'small')) : ''}</div>` : `${topbar()}<main class="auth-main">${empty('lock', t('work.unavailableTitle'), '', '')}</main>`;
    }
    else if (r[0] === "work") {
        const w = adapter.getWork(r[1]);
        html = w
            ? workPage(w)
            : workReadPending(r[1]) ? `${topbar()}<main class="work-loading">${readPlaceholder(t('work.loading'), 'service')}${btn(t('work.backToWorks'), 'back-works')}</main>` : `${topbar()}${empty("grid", workReadErrors.get(r[1])?.missing ? t('work.notFoundTitle') : t('work.unavailableTitle'), esc(workReadErrors.get(r[1])?.message || adapter.worksError || t('work.readAgainHint')), btn(t('common.retry'), "retry-work-read", "primary") + btn(t('work.backToWorks'), "back-works"))}`;
    }
    else
        html = works();
    const recoveryInspector = gate.blocked && adapter.state.signedIn ? taskInspectorMarkup() : '';
    if (recoveryInspector && !retainedCoreView && r[0] !== 'core')
        html = directoryWithInspector(html, recoveryInspector);
    if (!gate.blocked && activeTaskInspection() && r[0] === 'work' && !current())
        html = directoryWithInspector(`<div class="unavailable-work-main">${html}</div>`, taskInspectorMarkup());
    if (!gate.blocked && view.modal === 'chat-response-settings' && (!chatSettingsContextCurrent() || !html.includes('id="composer"'))) {
        if (pendingWebCommand && !pendingWebCommand.pair && ['model', 'thinking'].includes(pendingWebCommand.kind))
            pendingWebCommand = undefined;
        view.modal = '';
        view.modalError = '';
        view.modalNameError = null;
        focusReturn = '';
        lastFocus = null;
        modalChoice++;
    }
    // Action status nodes are reconciled by their owner; retain them without moving iframe ancestors.
    // The Import dialog renders its own cleanup retries so they stay actionable
    // above the modal backdrop; the page-level banner covers every other view.
    const pageCleanup = view.modal === 'import' ? '' : [...adapter.cleanupPending].map(([id, pending]) => feedback(`${esc(pending.message)} <code>${esc(id)}</code>`, "warning", btn(t('standalone.retryCleanup'), "retry-inspection-cleanup", "small", `data-id="${esc(id)}"`))).join('');
    const useShell = adapter.state.signedIn && adapter.state.scenario !== 'cli-closed' && !startupSessionVisible() && (!gate.blocked || (r[0] === 'core' && canOpenCoreSettings())) && r[0] !== 'app';
    if (useShell) {
        const directory = r[0] === 'works' ? projectWorks(adapter.state.works) : undefined;
        const work = r[0] === 'work' ? current() : undefined;
        const sidebar = directory ? directoryFilters(view.worksFilter, directory.counts, directory.total) : work ? `<a href="#/works">${icon('work', ICON.inline)} ${esc(t('works.directoryTitle'))}</a><div class="work-sidebar-name" title="${esc(work.name)}">${esc(work.name)}</div>${btn(`${icon('nav-services', ICON.control)}<span>${esc(t('work.tabServices'))}</span>`, 'tab-Services', `work-sidebar-action${!r[2] && view.tab === 'Services' ? ' active' : ''}`)}${btn(`${icon('nav-files', ICON.control)}<span>${esc(t('work.tabFiles'))}</span>`, 'tab-Files', `work-sidebar-action${!r[2] && view.tab === 'Files' ? ' active' : ''}`)}${btn(`${icon('settings', ICON.control)}<span>${esc(t('work.settings'))}</span>`, 'settings', `work-sidebar-action${r[2] === 'settings' ? ' active' : ''}`)}` : undefined;
        html = appShell(html, { navigation: t('shell.navigation'), open: t('shell.openSidebar'), close: t('shell.closeSidebar'), works: t('works.directoryTitle'), brand: esc(t('shell.brandWorks')), commands: t('globalCommands.title'), commandIcon: icon('search', ICON.control), panelIcon: icon('panel-left', ICON.control) }, shellExpanded, sidebar, work ? accountMenuMount : '');
    }
    if (!gate.blocked && adapter.state.signedIn && ['work', 'app'].includes(r[0]) && current()) {
        lastAdmittedHTML = html;
        lastAdmittedView = `${adapter.identityEpoch}:${location.hash}`;
    }
    if (retainedCoreView)
        html += alertMarkup('warning', `<span>${t('coreGate.title.' + gate.phase)} · ${t('coreGate.workspacePaused')}</span>${btn(t('coreGate.viewStatus'), 'connection', 'small')}${gate.phase !== 'recovering' ? btn(t('coreGate.checkAgain'), 'check-connection', 'small') : ''}${btn(t('work.backToWorks'), 'back-works', 'small')}<span id="recovery-account-command-mount" data-ui-leaf></span>`, {
            id: 'core-recovery-banner', classes: 'core-recovery-banner', icon: icon('alert', ICON.inline),
        });
    root.classList.toggle('inspecting-with-recovery', !!(retainedCoreView && recoveryInspector));
    if (retainedCoreView && recoveryInspector)
        html += `<aside id="core-recovery-inspector" class="directory-inspector">${recoveryInspector}</aside>`;
    reconcileHTML(root, `${html}${pageCleanup}${view.modal === 'stop-work' && !gate.blocked ? '<div id="stop-confirmation-mount" data-ui-leaf></div>' : view.modal && (!gate.blocked || ["connection", "switch-core", "dirty-file", "dirty-settings", "about-piwork"].includes(view.modal)) ? modalMarkup() : ""}<input type="file" id="chat-image-input" accept="image/png,image/jpeg,image/webp" multiple hidden><input type="file" id="upload-input" multiple hidden><input type="file" id="agents-input" accept=".md,.txt" hidden><input type="file" id="create-agents-input" accept=".md,.txt" hidden><input type="file" id="work-file-input" accept=".work" hidden><input type="file" id="package-zip-input" accept=".zip" hidden><input type="file" id="package-directory-input" webkitdirectory multiple hidden><input type="file" id="skill-directory-input" webkitdirectory multiple hidden>`);
    observeCanvas();
    syncCoreSettings();
    syncAgentCommandMenu(!gate.blocked);
    syncWorkCommandMenus(!gate.blocked);
    syncFileCommandMenus(!gate.blocked);
    syncAccountCommandMenu();
    syncStopConfirmation(!gate.blocked);
    syncFileDropOverlay();
    for (const child of [...root.children])
        if (child instanceof HTMLElement && !['modal', 'core-recovery-banner', 'core-recovery-inspector'].includes(child.id))
            child.inert = !!retainedCoreView;
    const dialog = root.querySelector('#modal');
    if (dialog)
        dialog.dataset.modalChoice = String(modalChoice);
    syncFeedbackRecovery();
    observeServiceFrames();
    renderActionStates(root, actions, location.hash, el => actionIntent(el), visibleActionRecord, actionObjectSlot);
    controlFeedback.render(root);
    for (const el of root.querySelectorAll('[data-history-image]'))
        if (!el.dataset.imageObserved) {
            el.dataset.imageObserved = 'true';
            imageObserver.observe(el);
        }
    if (!servicePreparationScheduled) {
        servicePreparationScheduled = true;
        queueMicrotask(() => { servicePreparationScheduled = false; prepareSelectedEntry(); });
    }
    applyWorkspaceSizing();
    resizeComposerEditor();
    for (const trigger of root.querySelectorAll('[data-action]')) {
        if (trigger.closest('[data-ui-leaf]'))
            continue;
        const name = overlayForAction(trigger.dataset.action || '');
        if (!anchoredOverlay(name) || trigger.closest('#modal'))
            continue;
        trigger.setAttribute('aria-haspopup', overlayRole(name) === 'menu' ? 'menu' : 'dialog');
        trigger.setAttribute('aria-expanded', String(view.modal === name && focusKey(trigger) === overlayAnchor));
        if (view.modal === name && focusKey(trigger) === overlayAnchor)
            trigger.setAttribute('aria-controls', 'modal');
        else
            trigger.removeAttribute('aria-controls');
    }
    // Reconciliation replaces transient placement styles; a focused or hovered
    // trigger must stay anchored even if a background read caused this render.
    repositionUiTip();
    if (dialog instanceof HTMLDialogElement) {
        syncDialogPresentation(dialog, nonmodalDialog());
        if (anchoredOverlay(view.modal))
            positionOverlay(dialog);
        if (!dialog.dataset.bound) {
            dialog.dataset.bound = "true";
            dialog.addEventListener("cancel", (e) => {
                e.preventDefault();
                closeModal();
            });
        }
        const body = dialog.querySelector(".modal-body, .desktop-dialog-body");
        if (body) {
            body.scrollTop = modalScroll;
            if (!body.dataset.sessionMenuScrollBound) {
                body.dataset.sessionMenuScrollBound = 'true';
                body.addEventListener('scroll', () => positionSessionRowMenu(dialog));
            }
        }
        positionSessionRowMenu(dialog);
    }
    if (activeKey) {
        const replacement = active?.isConnected ? active : root.querySelector(activeKey);
        if (replacement && replacement.getClientRects().length && !replacement.closest('[inert]') && replacement !== document.activeElement && (!dialog || nonmodalDialog() || dialog.contains(replacement))) {
            replacement.focus({ preventScroll: true });
            if (selection !== null &&
                replacement.setSelectionRange &&
                replacement.type !== "checkbox")
                try {
                    replacement.setSelectionRange(selection, selectionEnd ?? selection);
                }
                catch { }
        }
    }
    if (focusedTask && activeTaskInspection() === focusedTask && !view.modal && active &&
        (!active.isConnected || active.matches(':disabled') || !active.getClientRects().length) && document.activeElement === document.body)
        focusVisible('#task-inspector-title');
    if (focusedRun && activeRunInspection() === focusedRun && !dialog?.open && active
        && (!active.isConnected || !active.getClientRects().length || active.matches(':disabled, [aria-disabled="true"]:not([data-read-busy])'))
        && (document.activeElement === document.body || document.activeElement === active))
        focusVisible('#run-inspector-title');
    if (sessionInitialFocus && view.modal === 'sessions' && sessionInitialFocus.choice === modalChoice && document.activeElement === sessionInitialFocus.fallback) {
        const selected = root.querySelector('#modal [role=option][aria-selected=true]:not([disabled])');
        if (selected) {
            sessionInitialFocus = undefined;
            selected.focus({ preventScroll: true });
        }
    }
    // Disabling a focused control can move focus to BODY during reconciliation.
    // Use its prior owner; a later user focus or a different panel never belongs here.
    const settingsFocusLost = settingsFocusChoice === modalChoice && chatSettingsContextCurrent() && !!active &&
        (!active.isConnected || active.matches(':disabled') || !active.getClientRects().length) &&
        (document.activeElement === document.body || document.activeElement === root || document.activeElement === active);
    if (dialog && view.modal === 'chat-response-settings' && (overlayOpening || settingsFocusLost))
        focusChatSettings();
    if (dialog && view.modal === 'import')
        focusImportNameOnce();
    const next = root.querySelector("#messages");
    if (next) {
        const position = chatReading.get(next.dataset.readingKey || '');
        if (next.clientHeight) {
            view.scrollPinned = position?.pinned ?? view.scrollPinned;
            next.scrollTop = view.scrollPinned ? next.scrollHeight : position?.scroll ?? scroll;
            const reading = position?.anchor ?? readingAnchor;
            if (!view.scrollPinned)
                restoreChatAnchor(next, reading);
        }
        if (!next.dataset.scrollBound) {
            next.dataset.scrollBound = "true";
            next.addEventListener("scroll", () => {
                if (!next.clientHeight)
                    return;
                const pinned = next.scrollHeight - next.scrollTop - next.clientHeight < 70;
                view.scrollPinned = pinned;
                rememberChatPosition();
                if (pinned === !!root.querySelector('.back-latest')) {
                    view.scrollPinned = pinned;
                    const old = root.querySelector(".back-latest");
                    if (pinned)
                        old?.remove();
                    else if (!old) {
                        const b = document.createElement("button");
                        b.className = "button back-latest";
                        b.dataset.action = "scroll-bottom";
                        b.textContent = t('chat.backToLatest');
                        next.parentElement?.querySelector(".composer-wrap")?.prepend(b);
                    }
                }
            });
        }
    }
    updatePendingNotices();
}
function updatePendingNotices() {
    clearTimeout(pendingNoticeTimer);
    pendingNoticeTimer = undefined;
    let next = Infinity;
    for (const node of pendingAges.keys()) {
        if (!node.isConnected || !node.hasAttribute('data-pending-label')) {
            node.querySelector('.pending-wait-message')?.remove();
            pendingAges.delete(node);
        }
    }
    for (const node of root.querySelectorAll('[data-pending-label]')) {
        const label = node.dataset.pendingLabel;
        let age = pendingAges.get(node);
        if (!age || age.label !== label) {
            age = { label, started: Date.now() };
            pendingAges.set(node, age);
        }
        const remaining = age.started + 10000 - Date.now();
        if (remaining > 0) {
            next = Math.min(next, remaining);
            continue;
        }
        let notice = node.querySelector('.pending-wait-message');
        if (!notice) {
            notice = document.createElement('small');
            notice.className = node.tagName === 'BUTTON' ? 'pending-wait-message sr-only' : 'pending-wait-message';
            if (node.tagName === 'BUTTON')
                notice.setAttribute('role', 'status');
            node.append(notice);
        }
        notice.textContent = node.tagName === 'BUTTON' ? `${label} · ${t('pending.stillWaitingLong')}` : t('pending.stillWaitingLong');
    }
    if (Number.isFinite(next))
        pendingNoticeTimer = setTimeout(updatePendingNotices, next);
}
let splitDrag;
function finishSplitDrag(cancel = false) {
    const drag = splitDrag;
    splitDrag = undefined;
    if (!drag)
        return;
    if (cancel && drag.epoch === adapter.identityEpoch)
        workspacePanels.get(drag.workId).ratio = drag.ratio;
    if (drag.node.hasPointerCapture(drag.pointer))
        drag.node.releasePointerCapture(drag.pointer);
    root.classList.remove('resizing-workspace');
    applyWorkspaceSizing();
}
root.addEventListener('pointerdown', event => {
    const separator = event.target.closest('#workspace-splitter'), layout = separator?.parentElement, work = current();
    if (!separator || !layout || !work || event.button !== 0 || !event.isPrimary || splitGeometry(layout.clientWidth, workspacePanels.get(work.id).ratio).narrow)
        return;
    event.preventDefault();
    separator.focus();
    splitDrag = { pointer: event.pointerId, workId: work.id, epoch: adapter.identityEpoch, ratio: workspacePanels.get(work.id).ratio, node: separator, layout };
    separator.setPointerCapture(event.pointerId);
    root.classList.add('resizing-workspace');
});
root.addEventListener('pointermove', event => {
    const drag = splitDrag;
    if (!drag || event.pointerId !== drag.pointer)
        return;
    if (drag.epoch !== adapter.identityEpoch || drag.workId !== current()?.id || !drag.layout.isConnected) {
        finishSplitDrag();
        return;
    }
    const rect = drag.layout.getBoundingClientRect(), state = workspacePanels.get(drag.workId);
    rememberChatPosition();
    state.ratio = splitGeometry(rect.width, (event.clientX - rect.left) / (rect.width - 8)).ratio;
    applyWorkspaceSizing();
    restoreChatPosition();
});
root.addEventListener('pointerup', () => finishSplitDrag());
root.addEventListener('pointercancel', () => finishSplitDrag(true));
root.addEventListener('lostpointercapture', () => finishSplitDrag());
root.addEventListener('dblclick', event => { if (event.target.closest('#workspace-splitter') && current()) {
    workspacePanels.get(current().id).ratio = .7;
    applyWorkspaceSizing();
} });
root.addEventListener('keydown', event => {
    if (event.key === 'Escape' && splitDrag) {
        event.preventDefault();
        event.stopImmediatePropagation();
        finishSplitDrag(true);
        return;
    }
    if (event.target.id !== 'workspace-splitter' || !current())
        return;
    const layout = root.querySelector('.service-workspace'), state = workspacePanels.get(current().id);
    if (!layout)
        return;
    const next = keyboardSplit(event.key, event.shiftKey, layout.clientWidth, state.ratio);
    if (next === undefined)
        return;
    event.preventDefault();
    rememberChatPosition();
    state.ratio = next;
    applyWorkspaceSizing();
    restoreChatPosition();
});
window.addEventListener('resize', () => { if (splitDrag)
    finishSplitDrag(true); preserveChatReading = true; try {
    render();
}
finally {
    preserveChatReading = false;
} });
let outsideModalPointer;
root.addEventListener('pointerdown', event => {
    outsideModalPointer = undefined;
    const dialog = root.querySelector('#modal');
    if (anchoredOverlay(view.modal) || event.button !== 0 || !event.isPrimary || !dialog?.open || !canDismissLightModal(view.modal) ||
        !pointOutsideDialog({ x: event.clientX, y: event.clientY }, dialog.getBoundingClientRect()))
        return;
    outsideModalPointer = { pointer: event.pointerId, choice: modalChoice, epoch: adapter.identityEpoch, dialog };
});
root.addEventListener('pointercancel', () => { outsideModalPointer = undefined; });
root.addEventListener('pointerup', event => {
    const down = outsideModalPointer;
    outsideModalPointer = undefined;
    if (!down || down.pointer !== event.pointerId || down.choice !== modalChoice || down.epoch !== adapter.identityEpoch ||
        !down.dialog.isConnected || !down.dialog.open || !canDismissLightModal(view.modal) ||
        !pointOutsideDialog({ x: event.clientX, y: event.clientY }, down.dialog.getBoundingClientRect()))
        return;
    closeModal();
});
let overlayPointer;
function outsideAnchoredOverlay(target) {
    return target instanceof Element && !target.closest('#modal') && !target.closest(overlayAnchor || '#modal');
}
root.addEventListener('pointerdown', event => {
    if (view.modal === 'import' && importAwaitingName && event.target.closest('#modal'))
        importFocusInteracted = true;
    if (anchoredOverlay(view.modal) && event.button === 0 && event.isPrimary) {
        overlayPointer = { pointer: event.pointerId, choice: modalChoice, epoch: adapter.identityEpoch, outside: outsideAnchoredOverlay(event.target) };
    }
});
window.addEventListener('pointerup', event => {
    const down = overlayPointer;
    overlayPointer = undefined;
    if (down && down.pointer === event.pointerId && down.choice === modalChoice && down.epoch === adapter.identityEpoch &&
        down.outside && outsideAnchoredOverlay(event.target) && anchoredOverlay(view.modal))
        dismissAnchoredOverlay();
});
window.addEventListener('pointercancel', () => { overlayPointer = undefined; });
window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && anchoredOverlay(view.modal) && event.target instanceof Node && !root.contains(event.target)) {
        event.preventDefault();
        closeModal();
    }
});
root.addEventListener('keydown', event => {
    if (view.modal === 'import' && importAwaitingName && event.key === 'Tab')
        importFocusInteracted = true;
});
root.addEventListener('focusin', event => {
    if (!overlayOpening && !overlayPointer && anchoredOverlay(view.modal) && outsideAnchoredOverlay(event.target))
        dismissAnchoredOverlay();
});
window.addEventListener('blur', () => { if (anchoredOverlay(view.modal) && document.activeElement instanceof HTMLIFrameElement)
    dismissAnchoredOverlay(); });
root.addEventListener('scroll', event => {
    const dialog = root.querySelector('#modal');
    // Internal scroll does not move the external anchor. Measuring a temporary
    // unconstrained height here would clamp the body's scroll offset back to zero.
    if (!dialog || !anchoredOverlay(view.modal) || event.target instanceof Node && dialog.contains(event.target))
        return;
    positionOverlay(dialog);
}, true);
root.addEventListener('pointerdown', event => {
    if (fileActionsContext && !event.target.closest('.file-add-anchor'))
        closeFileActions();
});
root.addEventListener('focusin', event => {
    if (fileActionsContext && !event.target.closest('.file-add-anchor'))
        closeFileActions();
});
root.addEventListener('keydown', event => {
    if (!fileActionsContext || !event.target.closest('.file-add-anchor'))
        return;
    if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeFileActions(true);
        return;
    }
    const options = [...root.querySelectorAll('#file-actions [role=menuitem]')];
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) && options.length) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const index = options.indexOf(document.activeElement);
        options[event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length]?.focus();
    }
});
root.addEventListener('keydown', event => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key))
        return;
    const tab = event.target.closest('.settings-tabs [role="tab"]');
    if (!tab)
        return;
    const tabs = [...tab.parentElement.querySelectorAll('[role="tab"]:enabled')];
    const index = tabs.indexOf(tab);
    if (index < 0)
        return;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length;
    event.preventDefault();
    tabs[next]?.focus();
});
root.addEventListener('keydown', event => {
    const target = event.target;
    const menu = target.closest('.skill-menu');
    if (!menu)
        return;
    const summary = menu.querySelector('summary');
    const items = [...menu.querySelectorAll('[role=menuitem]')].filter(item => !item.hasAttribute('disabled'));
    const focus = (node) => {
        event.preventDefault();
        event.stopImmediatePropagation();
        node?.focus();
    };
    if (target === summary) {
        if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
            menu.open = true;
            focus(items[0]);
        }
        else if (event.key === 'ArrowUp') {
            menu.open = true;
            focus(items.at(-1));
        }
        else if (event.key === 'Escape' && menu.open) {
            menu.open = false;
            focus(summary);
        }
        return;
    }
    if (!target.matches('[role=menuitem]'))
        return;
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        const index = items.indexOf(target);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        focus(items[next]);
    }
    else if (event.key === 'Escape') {
        menu.open = false;
        focus(summary);
    }
    else if (event.key === 'Tab') {
        menu.open = false;
    }
});
root.addEventListener('toggle', event => {
    const menu = event.target;
    if (menu.matches?.('.skill-menu'))
        menu.querySelector('summary')?.setAttribute('aria-expanded', String(menu.open));
}, true);
root.addEventListener("click", (e) => {
    const requestFile = e.target.closest('#request-inspector a.chat-file-link');
    if (requestFile && !e.defaultPrevented && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && !requestFile.closest('[inert]')) {
        e.preventDefault();
        const epoch = adapter.identityEpoch;
        void dispatchAction(requestFile, record => handleAction('open-source', requestFile, record), actionIntent(requestFile, 'open-source')).catch(error => controlError(requestFile, epoch, error));
        return;
    }
    const el = e.target.closest("[data-action]");
    if (el?.closest('#core-settings-mount') || (el?.closest('#desktop-sidebar-slot') && !['filter-works', 'tab-Services', 'tab-Files', 'settings'].includes(el.dataset.action || '')))
        return;
    if (el?.closest('#account-command-mount, #recovery-account-command-mount, #agent-command-mount, #stop-confirmation-mount, [data-work-command]'))
        return;
    if (!el || el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true" || el.closest('[inert]'))
        return;
    if (el instanceof HTMLAnchorElement && el.dataset.action === 'open-work') {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0)
            return;
        e.preventDefault();
    }
    if (anchoredOverlay(view.modal) && !el.closest('#modal') && focusKey(el) === overlayAnchor && overlayForAction(el.dataset.action || '') === view.modal) {
        closeModal();
        return;
    }
    const menuCommand = overlayRole(view.modal) === 'menu' && !!el.closest('#modal');
    const menuChoice = modalChoice;
    let menuFailed = false;
    if (el.closest('#file-actions')) {
        fileActionsContext = '';
        root.querySelector('#file-add-trigger')?.focus({ preventScroll: true });
    }
    if (["select-session", "new-session"].includes(el.dataset.action || ""))
        imageSelection++;
    // A background menu click owns its anchor, not the drawer's previous trigger.
    if (overlayRole(overlayForAction(el.dataset.action || '')) === 'menu' && !el.closest('#modal')) {
        const trigger = el.isConnected ? el : root.querySelector(focusKey(el));
        trigger?.focus({ preventScroll: true });
    }
    if (!view.modal)
        focusReturn = focusKey(el);
    const origin = viewKey(), epoch = adapter.identityEpoch, taskAtClick = el.closest('#task-inspector') ? activeTaskInspection() : undefined, taskAtEntry = taskChoice;
    const dialogAtClick = el.closest('#modal');
    if (taskAtClick && ['lookup-snapshot', 'view-snapshot', 'save-export-file', 'download-work'].includes(el.dataset.action || ''))
        taskAtClick.error = '';
    const submittedName = view.modal === 'new-work' && el.dataset.action === 'create-work' ? view.createName.trim()
        : view.modal === 'import' && el.dataset.action === 'confirm-import' ? view.importName.trim() : undefined;
    void dispatchAction(el).catch((error) => {
        if (error instanceof ViewChanged || origin !== viewKey() || epoch !== adapter.identityEpoch)
            return;
        menuFailed = menuCommand;
        if (view.modal === 'add-skill' && el.dataset.action === 'confirm-add-skill' && view.addSkillError)
            return;
        if (taskAtClick) {
            if (activeTaskInspection() !== taskAtClick || taskChoice !== taskAtEntry)
                return;
            // An interrupted transfer read is already shown by the original transfer.
            const retainedTransferError = el.dataset.action === 'check-download' && adapter.downloads.get(el.dataset.id || '')?.observationError;
            const retainedImportStartError = el.dataset.action === 'start-import-open' && importStarts.get(taskAtClick.data.id)?.error;
            if (!retainedTransferError && !retainedImportStartError)
                taskAtClick.error = describeError(error);
            render();
        }
        else if (view.modal && dialogAtClick?.isConnected) {
            if (el.dataset.action === 'check-connection')
                return; // The Connection body owns the same error.
            const nameConflict = submittedName !== undefined && error instanceof DesktopError && error.code === 'WORK_NAME_CONFLICT';
            view.modalNameError = nameConflict ? { name: submittedName, message: error.message } : null;
            view.modalError = nameConflict ? currentNameError() ? '' : t('name.requestRejected', { name: submittedName, detail: error.message })
                : error instanceof Error ? error.message : String(error);
            render();
            if (currentNameError())
                root.querySelector(`#${view.modal === 'import' ? 'import-name-error' : 'create-name-error'}`)?.scrollIntoView({ block: 'nearest' });
        }
        else if (!el.closest('#request-inspector') && !['download-work', 'refresh-files', 'file-path', 'open-source', 'select-session', 'retry-conversation', 'check-active-run'].includes(el.dataset.action || ''))
            controlError(el, epoch, error);
    }).finally(() => {
        if (menuCommand && !menuFailed && modalChoice === menuChoice && overlayRole(view.modal) === 'menu' && !(el.dataset.action === 'language' && languagePicker.isSubmenu))
            closeModal();
        else
            render();
    });
});
registerUiTips();
root.addEventListener('submit', event => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !form.hasAttribute('data-chat-form'))
        return;
    event.preventDefault();
    const w = current();
    const declaration = renderedChatForm;
    const source = w && chatFormSource(w, view.session);
    const button = form.querySelector('button[type="submit"]');
    if (!form.isConnected || !button || !source?.canSend || !declaration || source.id !== form.id
        || source.id !== declaration.source.id || source.text !== declaration.source.text || form.closest('[inert]'))
        return;
    const answer = chatFormMessage(declaration.fields, readChatForm(form));
    if (!answer.text) {
        const field = form.querySelectorAll('fieldset')[answer.missing ?? 0]?.querySelector('input,textarea');
        field?.setCustomValidity(t(answer.missing === undefined ? 'chat.formEmpty' : 'chat.formAnswerRequired'));
        field?.reportValidity();
        return;
    }
    const snapshot = answer.text;
    const epoch = adapter.identityEpoch;
    void dispatchAction(button, async (record) => {
        // Use the ordinary text path and the form's Session. The composer draft
        // and any attached images belong to its separate Send action.
        const sending = adapter.send(source.workId, source.sessionId, snapshot, false, 'text');
        const submissionKey = adapter.chatSubmissions.get(source.workId)?.key;
        if (record && submissionKey) {
            record.businessId = `submission:${submissionKey}`;
            record.notificationProjection = 'chat-submission-owner';
        }
        const runId = await sending;
        retainAcceptedChatRun(source.workId, source.sessionId, runId, epoch);
        if (chatFormDrafts.get(source.draftKey)?.id === source.id)
            chatFormDrafts.delete(source.draftKey);
        if (record) {
            record.businessId = runId;
            record.successFeedback = 'owner';
        }
    }, actionIntent(button, 'send-message')).catch(() => undefined).finally(render);
});
root.addEventListener("input", (e) => {
    if (e.target.closest('#core-settings-slot, #desktop-sidebar-slot'))
        return;
    const input = e.target;
    const form = input.closest('[data-chat-form]');
    const formSource = renderedChatForm?.source;
    if (form && form.id === formSource?.id) {
        chatFormDrafts.set(formSource.draftKey, { id: form.id, answers: readChatForm(form) });
        for (const field of form.querySelectorAll('input,textarea'))
            field.setCustomValidity('');
        return;
    }
    const value = input.value;
    if (["create-name", "create-agents"].includes(input.id))
        createDraft.edit();
    switch (input.id) {
        case "search":
            view.search = value;
            render();
            break;
        case "settings-skill-search":
            view.skillSearch = value;
            render();
            break;
        case "auth-core":
            view.coreAddress = value;
            break;
        case 'auth-account':
            view.authAccount = value;
            break;
        case "create-name":
            view.createName = value;
            clearNameFieldError();
            break;
        case 'session-name': {
            view.formName = value;
            const save = root.querySelector('[data-action="save-session-name"]');
            if (save)
                save.disabled = !value.trim();
            break;
        }
        case "create-agents":
            view.createAgents = value;
            break;
        case "composer": {
            const work = current();
            if (work) {
                textDraftRevisions.set(draftKey(work), (textDraftRevisions.get(draftKey(work)) || 0) + 1);
                view.drafts[draftKey(work)] = value;
                view.commandCaret = input.selectionStart ?? value.length;
                view.commandIndex = 0;
                render();
            }
            break;
        }
        case "note-title":
            view.noteTitle = value;
            break;
        case "note-body":
            view.noteBody = value;
            break;
        case "file-editor":
            view.fileDraft = value;
            render();
            break;
        case "form-name":
            view.formName = value;
            break;
        case "agents-editor":
            if (view.config) {
                view.config.agents = value;
                scheduleSettingsAutoSave({ kind: 'agents' });
                view.configDirty = settingsDraftDirty(settingsDraft(view.config), settingsFacts(current()?.config ?? view.config));
                render();
            }
            break;
        case "skill-file-editor":
            if (view.config) {
                const skillName = settingsSkillName(view.config), path = settingsFilePath(view.config, skillName);
                applySettingsDraft(view.config, editSettingsFile(settingsDraft(view.config), skillName, path, value));
                scheduleSettingsAutoSave({ kind: 'skill-file', skillName, path });
                view.configDirty = settingsDraftDirty(settingsDraft(view.config), settingsFacts(current()?.config ?? view.config));
                render();
            }
            break;
        case "install-source":
            view.installSource = value;
            render();
            break;
        case "import-name":
            view.importName = value;
            clearNameFieldError();
            break;
        case 'snapshot-query': {
            const task = activeTaskInspection();
            if (task?.name === 'export-recovery') {
                task.query = value;
                task.error = '';
            }
            break;
        }
    }
});
root.addEventListener("change", (e) => {
    if (e.target.closest('#core-settings-slot, #desktop-sidebar-slot'))
        return;
    const input = e.target;
    // Chat images have their own validation and identity-bound draft handler.
    if (input.id === 'chat-image-input')
        return;
    const value = input.value;
    const checked = input.checked;
    if (input.dataset.createSkill || input.dataset.createPackage || ["create-skill-mode", "create-package-mode"].includes(input.id))
        createDraft.edit();
    if (input.dataset.retrySource && fileAttempt) {
        if (checked)
            fileAttempt.selected.add(input.dataset.retrySource);
        else
            fileAttempt.selected.delete(input.dataset.retrySource);
        render();
    }
    const w = current();
    if (input.dataset.addSkill) {
        const name = input.dataset.addSkill;
        view.addSkillSelected = checked ? [...new Set([...view.addSkillSelected, name])] : view.addSkillSelected.filter(item => item !== name);
        if (checked) {
            view.addSkillDirectory = undefined;
            view.addSkillError = '';
        }
        render();
        return;
    }
    if (input.id === 'pi-service-filter' && w) {
        const list = requestList();
        if (!list)
            return;
        list.serviceName = value;
        const body = requestBody();
        if (body)
            body.scrollTop = 0;
        void dispatchAction(input, record => readRequestPage(w.id, value, record), actionIntent(input, 'refresh-pi-requests')).catch(() => {
            // The page owns read failures; stale views stay silent.
        });
        render();
    }
    if (input.dataset.fileSelect) {
        view.selected = checked
            ? [...view.selected, input.dataset.fileSelect]
            : view.selected.filter((p) => p !== input.dataset.fileSelect);
        render();
    }
    if (input.dataset.skill && view.config) {
        view.config.skills = checked
            ? [...view.config.skills, input.dataset.skill]
            : view.config.skills.filter((x) => x !== input.dataset.skill);
        view.configDirty = true;
        render();
    }
    if (input.dataset.createSkill) {
        view.createSkills = checked
            ? [...view.createSkills, input.dataset.createSkill]
            : view.createSkills.filter((x) => x !== input.dataset.createSkill);
        render();
    }
    if (input.dataset.createPackage) {
        view.createPackages = checked
            ? [...view.createPackages, input.dataset.createPackage]
            : view.createPackages.filter((x) => x !== input.dataset.createPackage);
        render();
    }
    switch (input.id) {
        case "include-identity":
            view.includeIdentity = checked;
            render();
            break;
        case "service-select":
            serviceChoice++;
            view.serviceOpenError = "";
            view.service = value;
            view.port = w?.services.find((s) => s.id === value)?.ports[0] || 3000;
            if (w && view.port)
                void adapter.ensureServiceEntry(w.id, view.service, view.port).catch(() => undefined);
            render();
            break;
        case "port-select": {
            const service = w && (route()[0] === 'app' ? w.services.find(item => item.id === route()[2]) : activeService(w));
            const port = Number(value);
            if (!w || !service || service.id !== input.dataset.serviceId || !service.ports.includes(port) || !adapter.project(w).usable || !service.enabled || service.observed !== 'Ready')
                break;
            serviceChoice++;
            view.serviceOpenError = "";
            view.service = service.id;
            view.port = port;
            if (route()[0] === 'app') {
                history.replaceState(null, '', `#/app/${encodeURIComponent(w.id)}/${encodeURIComponent(service.id)}/${port}`);
                lastRoute = location.hash;
            }
            void adapter.ensureServiceEntry(w.id, service.id, port).catch(() => undefined);
            render();
            break;
        }
        case "create-skill-mode":
            view.createSkillMode = value;
            render();
            break;
        case "create-package-mode":
            view.createPackageMode = value;
            render();
            break;
        case "form-destination":
            view.formDestination = value;
            view.formOverwrite = false;
            render();
            break;
        case "install-type":
            view.installType = value;
            view.installSource = "";
            packageFiles = [];
            render();
            break;
        case "install-name":
            view.installName = value;
            render();
            break;
        case "delete-confirm": {
            view.deleteConfirmed = checked;
            const b = root.querySelector('[data-action="confirm-delete"]');
            if (b)
                b.disabled = !checked;
            break;
        }
    }
    if (input instanceof HTMLInputElement && input.type === "file") {
        const selection = ++selectionRequest;
        fileSelections.set(input.id, selection);
        const upload = input.id === 'upload-input';
        const origin = viewKey(), epoch = adapter.identityEpoch;
        const launcher = { 'upload-input': 'file-add', 'agents-input': 'import-agents', 'create-agents-input': 'create-import-agents', 'work-file-input': 'choose-work-file', 'package-zip-input': 'choose-package-source', 'package-directory-input': 'choose-package-source', 'skill-directory-input': 'choose-skill-directory' };
        const owner = root.querySelector(`[data-action="${launcher[input.id]}"]`) || undefined;
        const intent = { key: `file-input:${w?.id || 'local'}:${input.id}:${selection}`, action: input.id, kind: upload ? 'files' : 'read', work: w?.id, resource: input.id,
            label: upload ? t('actions.checkingUploadTargets') : t('actions.readingSelectedFile'), target: `${w?.name || (adapter.hosted ? t('target.server') : t('target.localCli'))} · ${input.files?.[0]?.name || t('target.selectedFiles')}`, anchor: `[data-action="${launcher[input.id]}"]`, owner, origin: upload ? view.path : undefined, sourceContext: origin, view: location.hash };
        void dispatchAction(input, record => handleFiles(input, record), intent).catch((err) => {
            if (err instanceof ViewChanged || epoch !== adapter.identityEpoch || origin !== viewKey() || selection !== fileSelections.get(input.id))
                return;
            if (view.modal && !(input.id === 'work-file-input' && adapter.transferProgress?.error)) {
                view.modalError = describeError(err);
                render();
            }
        });
    }
});
async function submitFilesUpload(files, selected, valid, record) {
    const w = current(), epoch = adapter.identityEpoch;
    if (!w || selected.epoch !== epoch || selected.workId !== w.id || selected.directory !== view.path)
        throw new Error(t('upload.targetChangedDetailed'));
    pendingUploadTarget = selected;
    const directory = selected.directory, targets = files.map(file => ({ source: joinPath(directory, file.name) }));
    assertFileAdmission(w.id, targets);
    const rows = await adapter.upload(w.id, directory, files);
    if (epoch !== adapter.identityEpoch)
        throw new ViewChanged();
    const results = retainFileResults(w.id, targets, rows, record);
    confirmFileAttempt(record, results);
    if (record)
        void actions.refresh(record, () => adapter.loadDirectory(w.id, directory));
    if (!valid())
        throw new ViewChanged();
    pendingUploadFiles = files.filter(file => results.some(result => result.path.endsWith("/" + file.name) && result.status !== "succeeded"));
    if (pendingUploadFiles.length) {
        openModal("upload-overwrite");
        modalTransfers = results;
    }
    render();
}
async function handleFiles(input, record) {
    const key = viewKey(), selection = fileSelections.get(input.id), epoch = adapter.identityEpoch;
    const valid = () => key === viewKey() && selection === fileSelections.get(input.id) && epoch === adapter.identityEpoch;
    const files = Array.from(input.files || []);
    if (!files.length)
        return;
    const w = current();
    if (input.id === "upload-input") {
        const selected = uploadPickerTarget;
        uploadPickerTarget = undefined;
        if (!selected)
            throw new Error(t('upload.targetChangedDetailed'));
        await submitFilesUpload(files, selected, valid, record);
    }
    else if (input.id === "work-file-input") {
        if (!files[0].name.endsWith(".work"))
            throw Error(t('import.chooseWorkExtension'));
        // A replacement package starts its own naming attempt; the previous name
        // belongs to the transfer that is being abandoned.
        view.importName = '';
        view.modalNameError = null;
        importAwaitingName = true;
        importFocusInteracted = false;
        const transfer = await adapter.inspectWork(files[0]);
        if (!transfer || transfer !== adapter.inspectionTransfer)
            return;
        view.inspectFilename = files[0].name;
        view.inspected = true;
        view.inspectActual = true;
        render();
    }
    else if (input.id === "skill-directory-input") {
        if (!valid())
            throw new ViewChanged();
        const selection = skillDirectorySelection(files);
        view.addSkillDirectory = selection.directory;
        view.addSkillSelected = [];
        view.addSkillError = selection.problem ? t(`settings.skillDirectoryProblem.${selection.problem}`) : '';
        render();
    }
    else if (input.id === "package-zip-input" ||
        input.id === "package-directory-input") {
        packageFiles = files;
        view.installSource =
            files.length > 1
                ? t('package.localDirectoryFiles', { count: files.length })
                : files[0].name;
        render();
    }
    else {
        if (files[0].size > 1048576)
            throw Error(t('configImport.tooLarge'));
        let text;
        try {
            text = new TextDecoder("utf-8", { fatal: true }).decode(await files[0].arrayBuffer());
        }
        catch {
            if (!valid())
                throw new ViewChanged();
            throw Error(t('configImport.notUtf8'));
        }
        if (!valid())
            throw new ViewChanged();
        if (input.id === "create-agents-input") {
            createDraft.edit();
            view.createAgents = text;
        }
        else if (view.config) {
            view.config.agents = text;
            importedAgentsDrafts.add(view.config);
            for (const [key, item] of autoSettingsQueue)
                if (item.draft === view.config && item.target.kind === 'agents')
                    autoSettingsQueue.delete(key);
            view.configDirty = true;
        }
        render();
    }
}
root.addEventListener("compositionstart", () => {
    composition = true;
});
root.addEventListener("compositionend", () => {
    composition = false;
    if (autoSettingsQueue.size) {
        clearTimeout(autoSettingsTimer);
        autoSettingsTimer = setTimeout(() => void drainSettingsAutoSave(), 600);
    }
});
root.addEventListener("keydown", (e) => {
    // A Radix dialog or menu can consume Escape before it reaches this shell.
    if (e.key === 'Escape' && e.defaultPrevented)
        return;
    if (e.target.closest('#core-settings-slot, #desktop-sidebar-slot'))
        return;
    const dialog = root.querySelector("#modal");
    const sessionMenu = e.target.closest('.session-row-menu');
    if (dialog?.open && sessionMenu) {
        if (e.key === 'Escape' && !e.isComposing && !composition) {
            e.preventDefault();
            e.stopPropagation();
            const id = view.data.sessionMenu;
            view.data.sessionMenu = '';
            render();
            root.querySelector(`[data-action="toggle-session-menu"][data-session="${CSS.escape(id || '')}"]`)?.focus({ preventScroll: true });
            return;
        }
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
            const items = [...sessionMenu.querySelectorAll('[role=menuitem]:not([disabled])')], index = items.indexOf(document.activeElement), next = menuDestination(e.key, index, items.length);
            if (next >= 0) {
                e.preventDefault();
                items[next]?.focus();
            }
            return;
        }
    }
    if (dialog?.open && view.modal === 'session-rename' && e.target.id === 'session-name' && e.key === 'Enter') {
        if (!e.isComposing && !composition && e.keyCode !== 229) {
            e.preventDefault();
            dialog.querySelector('[data-action="save-session-name"]:not([disabled])')?.click();
        }
        return;
    }
    if (dialog?.open && e.target.id === 'form-name' && e.key === 'Enter' &&
        (view.modal === 'new-folder' || view.modal === 'file-transfer' && view.data.transfer === 'rename')) {
        e.preventDefault();
        const action = view.modal === 'new-folder' ? 'confirm-folder' : 'confirm-transfer';
        const button = dialog.querySelector(`[data-action="${action}"]`);
        const intent = button && actionIntent(button);
        if (button && canSubmitName({ modal: view.modal, transfer: view.data.transfer, targetId: 'form-name', key: e.key, keyCode: e.keyCode,
            composing: composition, isComposing: e.isComposing, name: view.formName, enabled: !button.disabled,
            busy: button.getAttribute('aria-busy') === 'true', blocked: !!intent && !!actions.conflict(intent), overwrite: view.formOverwrite }))
            button.click();
        return;
    }
    const launcher = e.target.closest('[data-action]');
    if (!dialog?.open && launcher && overlayRole(launcher.dataset.action || '') === 'menu' && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault();
        launcher.click();
        if (e.key === 'ArrowUp')
            [...root.querySelectorAll('#modal [role=menuitem],#modal [role=menuitemradio]')].filter(node => !node.hasAttribute('disabled')).at(-1)?.focus();
        return;
    }
    if (e.isComposing || composition) {
        if (e.key === 'Enter')
            e.preventDefault();
        return;
    }
    if (dialog?.open && (anchoredOverlay(view.modal) || !nonmodalDialog() || dialog.contains(e.target)) && e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeModal();
        return;
    }
    if (e.key === 'Enter' && e.target.id === 'snapshot-query' && activeTaskInspection()?.name === 'export-recovery') {
        e.preventDefault();
        root.querySelector('#task-inspector [data-action="lookup-snapshot"]:not([disabled])')?.click();
        return;
    }
    if (e.key === 'Escape' && activeTaskInspection() && !view.modal && !document.querySelector('dialog:modal, [role="menu"][data-state="open"]')) {
        e.preventDefault();
        e.stopPropagation();
        closeTaskInspector();
        return;
    }
    if (e.key === 'Escape' && activeRunInspection() && !dialog?.open && !document.querySelector('dialog:modal, [role="menu"][data-state="open"]')) {
        e.preventDefault();
        e.stopPropagation();
        closeRunInspector();
        return;
    }
    if (e.key === 'Escape' && activeRequests() && !view.modal && !document.querySelector('dialog:modal, [role="menu"][data-state="open"]')) {
        e.preventDefault();
        e.stopPropagation();
        closeRequests();
        return;
    }
    if (inspector && e.key === 'Escape' && !dialog?.open) {
        e.preventDefault();
        e.stopPropagation();
        closeWorkInspector();
        return;
    }
    if ((!dialog?.open || nonmodalDialog()) && e.key === 'Escape' && e.target.id === 'composer') {
        const input = e.target;
        if (expandedComposerDrafts.delete(input.dataset.draftKey || '')) {
            e.preventDefault();
            e.stopPropagation();
            render();
            root.querySelector('#composer')?.focus({ preventScroll: true });
            return;
        }
    }
    if (dialog?.open && overlayRole(view.modal) === 'menu' && dialog.contains(e.target)) {
        const options = [...dialog.querySelectorAll('[role=menuitem]:not([disabled]),[role=menuitemradio]:not([disabled])')];
        const index = options.indexOf(document.activeElement), next = menuDestination(e.key, index, options.length);
        if (next >= 0) {
            e.preventDefault();
            options[next]?.focus();
            return;
        }
        if (e.key === 'Tab') {
            const trigger = root.querySelector(overlayAnchor);
            dismissAnchoredOverlay();
            trigger?.focus({ preventScroll: true });
            return;
        }
        if (e.key === ' ' && e.target instanceof HTMLAnchorElement && e.target.getAttribute('role') === 'menuitem') {
            e.preventDefault();
            e.target.click();
            return;
        }
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const ordered = [...options.slice(index + 1), ...options.slice(0, index + 1)];
            const found = ordered.find(node => node.textContent?.trim().toLowerCase().startsWith(e.key.toLowerCase()));
            if (found) {
                e.preventDefault();
                found.focus();
                return;
            }
        }
    }
    if (dialog?.open && e.target.getAttribute('role') === 'option' && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ') {
        const options = [...dialog.querySelectorAll('[role=option]:not([disabled])')], index = options.indexOf(document.activeElement);
        const match = [...options.slice(index + 1), ...options.slice(0, index + 1)].find(node => node.textContent?.trim().toLowerCase().startsWith(e.key.toLowerCase()));
        if (match) {
            e.preventDefault();
            match.focus();
            return;
        }
    }
    if (dialog?.open && (['chat-response-settings', 'service-picker', 'sessions'].includes(view.modal) || view.modal === 'service-details' && view.data.fromPicker === 'true') && e.target.getAttribute('role') === 'option' && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        const options = [...dialog.querySelectorAll('[role=option]:not([disabled])')];
        if (options.length) {
            e.preventDefault();
            const index = options.indexOf(document.activeElement);
            options[e.key === 'Home' ? 0 : e.key === 'End' ? options.length - 1 : (index + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length]?.focus();
        }
        return;
    }
    const work = current(), draft = work ? view.drafts[draftKey(work)] || '' : '';
    const choices = work ? commandChoices(work, draft) : [];
    if ((!dialog?.open || nonmodalDialog()) && e.target.id === 'composer' && !e.isComposing && !composition && choices.length) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            view.commandIndex = (view.commandIndex + (e.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length;
            render();
            return;
        }
        if ((e.key === 'Enter' && !e.shiftKey) || (e.key === 'Tab' && !e.shiftKey)) {
            e.preventDefault();
            fillCommand(choices[view.commandIndex].command);
            return;
        }
        if (e.key === 'Escape') {
            e.preventDefault();
            view.commandDismissed = draft;
            render();
            return;
        }
    }
    if ((!dialog?.open || nonmodalDialog()) && e.key === 'Escape' && !e.isComposing && !composition) {
        if (root.querySelector('.command-palette')) {
            e.preventDefault();
            view.commandDismissed = draft;
            render();
            return;
        }
        if (document.fullscreenElement)
            return;
        if (view.layout === 'chat-only') {
            e.preventDefault();
            restoreChatLayout();
            return;
        }
        if (view.layout === 'workspace' && work && workspaceIsNarrow() && workspacePanels.get(work.id).narrowChat) {
            e.preventDefault();
            workspacePanels.get(work.id).narrowChat = false;
            render();
            root.querySelector('[data-action="toggle-workspace-chat"]')?.focus({ preventScroll: true });
            return;
        }
        if (view.layout !== 'workspace') {
            e.preventDefault();
            void exitWorkspaceFocus();
            return;
        }
    }
    if (e.key === "Tab" && dialog?.open && !nonmodalDialog()) {
        const focusable = Array.from(dialog.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],summary,[tabindex]:not([tabindex="-1"])')).filter((node) => node.offsetParent !== null && !node.hidden);
        const first = focusable[0], last = focusable.at(-1);
        if (e.shiftKey &&
            (document.activeElement === first ||
                !dialog.contains(document.activeElement))) {
            e.preventDefault();
            last?.focus();
            return;
        }
        if (!e.shiftKey &&
            (document.activeElement === last ||
                !dialog.contains(document.activeElement))) {
            e.preventDefault();
            first?.focus();
            return;
        }
    }
    if (e.target.id === "composer" &&
        e.key === "Enter" &&
        !e.shiftKey &&
        !e.isComposing &&
        !composition) {
        e.preventDefault();
        const button = root.querySelector('[data-action="send-message"]');
        if (button && !button.disabled)
            button.click();
    }
});
let workReadNavigation;
function navigateWorkRead(path, launcher) {
    const destination = `#${path}`;
    if (location.hash === destination)
        return;
    workReadNavigation = { destination, epoch: adapter.identityEpoch, launcher };
    location.hash = destination;
}
function handleRouteNavigation() {
    if (coreSettings?.isCoreSettingsOpen())
        return;
    if (new URLSearchParams(location.hash.slice(1)).has('ticket')) {
        // A reopen link can navigate an existing tab without a document reload.
        // Ignore obsolete launch fragments and initialize an ordinary session.
        const initialization = adapter.initialize();
        const context = { epoch: adapter.identityEpoch, route: location.hash };
        void initialization.then(() => loadRoute()).catch(error => reportInitializationFailure(error, context.epoch, context.route));
        return;
    }
    const fileTarget = filesRouteTarget(route());
    if (fileSourceReturn && (fileSourceReturn.path !== fileTarget?.path || fileSourceReturn.navigation.workId !== fileTarget?.workId))
        fileSourceReturn = undefined;
    const intent = workReadNavigation;
    workReadNavigation = undefined;
    if ((dirty() || settingsNeedGuard()) && location.hash !== lastRoute) {
        const destination = location.hash;
        history.replaceState(null, "", lastRoute || "#/works");
        guard(() => {
            const workId = current()?.id;
            if (workId && view.file)
                adapter.releaseFilePreview(workId, view.file);
            clearFileTarget();
            view.configDirty = false;
            view.config = null;
            location.hash = destination;
        });
        return;
    }
    if (lastRoute === location.hash)
        return;
    sessionReplacement = undefined;
    lastRoute = location.hash;
    view.modal = "";
    modalChoice++;
    const epoch = adapter.identityEpoch, origin = location.hash;
    void loadRoute(intent?.destination === lastRoute && intent.epoch === epoch ? intent : undefined).catch(error => reportInitializationFailure(error, epoch, origin));
    render();
}
window.addEventListener("hashchange", () => languagePicker.close());
window.addEventListener("hashchange", handleRouteNavigation);
window.addEventListener("pagehide", () => { adapter.cancelInitialization(); actions.clear(); adapter.stopDownloadObservers(); adapter.stopRunObservers(); adapter.abandonInspectionOnUnload(); adapter.stopFileReads(); });
window.addEventListener("beforeunload", (e) => {
    if (dirty() || settingsNeedGuard() || hasUnsentDrafts({ texts: Object.values(view.drafts), imageGroups: imageDrafts.groups(), pending: pendingImageSubmissions.values() })) {
        e.preventDefault();
        e.returnValue = "";
    }
});
let lastIdentity = adapter.identityEpoch;
const runtimeAvailability = new Map();
async function restoreRuntimePanel(work) {
    const epoch = adapter.identityEpoch, origin = location.hash, tab = view.tab, path = view.path;
    await adapter.refreshCapabilities(work.id);
    if (epoch !== adapter.identityEpoch || origin !== location.hash || tab !== view.tab)
        return;
    const service = activeService(work);
    if (service) {
        view.service = service.id;
        if (route()[0] !== 'app')
            view.port = service.ports.includes(view.port) ? view.port : service.ports[0] || 0;
        if (service.observed === 'Ready' && view.port && (tab === 'Services' || route()[0] === 'app'))
            await adapter.ensureServiceEntry(work.id, service.id, view.port).catch(() => undefined);
    }
    if (tab === 'Files' && path === view.path)
        await adapter.loadDirectory(work.id, path).catch(() => undefined);
    const routeTarget = filesRouteTarget(route());
    if (routeTarget && routeTarget.workId === work.id && view.file === routeTarget.path && adapter.project(work).retainWorkspace)
        await openFile(work, routeTarget.path).catch(() => undefined);
    if (epoch === adapter.identityEpoch && origin === location.hash)
        render();
}
adapter.subscribe(() => {
    exportFlows.update();
    if (lastIdentity !== adapter.identityEpoch) {
        coreSettings?.revokeCoreSettings();
        coreReturn = undefined;
        coreSettingsError = '';
        lastIdentity = adapter.identityEpoch;
        recordedVisit = '';
        recentDirectoryRead = '';
        view.search = '';
        view.worksFilter = 'all';
        fileListReturn = undefined;
        chatFormDrafts.clear();
        lastAdmittedHTML = '';
        lastAdmittedView = '';
        routeDeferredByCore = false;
        actions.clear();
        controlFeedback.clear();
        signOutProblem = undefined;
        sessionRecoveryProblems.clear();
        fileDropProblems.clear();
        fileResultEvidence.clear();
        createDraft.clear();
        resetCreateFields();
        unknownFiles.clear();
        fileAttempt = undefined;
        modalTransfers = [];
        uploadPickerTarget = undefined;
        pendingUploadTarget = undefined;
        pendingUploadFiles = [];
        sourceGuardReturn = undefined;
        requestNavigation = undefined;
        pendingNav = null;
        workControls.clear();
        serviceControls.clear();
        importStarts.clear();
        workSelections.clear();
        selectionWorkId = '';
        pendingWorkArea = undefined;
        fileChoice++;
        filesRestoreNotice = '';
        workReadErrors.clear();
        workRouteReadFailures.clear();
        workReadNavigation = undefined;
        view.serviceOpenError = "";
        taskInspection = undefined;
        taskChoice++;
        expandedComposerDrafts.clear();
        runInspection = undefined;
        inspector = undefined;
        composerSelection = undefined;
        view.config = null;
        view.configDirty = false;
        view.drafts = {};
        textDraftRevisions.clear();
        imageDrafts.clear();
        pendingImageSubmissions.clear();
        chatDraftSnapshots.clear();
        imageDraftErrors.clear();
        resetWorkspaceFocus();
        workspacePanels.clear();
        chatReading.clear();
        expandedActivity.clear();
        activityLayouts.clear();
        pendingWebCommand = undefined;
        fileSelections.clear();
        runtimeAvailability.clear();
        fileSourceReturn = undefined;
        clearFileTarget();
        // Name and file identity are cleared where a transfer is actually abandoned
        // (closing the dialog or replacing the package). The adapter owns the
        // exception that keeps an anonymous inspection across the same Core's first
        // sign-in, so identity changes must not clear it here.
        if (!(view.modal === "import" && adapter.inspection)) {
            view.modal = "";
            view.modalError = "";
        }
    }
    reviewReadyImport();
    // Selection reconciliation belongs to data arrival, not the toolbar renderer.
    const selectedWork = current();
    const selectedService = selectedWork && activeService(selectedWork);
    if (selectedService && route()[0] !== 'app' && !selectedService.ports.includes(view.port)) {
        view.port = selectedService.ports[0] || 0;
    }
    const work = current();
    const restore = work && runtimeAvailability.get(work.id) === false && adapter.project(work).usable;
    for (const item of adapter.state.works)
        runtimeAvailability.set(item.id, adapter.project(item).usable);
    if (restore && work)
        queueMicrotask(() => { void restoreRuntimePanel(work).catch(() => undefined); });
    const gateBlocked = adapter.coreGate.blocked;
    if (coreWasBlocked && !gateBlocked && adapter.state.signedIn && (routeDeferredByCore || lastAdmittedView === `${adapter.identityEpoch}:${location.hash}`))
        queueMicrotask(() => { void loadRoute().catch(() => undefined); });
    coreWasBlocked = gateBlocked;
    advanceImportStarts();
    confirmPendingChatCommand();
    render();
});
adapter.serviceViews.subscribe(attempt => {
    void (attempt.request.action === 'select' ? selectAgentService(attempt) : refreshDisplayedService(attempt)).catch(() => undefined);
});
lastRoute = location.hash;
render();
document.dispatchEvent(new Event('piwork:boot-ready'));
window.addEventListener('piwork:startup-connection-recovered', () => {
    const target = route();
    if (['work', 'app'].includes(target[0]) && target[1] && !adapter.getWork(target[1]))
        void loadRoute();
});
const initialization = adapter.initialize();
const initializationContext = { epoch: adapter.identityEpoch, route: location.hash };
void initialization.then(async () => {
    view.coreAddress = adapter.state.core.address;
    if (adapter.hosted && adapter.state.signedIn && adapter.state.core.role === 'admin'
        && location.pathname === '/' && !location.hash
        && adapter.status.readiness?.value?.state === 'RUNTIME_NOT_CONFIGURED') {
        location.replace(settingsHref('/setup'));
        return;
    }
    if (adapter.state.sessionState === 'ready' && !adapter.hosted)
        void adapter.loadPreferences();
    await loadRoute();
}).catch(error => reportInitializationFailure(error, initializationContext.epoch, initializationContext.route));
let packageFiles = [];
let pendingUploadFiles = [];
function downloadURL(url) {
    const link = document.createElement('a');
    link.href = url;
    link.download = '';
    link.click();
}
function reportInitializationFailure(error, epoch, origin) {
    if (epoch !== adapter.identityEpoch || origin !== location.hash)
        return;
    const r = route(), message = error instanceof Error ? error.message : String(error);
    const source = adapter.readFailureResource(error);
    if (routeLoad === 0 && ['work', 'app'].includes(r[0]) && r[1] && !adapter.getWork(r[1]))
        workReadErrors.set(r[1], { message, missing: false });
    if (['works', 'status', 'known-operations'].includes(source || '')) {
        render();
        return;
    }
    render(); // Startup and the route's own read error own recovery.
}
function standaloneWorkUnavailable(r) {
    const error = workReadErrors.get(r[1]);
    const identity = t('standalone.identity', { work: r[1], service: r[2], port: r[3] });
    const exits = workLink(t('work.backToWork'), r[1]) + btn(t('work.backToWorks'), 'back-works');
    return `${topbar()}<main class="standalone-app"><p>${esc(identity)}</p>${workReadPending(r[1]) ? readPlaceholder(t('work.loading'), 'service') + exits : empty('grid', error?.missing ? t('work.notFoundTitle') : t('work.unavailableTitle'), esc(error?.message || adapter.worksError || t('work.readAgainHint')), btn(t('common.retry'), 'retry-work-read', 'primary') + exits)}</main>`;
}
function workReadPending(workId) {
    if ([...actions.records.values()].some(record => record.work === workId && record.pending))
        return true;
    // Bootstrap confirms connection/list metadata before the first route read starts.
    return routeLoad === 0 && !workReadErrors.has(workId) && !adapter.worksError &&
        ['loading', 'normal', 'empty'].includes(adapter.state.scenario);
}
async function loadRoute(intent) {
    if (!adapter.state.signedIn)
        return;
    if (adapter.coreGate.blocked) {
        routeDeferredByCore = true;
        render();
        return;
    }
    routeDeferredByCore = false;
    const version = ++routeLoad, r = route(), origin = location.hash, epoch = adapter.identityEpoch;
    const valid = () => version === routeLoad && origin === location.hash && epoch === adapter.identityEpoch;
    const openingModalChoice = modalChoice, settingsSection = settingsSectionChoice;
    const filesRoute = isFilesRoute(r);
    const filesTarget = filesRoute ? filesRouteTarget(r) : undefined;
    if (!['work', 'app'].includes(r[0]) || r[2] === 'settings' || workspaceReturn && workspaceReturn.workId !== r[1] || filesRoute) {
        if (!await exitWorkspaceFocus() || !valid())
            return;
    }
    const entering = selectionWorkId !== r[1] || !['work', 'app'].includes(r[0]);
    if (entering || filesRoute || r[2] === 'settings')
        fileListReturn = undefined;
    if (r[0] === 'core') {
        selectionWorkId = '';
        render();
        return;
    }
    if (!['work', 'app'].includes(r[0]) || !r[1]) {
        selectionWorkId = '';
        render();
        await adapter.listWorks().catch(() => undefined);
        return;
    }
    const savedSelection = workSelections.get(r[1]);
    const previous = restoreSelection(savedSelection);
    if (r[0] !== 'work' || r[2])
        pendingWorkArea = undefined;
    else if (entering || !pendingWorkArea)
        pendingWorkArea = { workId: r[1], choice: areaChoice };
    if (entering) {
        selectionWorkId = r[1];
        fileChoice++;
        filesRestoreNotice = '';
        fileSourceReturn = undefined;
        view.tab = filesRoute ? 'Files' : previous.area;
        view.path = filesRoute && filesTarget ? parentDirectory(filesTarget.path) : previous.path;
        view.file = '';
        view.selected = [];
        view.service = previous.service;
        view.port = previous.port;
        view.session = previous.session;
        view.noteLoaded = '';
    }
    const requestedSession = view.session;
    const choices = { area: areaChoice, service: serviceChoice, session: sessionChoice, file: fileChoice, modal: modalChoice };
    const record = actions.begin({ key: `route:${r[1]}:${version}`, kind: 'read', work: r[1], label: t('actions.loadingWork'), target: r[1], view: location.hash });
    const readContextCurrent = () => valid() && !adapter.coreGate.blocked && current()?.id === r[1] && !current()?.accessRevoked
        && sessionChoice === choices.session && view.session === requestedSession && areaChoice === choices.area && fileChoice === choices.file
        && (r[2] !== 'settings' || settingsSection === settingsSectionChoice);
    const canOpenAlert = () => intent && readContextCurrent() && openingModalChoice === modalChoice && !view.modal && !document.querySelector('dialog:modal');
    let offerAlert = false, observedCapability = false;
    render();
    try {
        const decide = async (work, stage) => {
            if (!valid() || pendingWorkArea?.workId !== work.id || pendingWorkArea.choice !== areaChoice)
                return;
            if (activeRequests() || view.modal && choices.modal !== modalChoice) {
                pendingWorkArea.resume = () => { void decide(work, stage).catch(() => undefined); };
                return;
            }
            if (choices.service !== serviceChoice || choices.file !== fileChoice) {
                pendingWorkArea = undefined;
                return;
            }
            const usable = adapter.project(work).usable;
            const choice = chooseWorkEntry({
                admission: usable ? 'allowed' : 'stopped',
                services: work.resourceErrors?.services ? { state: 'failed' } : work.resourceChecked?.services ? { state: 'confirmed', items: work.services } : { state: 'waiting' },
                files: previous.area === 'Files',
                previousService: previous.service ? { service: previous.service, port: previous.port } : undefined,
                chat: stage === 'services' ? 'waiting' : work.resourceErrors?.agent ? 'failed' : 'available',
            });
            if (choice.kind === 'waiting' || choice.kind === 'no-entry' && choice.chat === 'waiting')
                return;
            if (choice.kind === 'service') {
                view.tab = 'Services';
                view.service = choice.service;
                view.port = choice.port;
            }
            else if (choice.kind === 'files')
                view.tab = 'Files';
            else if (choice.kind === 'no-entry' && choice.chat === 'available') {
                const preferred = work.sessions.find(s => s.id === requestedSession)?.id ?? await adapter.defaultSession(work.id);
                if (!valid() || pendingWorkArea?.workId !== work.id || pendingWorkArea.choice !== areaChoice || choices.session !== sessionChoice || choices.service !== serviceChoice)
                    return;
                view.session = preferred;
                view.tab = adapter.modelReady(work.id, preferred) ? 'Chat' : 'Services';
            }
            else
                view.tab = 'Services';
            pendingWorkArea = undefined;
            render();
        };
        const work = await adapter.loadWork(r[1], r[0] !== 'app', decide);
        if (!valid())
            return;
        workReadErrors.delete(r[1]);
        const serviceId = r[0] === 'app' ? r[2] : view.service;
        const port = r[0] === 'app' ? Number(r[3]) : view.port;
        const service = work.services.find(s => s.id === serviceId && s.enabled && s.observed === 'Ready' && s.ports.length) ?? work.services.find(s => s.enabled && s.observed === 'Ready' && s.ports.length);
        if (choices.service === serviceChoice && !work.resourceErrors?.services) {
            view.service = r[0] === 'app' ? r[2] : service?.id ?? '';
            view.port = r[0] === 'app' ? port : service?.ports.includes(port) ? port : service?.ports[0] ?? 0;
        }
        if (choices.session === sessionChoice) {
            const preferred = work.sessions.find(s => s.id === requestedSession)?.id ?? (view.session && work.sessions.some(s => s.id === view.session) ? view.session : await adapter.defaultSession(work.id));
            if (!valid())
                return;
            if (choices.session === sessionChoice)
                view.session = preferred;
        }
        if (view.session && r[0] !== 'app') {
            // Opt in only for the route-restored selection. Other history callers keep their usual feedback.
            const restored = (!r[2] || r[2] === 'settings') && view.session === requestedSession && choices.session === sessionChoice;
            await adapter.loadSession(work.id, view.session, restored ? {
                recheckHistoryCapability: !!intent && workRouteReadFailures.get(work.id)?.sessionId === requestedSession,
                historyCapability: observation => {
                    if (observedCapability || !readContextCurrent())
                        return;
                    observedCapability = true;
                    if (observation.kind === 'confirmed') {
                        if (workRouteReadFailures.get(work.id)?.sessionId === requestedSession) {
                            workRouteReadFailures.delete(work.id);
                            if (view.modal === 'work-read-alert' && view.data.workId === work.id)
                                closeModal();
                        }
                    }
                    else {
                        workRouteReadFailures.set(work.id, { ...observation, sessionId: requestedSession });
                        offerAlert = !!canOpenAlert();
                    }
                },
            } : undefined);
        }
        if (!valid())
            return;
        if (filesRoute && choices.area === areaChoice && choices.file === fileChoice) {
            // An explicit target wins over the last restored area; it is checked, not assumed.
            view.tab = 'Files';
            view.modal = '';
            if (filesTarget) {
                view.path = parentDirectory(filesTarget.path);
                clearFileTarget();
                if (adapter.project(work).retainWorkspace) {
                    await openFile(work, filesTarget.path).catch(() => undefined);
                }
                else {
                    view.file = filesTarget.path;
                    view.fileStatus = 'unavailable';
                    view.fileError = t('files.workNotRunning');
                }
                if (!valid())
                    return;
            }
            else {
                view.path = '/';
                view.file = '';
                view.fileStatus = 'idle';
                filesRestoreNotice = t('files.invalidLink');
                if (adapter.project(work).usable)
                    await adapter.loadDirectory(work.id, '/').catch(() => undefined);
                if (!valid())
                    return;
            }
        }
        if (r[2] === 'settings' && view.configWorkId !== work.id && !view.configDirty) {
            view.config = settingsConfiguration(work.config);
            view.configWorkId = work.id;
        }
        if (!filesRoute && entering && r[0] !== 'app' && r[2] !== 'settings' && choices.area === areaChoice && choices.file === fileChoice && view.tab === 'Files' && adapter.project(work).usable)
            await restoreFiles(work, previous, valid);
        if (!valid())
            return;
        const selectedService = activeService(work);
        if ((view.tab === 'Services' || r[0] === 'app') && selectedService?.observed === 'Ready' && view.port)
            await adapter.ensureServiceEntry(work.id, selectedService.id, view.port).catch(() => undefined);
        if (valid())
            render();
    }
    catch (error) {
        if (valid() && record && actions.current(record)) {
            pendingWorkArea = undefined;
            actions.fail(record, error);
            workReadErrors.set(r[1], { message: error instanceof Error ? error.message : String(error), missing: error instanceof DesktopError && error.httpStatus === 404 });
        }
    }
    finally {
        if (record) {
            actions.finish(record);
            actions.records.delete(record.key);
        }
        if (offerAlert && canOpenAlert()) {
            const launcher = intent?.launcher;
            openModal('work-read-alert', { workId: r[1] }, launcher?.isConnected ? launcher : workMenuLauncher(r[1]));
        }
        else if (record)
            render();
    }
}
window.addEventListener('popstate', handleRouteNavigation);
function syncStopConfirmation(admitted) {
    const node = admitted && view.modal === 'stop-work' ? root.querySelector('#stop-confirmation-mount') : null;
    if (stopConfirmationMount && stopConfirmationMount.node !== node) {
        stopConfirmationMount.dialog.dispose();
        stopConfirmationMount = undefined;
    }
    if (!node)
        return;
    const work = adapter.getWork(view.data.id || '') || current();
    if (!stopConfirmationMount)
        stopConfirmationMount = { node, dialog: mountStopConfirmation(node) };
    stopConfirmationMount.dialog.render({
        title: t('stopWork.title', { name: work?.name || '' }), body: t('stopWork.body'), preserved: t('stopWork.preserved'), impact: t('stopWork.impact'),
        exportAfter: view.data.exportAfterStop ? t('stopWork.exportAfter') : undefined,
        cancel: t('common.cancel'), confirm: view.data.exportAfterStop ? t('stopWork.stopAndExport') : t('workMenu.stop'),
        workId: work?.id || '', exportStop: !!view.data.exportAfterStop,
        onClose: () => closeModal(),
        onConfirm: element => {
            const epoch = adapter.identityEpoch;
            void dispatchAction(element).catch(error => controlError(element, epoch, error)).finally(render);
        },
    });
}
function syncAgentCommandMenu(admitted) {
    const node = admitted ? root.querySelector('#agent-command-mount') : null;
    const work = current();
    const key = `${adapter.identityEpoch}:${work?.id}`;
    if (agentCommandMount && (agentCommandMount.node !== node || agentCommandMount.key !== key)) {
        agentCommandMount.menu.dispose();
        agentCommandMount = undefined;
    }
    if (!node || !work)
        return;
    if (!agentCommandMount)
        agentCommandMount = { node, key, menu: mountCommandMenu(node) };
    const full = document.fullscreenElement === root;
    const items = [{ action: 'pi-requests', label: t('agent.requests'), icon: icon('note') }];
    if (route()[0] === 'work')
        items.push({ action: 'reset-workspace-split', label: t('service.resetSplit'), icon: icon('reset') });
    if (view.layout === 'chat-only')
        items.push({ action: 'service-fullscreen', label: t(full ? 'focus.exitFullscreen' : 'focus.browserFullscreen'), icon: icon('focus', ICON.control) });
    agentCommandMount.menu.render({ label: t('agent.options'), icon: icon('more', ICON.control), scope: { kind: 'agent', epoch: String(adapter.identityEpoch), work: work.id }, items,
        onAction: element => {
            void dispatchAction(element).catch(error => {
                if (element.dataset.action !== 'pi-requests')
                    controlError(element, Number(element.dataset.menuEpoch), error);
            }).finally(render);
        },
    });
}
function syncAccountCommandMenu() {
    const nodes = [...root.querySelectorAll('#account-command-mount, #recovery-account-command-mount')];
    for (const [node, mount] of accountCommandMounts) {
        if (!nodes.includes(node) || mount.epoch !== adapter.identityEpoch) {
            mount.menu.dispose();
            accountCommandMounts.delete(node);
        }
    }
    if (!nodes.length)
        return;
    const items = [];
    if (canOpenCoreSettings() && route()[0] === 'works')
        items.push({ action: 'open-core-settings', label: t('account.settings'), icon: icon('settings') });
    items.push({ action: 'about-piwork', label: t('account.about'), icon: icon('info') });
    if (adapter.state.core.role === 'admin')
        items.push({ action: 'export-logs', label: t('account.exportLogs'), icon: icon('download') });
    if (!adapter.hosted)
        items.push({ action: 'switch-core', label: t('account.switchCore'), icon: icon('refresh'), separatorBefore: true });
    const signOut = [...actions.records.values()].find(record => actions.current(record) && record.action === 'sign-out' && record.pending);
    if (!adapter.privateAccess)
        items.push({ action: 'sign-out', label: t('account.signOut'), icon: icon('logout'), danger: true, separatorBefore: true, pendingLabel: signOut ? actions.message(signOut) : undefined });
    for (const node of nodes) {
        const recovery = node.id === 'recovery-account-command-mount';
        const directory = !!node.closest('.works-toolbar');
        const compact = directory || !!node.closest('#desktop-sidebar');
        const context = adapter.privateAccess ? [] : [t('account.roleLine', { role: adapter.state.core.role === 'admin' ? t('account.administrator') : adapter.state.core.role })];
        if (!compact)
            context.push(t('account.coreLine', { address: adapter.state.core.address }));
        else if (!adapter.privateAccess && adapter.state.core.account)
            context.unshift(adapter.state.core.account);
        if (!accountCommandMounts.has(node))
            accountCommandMounts.set(node, { epoch: adapter.identityEpoch, menu: mountAccountMenu(node) });
        accountCommandMounts.get(node).menu.render({
            recovery,
            moreIcon: compact ? icon('more', ICON.control) : undefined,
            label: directory ? t('topbar.more') : adapter.privateAccess ? t('topbar.globalMenu') : t('topbar.accountMenuAria', { account: adapter.state.core.account || t('topbar.account') }),
            avatar: adapter.privateAccess ? icon('more', ICON.control) : esc(adapter.state.core.account.slice(0, 1).toUpperCase() || '?'),
            name: recovery || !directory && route()[0] === 'works' && !adapter.privateAccess ? adapter.state.core.account : undefined,
            context,
            languageLabel: t('lang.menu'), languageIcon: icon('globe', ICON.control), choices: languageChoices(), items,
            onLocale: locale => chooseLocale(locale),
            onAction: element => {
                focusReturn = `#${node.id} [data-action="account"]`;
                const epoch = adapter.identityEpoch;
                void dispatchAction(element).catch(error => {
                    const trigger = node.querySelector('[data-action="account"]');
                    if (trigger && element.dataset.action !== 'sign-out')
                        controlError(trigger, epoch, error);
                }).finally(render);
            },
        });
    }
}
function syncFileCommandMenus(admitted) {
    const nodes = admitted ? [...root.querySelectorAll('[data-file-command]')] : [];
    const work = current();
    for (const [node, mount] of fileCommandMounts) {
        const key = JSON.stringify([adapter.identityEpoch, work?.id, node.getAttribute('data-file-command')]);
        if (!nodes.includes(node) || mount.key !== key) {
            mount.menu.dispose();
            fileCommandMounts.delete(node);
        }
    }
    for (const node of nodes) {
        const path = node.dataset.fileCommand;
        const file = work?.files.find(item => item.path === path);
        if (!work || !file)
            continue;
        const key = JSON.stringify([adapter.identityEpoch, work.id, path]);
        if (!fileCommandMounts.has(node))
            fileCommandMounts.set(node, { key, menu: mountCommandMenu(node) });
        fileCommandMounts.get(node).menu.render({ label: t('files.actionsFor', { name: file.name }), icon: icon('more'),
            scope: { kind: 'file-row', epoch: String(adapter.identityEpoch), work: work.id, path },
            items: [
                { action: 'open-file', label: t('fileMenu.open'), icon: icon(file.kind === 'directory' ? 'folder' : 'file') },
                { action: 'download-file', label: t('files.downloadFile'), icon: icon('download'), disabled: file.kind === 'directory' || file.kind === 'special' },
                { action: 'file-rename', label: t('fileMenu.rename'), icon: icon('edit'), separatorBefore: true },
                { action: 'file-move', label: t('fileMenu.move'), icon: icon('move') },
                { action: 'file-copy', label: t('common.copy'), icon: icon('copy') },
                { action: 'file-delete', label: t('fileMenu.delete'), icon: icon('trash'), separatorBefore: true, danger: true },
            ],
            onAction: element => {
                const trigger = node.querySelector('[data-action="file-menu"]');
                focusReturn = focusKey(trigger);
                const epoch = adapter.identityEpoch;
                void dispatchAction(element).catch(error => { if (trigger && element.dataset.action !== 'open-file')
                    controlError(trigger, epoch, error); }).finally(render);
            },
        });
    }
}
function syncWorkCommandMenus(admitted) {
    const nodes = admitted ? [...root.querySelectorAll('[data-work-command]')] : [];
    for (const [node, mount] of workCommandMounts) {
        if (!nodes.includes(node) || mount.key !== `${adapter.identityEpoch}:${node.getAttribute('data-work-id')}:${node.getAttribute('data-work-command')}`) {
            mount.menu.dispose();
            workCommandMounts.delete(node);
        }
    }
    for (const node of nodes) {
        const work = adapter.getWork(node.dataset.workId || '');
        if (!work)
            continue;
        const kind = node.dataset.workCommand === 'header' ? 'work-header' : 'work-row';
        const commands = menuCommands({ scope: kind, identity: adapter.identityEpoch, currentIdentity: adapter.identityEpoch, targetWorkId: work.id, openedWorkId: current()?.id, canStop: adapter.project(work).action === 'stop' });
        const items = commands.map(command => ({ action: command.action, label: t(command.labelKey), icon: icon(command.icon), separatorBefore: command.separatorBefore, danger: command.danger }));
        if (kind === 'work-header' && currentWorkReadFailure(work))
            items.splice(2, 0, { action: 'work-read-alert', label: t('workReadAlert.review'), icon: icon('alert'), separatorBefore: false, danger: false });
        const exportFlow = exportFlows.forWork(work.id);
        if (exportFlow && exportFlow.phase !== 'revoked') {
            items.splice(items.findIndex(item => item.action === 'export') + 1, 0, { action: 'show-export-progress', label: t('export.progress'), icon: icon('clock'), separatorBefore: false, danger: false });
        }
        if (commands.length && workMenuTasks(work))
            items.unshift({ action: 'work-current-tasks', label: t('history.currentTasks'), icon: icon('clock'), separatorBefore: false, danger: false });
        if (!workCommandMounts.has(node))
            workCommandMounts.set(node, { key: `${adapter.identityEpoch}:${work.id}:${node.dataset.workCommand}`, menu: mountCommandMenu(node) });
        workCommandMounts.get(node).menu.render({ label: kind === 'work-row' ? t('works.moreAria', { name: work.name }) : t('work.optionsAria'), hint: kind === 'work-row' ? t('topbar.more') : undefined, icon: icon('more'), scope: { kind, epoch: String(adapter.identityEpoch), work: work.id }, items,
            onAction: element => {
                void dispatchAction(element, element.dataset.action === 'show-export-progress' ? async () => {
                    if (Number(element.dataset.menuEpoch) !== adapter.identityEpoch || element.dataset.id !== work.id || adapter.getWork(work.id)?.accessRevoked)
                        return;
                    const flow = exportFlows.forWork(work.id);
                    if (flow && flow.phase !== 'revoked')
                        openExportFlow(flow, undefined, node.querySelector('[data-action="work-menu"]') ?? undefined);
                } : undefined).catch(error => {
                    controlError(element, Number(element.dataset.menuEpoch), error);
                }).finally(render);
            },
        });
    }
}
/** Update existing nodes in place. In particular, never detach an unchanged Service iframe or its ancestors. */
function reconcileHTML(parent, html) {
    const template = document.createElement('template');
    template.innerHTML = html;
    const key = (node) => {
        if (!(node instanceof Element))
            return node.nodeType === Node.TEXT_NODE ? '#text' : '#other';
        if (node.hasAttribute('data-file-command'))
            return `file-command:${node.getAttribute('data-file-command')}`;
        if (node.hasAttribute('data-message-key'))
            return `message:${node.getAttribute('data-message-key')}`;
        if (node.hasAttribute('data-service-key'))
            return `frame:${node.getAttribute('data-service-key')}`;
        if (node.id)
            return `id:${node.id}`;
        // Removing Cancel must not turn the original Check status node into Close.
        if (node.matches('button[data-action]'))
            return `action:${['action', 'id', 'skill', 'path', 'run-id', 'cancel-run-id', 'run', 'session', 'index', 'tab', 'control', 'kind', 'option-value', 'command', 'copy', 'filter'].map(name => node.getAttribute(`data-${name}`) ?? '').join(':')}`;
        return `${node.tagName}:${node.getAttribute('class')?.split(' ')[0] ?? ''}`;
    };
    const patch = (target, incoming) => {
        if (target instanceof Element && incoming instanceof Element) {
            if (target instanceof HTMLIFrameElement) {
                // Keep the mounted document: never touch src/srcdoc, but sync the
                // accessible presentation (title, aria-*) with the current language.
                for (const attr of Array.from(incoming.attributes)) {
                    if (attr.name === 'src' || attr.name === 'srcdoc')
                        continue;
                    if (target.getAttribute(attr.name) !== attr.value)
                        target.setAttribute(attr.name, attr.value);
                }
                return;
            }
            if (target.hasAttribute('data-ui-leaf') && incoming.hasAttribute('data-ui-leaf'))
                return;
            for (const attr of Array.from(target.attributes))
                if (!incoming.hasAttribute(attr.name) && !((target instanceof HTMLDialogElement || target instanceof HTMLDetailsElement) && attr.name === 'open') && attr.name !== 'data-observed' && attr.name !== 'data-bound' && attr.name !== 'data-scroll-bound')
                    target.removeAttribute(attr.name);
            for (const attr of Array.from(incoming.attributes))
                if (target.getAttribute(attr.name) !== attr.value)
                    target.setAttribute(attr.name, attr.value);
            const isFile = target instanceof HTMLInputElement && target.type === 'file';
            if (target instanceof HTMLInputElement && incoming instanceof HTMLInputElement && !isFile) {
                if (document.activeElement !== target && target.type !== 'password')
                    target.value = incoming.value;
                target.checked = incoming.checked;
                target.disabled = incoming.disabled;
            }
            if (target instanceof HTMLTextAreaElement && incoming instanceof HTMLTextAreaElement) {
                if (document.activeElement !== target)
                    target.value = incoming.value;
                return;
            }
            children(target, incoming);
            if (target instanceof HTMLSelectElement && incoming instanceof HTMLSelectElement && document.activeElement !== target)
                target.value = incoming.value;
        }
        else if (target.nodeValue !== incoming.nodeValue)
            target.nodeValue = incoming.nodeValue;
    };
    const children = (target, incoming) => {
        const external = (node) => node instanceof Element && node.matches('[data-action-status], [data-control-feedback], [data-control-problem]');
        const nextOwned = (node) => { while (node && external(node))
            node = node.nextSibling; return node; };
        let cursor = nextOwned(target.firstChild);
        const used = new Set();
        const desired = Array.from(incoming.childNodes);
        for (const [index, child] of desired.entries()) {
            // Remove obsolete siblings before matching the next node. Moving a stable
            // ancestor ahead of disappearing feedback unloads its iframe document.
            if (cursor && key(cursor) !== key(child)) {
                const remaining = new Set(desired.slice(index).map(key));
                while (cursor && !remaining.has(key(cursor))) {
                    const next = nextOwned(cursor.nextSibling);
                    target.removeChild(cursor);
                    cursor = next;
                }
            }
            if (cursor && key(cursor) === key(child)) {
                const next = nextOwned(cursor.nextSibling);
                used.add(cursor);
                patch(cursor, child);
                cursor = next;
            }
            else {
                const match = Array.from(target.childNodes).find(node => node !== cursor && !external(node) && !used.has(node) && key(node) === key(child));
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
            const next = nextOwned(cursor.nextSibling);
            target.removeChild(cursor);
            cursor = next;
        }
    };
    children(parent, template.content);
}
function skillState(work, name, field) {
    if (work.status === 'Stopped')
        return t('runtimeSkill.workStopped');
    const runtime = work.config.runtime?.skills?.find((item) => item.name === name);
    const verified = ['Ready', 'Degraded'].includes(work.status) && !work.statusError && work.config.runtime?.state === 'ready';
    const value = verified ? runtime?.[field] ?? (work.config.active && !work.config.active.skills.includes(name) ? false : undefined) : undefined;
    return typeof value !== 'boolean' ? t('packageStatus.loadingUnconfirmed') : field === 'loaded'
        ? t(value ? 'runtimeSkill.loaded' : 'runtimeSkill.notLoaded')
        : t(value ? 'runtimeSkill.visible' : 'runtimeSkill.notVisible');
}
function brainBehavior(adoption) {
    return adoption === "verified" ? t('brain.verified') : adoption === "failed" ? t('brain.failed') : adoption === "not-confirmed" ? t('brain.notConfirmed') : t('brain.unavailable');
}
function packageStatus(work, name) { const p = work.packageEntries?.find(p => p.name === name); return p ? `${p.pendingApply ? t('packageStatus.savedNotApplied') : t('packageStatus.saved')} · ${p.runtime?.loaded === true ? t('packageStatus.loaded') : p.runtime?.loaded === false ? t('packageStatus.notLoaded') : t('packageStatus.loadingUnconfirmed')}${p.candidate ? t('packageStatus.candidate', { preparation: p.candidate.preparation, behavior: brainBehavior(p.candidate.adoption) }) + (p.candidate.apply?.state === "failed" ? t('packageStatus.applyFailedSuffix') : "") : ""}` : t('packageStatus.runtimeNotProvided'); }
function brainCandidateDetails(entry) {
    const candidate = entry?.candidate;
    if (!candidate)
        return `<p>${t('candidate.none')}</p>`;
    const baseline = candidate.baseline, verification = candidate.verification, apply = candidate.apply;
    const selection = (enabled, matches) => typeof enabled !== "boolean" || typeof matches !== "boolean" ? t('candidate.baselineUnavailable') : t('candidate.selectionState', { state: enabled ? t('stateValue.enabled') : t('stateValue.disabled'), match: matches ? t('candidate.stillMatches') : t('candidate.changedSinceAcceptance') });
    const operation = (id, label) => btn(esc(label), "operation", "inline-link", `data-id="${esc(id)}"`);
    const applyKnown = apply?.availability === "available" && apply.operationId && apply.state;
    const applyState = applyKnown ? `${apply.state === "failed" ? t('candidate.applyFailed') : t('candidate.applyState', { state: apply.state })} · ${operation(apply.operationId, apply.operationId)}` : apply?.availability === "not-applied" ? t('candidate.noMatchingApply') : t('candidate.applyUnavailable');
    const preparation = candidate.preparation === "succeeded" ? t('candidate.published') : ["failed", "superseded", "cleanup-pending"].includes(candidate.preparation) ? candidate.preparation : t('candidate.preparing');
    return `<h3>${t('candidate.heading', { source: esc(candidate.source) })}</h3><dl><dt>${t('candidate.activeSelection')}</dt><dd>${esc(selection(baseline?.activeSelected, baseline?.activeMatchesCurrent))}</dd><dt>${t('candidate.savedSelection')}</dt><dd>${esc(selection(baseline?.desiredSelected, baseline?.desiredMatchesCurrent))}</dd><dt>${t('candidate.verificationGoal')}</dt><dd>${esc(verification?.goal ?? t('candidate.verificationUnavailable'))}</dd><dt>${t('candidate.capability')}</dt><dd>${esc(verification?.toolName ?? t('common.unavailable'))}</dd><dt>${t('candidate.inputSummary')}</dt><dd><pre>${esc(verification?.inputSummary ?? t('common.unavailable'))}</pre></dd><dt>${t('candidate.requiredChecks')}</dt><dd>${Array.isArray(verification?.checkNames) ? verification.checkNames.map((name) => `<div>${esc(name)}</div>`).join("") : t('common.unavailable')}</dd><dt>${t('candidate.preparation')}</dt><dd>${esc(preparation)} · ${operation(candidate.operationId, t('candidate.preparationOperation'))}</dd><dt>${t('candidate.saved')}</dt><dd>${candidate.desired ? t('candidate.yes') : t('candidate.no')}</dd><dt>${t('candidate.active')}</dt><dd>${candidate.active ? t('candidate.yes') : t('candidate.no')}</dd><dt>${t('candidate.loaded')}</dt><dd>${entry?.runtime?.availability !== "available" ? t('candidate.loadingUnavailable') : entry.runtime.loaded === true ? t('candidate.yes') : entry.runtime.loaded === false ? t('candidate.no') : t('packageStatus.loadingUnconfirmed')}</dd><dt>${t('candidate.originalApply')}</dt><dd>${applyState}</dd><dt>${t('candidate.sdkBehavior')}</dt><dd>${esc(brainBehavior(candidate.adoption))}</dd></dl>${apply?.error ? feedback(`${esc(apply.error.code)}: ${esc(apply.error.message)}`, "warning") : ""}${btn(t('candidate.originalRequest'), "pi-request-detail", "small", `data-request-origin="package" data-id="${esc(candidate.requestId)}"`)}`;
}
function prepareSelectedEntry() {
    const work = current();
    if (!work || !adapter.state.signedIn || !adapter.project(work).usable || work.resourceErrors?.services)
        return;
    if (route()[0] !== 'app' && (route()[2] === 'settings' || view.tab !== 'Services'))
        return;
    const service = route()[0] === 'app' ? work.services.find(item => item.id === route()[2]) : activeService(work);
    if (!service || service.observed !== 'Ready' || !service.enabled || !service.ports.includes(view.port))
        return;
    if (adapter.serviceEntryUrl(work.id, service.id, view.port) || adapter.serviceEntryError(work.id, service.id, view.port) || adapter.serviceEntryPending(work.id, service.id, view.port))
        return;
    void adapter.ensureServiceEntry(work.id, service.id, view.port).catch(() => undefined);
}
// Observe only confirmed Work/Service facts; preserve the current Session, form drafts and application DOM.
let statusRefreshRunning = false;
setInterval(() => {
    const work = current();
    if (!work || !adapter.state.signedIn || document.visibilityState !== 'visible' || statusRefreshRunning)
        return;
    statusRefreshRunning = true;
    void adapter.refreshVisibleWork(work.id).catch(() => undefined).finally(() => { statusRefreshRunning = false; });
}, 5000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && adapter.state.signedIn && route()[0] === 'works')
    void adapter.listWorks().catch(() => undefined); exportFlows.setVisible(document.visibilityState === 'visible'); observeCurrentPage(); });
window.addEventListener('pagehide', () => { exportFlows.revoke(t('export.pageEnded')); adapter.observePage('', false); });
function consumeWebSelection(kind) {
    const command = pendingWebCommand;
    if (command?.kind !== kind)
        return;
    if (view.drafts[command.key] === command.text) {
        view.drafts[command.key] = '';
        // A compact picker restores composer focus before confirmation arrives.
        // Keep general focused-input reconciliation untouched; synchronize only
        // this confirmed command's unchanged, still-owned editor projection.
        const editor = root.querySelector('#composer');
        const snapshot = editor ? { draftKey: editor.dataset.draftKey || '', value: editor.value } : null;
        if (editor && composerMatchesConsumedDraft(snapshot, command.key, command.text))
            editor.value = '';
    }
    pendingWebCommand = undefined;
}
root.addEventListener('toggle', event => { const target = event.target; if (target instanceof HTMLDetailsElement && target.dataset.activityKey)
    expandedActivity.set(target.dataset.activityKey, target.open); }, true);
document.addEventListener('fullscreenchange', () => render());
function composerCaret(event) { const input = event.target; if (input instanceof HTMLTextAreaElement && input.id === 'composer' && !composition) {
    const position = input.selectionStart ?? 0;
    if (position !== view.commandCaret) {
        view.commandCaret = position;
        render();
    }
} }
root.addEventListener('click', composerCaret);
root.addEventListener('keyup', composerCaret);
root.addEventListener('paste', event => { if (!event.target.closest('#composer'))
    return; const files = [...(event.clipboardData?.items ?? [])].filter(item => item.kind === 'file').map(item => item.getAsFile()).filter((file) => !!file); if (!files.length)
    return; if (!event.clipboardData?.getData('text/plain'))
    event.preventDefault(); void addChatImages(files); });
root.addEventListener('dragover', event => { if (event.target.closest('.composer') && event.dataTransfer?.types.includes('Files'))
    event.preventDefault(); });
root.addEventListener('drop', event => { if (!event.target.closest('.composer'))
    return; const files = [...(event.dataTransfer?.files ?? [])]; if (files.length) {
    event.preventDefault();
    void addChatImages(files);
} });
const isFileDrag = (event) => Array.from(event.dataTransfer?.types ?? []).includes('Files');
const fileDropArea = (event) => event.target instanceof Element ? event.target.closest('[data-file-drop-area]') : null;
function enterFileDrop(event) {
    if (!isFileDrag(event) || !fileDropArea(event))
        return;
    event.preventDefault();
    const target = currentFileDropTarget();
    if (!target || fileDropInvalidated || fileDropUnavailable(target)) {
        if (fileDropTarget) {
            fileDropTarget = undefined;
            fileDropInvalidated = true;
            syncFileDropOverlay();
        }
        // Keep the browser delivering drop so the user receives the rejection reason.
        if (event.dataTransfer)
            event.dataTransfer.dropEffect = 'copy';
        return;
    }
    if (fileDropTarget && !sameFileDropTarget(fileDropTarget, target)) {
        fileDropTarget = undefined;
        fileDropInvalidated = true;
        syncFileDropOverlay();
        if (event.dataTransfer)
            event.dataTransfer.dropEffect = 'copy';
        return;
    }
    fileDropTarget ||= target;
    if (event.dataTransfer)
        event.dataTransfer.dropEffect = 'copy';
    syncFileDropOverlay();
}
root.addEventListener('dragenter', enterFileDrop);
root.addEventListener('dragover', enterFileDrop);
root.addEventListener('dragleave', event => {
    const area = fileDropArea(event);
    if (!area || !isFileDrag(event))
        return;
    if (event.relatedTarget instanceof Node && area.contains(event.relatedTarget))
        return;
    const box = area.getBoundingClientRect();
    if (event.clientX >= box.left && event.clientX < box.right && event.clientY >= box.top && event.clientY < box.bottom)
        return;
    clearFileDrop(false);
});
root.addEventListener('drop', event => {
    const area = fileDropArea(event);
    if (!area || !isFileDrag(event))
        return;
    event.preventDefault();
    event.stopPropagation();
    const target = fileDropTarget, currentTarget = currentFileDropTarget(), invalidated = fileDropInvalidated;
    const files = droppedFiles(Array.from(event.dataTransfer?.items ?? []));
    clearFileDrop();
    const rejection = invalidated || target && (!currentTarget || !sameFileDropTarget(target, currentTarget)) ? 'files.dropTargetChanged'
        : !target || !currentTarget || fileDropUnavailable(currentTarget) ? 'files.dropUnavailable'
            : !files ? 'files.dropInvalid' : '';
    if (rejection) {
        if (currentTarget) {
            fileDropProblems.set(filesFeedbackKey(currentTarget.workId, currentTarget.directory), new LocalizedMessage(rejection));
            render();
        }
        return;
    }
    if (!target || !files)
        return;
    const work = adapter.getWork(target.workId);
    fileDropProblems.delete(filesFeedbackKey(target.workId, target.directory));
    const intent = { key: `file-drop:${target.workId}:${++selectionRequest}`, action: 'upload-input', kind: 'files',
        work: target.workId, resource: target.directory, label: t('actions.checkingUploadTargets'),
        target: `${work?.name || target.workId} · ${target.directory}`, owner: area, view: location.hash, origin: target.directory, projected: true };
    const valid = () => {
        const now = currentFileDropTarget();
        return !!now && sameFileDropTarget(target, now);
    };
    void dispatchAction(area, record => submitFilesUpload(files, target, valid, record), intent).catch(error => {
        if (error instanceof ViewChanged || !valid())
            return;
        render(); // The Files action record retains the failure and original path.
    });
});
document.addEventListener('dragover', event => {
    if (isFileDrag(event) && currentFileDropTarget() && root.querySelector('[data-file-drop-area]'))
        event.preventDefault();
});
document.addEventListener('drop', event => {
    if (isFileDrag(event) && currentFileDropTarget() && root.querySelector('[data-file-drop-area]'))
        event.preventDefault();
    clearFileDrop();
});
document.addEventListener('dragend', () => clearFileDrop());
root.addEventListener('scroll', () => { if (fileDropTarget)
    syncFileDropOverlay(); }, true);
window.addEventListener('resize', () => { if (fileDropTarget)
    syncFileDropOverlay(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape')
    clearFileDrop(); });
document.addEventListener('visibilitychange', () => { if (document.hidden)
    clearFileDrop(); });
window.addEventListener('blur', () => clearFileDrop());
root.addEventListener('change', event => { const input = event.target; if (input.id === 'chat-image-input') {
    const files = [...(input.files ?? [])];
    input.value = '';
    void addChatImages(files);
} });
window.addEventListener('pagehide', () => { imageDrafts.clear(); adapter.stopImageReads(); imageObserver.disconnect(); });
function productInfoMarkup(label, info, loading, error, checked = '') {
    const build = info?.build;
    const notes = info?.releaseNotes?.version === build?.version ? info?.releaseNotes : null;
    const releaseNotes = notes ? `<h4>${esc(notes.title)} · ${esc(notes.version)}</h4>
    ${notes.publishedAt ? `<p>${esc(notes.publishedAt)}</p>` : ''}
    ${(notes.sections ?? []).map((section) => `<h4>${esc(section.title)}</h4><ul>${section.items.map(item => `<li>${esc(item)}</li>`).join('')}</ul>`).join('')}`
        : `<p>${esc(t('product.releaseNotesUnavailable'))}</p>`;
    return `<section class="product-info">
    <div class="product-info-heading"><h3>${esc(label)}</h3>${build ? `<strong class="product-version">${esc(build.version)}</strong>` : ''}</div>
    ${loading && !build ? readPlaceholder(t('product.loadingVersion')) : ''}
    ${error ? `<p class="action-recovery" role="status">${esc(error)}</p>` : ''}
    ${error && build && checked ? `<p class="muted">${t('about.lastConfirmed', { time: esc(checked) })}</p>` : ''}
    ${build ? `<details class="product-build"><summary>${esc(t('about.buildDetails'))}</summary>
      <dl><dt>${esc(t('product.build'))}</dt><dd>${build.program ? `${esc(build.program)} · ` : ''}<code>${esc(build.commit)}</code>${build.modified ? esc(t('product.modified')) : ''}</dd>
      <dt>${esc(t('product.platform'))}</dt><dd>${esc(build.os)} / ${esc(build.architecture)}</dd></dl></details>
      <details class="product-notes"><summary>${esc(t('product.releaseNotes'))}</summary>${releaseNotes}</details>` : ''}
  </section>`;
}
window.addEventListener("hashchange", () => { adapter.stopImageReads(); adapter.stopFileReads(); });
function consumeImageSubmission(workId, submitted) {
    if (submitted.epoch !== adapter.identityEpoch)
        return;
    for (const key of new Set([submitted.key, submitted.destinationKey])) {
        imageDrafts.consume(key, submitted.images);
        if ((textDraftRevisions.get(key) || 0) === submitted.textRevision && view.drafts[key] === submitted.text)
            view.drafts[key] = '';
        if (imageDraftErrors.get(key) === submitted.error)
            imageDraftErrors.delete(key);
    }
    for (const [key, snapshot] of chatDraftSnapshots)
        if (snapshot === submitted)
            chatDraftSnapshots.delete(key);
    if (pendingImageSubmissions.get(workId) === submitted)
        pendingImageSubmissions.delete(workId);
    render();
}
//# sourceMappingURL=app.js.map