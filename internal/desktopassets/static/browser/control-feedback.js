/** An attached control owns its short receipt; a replacement never inherits it. */
export class ControlFeedback {
    changed;
    glyph;
    states = new Map();
    constructor(changed, glyph) {
        this.changed = changed;
        this.glyph = glyph;
    }
    set(owner, message, tone = 'success') {
        if (!owner.isConnected)
            return;
        clearTimeout(this.states.get(owner)?.timer);
        const state = { message, tone, timer: tone === 'success' ? setTimeout(() => {
                this.states.delete(owner);
                this.changed();
            }, 3000) : undefined };
        this.states.set(owner, state);
        this.changed();
    }
    clear() {
        for (const value of this.states.values())
            clearTimeout(value.timer);
        for (const owner of this.states.keys())
            this.remove(owner);
        this.states.clear();
    }
    remove(owner) {
        owner.querySelector(':scope > [data-control-feedback]')?.remove();
        const value = this.rendered.get(owner);
        value?.problem?.remove();
        this.rendered.delete(owner);
    }
    rendered = new Map();
    render(root) {
        for (const owner of this.rendered.keys()) {
            if (!root.contains(owner) || !this.states.has(owner))
                this.remove(owner);
        }
        for (const [owner, state] of this.states) {
            if (!root.contains(owner)) {
                clearTimeout(state.timer);
                this.states.delete(owner);
                continue;
            }
            const message = typeof state.message === 'function' ? state.message() : String(state.message);
            let mark = owner.querySelector(':scope > [data-control-feedback]');
            const previous = this.rendered.get(owner);
            if (mark && previous?.message === message && previous.tone === state.tone)
                continue;
            this.remove(owner);
            mark = document.createElement('span');
            mark.setAttribute('data-control-feedback', '');
            mark.className = `control-feedback ${state.tone}`;
            mark.innerHTML = this.glyph(state.tone === 'success' ? 'check' : 'alert');
            owner.append(mark);
            let problem;
            if (state.tone === 'success') {
                mark.setAttribute('role', 'status');
                const text = document.createElement('span');
                text.className = 'sr-only';
                text.textContent = message;
                mark.append(text);
            }
            else {
                problem = document.createElement('span');
                problem.setAttribute('data-control-problem', '');
                problem.className = 'control-problem';
                problem.setAttribute('role', 'status');
                problem.textContent = message;
                owner.after(problem);
            }
            this.rendered.set(owner, { message, tone: state.tone, problem });
        }
    }
}
//# sourceMappingURL=control-feedback.js.map