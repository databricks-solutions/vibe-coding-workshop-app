import { isApproved } from './approval';
import { isBuilding, needsBuildUpdate } from './handoff';
import type { Idea } from './types';

/** Presentation only. New and updated builds still go through the server's revision check. */
export function briefNext(idea: Idea, canReview: boolean) {
  if (idea.sample) return 'copy';
  if (!idea.approved.includes('brief') || !idea.brief?.trim()) return 'confirm';
  const linked = isBuilding(idea) && idea.buildTarget === 'insights';
  if (linked && !needsBuildUpdate(idea)) return 'continue';
  if (isApproved(idea)) return linked ? 'update' : 'start';
  if (idea.review?.revision === (idea.revision ?? 1)) {
    if (idea.review.status === 'pending') return canReview ? 'review' : 'track';
    if (idea.review.status === 'changes_requested' || idea.review.status === 'rejected') return 'revise';
  }
  return 'submit';
}

export type BriefNext = ReturnType<typeof briefNext>;
