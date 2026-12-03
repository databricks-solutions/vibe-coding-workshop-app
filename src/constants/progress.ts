// Pure progress helpers shared by the sidebar, the header menu and the
// "Next incomplete" link, so every surface counts the same steps the same way.
// Callers pass the VISIBLE sections and a done-or-skipped predicate (the one
// the sidebar already uses), so nothing here re-implements step rules.

interface ProgressStep {
  number: number;
  title: string;
  sectionTag?: string;
}

interface ProgressSection {
  steps: ProgressStep[];
}

export interface ProgressCounts {
  completed: number;
  total: number;
  percent: number;
}

export function computeProgress(
  sections: ProgressSection[],
  isDoneOrSkipped: (stepNumber: number) => boolean,
): ProgressCounts {
  let total = 0;
  let completed = 0;
  // A step number shared by two visible sections (e.g. 32-37) counts once.
  const seen = new Set<number>();
  for (const section of sections) {
    for (const step of section.steps) {
      if (seen.has(step.number)) continue;
      seen.add(step.number);
      total += 1;
      if (isDoneOrSkipped(step.number)) completed += 1;
    }
  }
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
  return { completed, total, percent };
}

/** First step, in sidebar order, that is neither done nor skipped; null if none. */
export function firstIncompleteStep<S extends ProgressSection>(
  sections: S[],
  isDoneOrSkipped: (stepNumber: number) => boolean,
): S['steps'][number] | null {
  for (const section of sections) {
    for (const step of section.steps) {
      if (!isDoneOrSkipped(step.number)) return step;
    }
  }
  return null;
}
