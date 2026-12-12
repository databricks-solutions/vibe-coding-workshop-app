import type { IdeaReviewDecision } from '../../api/client';

export interface DecisionMeta {
  title: string;
  subtitle: string;
  prompt: string;
  placeholder: string;
  confirmLabel: string;
  submittingLabel: string;
  chips: string[];
  accentHeader: string;
  accentBadge: string;
  confirmButton: string;
}

export const REVIEW_DECISION_META: Record<IdeaReviewDecision, DecisionMeta> = {
  approve: {
    title: 'Approve & publish',
    subtitle: 'Add a short note explaining why this revision is approved and any guardrails for the build.',
    prompt: 'Approval note',
    placeholder: 'Share why this is cleared to build, pilot scope guardrails, or next steps for the owner…',
    confirmLabel: 'Confirm approval',
    submittingLabel: 'Approving…',
    chips: [
      'Approved for pilot build',
      'Strong value & clear scope',
      'Start with small pilot cohort',
      'Align with data owner on access',
    ],
    accentHeader: 'from-emerald-500/[0.09] to-transparent',
    accentBadge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    confirmButton: 'bg-emerald-600 hover:bg-emerald-500 text-white',
  },
  changes_requested: {
    title: 'Return for changes',
    subtitle: 'Tell the owner what to revise so they can update and resubmit this idea.',
    prompt: 'What needs to change?',
    placeholder: 'Describe what should be tightened or clarified before you can approve…',
    confirmLabel: 'Send back with note',
    submittingLabel: 'Sending…',
    chips: [
      'Tighten PII / auth constraints',
      'Clarify success metric & baseline',
      'Scope pilot smaller',
      'Verify data source in Unity Catalog',
      'Strengthen kill criterion',
    ],
    accentHeader: 'from-sky-500/[0.09] to-transparent',
    accentBadge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
    confirmButton: 'bg-sky-600 hover:bg-sky-500 text-white',
  },
  reject: {
    title: 'Reject submission',
    subtitle: 'Share clear context on why this is not moving forward. The owner can still revise later.',
    prompt: 'Reason for rejection',
    placeholder: 'Explain why this is not moving forward…',
    confirmLabel: 'Reject with note',
    submittingLabel: 'Rejecting…',
    chips: [
      'Duplicate of existing initiative',
      'Insufficient ROI / business case',
      'Data not available or governed',
      'Out of scope for current priorities',
    ],
    accentHeader: 'from-rose-500/[0.09] to-transparent',
    accentBadge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
    confirmButton: 'bg-rose-600 hover:bg-rose-500 text-white',
  },
};
