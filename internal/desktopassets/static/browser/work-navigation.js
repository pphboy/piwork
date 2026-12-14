export function restoreSelection(previous) {
    return { area: previous && ['Services', 'Chat', 'Files'].includes(previous.area) ? previous.area : 'Services',
        path: previous?.path || '/', file: previous?.file || '', service: previous?.service || '',
        port: previous?.port || 0, session: previous?.session || '' };
}
export function parentDirectory(path) {
    return path.replace(/\/+$/, '').slice(0, path.replace(/\/+$/, '').lastIndexOf('/')) || '/';
}
export function missingFileTarget(status) { return status === 404 || status === 410; }
/** Never infer an empty list from a pending or failed read. No I/O or selection mutation. */
export function chooseWorkEntry(input) {
    if (input.admission !== 'allowed')
        return { kind: input.admission };
    if (input.files)
        return { kind: 'files' };
    if (input.services.state !== 'confirmed')
        return { kind: input.services.state };
    const validPort = (port) => Number.isInteger(port) && port > 0 && port <= 65535;
    const candidates = input.services.items.filter(s => s.enabled && s.observed === 'Ready');
    for (const selection of [input.explicitService, input.previousService]) {
        if (selection && validPort(selection.port) && candidates.some(s => s.id === selection.service && s.ports.includes(selection.port)))
            return { kind: 'service', ...selection };
    }
    for (const service of candidates) {
        const port = service.ports.find(validPort);
        if (port !== undefined)
            return { kind: 'service', service: service.id, port };
    }
    return { kind: 'no-entry', chat: input.chat };
}
//# sourceMappingURL=work-navigation.js.map