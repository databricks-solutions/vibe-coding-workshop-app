import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftAnswer, MULTI_SEPARATOR, NOT_SURE_PICK, restoreQuestionSelection } from '../../src/components/journeykit/ui/questionSelection.ts';

const options = ['Gate agent', 'Dispatcher', 'Station manager'];

test('an open text editor never silently saves an old option', () => {
  const picks = ['Gate agent'];
  assert.equal(draftAnswer({ picks, custom: ' ' }, options, false, 'Not sure yet'), '');
  assert.equal(draftAnswer({ picks, custom: ' New role ' }, options, false, 'Not sure yet'), 'New role');
  assert.equal(draftAnswer({ picks, custom: null }, options, false, 'Not sure yet'), 'Gate agent');
});

test('multiple answers include edited custom text once, respect the cap and keep not-sure exclusive', () => {
  const answer = (picks: string[], custom: string | null) => draftAnswer({ picks, custom }, options, true, 'Not sure yet', 2);
  assert.equal(answer(['Gate agent', 'Old role'], 'New role'), 'Gate agent; New role');
  assert.equal(answer(['Gate agent'], 'Gate agent'), 'Gate agent');
  assert.equal(answer(['Gate agent'], 'New role; Third role'), '');
  assert.equal(answer([NOT_SURE_PICK], null), 'Not sure yet');
  assert.equal(answer([NOT_SURE_PICK], 'New role'), 'New role');
});

test('restores a predefined answer as selected', () => {
  assert.deepEqual(
    restoreQuestionSelection('Dispatcher', options, false, ['Not sure yet']),
    { picks: ['Dispatcher'], custom: [] },
  );
});

test('restores a custom answer instead of falling back to the recommendation', () => {
  assert.deepEqual(
    restoreQuestionSelection('Network operations controller', options, false, ['Not sure yet']),
    {
      picks: ['Network operations controller'],
      custom: ['Network operations controller'],
    },
  );
});

test('restores mixed predefined and custom multi-select answers', () => {
  const selected = ['Gate agent', 'Crew scheduling', 'Dispatcher'].join(MULTI_SEPARATOR);
  assert.deepEqual(
    restoreQuestionSelection(selected, options, true, ['Not sure yet']),
    {
      picks: ['Gate agent', 'Crew scheduling', 'Dispatcher'],
      custom: ['Crew scheduling'],
    },
  );
});

test('restores not-sure without treating it as custom text', () => {
  assert.deepEqual(
    restoreQuestionSelection('Not sure yet', options, false, ['Not sure yet']),
    { picks: [NOT_SURE_PICK], custom: [] },
  );
});
