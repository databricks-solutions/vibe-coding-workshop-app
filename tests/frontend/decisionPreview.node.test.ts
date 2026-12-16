// node --experimental-strip-types --test tests/frontend/decisionPreview.node.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';
import type { Idea, ShapeOption } from '../../src/components/journeykit/engine/types.ts';
import type { IdeaFlow } from '../../src/components/journeykit/engine/useIdeaFlow.ts';

const root = fileURLToPath(new URL('../../src/components/journeykit/', import.meta.url));
const config = { configFile: false as const, esbuild: { jsx: 'automatic' as const } };
const { module: { decisionOutcome, decisionScenario, decisionSummary } } = await runnerImport<typeof import('../../src/components/journeykit/ui/decisionScene.ts')>(`${root}ui/decisionScene.ts`, config);
const { module: { ShapeStep } } = await runnerImport<typeof import('../../src/components/journeykit/steps/ShapeStep.tsx')>(`${root}steps/ShapeStep.tsx`, config);

function option(kind: ShapeOption['kind']): ShapeOption {
  return {
    id: kind, kind, title: `${kind} example`, effort: 'S', value: '', riskiestAssumption: '',
    cheapTest: `Test ${kind}`, surfaces: [], recommended: kind === 'copilot',
  };
}
const insight = option('insight');
const copilot = option('copilot');
const automation = option('automation');
const stock: Idea = {
  id: 'idea', title: 'Stock transfers', industry: 'Retail', seed: '36 hours of stock left. Alert at 48 hours.',
  status: 'exploring', createdAt: '', updatedAt: '', step: 'shape', approved: ['spark', 'map', 'clarify'],
  answers: {}, assumptions: [], decisions: [], shapes: [insight, copilot, automation],
  workflow: [{ id: 'manager', kind: 'persona', actor: 'Store manager', action: 'Reviews a suggested transfer' }],
};

test('the same event and actor support an alert, practice approval, and a blocked rule check', () => {
  const scene = decisionScenario(stock);
  assert.match(scene.trigger, /36 hours.*48 hours/);
  assert.equal(scene.actor, 'Store manager');
  assert.match(decisionOutcome(scene, insight, false).human, /whether to transfer stock/);
  assert.equal(decisionOutcome(scene, copilot, false).outcome, 'Waiting for your review.');
  assert.match(decisionOutcome(scene, copilot, false, true).outcome, /Nothing submitted/);
  assert.equal(decisionOutcome(scene, { ...automation, aiAction: 'Transfers stock automatically' }, false).state, 'review');
});

test('prose cannot authorize execution; only rehearse routing to review, never an unattended transfer', () => {
  const permitted = { ...stock, spark: { title: stock.title, industry: stock.industry, statement: stock.seed, constraints: ['AI may create stock transfer requests.'] } };
  const scene = decisionScenario(permitted);
  assert.equal(decisionOutcome(scene, automation, false).state, 'review');
  assert.equal(decisionOutcome(scene, automation, false, true).state, 'notification');
  assert.match(decisionOutcome(scene, automation, false, true).outcome, /review queue/);
  assert.equal(decisionOutcome(scene, { ...automation, policyConflicts: ['Approval required'] }, false, true).state, 'review');
  const restricted = decisionScenario({ ...permitted, questions: [{ id: 'q', question: 'Out of scope?', dimension: 'scope', options: [] }], answers: { q: 'Transfers' } });
  assert.equal(decisionOutcome(restricted, automation, false).state, 'review');
  for (const option of stock.shapes!) {
    const result = decisionOutcome(scene, option, true, true);
    assert.equal(result.state, 'review');
    assert.match(result.ai, /inventory count is out of date/);
    assert.equal(result.canApprove, false);
  }
});

test('suggested actions and practice approval never bypass supervisor review for refunds', () => {
  const scene = decisionScenario({ ...stock, title: 'Refunds', seed: 'A supervisor must sign off every refund.' });
  for (const option of stock.shapes!) {
    const result = decisionOutcome(scene, { ...option, aiAction: 'Pays the refund' }, false, true);
    assert.match(result.human, /supervisor/);
    assert.doesNotMatch(result.ai, /pays/i);
    assert.equal(result.canApprove, false);
  }
});

test('an edited current event wins over proposed steps and the exception stays fixed', () => {
  const scene = decisionScenario({
    ...stock,
    currentWorkflow: [{ id: 'today', actor: 'Clerk', kind: 'persona', action: 'Checks the afternoon count' }],
    shapes: [{ ...copilot, exception: 'The inventory feed stopped.' }, automation],
  });
  assert.equal(scene.trigger, 'Clerk: Checks the afternoon count');
  assert.equal(decisionOutcome(scene, automation, true).ai, 'The inventory feed stopped.');
});

function render(idea: Idea, readOnly = false) {
  const flow = { idea, readOnly, chooseShape() { assert.fail('Rendering must not commit'); } } as IdeaFlow;
  return renderToStaticMarkup(createElement(ShapeStep, { flow }));
}

test('one shared preview starts on the saved choice or recommendation; read-only has no commit button', () => {
  const initial = render(stock);
  assert.equal(initial.match(/aria-label="Decision preview"/g)?.length, 1);
  assert.match(initial, /Test copilot/);
  assert.match(initial, /Choose Copilot/);
  assert.match(initial, /Previewing/);
  const saved = render({ ...stock, chosenShapeId: 'automation', shapes: [insight, copilot, { ...automation, policyConflicts: ['No transfers'] }] }, true);
  assert.match(saved, /Test automation/);
  assert.match(saved, /No transfers.*<details/);
  assert.doesNotMatch(saved, /Choose Automation/);
  assert.match(saved, /Saved: Automation/);
});

test('summaries follow kind rather than list position and distinguish routing from placing an order', () => {
  const retail = decisionScenario({ ...stock, id: 'sample-retail' });
  assert.match(decisionSummary(retail, automation), /You still place orders/);
  assert.match(decisionSummary(retail, insight), /You decide whether/);
  assert.match(decisionSummary(retail, copilot), /adjust or approve/);
  assert.match(decisionOutcome(retail, automation, false).outcome, /stays with the analyst/);
  assert.match(decisionOutcome(retail, automation, false, true).human, /places any orders/);
  const refund = decisionScenario({ ...stock, title: 'Refunds', seed: 'Requires supervisor sign-off' });
  assert.match(decisionSummary(refund, { ...automation, aiAction: 'Issues payment' }), /supervisor must approve/);
  assert.doesNotMatch(decisionSummary(refund, { ...automation, aiAction: 'Issues payment' }), /Issues payment/);
});

test('Idea-to-Build keeps all three original delivery cards', () => {
  const cards = render({ ...stock, mode: 'insights', shapes: [option('ask'), option('monitor'), option('signal')] });
  assert.equal(cards.match(/What to validate<\/button>/g)?.length, 3);
  assert.doesNotMatch(cards, /Decision preview/);
});
