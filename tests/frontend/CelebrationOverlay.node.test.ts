// Node unit test: CelebrationOverlay's confetti (ConfettiBurst, moved to
// src/components/celebration/ConfettiBurst.tsx in main's 2.7.0) is randomized once per mount,
// not on every render (react-hooks/purity).
//
// Run: node --experimental-strip-types --test tests/frontend/CelebrationOverlay.node.test.ts
//
// No DOM. Harness calls ConfettiBurst as a function so its hooks belong to
// Harness, then a render-phase update re-renders Harness with that hook state
// kept: two renders of one mount. Each pass's particle elements are rendered to
// markup separately, so randomness in a particle's render shows up too.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement, useState, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { loadComponentModule } from './loadComponent.ts';

type ConfettiBurstModule = typeof import('../../src/components/celebration/ConfettiBurst.tsx');

const { ConfettiBurst } = await loadComponentModule<ConfettiBurstModule>(
  'src/components/celebration/ConfettiBurst.tsx',
);

function renderTwiceInOneMount(props: Parameters<typeof ConfettiBurst>[0]): [string, string] {
  const passes: ReactNode[] = [];
  function Harness() {
    const [pass, setPass] = useState(0);
    passes.push(ConfettiBurst(props));
    if (pass === 0) setPass(1);
    return null;
  }
  renderToStaticMarkup(createElement(Harness));
  assert.equal(passes.length, 2, 'Harness should render exactly twice');
  return [renderToStaticMarkup(passes[0]), renderToStaticMarkup(passes[1])];
}

test('particle positions and rotations are stable across re-renders', () => {
  const [first, second] = renderTwiceInOneMount({ count: 35, centerX: 50, centerY: 45, spread: 40 });
  assert.match(first, /rotate\([\d.]+deg\)/);
  assert.equal((first.match(/animate-celebration-confetti/g) ?? []).length, 35);
  assert.equal(second, first);
});

test('separate mounts still get their own random layout', () => {
  const a = renderToStaticMarkup(createElement(ConfettiBurst, { count: 35 }));
  const b = renderToStaticMarkup(createElement(ConfettiBurst, { count: 35 }));
  assert.notEqual(a, b);
});

test('CelebrationOverlay uses editorial spring design, celebrate.webp banner, service chips, docs links, and high-contrast palette', () => {
  const src = readFileSync(new URL('../../src/components/CelebrationOverlay.tsx', import.meta.url), 'utf-8');
  assert.match(src, /from 'framer-motion'/);
  assert.match(src, /useReducedMotion/);
  assert.match(src, /\/ideate\/celebrate\.webp/);
  assert.match(src, /<ServicePopover/);
  assert.match(src, /service\.docUrl/);
  assert.match(src, /What you built &amp; learned/);
  assert.match(src, /submitChapterFeedback/);
  assert.doesNotMatch(src, /animate-glow-pulse-gold/);
  assert.doesNotMatch(src, /animate-glow-pulse-green/);
});

test('Unity Ontology displays its new name while retaining its scoring and feedback key', async () => {
  type ScoringMod = typeof import('../../src/constants/scoring.ts');
  type LearningMod = typeof import('../../src/constants/chapterLearning.ts');
  const { getCompletedChapter } = await loadComponentModule<ScoringMod>('src/constants/scoring.ts');
  const { CHAPTER_LEARNING } = await loadComponentModule<LearningMod>('src/constants/chapterLearning.ts');
  const chapter = getCompletedChapter(new Set([67, 68]), 69);
  assert.deepEqual(chapter, { name: 'Genie Ontology', display: 'Unity Ontology', chapterPoints: 150 });
  assert.equal(CHAPTER_LEARNING[chapter.name].congratsTitle, 'Unity Ontology Complete!');
});

test('every chapter key in CHAPTERS has matching CHAPTER_LEARNING content with summary and bullets', async () => {
  type ScoringMod = typeof import('../../src/constants/scoring.ts');
  type LearningMod = typeof import('../../src/constants/chapterLearning.ts');
  const { CHAPTERS } = await loadComponentModule<ScoringMod>('src/constants/scoring.ts');
  const { CHAPTER_LEARNING } = await loadComponentModule<LearningMod>('src/constants/chapterLearning.ts');

  for (const chapterKey of Object.keys(CHAPTERS)) {
    const entry = CHAPTER_LEARNING[chapterKey];
    assert.ok(entry, `CHAPTER_LEARNING must define "${chapterKey}"`);
    assert.ok(entry.congratsTitle.trim().length > 0, `${chapterKey}: has congratsTitle`);
    assert.ok(entry.summary.trim().length > 0, `${chapterKey}: has summary`);
    assert.ok(entry.bullets.length >= 2, `${chapterKey}: has >=2 learning bullets`);
  }
});
