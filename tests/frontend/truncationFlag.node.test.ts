// Node unit tests for the persisted step-truncation flags.
//
// Run: node --experimental-strip-types --test tests/frontend/truncationFlag.node.test.ts

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadComponentModule } from './loadComponent.ts';

type FlagModule = typeof import('../../src/utils/truncationFlag.ts');
const flag = await loadComponentModule<FlagModule>('src/utils/truncationFlag.ts');

test('step 20 is truncated only when its stored flag is true', () => {
  assert.equal(flag.isStepTruncated({ truncated_step_20: true }, 20), true);
  assert.equal(flag.isStepTruncated({ truncated_step_20: false }, 20), false);
  assert.equal(flag.isStepTruncated({ truncated_step_20: 'true' }, 20), false);
  assert.equal(flag.isStepTruncated({}, 20), false);
  assert.equal(flag.isStepTruncated(undefined, 20), false);
  assert.equal(flag.isStepTruncated(null, 20), false);
});

test('untracked steps are never truncated', () => {
  assert.equal(flag.isStepTruncated({ truncated_step_20: true, truncated_step_5: true }, 5), false);
  assert.equal(flag.isStepTruncated({ truncated_step_20: true }, 21), false);
});

test('the step-21 notice names step 20 and the sections it relies on', () => {
  assert.equal(
    flag.STEP_21_TRUNCATED_PLAN_NOTICE,
    'The Iterate & Enhance plan (step 20) was cut off at the token limit. Regenerate step 20 before running this step — this step relies on its Change Manifest, Smoke Tests, Regression-Risk Surface and Migrations sections.',
  );
});
