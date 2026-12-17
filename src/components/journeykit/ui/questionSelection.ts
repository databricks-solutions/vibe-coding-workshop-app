/** Multi-select answers are persisted as one string with this separator. */
export const MULTI_SEPARATOR = '; ';

/** Internal value used to distinguish "not sure" from a real custom answer. */
export const NOT_SURE_PICK = '\u0000not-sure';

export interface QuestionSelection {
  picks: string[];
  custom: string[];
}

export interface AnswerDraft {
  picks: string[];
  /** Null means the custom input is closed. An open, empty input is not an answer. */
  custom: string | null;
}

/** Both the dock and keyboard shortcuts must submit exactly what is on screen. */
export function draftAnswer(draft: AnswerDraft, options: string[], multi: boolean, notSure: string, maxPicks?: number) {
  let values = draft.picks;
  if (draft.custom !== null) {
    const text = draft.custom.trim();
    if (!text) return '';
    const kept = multi ? values.filter(value => options.includes(value)) : [];
    const typed = multi ? text.split(MULTI_SEPARATOR).map(value => value.trim()).filter(Boolean) : [text];
    values = [...new Set([...kept, ...typed])];
  }
  if (values.includes(NOT_SURE_PICK)) return notSure;
  if (maxPicks && values.length > maxPicks) return '';
  return values.join(MULTI_SEPARATOR);
}

/**
 * Restores a persisted answer into the local selection model.
 *
 * Custom answers must remain selections even though they are absent from the
 * generated option list. This is especially important when reopening a
 * question through Edit.
 */
export function restoreQuestionSelection(
  selected: string | undefined,
  options: string[],
  multi: boolean,
  notSureValues: string[],
): QuestionSelection {
  if (!selected) return { picks: [], custom: [] };
  if (notSureValues.includes(selected)) return { picks: [NOT_SURE_PICK], custom: [] };

  const values = multi
    ? selected.split(MULTI_SEPARATOR).map(value => value.trim()).filter(Boolean)
    : [selected.trim()].filter(Boolean);
  const custom = values.filter(value => !options.includes(value));
  return { picks: values, custom };
}
