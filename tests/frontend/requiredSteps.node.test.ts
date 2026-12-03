// Node unit test for the display-only per-step "Required" flag (learner-experience Task 2).
//
// Run: node --experimental-strip-types --test tests/frontend/requiredSteps.node.test.ts
//
// Imports the REAL WORKFLOW_SECTIONS (via workflowSections.ts): a step is optional
// when any section holding it is `optional: true` (Genie Ontology, Iterate & Enhance,
// Clean Up). Steps 32-37 are shared by `activation` and `genie-activate`, both
// required, so they stay required.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  ALL_STEPS,
  WORKFLOW_SECTIONS,
  isStepRequired,
} from '../../src/constants/workflowSections.ts';

const OPTIONAL_STEPS = [20, 21, 31, 67, 68, 69];

test('steps in the three optional sections are not required', () => {
  for (const n of OPTIONAL_STEPS) {
    assert.equal(isStepRequired(n), false, `step ${n}`);
  }
});

test('the shared activation steps 32-37 stay required', () => {
  for (const n of [32, 33, 34, 35, 36, 37]) {
    assert.equal(isStepRequired(n), true, `step ${n}`);
  }
});

test('every other step is required', () => {
  for (const key of Object.keys(ALL_STEPS)) {
    const n = Number(key);
    if (OPTIONAL_STEPS.includes(n)) continue;
    assert.equal(isStepRequired(n), true, `step ${n}`);
  }
});

test('exactly the genie-ontology, iterate-enhance and cleanup sections are optional', () => {
  const optional = WORKFLOW_SECTIONS.filter(s => s.optional).map(s => s.id).sort();
  assert.deepEqual(optional, ['cleanup', 'genie-ontology', 'iterate-enhance']);
});
