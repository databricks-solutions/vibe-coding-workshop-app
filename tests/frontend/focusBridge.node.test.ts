// Node unit tests for Build Studio Focus layout & stage bridge helpers.
//
// Run: node --experimental-strip-types --test tests/frontend/focusBridge.node.test.ts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  BUILD_STAGES,
  IDEA_STUDIO_VIDEO,
  WORKSHOP_WALKTHROUGH_VIDEO,
  assistantDisplayName,
  buildVerificationPrompt,
  flattenSectionSteps,
  initialBuildStage,
  isLaptopAssistant,
  pieceForTag,
  scrollWorkspaceToTop,
  sectionsForBuildStage,
  stageForSection,
  stepModesFor,
  unresolvedParams,
  videoForStep,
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
    initialBuildStage({ hasIntent: false, hasAssistant: false, hasBuildProgress: false, allBuildDone: false, hasIterateStage: true }),
    'define',
  );
  assert.equal(
    initialBuildStage({ hasIntent: true, hasAssistant: false, hasBuildProgress: false, allBuildDone: false, hasIterateStage: true }),
    'assistant',
  );
  assert.equal(
    initialBuildStage({ hasIntent: true, hasAssistant: true, hasBuildProgress: false, allBuildDone: false, hasIterateStage: true }),
    'plan',
  );
  assert.equal(
    initialBuildStage({ hasIntent: true, hasBuildProgress: false, allBuildDone: false, hasIterateStage: true }),
    'plan',
  );
  assert.equal(
    initialBuildStage({ hasIntent: true, hasAssistant: true, hasBuildProgress: true, allBuildDone: false, hasIterateStage: true }),
    'build',
  );
  assert.equal(
    initialBuildStage({ hasIntent: true, hasAssistant: true, hasBuildProgress: true, allBuildDone: true, hasIterateStage: true }),
    'iterate',
  );
  assert.equal(
    initialBuildStage({ hasIntent: true, hasAssistant: true, hasBuildProgress: true, allBuildDone: true, hasIterateStage: false }),
    'build',
  );
});

