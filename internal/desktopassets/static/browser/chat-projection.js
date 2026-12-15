import { t } from './locale.js';
export function memoryResultSummary(result, toolName) {
    if (!['brain_experience', 'brain_feedback', 'package:piwork-brain:brain_experience', 'package:piwork-brain:brain_feedback'].includes(toolName ?? '') || result?.kind !== 'text')
        return;
    if (result.isError)
        return t('d.chat.memoryFailed');
    try {
        const value = JSON.parse(result.text), version = (n) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
        if (value.memoryCommit?.status === 'effective' && version(value.memoryCommit.version))
            return t('d.chat.memoryEffective', { version: value.memoryCommit.version });
        if (value.status === 'staged' && version(value.version))
            return t('d.chat.memoryCandidate', { version: value.version });
        if (value.status === 'invalidated' && version(value.version))
            return t('d.chat.memoryInvalidated', { version: value.version });
        if (version(value.adoptedExperienceVersion) && version(value.effectiveVersion))
            return t('d.chat.memoryAdopted', { adopted: value.adoptedExperienceVersion, effective: value.effectiveVersion });
        if (version(value.version) && Array.isArray(value.items))
            return t('d.chat.memoryEntries', { match: t(value.items.length ? 'd.chat.memoryMatching' : 'd.chat.memoryNoMatch'), version: value.version, limited: value.truncated ? t('d.chat.memoryLimited') : '' });
    }
    catch { /* Unknown or truncated results remain the actual bounded preview. */ }
}
export function resultText(result, toolName) {
    const summary = memoryResultSummary(result, toolName);
    return result?.kind === 'text' ? `${summary ? `${summary}\n` : ''}${result.text}${result.truncated ? t('d.chat.previewLimited') : ''}` : result?.kind === 'non-text' ? t('d.chat.nonTextResult') : t('d.chat.resultUnconfirmed');
}
export function upsertTool(messages, incoming) {
    const existing = incoming.runId && incoming.tool?.id ? messages.find(message => message.runId === incoming.runId && message.tool?.id === incoming.tool?.id) : undefined;
    if (!existing) {
        messages.push(incoming);
        return;
    }
    if (existing.tool?.status === 'Completed' || existing.tool?.status === 'Failed')
        return;
    existing.tool = incoming.tool;
}
export function historyMessages(raw) {
    const messages = [];
    for (const message of raw) {
        if (!['user', 'assistant', 'toolResult'].includes(message.role))
            continue;
        if (message.role === 'user' && message.blocks?.some((block) => block.type === 'image')) {
            messages.push({ id: message.runId ? `${message.runId}-user` : message.entryId, runId: message.runId || undefined, role: 'user', text: message.blocks.filter((b) => b.type === 'text').map((b) => b.text).join(''), images: message.blocks.filter((b) => b.type === 'image').map((b) => b.image) });
            continue;
        }
        if (!message.blocks?.length) {
            messages.push(message.role === 'toolResult' ? { id: message.entryId, runId: message.runId || undefined, role: 'assistant', text: '', tool: { name: t('d.chat.toolResult'), status: t('d.chat.toolUnconfirmed'), content: resultText(undefined) } } : { id: message.entryId, runId: message.runId || undefined, role: message.role, text: message.text ?? '' });
            continue;
        }
        for (const block of message.blocks) {
            if (block.type === 'text')
                messages.push({ id: block.blockId, runId: message.runId || undefined, role: message.role, text: block.text });
            else
                upsertTool(messages, { id: message.runId ? `${message.runId}-tool-${block.toolCallId}` : block.blockId, runId: message.runId || undefined, role: 'assistant', text: '', tool: { id: block.toolCallId, name: block.toolName, status: block.type === 'tool-call' ? 'Result not confirmed' : block.result?.isError ? 'Failed' : 'Completed', isError: block.result?.isError, content: resultText(block.result, block.toolName) } }); // i18n-exempt: internal tool status compared and rendered separately
        }
    }
    return messages;
}
export function activityGroups(messages, previous = []) {
    const groups = [];
    messages.forEach((message, index) => {
        if (!message.text && !message.tool && !message.images?.length && !message.pendingImages?.length)
            return;
        const last = groups.at(-1);
        if (message.tool && message.runId && last?.activity && last.messages[0]?.runId === message.runId)
            last.messages.push(message);
        else
            groups.push({ key: message.historyDisplayKey ?? message.id ?? `${message.runId || 'legacy'}-${index}`, messages: [message], activity: !!message.tool });
    });
    // A page may prepend older calls to an already expanded Activity. Reuse its
    // identity through a surviving call, rather than changing it to the new head.
    const identity = (message) => message.runId && message.tool?.id
        ? JSON.stringify([message.runId, message.tool.id])
        : message.id ? JSON.stringify([message.runId ?? null, message.id]) : undefined;
    const prior = new Map();
    for (const group of previous)
        if (group.activity)
            for (const message of group.messages) {
                const id = identity(message);
                if (id)
                    prior.set(id, group.key);
            }
    const used = new Set();
    for (const group of groups)
        if (group.activity) {
            const retained = group.messages.map(message => { const id = identity(message); return id ? prior.get(id) : undefined; }).find(key => key !== undefined && !used.has(key));
            if (retained !== undefined)
                group.key = retained;
            const base = group.key;
            let suffix = 0;
            while (used.has(group.key))
                group.key = `${base}:activity-${++suffix}`;
            used.add(group.key);
        }
    return groups;
}
/** Display identity only; the enclosing Work/Session owns the reading anchor. */
export function messageReadingSource(message) {
    return message.historyDisplaySource ?? message.id;
}
/** Only a changed source fragmentation needs prose relocation; stable nodes retain their pixel offset. */
export function readingFragmentsChanged(anchorKey, previous, current) {
    return current.length > 0 && (!current.includes(anchorKey) || previous.length !== current.length
        || previous.some((key, index) => key !== current[index]));
}
//# sourceMappingURL=chat-projection.js.map