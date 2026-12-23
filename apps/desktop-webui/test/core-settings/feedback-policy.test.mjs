import assert from 'node:assert/strict';
import test from 'node:test';
import { requiresOwnedRecovery } from '../../src/core-settings/feedback-policy.ts';

test('unknown, explicit failure and failed refresh need persistent feedback at the original object', () => {
  for (const result of [{ unknown: true }, { error: true }, { refreshFailed: true }]) {
    assert.equal(requiresOwnedRecovery(result), true);
  }
  assert.equal(requiresOwnedRecovery({}), false);
});
