import { useEffect, useRef, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Check, Pencil, Sparkles } from 'lucide-react';
import { NOT_SURE, type ClarifyQuestion as Question } from '../engine/types';
import { MULTI_SEPARATOR, NOT_SURE_PICK, type AnswerDraft } from './questionSelection';
import { VoiceTextarea } from './VoiceTextarea';

interface Props {
  question: Question;
  position: string;
  hint?: string;
  draft: AnswerDraft;
  change: (next: AnswerDraft) => void;
  submit: () => void;
  checking: boolean;
  unsaved: boolean;
  controls: ReactNode;
}

/** Step 3 edits a draft. Only the card action or its keyboard shortcut commits it. */
export function ClarifyQuestion({ question, position, hint, draft, change, submit, checking, unsaved, controls }: Props) {
  const { options, multi, maxPicks, recommended = -1 } = question;
  const { picks, custom } = draft;
  const input = useRef<HTMLTextAreaElement>(null);
  const reduce = useReducedMotion();
  const rec = options[recommended];
  const ordered = rec ? [rec, ...options.filter(value => value !== rec)] : options;
  const typed = picks.filter(value => value !== NOT_SURE_PICK && !options.includes(value));
  const editingText = custom !== null;
  const unsure = !editingText && picks.includes(NOT_SURE_PICK);
  const selected = editingText
    ? picks.filter(value => multi && options.includes(value))
    : picks.filter(value => value !== NOT_SURE_PICK);
  const count = new Set([...selected, ...(custom ?? '').split(MULTI_SEPARATOR).map(value => value.trim()).filter(Boolean)]).size;
  const full = !!multi && !!maxPicks && count >= maxPicks;

  const choose = (value: string) => {
    if (!multi || value === NOT_SURE_PICK) return change({ picks: [value], custom: null });
    if (selected.includes(value)) change({ picks: picks.filter(item => item !== value), custom });
    else if (!full) change({ picks: [...selected, value], custom });
  };
  const typeAnswer = () => {
    if (editingText) input.current?.focus();
    else if (!full || typed.length) change({ picks, custom: typed.join(MULTI_SEPARATOR) });
  };

  useEffect(() => {
    if (!editingText) return;
    input.current?.focus({ preventScroll: true });
    input.current?.scrollIntoView({ block: 'nearest' });
  }, [editingText]);

  useEffect(() => {
    if (checking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!(e.target instanceof HTMLElement) || e.target.closest('input,textarea,select,[contenteditable],dialog,[role="dialog"],a,summary')) return;
      const key = Number(e.key);
      if (key >= 1 && key <= ordered.length) choose(ordered[key - 1]);
      else if (key === ordered.length + 1) choose(NOT_SURE_PICK);
      else if (e.key.toLowerCase() === 'o') typeAnswer();
      else if (e.key === 'Enter' && !e.target.closest('button')) submit();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <motion.section aria-label="Current question" className="@container/question min-w-0 rounded-2xl border border-border bg-card p-4 @2xl/step:p-6 [@media(max-height:760px)]:py-3"
      initial={reduce ? false : { opacity: 0.4 }} animate={{ opacity: 1 }} transition={{ duration: 0.16 }}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2 text-ui-xs text-muted-foreground">
        <p className="font-semibold uppercase tracking-wider">{position}</p>
        {unsaved && <span role="status" className="@max-xl/question:sr-only">Changes not yet saved</span>}
      </div>
      <h1 tabIndex={-1} aria-label={`${position}: ${question.question}`}
        className="text-ui-2xl @3xl/step:text-ui-3xl font-semibold tracking-tight leading-tight text-balance outline-none">
        {question.question}
      </h1>
      {question.why && <p className="mt-2 text-ui-base text-muted-foreground">{question.why}</p>}
      <p className="mb-2 mt-5 text-ui-sm font-medium text-muted-foreground [@media(max-height:760px)]:mt-3">
        {multi ? (maxPicks ? `Choose up to ${maxPicks}` : 'Choose all that apply') : 'Choose one'}
        {multi && count > 0 && ` · ${count} selected`}
      </p>
      <fieldset disabled={checking} className="min-w-0 space-y-2 [@media(max-height:760px)]:space-y-1.5">
        {ordered.map((value, index) => {
          const on = selected.includes(value);
          return (
            <button type="button" key={value} disabled={!on && full} aria-pressed={on}
              onClick={() => choose(value)} aria-keyshortcuts={`${index + 1}`}
              className={`flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 py-3 text-left text-ui-base motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 [@media(max-height:760px)]:min-h-11 [@media(max-height:760px)]:py-2 ${
                on ? 'border-[var(--brand-spark)] bg-[var(--brand-spark-soft)]' : 'border-border hover:border-foreground/35 hover:bg-secondary/40'
              }`}>
              <span aria-hidden className={`grid size-4 shrink-0 place-items-center border ${multi ? 'rounded' : 'rounded-full'} ${
                on ? 'border-[var(--brand-spark)] bg-[var(--brand-spark)] text-white' : 'border-muted-foreground/60'
              }`}>
                {on && (multi ? <Check className="size-3" /> : <span className="size-1.5 rounded-full bg-white" />)}
              </span>
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                <span className="flex-auto basis-56">{value}</span>
                {value === rec && <span className="inline-flex items-center gap-1 text-ui-xs font-medium text-muted-foreground">
                  <Sparkles aria-hidden className="size-3" /> Recommended
                </span>}
              </span>
              <kbd aria-hidden className="hidden @3xl/step:inline rounded border border-border bg-card px-1.5 py-0.5 text-ui-xs text-muted-foreground">{index + 1}</kbd>
            </button>
          );
        })}
      </fieldset>
      {hint && <p className="mt-2 text-ui-sm text-muted-foreground">{hint}</p>}
      <div className={`mt-3 grid items-center gap-x-4 gap-y-2 text-ui-sm [@media(max-height:760px)]:mt-2 ${editingText || typed.length ? '' : '@min-[36rem]/question:grid-cols-[1fr_auto]'}`}>
        <fieldset disabled={checking} className="flex min-w-0 flex-wrap items-center gap-x-3">
          <button type="button" aria-pressed={unsure} onClick={() => choose(NOT_SURE_PICK)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-muted-foreground hover:bg-secondary aria-pressed:bg-secondary aria-pressed:text-foreground">
            {unsure && <Check className="size-4" />}{NOT_SURE}
          </button>
          {editingText ? (
            <button type="button" className="min-h-11 hover:underline"
              onClick={() => change({ picks: picks.filter(item => !typed.includes(item)), custom: null })}>Use listed choices</button>
          ) : (
            <button type="button" disabled={full && !typed.length} onClick={typeAnswer} aria-keyshortcuts="O"
              className="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-2 text-left wrap-anywhere hover:bg-secondary disabled:opacity-50">
              <Pencil className="size-3.5 shrink-0" /> {typed.length ? `Your answer: ${typed.join(MULTI_SEPARATOR)}` : 'Something else…'}
            </button>
          )}
          {editingText && (
            <VoiceTextarea ref={input} className="w-full [&_textarea]:scroll-mb-24" value={custom} rows={2}
              placeholder="Say or type your answer. Ctrl+Enter to continue."
              onChange={text => change({ picks, custom: text })} onSubmit={submit} />
          )}
          {multi && maxPicks && count > maxPicks && (
            <p role="alert" className="mt-2 text-ui-sm text-amber-700 dark:text-amber-300">Choose at most {maxPicks} answers.</p>
          )}
        </fieldset>
        {controls}
      </div>
    </motion.section>
  );
}
