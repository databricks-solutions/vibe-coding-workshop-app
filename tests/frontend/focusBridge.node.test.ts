// Node unit tests for Build Studio Focus layout & stage bridge helpers.
//
// Run: node --experimental-strip-types --test tests/frontend/focusBridge.node.test.ts

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  assistantDisplayName,
  flattenSectionSteps,
  initialBuildStage,
  isLaptopAssistant,
  pieceForTag,
  sectionsForBuildStage,
  stageForSection,
  stepModesFor,
  unresolvedParams,
} from '../../src/components/build/focusBridge.ts';
import type { WorkflowSection } from '../../src/constants/workflowSections.ts';

const fakeSection = (id: string, stepNums: number[]): WorkflowSection =>
  ({
    id,
    title: id,
    subtitle: '',
    phase: id,
    description: '',
    icon: 'Hammer',
    color: 'blue',
    steps: stepNums.map(number => ({ number, title: `Step ${number}` })),
  }) as unknown as WorkflowSection;

test('stageForSection maps iterate-phase sections to iterate and others to build', () => {
  assert.equal(stageForSection('iterate-enhance'), 'iterate');
  assert.equal(stageForSection('cleanup'), 'iterate');
  assert.equal(stageForSection('foundation'), 'build');
  assert.equal(stageForSection('build'), 'build');
  assert.equal(stageForSection('ai-agents'), 'build');
});

test('sectionsForBuildStage splits visible sections between build and iterate', () => {
  const sections = [
    fakeSection('foundation', [3, 4, 5]),
    fakeSection('build', [10, 11]),
    fakeSection('iterate-enhance', [18, 19]),
    fakeSection('cleanup', [70]),
  ];
  assert.deepEqual(
    sectionsForBuildStage(sections, 'build').map(s => s.id),
    ['foundation', 'build'],
  );
  assert.deepEqual(
    sectionsForBuildStage(sections, 'iterate').map(s => s.id),
    ['iterate-enhance', 'cleanup'],
  );
});

test('isLaptopAssistant distinguishes workspace-native assistants from laptop tools', () => {
  assert.equal(isLaptopAssistant('genie-code'), false);
  assert.equal(isLaptopAssistant('coda'), false);
  assert.equal(isLaptopAssistant('omnigent'), false);
  assert.equal(isLaptopAssistant('cursor'), true);
  assert.equal(isLaptopAssistant('copilot'), true);
  assert.equal(isLaptopAssistant(undefined), false);
});

test('assistantDisplayName formats known and fallback assistant labels', () => {
  assert.equal(assistantDisplayName('genie-code'), 'Genie Code');
  assert.equal(assistantDisplayName('cursor'), 'Cursor');
  assert.equal(assistantDisplayName('claude-code'), 'Claude Code');
  assert.equal(assistantDisplayName('custom-tool'), 'custom-tool');
});

test('pieceForTag maps known section tags to architecture breadcrumb pieces', () => {
  assert.equal(pieceForTag('bronze_layer_creation'), 'data');
  assert.equal(pieceForTag('silver_layer_creation'), 'ready');
  assert.equal(pieceForTag('gold_layer_creation'), 'logic');
  assert.equal(pieceForTag('genie_space_setup'), 'use');
  assert.equal(pieceForTag('lakebase_setup'), 'keep');
  assert.equal(pieceForTag('unknown_tag'), null);
});

test('unresolvedParams detects unfilled workshop parameters and ignores resolved text', () => {
  assert.deepEqual(
    unresolvedParams('Run in {lakehouse_default_catalog}.{user_schema_prefix} on {default_warehouse}'),
    ['user_schema_prefix', 'lakehouse_default_catalog', 'default_warehouse'],
  );
  assert.deepEqual(unresolvedParams('Run in main.retail_demo with <code>inline</code>'), []);
  assert.deepEqual(unresolvedParams(''), []);
});

test('stepModesFor exposes data-source alternatives on steps 10, 12, 22, 57, and 60', () => {
  const ctx = { hasLakebaseUc: false, lakehouseBuilt: false, disabledTags: new Set<string>() };
  const step10 = stepModesFor(10, ctx);
  assert.equal(step10.length, 3);
  assert.equal(step10[0].id, 'extract');
  assert.equal(step10[2].upload, true);

  const step10Lakebase = stepModesFor(10, { ...ctx, hasLakebaseUc: true });
  assert.equal(step10Lakebase.length, 2);

  const step12 = stepModesFor(12, ctx);
  assert.equal(step12.length, 2);

  const step57Prebuilt = stepModesFor(57, { ...ctx, lakehouseBuilt: true });
  assert.equal(step57Prebuilt.length, 1);
  assert.equal(step57Prebuilt[0].id, 'prebuilt');

  const step60 = stepModesFor(60, ctx);
  assert.equal(step60.length, 2);

  assert.deepEqual(stepModesFor(5, ctx), []);
});

test('initialBuildStage picks the right landing stage for a session', () => {
  assert.equal(
    initialBuildStage({ hasIntent: false, hasBuildProgress: false, allBuildDone: false, hasIterateStage: true }),
    'define',
  );
  assert.equal(
    initialBuildStage({ hasIntent: true, hasBuildProgress: false, allBuildDone: false, hasIterateStage: true }),
    'plan',
  );
  assert.equal(
    initialBuildStage({ hasIntent: true, hasBuildProgress: true, allBuildDone: false, hasIterateStage: true }),
    'build',
  );
  assert.equal(
    initialBuildStage({ hasIntent: true, hasBuildProgress: true, allBuildDone: true, hasIterateStage: true }),
    'iterate',
  );
  assert.equal(
    initialBuildStage({ hasIntent: true, hasBuildProgress: true, allBuildDone: true, hasIterateStage: false }),
    'build',
  );
});

test('flattenSectionSteps preserves section order and tags each step with its section', () => {
  const sections = [fakeSection('foundation', [3, 4]), fakeSection('build', [10])];
  const flat = flattenSectionSteps(sections);
  assert.deepEqual(
    flat.map(f => [f.section.id, f.step.number]),
    [
      ['foundation', 3],
      ['foundation', 4],
      ['build', 10],
    ],
  );
});
