// Run: node --experimental-strip-types --test tests/frontend/genieDecisionCheck.node.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';
import { MOMENTS } from '../../src/components/insights/journey.ts';

const studio = new URL('../../src/components/insights/studio/', import.meta.url);
type Studio = typeof import('../../src/components/insights/studio/InsightsStudio.tsx');
const { module: { InsightsStudio } } = await runnerImport<Studio>(fileURLToPath(new URL('InsightsStudio.tsx', studio)), {
  configFile: false,
  esbuild: { jsx: 'automatic' },
  plugins: [{
    name: 'stub-css',
    enforce: 'pre',
    resolveId: id => id.endsWith('.css') ? '\0stub-css' : null,
    load: id => id === '\0stub-css' ? 'export default ""' : null,
  }],
});

const questions = ['What sold yesterday?', 'How long will stock last?', 'Which receipts are late?'];
const priorityTest = { question: questions[1], expectedResult: '36 hours of cover' };
const unexpectedWrite = () => assert.fail('Rendering a check must not change progress or prompts');

function render(step: number | 'finish', props: Partial<Parameters<typeof InsightsStudio>[0]> = {}) {
  const completed = step === 'finish' ? MOMENTS : MOMENTS.slice(0, MOMENTS.findIndex(m => m.step === step));
  return renderToStaticMarkup(createElement(InsightsStudio, {
    name: 'Stock cover', questions, priorityTest, dataSource: 'existing',
    industry: 'retail', useCase: 'stock', sessionId: null, currentUser: '', codingAssistant: null,
    assistantName: 'Genie Code', links: { genie: '/genie' }, readOnly: false,
    stepPrompts: {}, completedSteps: new Set(completed.map(m => m.step)), skippedSteps: new Set<number>(),
    onCompletedStepsChange: unexpectedWrite, onSkippedStepsChange: unexpectedWrite,
    onStepPromptGenerated: unexpectedWrite, onSwitchToTechnical: unexpectedWrite,
    ...props,
  }));
}

test('the first manual check is available after creating Genie, not after tuning', () => {
  assert.doesNotMatch(render(62), /Open Genie|Copy question|36 hours of cover/);
  const html = render(63);
  assert.match(html, /href="\/genie"/);
  assert.match(html, /Copy question/);
  assert.ok(html.indexOf(priorityTest.question) < html.indexOf(questions[0]));
  assert.match(html, /Expected result: <\/span>36 hours of cover/);
  assert.match(html, /same dates, filters and units/);
  assert.doesNotMatch(html, /<details open|animate-spin/);
});

test('both benchmark steps show all original questions in order with manual guidance', () => {
  for (const step of [65, 66]) {
    const html = render(step);
    const panel = html.match(/<details open[^>]*>[\s\S]*?<\/details>/)?.[0] ?? '';
    assert.match(panel, /Compare every original question with the benchmark set/);
    assert.match(panel, step === 65 ? /check each expected result/ : /Compare each answer with its benchmark/);
    let last = -1;
    questions.forEach((q, i) => {
      const pos = panel.indexOf(q);
      assert.ok(pos > last);
      assert.ok(panel.includes(`Copy question ${i + 1}`));
      last = pos;
    });
    assert.doesNotMatch(panel, /lucide-check|passed|verified/i);
  }
});

test('a completed exercise invites a human decision, not an automatic pass or launch', () => {
  const html = render('finish', { dataSource: 'blueprint' });
  assert.match(html, /Could you make the decision\?/);
  assert.match(html, /Try with sample data/);
  assert.ok(html.includes(priorityTest.question) && html.includes(priorityTest.expectedResult));
  assert.match(html, /Nothing is saved or approved/);
  for (const choice of ['Yes', 'Wrong answer', 'Missing data']) assert.ok(html.includes(`>${choice}</button>`));
  assert.doesNotMatch(html, /is live|It can answer|lucide-check|passed|ready to share|AI-DLC pack/i);
});

test('older briefs need no pinned result or workspace link to run the manual check', () => {
  const html = render('finish', { priorityTest: undefined, links: {} });
  assert.ok(html.includes(questions[0]));
  assert.match(html, /a result you know/);
  assert.doesNotMatch(html, /Expected result:|Open Genie|Open dashboards/);
  assert.match(render('finish', { priorityTest: undefined, questions: [] }), /Choose a question about a case you know/);
});

test('retry buttons navigate without clearing completion, changing the prompt, or writing feedback', () => {
  const src = readFileSync(new URL('InsightsStudio.tsx', studio), 'utf8');
  const finish = readFileSync(new URL('FinishScreen.tsx', studio), 'utf8');
  assert.match(src, /onTune=\{\(\) => goTo\(66\)\}/);
  assert.match(src, /onChangeData=\{!readOnly && onChangeData \? onChangeData : \(\) => goTo\(57\)\}/);
  assert.match(finish, /onClick=\{onTune\}>Wrong answer/);
  assert.match(finish, /onClick=\{onChangeData\}>Missing data/);
  assert.doesNotMatch(finish, /updateIdea|localStorage|apiClient|onCompletedStepsChange|onStepPromptGenerated/);
});
