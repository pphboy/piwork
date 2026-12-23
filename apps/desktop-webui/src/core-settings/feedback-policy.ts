/** Only exceptional outcomes need a persistent status beyond the original control. */
export function requiresOwnedRecovery(result: {
  readonly unknown?: boolean;
  readonly error?: boolean;
  readonly refreshFailed?: boolean;
}): boolean {
  return !!(result.unknown || result.error || result.refreshFailed);
}