test('BUILD_STAGES orders Define -> Assistant -> Plan -> Build -> Iterate and Focus Plan omits premature PathAndArchitecture CTA', () => {
  assert.deepEqual(
    BUILD_STAGES.map(s => [s.number, s.id]),
    [
      [1, 'define'],
      [2, 'assistant'],
      [3, 'plan'],
      [4, 'build'],
      [5, 'iterate'],
    ],
  );

  const diagramSrc = readFileSync(new URL('../../src/components/WorkflowDiagram.tsx', import.meta.url), 'utf-8');
  const focusPlanStart = diagramSrc.indexOf("{focusStage === 'plan' && (");
  const focusBuildStart = diagramSrc.indexOf("{(focusStage === 'build' || focusStage === 'iterate') && (");
  assert.ok(focusPlanStart > 0 && focusBuildStart > focusPlanStart, 'Focus plan block should exist');
  const focusPlanBlock = diagramSrc.slice(focusPlanStart, focusBuildStart);
  assert.doesNotMatch(focusPlanBlock, /onContinue=\{handleStartBuild\}/);
  assert.doesNotMatch(focusPlanBlock, /<CodingAssistantSelector/);
  assert.match(diagramSrc, /\{focusStage === 'assistant' && \(/);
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

test('scrollWorkspaceToTop resets main .overflow-auto scrollTop and WorkflowDiagram uses it for Focus stage transitions', () => {
  const scrollerCalls: Array<{ top: number; behavior: ScrollBehavior }> = [];
  const fakeScroller = {
    scrollTop: 840,
    scrollTo(opts: { top: number; behavior: ScrollBehavior }) {
      scrollerCalls.push(opts);
      this.scrollTop = opts.top;
    },
  };
  const windowCalls: Array<{ top: number; behavior: ScrollBehavior }> = [];

  const origDoc = globalThis.document;
  const origWin = globalThis.window;
  try {
    (globalThis as unknown as { document: unknown }).document = {
      querySelector: (sel: string) => (sel === 'main .overflow-auto' ? fakeScroller : null),
    };
    (globalThis as unknown as { window: unknown }).window = {
      scrollTo: (opts: { top: number; behavior: ScrollBehavior }) => windowCalls.push(opts),
      matchMedia: () => ({ matches: false }),
    };

    scrollWorkspaceToTop('auto');
    assert.equal(fakeScroller.scrollTop, 0);
    assert.deepEqual(windowCalls.at(-1), { top: 0, behavior: 'auto' });

    fakeScroller.scrollTop = 520;
    scrollWorkspaceToTop('smooth');
    assert.equal(fakeScroller.scrollTop, 0);
    assert.deepEqual(scrollerCalls.at(-1), { top: 0, behavior: 'smooth' });
  } finally {
    (globalThis as unknown as { document: unknown }).document = origDoc;
    (globalThis as unknown as { window: unknown }).window = origWin;
  }

  const diagramSrc = readFileSync(new URL('../../src/components/WorkflowDiagram.tsx', import.meta.url), 'utf-8');
  assert.doesNotMatch(diagramSrc, /window\.scrollTo\(/);
  assert.match(diagramSrc, /scrollWorkspaceToTop\(/);
});

test('buildVerificationPrompt formats numbered checks and handles empty checks', () => {
  const withChecks = buildVerificationPrompt('Deploy App', [
    'App starts and returns HTTP 200',
    '  Landing page renders data  ',
    '',
  ]);
  assert.match(withChecks, /Verify that "Deploy App" succeeded/);
  assert.match(withChecks, /1\. App starts and returns HTTP 200/);
  assert.match(withChecks, /2\. Landing page renders data/);
  assert.match(withChecks, /fix it and re-verify/i);

  const empty = buildVerificationPrompt('Setup Lakebase', []);
  assert.match(empty, /Verify that "Setup Lakebase" worked end-to-end/);
});

test('videoForStep maps workshop section tags to verified Databricks YouTube walkthroughs', () => {
  assert.equal(videoForStep('cursor_copilot_ui_design')?.id, '_nMgCvsCcns');
  assert.equal(videoForStep('deploy_databricks_app')?.short, true);
  assert.equal(videoForStep('setup_lakebase')?.id, 'ed2WJ5YayQ4');
  assert.equal(videoForStep('wire_ui_lakebase')?.topic, 'Lakebase');
  assert.equal(videoForStep('genie_space')?.id, '7eSOvPsSjgU');
  assert.equal(videoForStep('gagent_instructions')?.topic, 'Genie Agent');
  assert.equal(videoForStep('gagent_instructions')?.overviewLabel, 'How Genie Agents work');
  const ontology = videoForStep('ontology_domain');
  assert.equal(ontology?.id, 'HtR5m5VjaDQ');
  assert.equal(ontology.title, 'Databricks Genie Ontology Explained');
  assert.equal(ontology.topic, 'Unity Ontology');
  assert.equal(ontology.overviewLabel, 'What is Unity Ontology?');
  assert.match(ontology.subtitle, /earlier name .*Genie Ontology/);
  assert.equal(videoForStep('semlayer_metric_view')?.id, 'HhWH8KbyyE4');
  assert.equal(videoForStep('semlayer_metric_view')?.overviewLabel, 'What are Metric Views?');
  assert.equal(videoForStep('silver_layer_sdp')?.id, 'lq8w9kpbGB4');
  assert.equal(videoForStep('aibi_dashboard')?.id, 'mEmnp1B6PUU');
  assert.equal(videoForStep('agent_framework')?.id, 'OpMMcxcRr_I');
  assert.equal(videoForStep('prd_generation'), null);
  assert.equal(videoForStep(undefined), null);
  assert.equal(WORKSHOP_WALKTHROUGH_VIDEO.id, 'MUa5kbIV1Lc');
  assert.equal(IDEA_STUDIO_VIDEO.id, 'x9AqatyrCJw');
});

test('Focus mode surfaces Skill Blueprint, Skills Navigator, How to Apply, Verify Results, and unified Quick video overview cards without floating overlap', () => {
  const stepVideoSrc = readFileSync(new URL('../../src/components/build/StepVideoCard.tsx', import.meta.url), 'utf-8');
  assert.match(stepVideoSrc, /export function QuickVideoPreviewButton/);
  assert.match(stepVideoSrc, /Quick video overview/);

  const stepCardSrc = readFileSync(new URL('../../src/components/build/FocusStepCard.tsx', import.meta.url), 'utf-8');
  assert.match(stepCardSrc, /useSkillBlueprint\(activeTag\)/);
  assert.match(stepCardSrc, /<SkillBlueprintTab/);
  assert.match(stepCardSrc, /<SkillBlueprintFullScreenModal/);
  assert.match(stepCardSrc, /href="\/skills"/);
  assert.match(stepCardSrc, /<VerificationLinks/);
  assert.match(stepCardSrc, /buildVerificationPrompt\(/);
  assert.match(stepCardSrc, /Copy verify prompt for/);
  assert.match(stepCardSrc, /How to apply/);
  assert.match(stepCardSrc, /Verify results guide/);
  assert.match(stepCardSrc, /<QuickVideoPreviewButton/);
  assert.match(stepCardSrc, /<StepVideoCard/);
  assert.match(stepCardSrc, /testId="step-video-preview-btn"/);

  const buildViewSrc = readFileSync(new URL('../../src/components/build/FocusBuildView.tsx', import.meta.url), 'utf-8');
  assert.doesNotMatch(buildViewSrc, /<FloatingVideoDock/, 'floating dock removed to prevent overlap with Skip step');
  assert.doesNotMatch(buildViewSrc, /<StepVideoCard\s+video=\{activeVideo\}\s+variant="rail"/);

  const headerSrc = readFileSync(new URL('../../src/components/build/BuildStageHeader.tsx', import.meta.url), 'utf-8');
  assert.match(headerSrc, /Watch walkthrough/);

  const promptGenSrc = readFileSync(new URL('../../src/components/PromptGenerator.tsx', import.meta.url), 'utf-8');
  assert.match(promptGenSrc, /WORKSHOP_WALKTHROUGH_VIDEO/);
  assert.match(promptGenSrc, /<QuickVideoPreviewButton/);
  assert.match(promptGenSrc, /<StepVideoCard/);

  const ideasHomeSrc = readFileSync(new URL('../../src/components/ideate/IdeasHome.tsx', import.meta.url), 'utf-8');
  assert.match(ideasHomeSrc, /IDEA_STUDIO_VIDEO/);
  assert.match(ideasHomeSrc, /<QuickVideoPreviewButton/);
  assert.match(ideasHomeSrc, /<StepVideoCard/);

  const introSrc = readFileSync(new URL('../../src/components/WorkshopIntro.tsx', import.meta.url), 'utf-8');
  assert.match(introSrc, /WORKSHOP_WALKTHROUGH_VIDEO/);
  assert.match(introSrc, /<StepVideoCard/);
});

test('Spotlight Pill attention system defines soft glow tokens, reduced-motion fallback, and wires Focus discovery pills', () => {
  const cssSrc = readFileSync(new URL('../../src/index.css', import.meta.url), 'utf-8');
  assert.match(cssSrc, /\.spotlight-pill--spark/);
  assert.match(cssSrc, /\.spotlight-pill--media/);
  assert.match(cssSrc, /\.spotlight-pill-chip/);
  assert.match(cssSrc, /@keyframes spotlight-spark-breathe-light/);
  assert.match(cssSrc, /@keyframes spotlight-media-breathe-light/);
  assert.match(cssSrc, /prefers-reduced-motion: reduce[\s\S]*\.spotlight-pill\.spotlight-pill--spark/);

  const stepCardSrc = readFileSync(new URL('../../src/components/build/FocusStepCard.tsx', import.meta.url), 'utf-8');
  assert.match(stepCardSrc, /spotlight-pill spotlight-pill--spark/);
  assert.match(stepCardSrc, /spotlight-pill-chip/);

  const headerSrc = readFileSync(new URL('../../src/components/build/BuildStageHeader.tsx', import.meta.url), 'utf-8');
  assert.match(headerSrc, /spotlight-pill-static spotlight-pill--media/);
});

