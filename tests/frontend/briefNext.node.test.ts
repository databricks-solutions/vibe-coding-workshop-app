import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';
import type { Idea, IdeaReviewStatus } from '../../src/components/journeykit/engine/types.ts';

const path = fileURLToPath(new URL('../../src/components/journeykit/engine/briefNext.ts', import.meta.url));
const { module: { briefNext } } = await runnerImport<typeof import('../../src/components/journeykit/engine/briefNext.ts')>(
  path, { configFile: false, esbuild: { jsx: 'automatic' } },
);

function idea(status: IdeaReviewStatus = 'draft', patch: Partial<Idea> = {}): Idea {
  return {
    id: 'mine', seed: '', title: 'Retail', industry: 'Retail', mode: 'ideate', step: 'brief', status: 'exploring',
    revision: 3, brief: 'My brief', approved: ['brief'], answers: {}, assumptions: [], decisions: [],
    createdAt: '', updatedAt: '', review: { status, revision: 3, approvedRevision: status === 'approved' ? 3 : null, history: [] },
    ...patch,
  };
}

test('a sample, an unconfirmed draft and a confirmed copy have distinct next actions', () => {
  assert.equal(briefNext(idea('approved', { sample: true }), true), 'copy');
  assert.equal(briefNext(idea('draft', { approved: [] }), true), 'confirm');
  assert.equal(briefNext(idea(), false), 'submit');
});

test('pending review depends on reviewer eligibility; both returned states request revision', () => {
  assert.equal(briefNext(idea('pending'), false), 'track');
  assert.equal(briefNext(idea('pending'), true), 'review');
  assert.equal(briefNext(idea('changes_requested'), true), 'revise');
  assert.equal(briefNext(idea('rejected'), false), 'revise');
  assert.equal(briefNext(idea('pending', { revision: 4 }), true), 'submit');
});

test('only current approval allows starting or applying a revision; an unchanged linked project can reopen', () => {
  const linked = { sessionId: 'saved', buildTarget: 'insights', buildStage: 'studio', builtRevision: 2 } as const;
  assert.equal(briefNext(idea('approved'), false), 'start');
  assert.equal(briefNext(idea('approved', { revision: 4 }), false), 'submit');
  assert.equal(briefNext(idea('approved', linked), false), 'update');
  assert.equal(briefNext(idea('approved', { ...linked, revision: 4 }), false), 'submit');
  assert.equal(briefNext(idea('pending', linked), false), 'track');
  assert.equal(briefNext(idea('draft', { ...linked, builtRevision: 3 }), false), 'continue');
});
