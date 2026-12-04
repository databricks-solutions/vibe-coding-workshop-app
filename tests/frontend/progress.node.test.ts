// Node unit test for the shared progress helpers (learner-experience Task 1).
//
// Run: node --experimental-strip-types --test tests/frontend/progress.node.test.ts

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { computeProgress, firstIncompleteStep } from '../../src/constants/progress.ts';

const sec = (...numbers: number[]) => ({
  steps: numbers.map(number => ({ number, title: `T${number}`, sectionTag: undefined })),
});

test('only the sections passed (the visible ones) count', () => {
  const visible = [sec(1, 2), sec(3)];
  const done = (n: number) => n === 1 || n === 99; // 99 is in a hidden section
  assert.deepEqual(computeProgress(visible, done), { completed: 1, total: 3, percent: 33 });
});

test('skipped steps count as done via the predicate', () => {
  const skipped = new Set([2]);
  const completed = new Set([1]);
  const done = (n: number) => completed.has(n) || skipped.has(n);
  assert.deepEqual(computeProgress([sec(1, 2, 3, 4)], done), { completed: 2, total: 4, percent: 50 });
});

test('an empty list gives 0%, not NaN', () => {
  assert.deepEqual(computeProgress([], () => true), { completed: 0, total: 0, percent: 0 });
  assert.deepEqual(computeProgress([sec()], () => true), { completed: 0, total: 0, percent: 0 });
});

test('firstIncompleteStep returns the first not-done step in sidebar order', () => {
  const done = (n: number) => n === 1 || n === 2 || n === 4;
  const step = firstIncompleteStep([sec(1, 2), sec(4, 3, 5)], done);
  assert.equal(step?.number, 3);
});

test('firstIncompleteStep is null when everything is done or skipped', () => {
  assert.equal(firstIncompleteStep([sec(1, 2), sec(3)], () => true), null);
  assert.equal(firstIncompleteStep([], () => false), null);
});

test('a step repeated across visible sections counts once', () => {
  const visible = [sec(1, 2), sec(2, 3)];
  assert.deepEqual(computeProgress(visible, n => n === 2), { completed: 1, total: 3, percent: 33 });
  assert.equal(firstIncompleteStep([sec(1, 2), sec(2, 3)], n => n === 1)?.number, 2);
});

test('a predicate with a step-4 special case is respected', () => {
  const completed = new Set([1, 4]);
  const done = (n: number) => (n === 4 ? false : completed.has(n)); // step 4 gated elsewhere
  assert.deepEqual(computeProgress([sec(1, 4, 5)], done), { completed: 1, total: 3, percent: 33 });
  assert.equal(firstIncompleteStep([sec(1, 4, 5)], done)?.number, 4);
});
