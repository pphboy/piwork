// Synthetic data for ordinary Work fixtures. Tests for a specific error or
// page supply their response first. Never intercept a real Core request.
type Row = Record<string, any>;
export const historyCapabilities = { contractVersion: 1, profile: 'session-history-v1', pageBytes: 524288 };
export const chatCapabilities = { contractVersion: 5 };
const description = {
  modelRef: null,
  provider: 'fixture',
  model: 'one',
  label: 'Work model',
};
const model = {
  ...description,
  thinkingLevels: ['off'],
  defaultThinkingLevel: 'off',
};
export function chatReply(path: string, method: string, prompt = 'original prompt'): Row | undefined {
  if (method !== 'GET') return;
  const [scope, workId, resource, sessionId, endpoint] = path.split('/');
  if (scope !== 'works' || !workId) return;
  if (resource === 'history-capabilities') return historyCapabilities;
  if (resource === 'chat-capabilities') return chatCapabilities;
  if (resource === 'chat-models')
    return {
      contractVersion: 2,
      models: [{ ...model, modelRef: 'model-test-0000000001', label: 'Test model' }],
      defaultModel: model,
      availability: 'available',
      checkedAt: new Date().toISOString(),
    };
  if (resource === 'sessions' && sessionId) {
    if (endpoint === 'chat-options')
      return {
        sessionId,
        modelRef: null,
        thinkingLevel: 'off',
        model: description,
        availability: 'available',
        checkedAt: new Date().toISOString(),
      };
    if (endpoint === 'history')
      return {
        session: { workId, sessionId, modelPreference: null, source: { kind: 'chat' } },
        messages: prompt ? [{ role: 'user', text: prompt }] : [],
        runs: [],
      };
  }
}

// Build one current, bounded response from the scenario's message examples.
// Explicit pages (including malformed ones) pass through unchanged.
export function historyPage(path: string, search: string | undefined, data: unknown) {
  const page = data as Row;
  if (!path.endsWith('/history') || !Array.isArray(page?.messages) || page.contractVersion !== undefined) return data;
  const [, workId, , sessionId] = path.split('/');
  const query = new URLSearchParams(search);
  const run = query.get('runId');
  const segments = page.messages.flatMap((entry: Row, entryOrder: number) => {
    if (run && entry.runId !== run) return [];
    const entryId = entry.entryId ?? [entry.runId ?? sessionId, entry.role, entryOrder].join('-');
    const blocks = entry.blocks ?? [{ type: 'text', text: entry.text }];
    return blocks.map((block: Row, blockIndex: number) => {
      const text = block.text ?? block.result?.text ?? '';
      return {
        entryId,
        entryOrder,
        role: entry.role,
        runId: entry.runId,
        blockId: block.blockId ?? entryId + '-' + blockIndex,
        blockIndex,
        blockCount: blocks.length,
        type: block.type,
        byteOffset: 0,
        text,
        totalBytes: Buffer.byteLength(text),
        complete: true,
        image: block.image,
        toolCallId: block.toolCallId,
        toolName: block.toolName,
        resultKind: block.result?.kind,
        truncated: block.result?.truncated,
        isError: block.result?.isError,
      };
    });
  });
  return {
    contractVersion: 1,
    session: { workId, sessionId, ...page.session },
    snapshotId: query.get('snapshot') ?? 'snapshot-' + page.messages.length,
    segments,
    runs: page.runs ?? [],
    hasMore: false,
    nextCursor: null,
  };
}
