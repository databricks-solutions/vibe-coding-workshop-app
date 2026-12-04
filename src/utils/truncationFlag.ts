/**
 * The persisted "output was cut off at the token limit" flags. The backend
 * stores them in session_parameters (POST /session/update-step `truncated`),
 * keyed per step; only Iterate & Enhance (step 20) is tracked, because Redeploy
 * & Test (step 21) builds on its plan.
 */

export const TRUNCATION_FLAG_KEYS: Readonly<Record<number, string>> = { 20: 'truncated_step_20' };

/** Whether the stored output of `stepNumber` was saved as truncated. */
export function isStepTruncated(sessionParams: Record<string, unknown> | null | undefined, stepNumber: number): boolean {
  const key = TRUNCATION_FLAG_KEYS[stepNumber];
  return !!key && sessionParams?.[key] === true;
}

/** Shown on step 21 while the step-20 plan it relies on is truncated. */
export const STEP_21_TRUNCATED_PLAN_NOTICE =
  'The Iterate & Enhance plan (step 20) was cut off at the token limit. Regenerate step 20 before running this step — this step relies on its Change Manifest, Smoke Tests, Regression-Risk Surface and Migrations sections.';
