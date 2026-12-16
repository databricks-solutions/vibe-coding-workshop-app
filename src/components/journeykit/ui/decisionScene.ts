import { collectConstraints } from '../engine/dlcAssets';
import { answerFor, placedLeaf } from '../engine/ideaContext';
import type { Idea, ShapeOption } from '../engine/types';

export function isDecisionComparison(idea: Idea) {
  return idea.mode !== 'insights' && !!idea.shapes?.length
    && idea.shapes.every(s => ['insight', 'copilot', 'automation'].includes(s.kind));
}

/** Pick the event, owner and one counterexample once, independent of the option on screen. */
export function decisionScenario(idea: Idea) {
  const today = idea.currentWorkflow?.[0];
  const actor = idea.workflow?.find(node => node.kind === 'persona')?.actor
    || idea.currentWorkflow?.find(node => node.kind === 'persona')?.actor
    || answerFor(idea, 'user') || placedLeaf(idea)?.personas[0] || 'You';
  const statement = idea.spark?.statement.trim() || idea.seed || idea.title;
  const constraints = collectConstraints(idea);
  const scope = answerFor(idea, 'scope');
  const event = [idea.title, statement, idea.seed, today?.action].join(' ');
  const context = [event, ...constraints, ...Object.values(idea.answers)].join(' ');
  const refund = /\brefunds?\b/i.test(context);
  const supervisor = refund && /\bsupervisor\b/i.test(context);
  const stock = !refund && /\b(stockouts?|stock|inventory|replenishment)\b/i.test(event);
  const stockExample = idea.id === 'sample-retail';
  const trigger = stockExample ? '36 hours of stock left. What happens next?'
    : answerFor(idea, 'trigger') || (today?.action ? `${today.actor}: ${today.action}` : statement);
  const exception = idea.shapes?.find(s => s.exception?.trim())?.exception?.trim()
    || (stock ? 'The inventory count is out of date.' : refund ? 'The original receipt is missing.' : 'The latest data is missing.');

  // Never infer execution authority by parsing prose. The only simulated rule
  // available in this rehearsal routes an item for internal review.
  const transfer = stock && /\btransfer/i.test(event);
  return { actor, trigger, exception, stockExample, stock, refund, supervisor, transfer, constraints, scope };
}

export type DecisionScenario = ReturnType<typeof decisionScenario>;

/** The comparison describes the proposal. The simulation below only ever rehearses a handoff. */
export function decisionSummary(scene: DecisionScenario, shape: ShapeOption) {
  if (shape.policyConflicts?.length) return 'This proposal conflicts with a constraint. Review it before choosing.';
  if (scene.refund) {
    const review = scene.supervisor ? 'A supervisor must approve.' : 'A person must approve.';
    if (shape.kind === 'automation') return `AI routes the refund for review. ${review}`;
    return `${shape.kind === 'copilot' ? 'AI drafts a refund recommendation.' : 'AI flags the refund.'} ${review}`;
  }
  if (scene.stockExample) {
    if (shape.kind === 'automation') return 'AI routes urgent cases under a rule. You still place orders.';
    if (shape.kind === 'copilot') return 'AI drafts a reorder. You adjust or approve the quantity.';
    return 'AI flags a shortage. You decide whether to reorder.';
  }
  const fallback = shape.kind === 'automation' ? 'AI follows approved rules. You handle exceptions.'
    : shape.kind === 'copilot' ? 'AI drafts a recommendation. You review it.' : 'AI highlights what matters. You decide.';
  // Keep choices scannable; longer descriptions belong in the preview.
  if (!shape.aiAction || !shape.humanAction) return fallback;
  const action = shape.aiAction.replace(/^AI\s+/i, '').replace(/\.+$/, '');
  const summary = `AI: ${action}. ${scene.actor}: ${shape.humanAction}`;
  return summary.length <= 115 ? summary : fallback;
}

/** Simulation only. Neither the suggestion nor a practice approval can cause a write. */
export function decisionOutcome(scene: DecisionScenario, shape: ShapeOption, exception: boolean, approved = false) {
  const { stock, transfer, refund } = scene;
  const conflict = !!shape.policyConflicts?.length;
  const subject = transfer ? 'a stock transfer' : stock ? 'a reorder' : 'a response';
  const review = scene.supervisor ? 'A supervisor must sign off on the refund.'
    : refund ? 'A person must review the refund.' : scene.stockExample ? 'Reviews urgent cases and places any orders.'
    : `You review ${transfer ? 'the stock transfer' : 'the case'} before it can proceed.`;
  if (exception) {
    return {
      state: 'review', ai: scene.exception, human: refund ? review : scene.stockExample ? 'Checks the latest inventory count before deciding.' : 'Check the exception before deciding.',
      outcome: 'Needs review. The process stops here.', canApprove: false,
    };
  }
  if (shape.kind === 'automation') {
    if (approved && !conflict && !refund) {
      return {
        state: 'notification', ai: scene.stockExample ? 'Example rule: send items below 48 hours of stock to the review queue.' : 'Example rule: route matching cases for review.',
        human: scene.stockExample ? review : 'Receives the case and makes the final decision.',
        outcome: 'Routed to the review queue in this example. No external action.', canApprove: true,
      };
    }
    return {
      state: 'review', ai: conflict ? 'Stops because a policy conflicts with this proposal.'
        : refund ? 'Flags the refund for approval.' : scene.stockExample ? 'Checks whether a rule allows urgent items to enter the review queue.'
        : 'Checks whether a rule permits routing this case for review.',
      human: review, outcome: conflict ? 'Resolve the policy conflict before proceeding.'
        : refund ? 'No payment is issued.' : scene.stockExample ? 'Without a routing rule, the case stays with the analyst.'
        : 'No routing rule confirmed. The case stays with you.', canApprove: !conflict && !refund,
    };
  }
  if (shape.kind === 'copilot') {
    const canApprove = !conflict && !refund;
    return {
      state: 'draft', ai: refund ? 'Drafts a refund recommendation.' : shape.aiAction || `Proposes ${subject}.`,
      human: refund ? review : shape.humanAction || 'You can edit or reject the suggestion.',
      outcome: approved && canApprove ? 'Approval simulated. Nothing submitted.' : 'Waiting for your review.',
      canApprove,
    };
  }
  return {
    state: 'alert', ai: refund ? 'Flags the refund for review.' : shape.aiAction || (stock ? 'Flags the risk of running out.' : 'Highlights what needs attention.'),
    human: refund ? review : shape.humanAction || (transfer ? 'You decide whether to transfer stock.' : 'You decide what to do next.'),
    outcome: scene.supervisor ? 'The AI stops at the alert. The supervisor decides.' : 'The AI stops at the alert. You decide.',
    canApprove: false,
  };
}
