/** Use the decoded workspace path; literal percent text is part of the name. */
export function renameField(path: string, directory: boolean): { value: string; selectionStart: number; selectionEnd: number } {
  const withoutTrailingSlash = path.replace(/\/+$/, '');
  const value = withoutTrailingSlash.slice(withoutTrailingSlash.lastIndexOf('/') + 1);
  const extension = value.lastIndexOf('.');
  return { value, selectionStart: 0, selectionEnd: !directory && extension > 0 ? extension : value.length };
}

/** Match name trimming and the existing workspace path restrictions, without URL decoding. */
export function validLocalName(name: string): boolean {
  const value = name.trim();
  return !!value && value !== '.' && value !== '..' && !/[\\/\x00-\x1f\x7f]/.test(value);
}

export interface NameSubmitContext {
  modal: string;
  transfer?: string;
  targetId: string;
  key: string;
  keyCode: number;
  composing: boolean;
  isComposing: boolean;
  name: string;
  enabled: boolean;
  busy: boolean;
  blocked: boolean;
  overwrite: boolean;
}

/** The caller must use the current dialog's button and the existing action admission path. */
export function canSubmitName(context: NameSubmitContext): boolean {
  return (context.modal === 'new-folder' || context.modal === 'file-transfer' && context.transfer === 'rename') &&
    context.targetId === 'form-name' && context.key === 'Enter' && context.keyCode !== 229 &&
    !context.composing && !context.isComposing && context.enabled && !context.busy && !context.blocked &&
    !context.overwrite && validLocalName(context.name);
}

/** The account menu has no editor or submit action. No other dialog gets backdrop dismissal. */
export function canDismissLightModal(modal: string): boolean {
  return modal === 'account';
}

/** Edges count as inside. Invalid/empty geometry must never qualify for dismissal. */
export function pointOutsideDialog(
  point: { x: number; y: number },
  rect: { left: number; top: number; right: number; bottom: number },
): boolean {
  return [point.x, point.y, rect.left, rect.top, rect.right, rect.bottom].every(Number.isFinite) &&
    rect.right > rect.left && rect.bottom > rect.top &&
    (point.x < rect.left || point.x > rect.right || point.y < rect.top || point.y > rect.bottom);
}

/** Only a live, positively known active request can admit a new cancel action. */
export function canCancelPiRequest(request: { disposition?: string; state?: string } | undefined, usable: boolean): boolean {
  return usable && request?.disposition === 'live' &&
    ['pending', 'running', 'waiting_result', 'waiting_apply'].includes(request.state || '');
}
