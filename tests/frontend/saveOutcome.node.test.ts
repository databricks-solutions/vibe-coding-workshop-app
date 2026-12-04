// Run: node --experimental-strip-types --test tests/frontend/saveOutcome.node.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { writeDidNotSave, storeUnavailable } from '../../src/api/saveOutcome.ts';

test('a write answered success:false did not save', () => {
  assert.equal(writeDidNotSave({ success: false }), true);
  assert.equal(writeDidNotSave({ success: true }), false);
  assert.equal(writeDidNotSave(undefined), false);
  assert.equal(writeDidNotSave(null), false);
  assert.equal(writeDidNotSave({}), false);
});

test('only a definite not-configured / not-reachable is unavailable', () => {
  assert.equal(storeUnavailable({ configured: false, reachable: null }), true);
  assert.equal(storeUnavailable({ configured: true, reachable: false }), true);
  assert.equal(storeUnavailable({ configured: true, reachable: true }), false);
  assert.equal(storeUnavailable({ configured: true, reachable: null }), false);
  assert.equal(storeUnavailable({ configured: true }), false);
});
