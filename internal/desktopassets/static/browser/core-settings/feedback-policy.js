/** Only exceptional outcomes need a persistent status beyond the original control. */
export function requiresOwnedRecovery(result) {
    return !!(result.unknown || result.error || result.refreshFailed);
}
//# sourceMappingURL=feedback-policy.js.map