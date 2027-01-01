import { presentDialog } from '../native-dialog.js';
import { alertMarkup } from '../ui/index.js';
import { pendingDots } from './pending.js';
import { ConsoleError } from './adapter.js';
import { modelPort } from './model-port.js';
import { ICON_SIZE } from './feedback-primitives.js';
import { icon, esc, PageHeader, Section, Feedback, NavLink, StatusLabel, OwnedFeedback } from './components.js';
import { blankModel, modelDraftIssue, modelFields, modelField, modelPlaceholder, modelProtocolHelp, readModelDraft, validateModelControl, modelTestSummary, modelTestDetails, validModelTest } from './model-form.js';
import { t, LocalizedMessage, messageText } from './locale.js';
const blank = blankModel;
const part = encodeURIComponent;
const message = (e) => e instanceof ConsoleError ? e.feedback : e instanceof Error ? e.message : new LocalizedMessage('models.requestFailed');
export class ModelManagement {
    render;
    dirty;
    sessionError;
    showTestDialog;
    port;
    root;
    confirmModel;
    confirmAddDiscard;
    openSavedModel;
    models = [];
    path = '/models';
    draft = blank();
    addOpen = false;
    addDirty = false;
    focusAdd = false;
    filter;
    revision = 0;
    view = 0;
    loading = 0;
    saving = false;
    testing = false;
    reading = false;
    pendingAction = '';
    pendingStarted = 0;
    pendingTimer;
    uncertain = false;
    note = '';
    noteError = false;
    readError = '';
    fieldError = null;
    uncertainWrites = new Map();
    testResult = null;
    testDialog = null;
    testSlowTimer;
    constructor(render, dirty, sessionError = () => false, showTestDialog, port = modelPort, root = document, confirmModel = async () => false, confirmAddDiscard = () => { }, openSavedModel = () => { }) {
        this.render = render;
        this.dirty = dirty;
        this.sessionError = sessionError;
        this.showTestDialog = showTestDialog;
        this.port = port;
        this.root = root;
        this.confirmModel = confirmModel;
        this.confirmAddDiscard = confirmAddDiscard;
        this.openSavedModel = openSavedModel;
        this.root.addEventListener('input', e => {
            const el = e.target;
            if (el.matches('[data-model-filter]')) {
                this.filter = { identity: this.port.identityEpoch, value: el.value };
                this.applyFilter();
                return;
            }
            if (!el.closest('[data-model-form]'))
                return;
            this.capture();
            this.validateLength(el);
            this.revision++;
            this.dirty(true);
            if (this.addOpen)
                this.addDirty = true;
            if (el.id === 'model-api') {
                const input = this.root.querySelector('#model-base-url');
                if (input)
                    input.placeholder = modelPlaceholder(this.draft.api);
                const help = this.root.querySelector('#model-base-url-help');
                if (help)
                    help.textContent = modelProtocolHelp(this.draft.api);
            }
            if (this.fieldError && this.fieldInput(this.fieldError.field) === el) {
                if (this.noteError && messageText(this.note) === messageText(this.fieldError.message)) {
                    this.note = '';
                    this.noteError = false;
                    this.root.querySelector('#model-note')?.replaceChildren();
                }
                this.fieldError = null;
                el.removeAttribute('aria-invalid');
                el.removeAttribute('aria-errormessage');
                this.root.querySelector('#model-field-error')?.remove();
            }
            this.markTestStale();
        });
        this.root.addEventListener('submit', e => {
            if (!e.target.dataset.modelForm)
                return;
            e.preventDefault();
            void this.save();
        });
        this.root.addEventListener('click', e => {
            const el = e.target.closest('[data-model-action]');
            if (!el)
                return;
            e.preventDefault();
            void this.action(el.dataset.modelAction, el.dataset.id);
        });
    }
    leave() {
        clearInterval(this.pendingTimer);
        clearTimeout(this.testSlowTimer);
        this.pendingTimer = undefined;
        this.testSlowTimer = undefined;
        this.view++;
        this.addOpen = false;
        this.addDirty = false;
        this.draft.key = '';
        this.testDialog?.close();
        this.testDialog = null;
    }
    reset() {
        this.uncertainWrites.clear();
        this.filter = undefined;
        this.leave();
        clearInterval(this.pendingTimer);
        this.pendingTimer = undefined;
        this.reading = false;
        this.pendingAction = '';
        this.testDialog?.close();
        this.testDialog = null;
        this.models = [];
        this.draft = blank();
        this.testResult = null;
        this.fieldError = null;
        this.note = '';
        this.readError = '';
        this.saving = false;
        this.testing = false;
        this.uncertain = false;
        this.revision++;
        this.loading++;
        this.view++;
    }
    get writePending() { return this.saving; }
    model() { return this.models.find(m => this.path === '/models/' + part(m.id)); }
    sameView(path, epoch, view) { return path === this.path && epoch === this.port.identityEpoch && view === this.view; }
    async load(path, preserveDraft = false) {
        const ticket = ++this.loading, epoch = this.port.identityEpoch, changed = !preserveDraft || path !== this.path;
        this.path = path;
        if (changed) {
            this.addOpen = false;
            this.addDirty = false;
            this.draft.key = '';
            this.testDialog?.close();
            this.testDialog = null;
            this.view++;
            clearInterval(this.pendingTimer);
            clearTimeout(this.testSlowTimer);
            this.reading = false;
            this.pendingAction = '';
            this.saving = false;
            this.testing = false;
            this.draft = blank();
            this.testResult = null;
            this.fieldError = null;
            this.note = '';
            this.readError = '';
            const uncertain = this.uncertainWrites.get(path);
            this.uncertain = uncertain?.identity === epoch;
            if (this.uncertain) {
                this.note = uncertain?.message;
                this.noteError = true;
            }
        }
        this.revision++;
        this.markTestStale();
        const value = await this.port.readModels();
        if (ticket !== this.loading || epoch !== this.port.identityEpoch)
            return;
        if (!Array.isArray(value.models))
            throw new ConsoleError('INVALID_RESPONSE', new LocalizedMessage('models.dataIncomplete'));
        this.models = value.models;
        const m = this.model();
        if (changed)
            this.draft = m ? { name: m.name, model: m.model, api: m.api, baseUrl: m.baseUrl, key: '' } : blank();
    }
    capture() {
        const form = this.root.querySelector('[data-model-form]');
        if (form)
            this.draft = readModelDraft(form);
    }
    validateLength(el) { validateModelControl(el); }
    applyFilter() {
        const input = this.root.querySelector('[data-model-filter]');
        if (!input)
            return;
        const value = this.filter?.identity === this.port.identityEpoch ? this.filter.value : '';
        if (input.value !== value)
            input.value = value;
        const query = value.trim().toLowerCase();
        let matches = 0;
        for (const row of this.root.querySelectorAll('.model-catalog .catalog-row')) {
            const identity = row.querySelector('.model-identity')?.textContent || '';
            row.hidden = !identity.toLowerCase().includes(query);
            if (!row.hidden)
                matches++;
        }
        const empty = this.root.querySelector('[data-model-no-results]');
        if (empty)
            empty.hidden = matches > 0;
    }
    afterRender() {
        this.applyFilter();
        const addDialog = this.root.querySelector('[data-model-add-dialog]');
        if (addDialog && !addDialog.open) {
            addDialog.addEventListener('cancel', event => { event.preventDefault(); void this.action('cancel-add'); });
            presentDialog(addDialog);
            if (this.focusAdd) {
                addDialog.querySelector('#model-id')?.focus();
                this.focusAdd = false;
            }
        }
        this.root.querySelectorAll('[data-model-max-length]').forEach(el => this.validateLength(el));
        const key = this.root.querySelector('#model-key');
        if (key)
            key.value = this.draft.key;
        if (this.fieldError) {
            const input = this.fieldInput(this.fieldError.field);
            if (input) {
                input.setAttribute('aria-invalid', 'true');
                input.setAttribute('aria-errormessage', 'model-field-error');
                this.root.querySelector('#model-field-error')?.remove();
                input.insertAdjacentHTML('afterend', alertMarkup('error', esc(messageText(this.fieldError.message)), {
                    id: 'model-field-error', classes: 'field-error field-alert',
                }));
            }
        }
    }
    fieldInput(field) {
        return this.root.querySelector('#' + CSS.escape(modelField(field)));
    }
    inputFailure(field, text) {
        this.fieldError = { field, message: text };
        this.note = '';
        this.render();
        this.fieldInput(field)?.focus();
    }
    markTestStale() {
        const el = this.root.querySelector('#model-test-result');
        if (el)
            el.innerHTML = this.testMarkup();
        this.testDialog?.update(this.testModalMarkup());
    }
    testMarkup() { return modelTestSummary(this.testResult, this.revision); }
    testModalMarkup() { return modelTestDetails(this.testResult, this.revision); }
    openTestResult() {
        if (this.testResult && this.showTestDialog) {
            this.testDialog?.close();
            this.testDialog = this.showTestDialog(this.testModalMarkup());
        }
    }
    refreshLocale() { if (this.testResult)
        this.testDialog?.update(this.testModalMarkup()); }
    beginPending(action) {
        this.pendingAction = action;
        this.pendingStarted = Date.now();
        clearInterval(this.pendingTimer);
        this.pendingTimer = setInterval(() => { if (Date.now() - this.pendingStarted >= 10000)
            this.render(); }, 1000);
    }
    endPending() {
        this.pendingAction = '';
        clearInterval(this.pendingTimer);
        this.pendingTimer = undefined;
    }
    pendingText(action, idle) {
        const pending = this.pendingAction === action;
        return `<span class="button-pending-content${pending ? ' is-pending' : ''}"><span>${esc(idle)}</span>${pending ? `<span class="button-pending-indicator">${pendingDots()}</span>` : ''}</span>`;
    }
    busy(action) { return `aria-busy="${this.pendingAction === action}"`; }
    form(m, introduction = '') {
        const fields = `${modelFields(this.draft, !!m)}<p class="help">${t('setup.model.testHelp')}</p>`;
        const content = m ? fields : `
     <div class="desktop-dialog-body">
       ${introduction}
       <div class="form-grid">${fields}</div>
       <div id="model-test-result">${this.testMarkup()}</div>
     </div>`;
        return `<form data-model-form="model" class="${m ? 'form-grid' : 'desktop-dialog-layout'}">
 ${content}
 <div class="${m ? 'form-actions' : 'desktop-dialog-footer'}">
    <button class="btn secondary" type="button" data-model-action="test" ${this.testing || this.uncertain ? 'disabled' : ''} aria-busy="${this.testing}"><span class="button-pending-content${this.testing ? ' is-pending' : ''}"><span>${t('setup.model.test')}</span><span class="button-pending-indicator">${this.testing ? pendingDots() : ''}</span></span></button>
    ${!m ? `<button class="btn secondary" type="button" data-model-action="cancel-add" ${this.saving ? 'disabled' : ''}>${t('common.cancel')}</button>` : ''}<button class="btn primary" type="submit" ${this.saving || this.reading || this.uncertain ? 'disabled' : ''} ${this.busy('save')}>${this.pendingText('save', m ? t('models.save') : t('models.add'))}</button>
 </div></form>`;
    }
    markUncertain(value, confirmedId, confirmed = !!confirmedId) {
        this.uncertain = value;
        if (value)
            this.uncertainWrites.set(this.path, { identity: this.port.identityEpoch, confirmedId, confirmed, message: this.note });
        else
            this.uncertainWrites.delete(this.path);
    }
    markup(defaultRef, defaultActionDisabled = false) {
        const defaultBadge = (model) => model.modelRef === defaultRef
            ? StatusLabel(t('coreSettings.defaultModel'), 'neutral') : '';
        const m = this.model();
        const message = this.readError && this.note ? t('models.readAfterWriteFailed', { result: messageText(this.note), detail: messageText(this.readError) }) : messageText(this.readError || this.note);
        const unknown = this.uncertain && !this.uncertainWrites.get(this.path)?.confirmed;
        const note = message && !this.fieldError ? OwnedFeedback(message, unknown ? 'unknown' : this.noteError || this.readError ? 'warning' : 'success') : '';
        const add = `<button class="btn primary" type="button" data-model-action="open-add">${icon('plus', ICON_SIZE.inline)} ${t('models.add')}</button>`;
        const refresh = `<button class="btn secondary" data-model-action="read" ${this.reading || this.saving ? 'disabled' : ''} ${this.busy('read')}>${icon('refresh', ICON_SIZE.inline)} ${this.pendingText('read', t('models.read'))}</button>`;
        const listing = this.path === '/models';
        let body = PageHeader(t('coreSettings.models'), t('models.pageDescription'), listing ? add : refresh + NavLink(t('models.configureRuntime'), '/runtime', 'btn secondary'), listing ? '' : NavLink(t('models.all'), '/models'));
        body += `<div id="model-pending-note" role="status">${this.pendingAction && Date.now() - this.pendingStarted >= 10000 ? t('models.pendingNote', { target: this.pendingAction === 'read' ? t('models.pendingRead') : t('models.pendingWrite'), seconds: Math.floor((Date.now() - this.pendingStarted) / 1000) }) : ''}</div><div id="model-note">${!this.addOpen ? note : ''}</div>`;
        const selected = this.models.find(model => model.modelRef === defaultRef);
        const runtime = `<div class="model-default">
   <div><h2>${t('coreSettings.defaultModel')}</h2><p>${esc(selected?.name || defaultRef || t('runtime.notConfigured'))}</p></div>
   ${NavLink(t('models.configureRuntime') + icon('chevron', ICON_SIZE.inline), '/runtime', 'btn secondary setting-row-action')}
 </div>`;
        if (listing)
            return body + Section(t('models.sectionModels') + ' · ' + this.models.length, '', `<div class="section-body">${this.models.length ? this.models.map(model => `
     <div class="catalog-row">
       <span class="model-glyph" aria-hidden="true">${esc(Array.from((model.name || '').trim() || model.model || '')[0]?.toUpperCase() || '·')}</span>
       <div class="model-identity">
         <a href="/models/${part(model.id)}" data-nav><strong>${esc(model.name)}</strong></a>${defaultBadge(model)}
         <p>${esc(model.api === 'openai-responses' ? 'OpenAI Responses' : 'Anthropic Messages')} · <code>${esc(model.model)}</code> · <small>${esc(model.id.slice(-8))}</small></p>
       </div>
       <div class="settings-model-badges">
         <span class="model-credential">${icon('key', ICON_SIZE.inline)} ${model.credentialAvailable ? t('models.keyAvailable') : t('models.keyUnavailable')}</span>
         ${StatusLabel(model.enabled ? t('models.enabled') : t('models.disabled'), model.enabled ? 'success' : 'neutral')}
       </div>
       ${icon('chevron', ICON_SIZE.inline)}
     </div>`).join('') : `<p>${t('models.empty')}</p>`}<p data-model-no-results hidden>${t('models.noResults')}</p></div>
   <p class="help">${t('models.sectionModelsDescription')}</p>`, `${this.models.length ? `<label class="model-filter">${icon('search', ICON_SIZE.inline)}<input data-model-filter type="search" autocomplete="off" placeholder="${esc(t('models.search'))}" aria-label="${esc(t('models.search'))}"></label>` : ''}${refresh}`, 'model-catalog') + runtime + (this.addOpen ? `<dialog data-model-add-dialog class="settings-child-dialog desktop-dialog-surface desktop-dialog-layout" aria-labelledby="model-add-title"><header class="desktop-dialog-header"><h2 class="desktop-dialog-title" id="model-add-title">${t('models.addSection')}</h2>
   <button type="button" data-model-action="cancel-add" class="btn desktop-dialog-close" aria-label="${esc(t('common.close'))}" ${this.saving ? 'disabled' : ''}>${icon('close', ICON_SIZE.control)}</button>
 </header>${this.form(undefined, `<p>${t('models.addDescription')}</p>${note}${this.uncertain ? `<button class="btn secondary" type="button" data-model-action="read" ${this.reading || this.saving ? 'disabled' : ''} ${this.busy('read')}>${this.pendingText('read', t('models.read'))}</button><ul>${this.models.map(model => `<li>${esc(model.name)} · <code>${esc(model.id)}</code> · <code>${esc(model.model)}</code></li>`).join('')}</ul>` : ''}`)}</dialog>` : '');
        if (!m)
            return body + Feedback(t('models.unavailable'), 'warning');
        return body + Section(m.name, m.api === 'openai-responses' ? 'OpenAI Responses' : 'Anthropic Messages', `<div class="section-body"><p class="settings-model-badges">${StatusLabel(m.enabled ? t('models.enabled') : t('models.disabled'), m.enabled ? 'success' : 'neutral')}${defaultBadge(m)}</p>${this.form(m)}<div id="model-test-result">${this.testMarkup()}</div><div class="form-actions"><button class="btn secondary" data-model-action="${m.enabled ? 'disable' : 'enable'}" data-id="${esc(m.id)}" ${this.saving || this.reading || this.uncertain ? 'disabled' : ''} ${this.busy(m.enabled ? 'disable' : 'enable')}>${this.pendingText(m.enabled ? 'disable' : 'enable', m.enabled ? t('models.disableModel') : t('models.enableModel'))}</button><button class="btn danger" data-model-action="delete" data-id="${esc(m.id)}" ${this.saving || this.reading || this.uncertain ? 'disabled' : ''} ${this.busy('delete')}>${this.pendingText('delete', t('models.deleteModel'))}</button><button class="btn secondary" data-action="choose-default-model" data-model-ref="${esc(m.modelRef)}" ${defaultActionDisabled || !defaultRef || m.modelRef === defaultRef || !m.enabled || !m.credentialAvailable || this.saving || this.reading || this.uncertain ? 'disabled' : ''}>${t('coreSettings.setDefaultModel')}</button></div><p class="help">${t('models.helpExisting')}</p></div>`);
    }
    async save() {
        if (this.saving || this.reading || this.uncertain)
            return;
        this.capture();
        const issue = modelDraftIssue(this.draft, !!this.model());
        if (issue) {
            this.inputFailure(issue.field, issue.message);
            return;
        }
        const m = this.model(), path = this.path, epoch = this.port.identityEpoch, view = this.view, submitted = this.draft;
        let confirmedId;
        this.saving = true;
        this.beginPending('save');
        this.note = '';
        this.readError = '';
        this.fieldError = null;
        this.render();
        try {
            const d = submitted;
            const value = await (m ? this.port.update(m.id, { name: d.name.trim(), model: d.model.trim(), api: d.api, baseUrl: d.baseUrl.trim(), ...(d.key ? { credential: d.key } : {}) }) : this.port.create({ name: d.name.trim(), model: d.model.trim(), api: d.api, baseUrl: d.baseUrl.trim(), ...(d.key ? { credential: d.key } : {}) }));
            if (typeof value.id !== 'string')
                throw new ConsoleError('RESULT_UNKNOWN', new LocalizedMessage('models.resultUnknown'));
            confirmedId = value.id;
            if (!this.sameView(path, epoch, view))
                return;
            this.revision++;
            const newerDraft = this.draft !== submitted;
            this.dirty(newerDraft);
            if (!m && !newerDraft) {
                this.draft = blank();
                this.addOpen = false;
                this.addDirty = false;
            }
            this.render();
            await this.load(path, true);
            if (!this.sameView(path, epoch, view))
                return;
            this.note = new LocalizedMessage('models.saved');
            this.noteError = false;
            if (!m && !newerDraft)
                this.openSavedModel(value.id);
        }
        catch (e) {
            if (this.sessionError(e, epoch))
                return;
            if (this.sameView(path, epoch, view)) {
                if (!confirmedId && e instanceof ConsoleError && e.field)
                    this.fieldError = { field: e.field, message: e.feedback };
                this.note = confirmedId ? new LocalizedMessage('models.savedRefresh') : message(e);
                this.noteError = true;
                this.markUncertain(!!confirmedId || e instanceof ConsoleError && e.code === 'RESULT_UNKNOWN', confirmedId);
            }
        }
        finally {
            submitted.key = '';
            if (this.sameView(path, epoch, view)) {
                this.saving = false;
                this.endPending();
                this.render();
                if (this.addOpen) {
                    if (this.fieldError)
                        this.fieldInput(this.fieldError.field)?.focus();
                    else if (this.noteError)
                        this.root.querySelector(this.uncertain ? '[data-model-add-dialog] [data-model-action="read"]' : '[data-model-add-dialog] #model-id')?.focus();
                }
            }
        }
    }
    async action(action, id) {
        if (action === 'open-add') {
            if (this.path !== '/models' || this.addOpen)
                return;
            this.addOpen = true;
            this.focusAdd = true;
            this.addDirty = false;
            this.draft = blank();
            this.testResult = null;
            this.fieldError = null;
            if (!this.uncertain) {
                this.note = '';
                this.readError = '';
                this.noteError = false;
            }
            this.render();
            return;
        }
        if (action === 'cancel-add') {
            if (!this.addOpen || this.saving)
                return;
            const path = this.path, epoch = this.port.identityEpoch, view = this.view;
            const close = () => {
                if (!this.sameView(path, epoch, view) || !this.addOpen || this.saving)
                    return;
                this.view++;
                this.draft.key = '';
                this.draft = blank();
                this.addOpen = false;
                this.addDirty = false;
                this.testing = false;
                this.testResult = null;
                this.fieldError = null;
                this.testDialog?.close();
                this.testDialog = null;
                clearTimeout(this.testSlowTimer);
                this.dirty(false);
                this.render();
                this.root.querySelector('[data-model-action="open-add"]')?.focus();
            };
            if (this.addDirty) {
                // The test result can outlive a render of the add dialog. Close it before
                // the discard prompt so retaining the draft can return focus to the form.
                this.testDialog?.close();
                this.testDialog = null;
                const dialog = this.root.querySelector('[data-model-add-dialog]');
                if (dialog && !dialog.contains(dialog.ownerDocument.activeElement))
                    dialog.querySelector('#model-id')?.focus();
                this.confirmAddDiscard(close);
            }
            else
                close();
            return;
        }
        if (action === 'edit-test') {
            this.testDialog?.close();
            this.fieldInput(this.testResult?.errorField || 'model')?.focus();
            return;
        }
        if (action === 'test') {
            await this.test();
            return;
        }
        if (action === 'view-test') {
            this.openTestResult();
            return;
        }
        if (action === 'read') {
            if (this.reading || this.saving)
                return;
            const path = this.path, epoch = this.port.identityEpoch, view = this.view;
            const restoreRefresh = typeof document !== 'undefined' && document.activeElement?.matches('[data-model-action="read"]');
            this.capture();
            this.reading = true;
            this.beginPending('read');
            this.render();
            try {
                await this.load(path, true);
                if (!this.sameView(path, epoch, view))
                    return;
                // Without a returned create ID, a matching name/model may predate the
                // write. With a receipt, only the original ID can recover the catalog.
                const lock = this.uncertainWrites.get(path);
                if (path !== '/models' || !this.uncertain || (lock?.confirmedId && this.models.some(model => model.id === lock.confirmedId)))
                    this.markUncertain(false);
                this.note = this.uncertain ? lock?.message : lock?.confirmedId ? new LocalizedMessage('models.saved') : '';
                this.readError = '';
                this.noteError = this.uncertain;
            }
            catch (e) {
                if (this.sessionError(e, epoch) || !this.sameView(path, epoch, view))
                    return;
                this.readError = message(e);
                if (!this.uncertain)
                    this.note = '';
            }
            finally {
                if (this.sameView(path, epoch, view)) {
                    this.reading = false;
                    this.endPending();
                    this.render();
                    if (this.addOpen)
                        this.root.querySelector('[data-model-add-dialog] [data-model-action="read"]')?.focus();
                    else if (restoreRefresh && document.activeElement === document.body) {
                        this.root.querySelector('[data-model-action="read"]:enabled')?.focus({ preventScroll: true });
                    }
                }
            }
            return;
        }
        if (action !== 'enable' && action !== 'disable' && action !== 'delete')
            return;
        if (this.saving || this.reading || this.uncertain)
            return;
        const m = this.models.find(m => m.id === id);
        if (!m || this.model()?.id !== m.id)
            return;
        const path = this.path, epoch = this.port.identityEpoch, view = this.view;
        if (!await this.confirmModel(action, m.name))
            return;
        if (!this.sameView(path, epoch, view) || this.saving || this.reading || this.uncertain || this.model() !== m)
            return;
        let committed = false;
        this.saving = true;
        this.beginPending(action);
        this.note = '';
        this.readError = '';
        this.render();
        try {
            if (action === 'delete')
                await this.port.remove(m.id);
            else
                await this.port.setEnabled(m.id, action === 'enable');
            committed = true;
            if (!this.sameView(path, epoch, view))
                return;
            await this.load(path, true);
            if (!this.sameView(path, epoch, view))
                return;
            this.note = new LocalizedMessage('models.stateSaved');
            this.noteError = false;
        }
        catch (e) {
            if (this.sessionError(e, epoch))
                return;
            if (this.sameView(path, epoch, view)) {
                this.note = committed ? new LocalizedMessage('models.stateSavedRefresh') : message(e);
                this.noteError = true;
                this.markUncertain(committed || e instanceof ConsoleError && e.code === 'RESULT_UNKNOWN', undefined, committed);
            }
        }
        finally {
            if (this.sameView(path, epoch, view)) {
                this.saving = false;
                this.endPending();
                this.render();
            }
        }
    }
    async test() {
        if (this.testing || this.saving || this.reading || this.uncertain)
            return;
        this.capture();
        const m = this.model(), path = this.path, epoch = this.port.identityEpoch, view = this.view, revision = this.revision, d = { ...this.draft };
        const model = d.model.trim(), baseUrl = d.baseUrl.trim();
        if (!model || !baseUrl || !m && !d.key.trim()) {
            const field = !model ? 'model' : !baseUrl ? 'baseUrl' : 'credential';
            this.inputFailure(field, new LocalizedMessage(field === 'credential' ? 'models.enterKey' : field === 'baseUrl' ? 'models.enterUrl' : 'models.enterModel'));
            return;
        }
        const issue = modelDraftIssue(d, !!m);
        if (issue) {
            this.inputFailure(issue.field, new LocalizedMessage('models.issueSuffix', { message: messageText(issue.message) }));
            return;
        }
        const input = { ...(m ? { modelId: m.id } : {}), api: d.api, baseUrl, model, ...(d.key ? { credential: d.key } : {}) };
        const record = { target: { provider: d.name || model, api: d.api, model }, revision, pending: true, startedAt: Date.now() };
        this.note = '';
        this.noteError = false;
        this.fieldError = null;
        this.testResult = record;
        this.testing = true;
        this.openTestResult();
        this.render();
        clearTimeout(this.testSlowTimer);
        this.testSlowTimer = setTimeout(() => { if (this.sameView(path, epoch, view) && this.testResult === record && record.pending)
            this.markTestStale(); }, 10000);
        try {
            const value = await this.port.test(input);
            if (!validModelTest(value))
                throw new ConsoleError('RESULT_UNKNOWN', new LocalizedMessage('models.testIncomplete'));
            if (this.sameView(path, epoch, view) && this.testResult === record)
                record.value = value;
        }
        catch (e) {
            if (this.sessionError(e, epoch))
                return;
            if (this.sameView(path, epoch, view) && this.testResult === record) {
                record.error = message(e);
                if (e instanceof ConsoleError) {
                    record.errorField = e.field;
                    record.diagnosticId = e.correlationId;
                    record.notStarted = ['INVALID_REQUEST', 'NOT_FOUND', 'MODEL_UNAVAILABLE', 'MODEL_TEST_BUSY', 'UNSUPPORTED_MEDIA_TYPE'].includes(e.code);
                    if (e.field)
                        this.fieldError = { field: e.field, message: e.feedback };
                }
            }
        }
        finally {
            if (this.sameView(path, epoch, view) && this.testResult === record) {
                clearTimeout(this.testSlowTimer);
                this.testSlowTimer = undefined;
                record.pending = false;
                this.testing = false;
                this.render();
                this.testDialog?.update(this.testModalMarkup());
            }
        }
    }
}
//# sourceMappingURL=model-management.js.map