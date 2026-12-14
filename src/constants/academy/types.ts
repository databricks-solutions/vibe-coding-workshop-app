/** Authored locally so the upstream workshop sync cannot overwrite reviewed lessons. */
export interface LessonGuide {
  title: string;
  outcome: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  audience: string;
  prerequisites: string;
  related: string[];
  aliases: string[];
  /** Only the static, author-reviewed section body is HTML. */
  sections: { title: string; body: string }[];
  example: { task: string; code?: string; result: string };
  sources: { label: string; url: string }[];
  reviewed: string;
  /** Both answer and section are zero-based indexes. */
  quiz: { q: string; opts: string[]; answer: number; why: string; section: number }[];
}

export type Lesson = LessonGuide & { id: string };
