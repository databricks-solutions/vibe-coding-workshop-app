import { useLayoutEffect, useRef, useState, type ComponentProps, type MouseEvent, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check, Loader2, Pencil, Sparkles } from 'lucide-react';
import { NOT_SURE } from '../engine/types';
import type { IdeaFlow } from '../engine/useIdeaFlow';
import { ideaProgressSteps } from '../stage/ideaProgress';
import { StepDock } from '../stage/StepDock';
import { AnswerTrail } from '../ui/AnswerTrail';
import { ClarifyQuestion } from '../ui/ClarifyQuestion';
import { draftAnswer, restoreQuestionSelection, type AnswerDraft } from '../ui/questionSelection';
import { PrimaryButton, SecondaryButton } from '../ui/primitives';
import { VoiceTextarea } from '../ui/VoiceTextarea';
import { WorkflowPlayback } from '../ui/WorkflowPlayback';

interface Action {
  label: string;
  run: () => void;
  note?: string;
  disabled?: boolean;
  dirty?: boolean;
  cancel?: () => void;
  back?: () => void;
}

// A second click can land on an unrelated button as the question gives way to review.
function preventRepeatActivation(event: MouseEvent<HTMLDivElement>) {
  if (event.detail > 1 && event.target instanceof Element && event.target.closest('button')) {
    event.stopPropagation();
  }
}

function ClarifyControls({ flow, action, inline = false }: { flow: IdeaFlow; action: Action; inline?: boolean }) {
  const { setDraftPending } = flow;
  useLayoutEffect(() => {
    if (!action.dirty) return;
    setDraftPending(true);
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => {
      setDraftPending(false);
      window.removeEventListener('beforeunload', warn);
    };
  }, [action.dirty, setDraftPending]);

  const primary = (
    <PrimaryButton size={inline ? 'md' : 'lg'} type="button"
      className={inline ? 'ml-auto h-auto! min-h-11 w-46 max-w-full rounded-lg! px-2! py-2 text-ui-sm!' : 'w-[min(16rem,100cqw-5rem)] @sm/dock:text-ui-md'}
      disabled={action.disabled} onClick={event => { if (event.detail <= 1) action.run(); }}>
      {flow.loading && <Loader2 aria-hidden className="size-4 shrink-0 motion-safe:animate-spin" />}
      <span aria-live="polite">{action.label}</span>
      {!flow.loading && <ArrowRight aria-hidden className="size-4 shrink-0" />}
    </PrimaryButton>
  );
  const cancel = action.cancel && (
    <button type="button" className="min-h-11 rounded-lg px-2 text-ui-sm font-medium hover:bg-secondary" onClick={action.cancel}>Cancel</button>
  );

  if (inline) return (
    <div className="flex min-w-0 items-center gap-2">
      {cancel ?? (action.back && (
        <button type="button" aria-label="Back" onClick={action.back} disabled={!!flow.loading}
          className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2 text-ui-sm text-muted-foreground hover:bg-secondary hover:text-foreground">
          <ArrowLeft className="size-4" /><span className="hidden @xs/question:inline">Back</span>
        </button>
      ))}
      {primary}
    </div>
  );
  return (
    <StepDock focused steps={ideaProgressSteps(flow.idea!, 'clarify')} note={action.note}
      back={cancel ?? (action.back && (
        <SecondaryButton aria-label="Back" className="min-h-11 @max-sm/dock:w-11 @max-sm/dock:px-0" onClick={action.back}>
          <ArrowLeft className="size-4" /><span className="hidden @sm/dock:inline">Back</span>
        </SecondaryButton>
      ))}
      actions={primary}
    />
  );
}

export function ClarifyStep({ flow }: { flow: IdeaFlow }) {
  const idea = flow.idea!;
  const questions = idea.questions ?? [];
  const problem = idea.spark?.statement || idea.seed;
  const firstOpen = questions.findIndex(q => !idea.answers[q.id]);
  const [editing, setEditing] = useState<number | null>(null);
  // Keep the unfinished answer separate when temporarily revisiting a saved row.
  const [unfinished, setUnfinished] = useState<AnswerDraft | null>(null);
  const [edit, setEdit] = useState<AnswerDraft | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // Keep the actual last question (including a typed answer) in place during the check.
  const [submitted, setSubmitted] = useState<{ index: number; draft: AnswerDraft } | null>(null);
  const checking = flow.loading === 'followup';
  const active = checking ? submitted?.index ?? questions.length - 1 : editing ?? firstOpen;
  const q = flow.readOnly ? undefined : questions[active];
  const trail = questions
    .map((x, index) => ({ key: x.id, index, question: x.question, answer: idea.answers[x.id], soft: idea.answers[x.id] === NOT_SURE }))
    .filter(x => x.answer);
  const screen = q?.id ?? 'review';

  useLayoutEffect(() => {
    const container = root.current;
    if (!container) return;
    container.closest('.overflow-y-auto, .overflow-auto')?.scrollTo({ top: 0, behavior: 'instant' });
    if (!container.querySelector('textarea:focus')) container.querySelector('h1')?.focus({ preventScroll: true });
  }, [screen]);

  const back = () => flow.setViewStep('map');
  const startEdit = (index: number) => { setEditing(index); setEdit(null); };
  const finishEdit = () => { setEditing(null); setEdit(null); };
  const frame = (content: ReactNode, action: Action) => (
    <>
      <div ref={root} onClickCapture={preventRepeatActivation} className="min-w-0 pb-5 [&_button]:scroll-mb-24 [&_textarea]:scroll-mb-28">{content}</div>
      <ClarifyControls flow={flow} action={action} />
    </>
  );

  if (q) {
    const saved = idea.answers[q.id];
    const revisiting = editing !== null;
    const draft = (checking ? submitted?.draft : revisiting ? edit : unfinished) ?? {
      picks: restoreQuestionSelection(saved, q.options, !!q.multi, [NOT_SURE]).picks, custom: null,
    };
    const value = draftAnswer(draft, q.options, !!q.multi, NOT_SURE, q.maxPicks);
    const changed = !checking && value !== (saved ?? '');
    const last = trail.length === questions.length - 1;
    const position = q.isFollowup && !revisiting ? 'One follow-up'
      : `${revisiting ? 'Editing question' : 'Question'} ${active + 1} of ${questions.length}`;
    const save = () => {
      if (!value || flow.loading) return;
      if (changed) {
        if (last && !revisiting) setSubmitted({ index: active, draft });
        void flow.answer(q.id, value);
      }
      if (!revisiting) setUnfinished(null);
      finishEdit();
    };
    const label = checking ? 'Checking answers…' : revisiting
      ? changed ? 'Save changes' : firstOpen < 0 ? 'Back to review' : 'Resume questions'
      : last ? 'Review answers' : 'Next question';
    const action: Action = {
      label, run: save, disabled: !value || !!flow.loading, dirty: changed || !!unfinished?.picks.length || !!unfinished?.custom?.trim(),
      cancel: revisiting && changed ? finishEdit : undefined,
      back: revisiting ? undefined : active > 0 ? () => startEdit(active - 1) : back,
    };
    return (
      <div ref={root} onClickCapture={preventRepeatActivation} className="grid min-w-0 items-start gap-4 pb-4 @5xl/step:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] @5xl/step:gap-6">
        <ClarifyQuestion key={q.id} question={q} position={`Clarify · ${position}`}
          draft={draft} change={revisiting ? setEdit : setUnfinished} submit={save}
          checking={checking} unsaved={revisiting && changed}
          controls={<ClarifyControls flow={flow} action={action} inline />}
          hint={flow.ideaStudioVersion === 'v2' && q.dimension === 'business'
            ? 'Align this KPI with your executive sponsor. A shared priority makes the idea easier to approve.'
            : undefined} />
        <AnswerTrail compact items={trail} activeIndex={editing} onEdit={startEdit} disabled={checking || (revisiting && changed)} />
      </div>
    );
  }

  const approved = idea.approved.includes('clarify');
  const playback = (idea.workflow?.length ?? 0) >= 2;
  const advance = approved || flow.readOnly;
  const busy = !!flow.loading;
  const review: NonNullable<ComponentProps<typeof WorkflowPlayback>['renderWithEditor']> = (content, editor) => {
    const refining = feedback !== null;
    const apply = () => {
      if (!feedback?.trim() || busy) return;
      void flow.run('clarify', feedback.trim());
      setFeedback(null);
      flow.clearPushbacks();
    };
    const action: Action = editor ? {
      label: 'Save changes', run: editor.save, disabled: !editor.valid, cancel: editor.cancel, dirty: editor.dirty,
    } : refining ? {
      label: 'Apply change', run: apply, disabled: !feedback.trim() || busy,
      cancel: () => setFeedback(null), dirty: !!feedback.trim(),
    } : {
      label: busy ? 'Working…' : advance ? 'Next: Pick an approach' : playback ? 'Confirm workflow' : 'Confirm answers',
      run: () => advance ? flow.setViewStep('shape') : flow.approve('clarify'),
      note: !advance ? 'Next: Pick an approach' : undefined, back, disabled: busy,
    };
    return frame(
      <div className="space-y-4">
        <div>
          <p className="mb-1 text-ui-xs font-semibold uppercase tracking-wider text-muted-foreground">Clarify · Review</p>
          <h1 tabIndex={-1} className="text-ui-2xl @2xl/step:text-ui-3xl font-semibold tracking-tight outline-none">
            {playback ? 'Does this workflow look right?' : 'Do these answers look right?'}
          </h1>
          {playback && idea.workflowNeedsReview && (
            <p className="mt-2 text-ui-base text-muted-foreground">Your answers changed. Check the existing workflow or edit it before confirming.</p>
          )}
          {!advance && !editor && !refining && <p className="mt-1 text-ui-sm text-muted-foreground @xl/step:hidden">Next: Pick an approach</p>}
        </div>
        {content ?? (problem && <p className="text-ui-base text-muted-foreground">{problem}</p>)}
        {!editor && !flow.readOnly && (refining ? (
          <VoiceTextarea autoFocus rows={3} value={feedback} onChange={setFeedback} onSubmit={apply}
            placeholder="What should change in the workflow? Speak or type." />
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 text-ui-sm font-medium">
            <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 hover:bg-secondary" disabled={busy} onClick={() => setFeedback('')}>
              <Pencil className="size-4" /> Change workflow
            </button>
            <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 hover:bg-secondary" disabled={busy} onClick={() => flow.challenge('clarify')}>
              <Sparkles className="size-4" /> Challenge me
            </button>
            {flow.pushbacks && (
              <div className="w-full space-y-2 rounded-xl border border-border p-3">
                <p>Choose a suggestion to edit before applying it.</p>
                {flow.pushbacks.map(text => <button type="button" key={text} className="block min-h-11 text-left hover:underline" onClick={() => setFeedback(text)}>{text}</button>)}
                <button type="button" className="min-h-11 text-muted-foreground" onClick={flow.clearPushbacks}>Dismiss</button>
              </div>
            )}
          </div>
        ))}
        {!editor && !refining && (
          <div className="space-y-2">
            <h2 className="text-ui-base font-semibold">Saved answers ({trail.length})</h2>
            <div className="grid gap-2 @2xl/step:grid-cols-2 @6xl/step:grid-cols-3">
              {trail.map(item => (
                <button type="button" key={item.key} disabled={flow.readOnly || busy} onClick={() => startEdit(item.index)}
                  className="flex min-h-11 items-start gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left enabled:hover:bg-secondary/60">
                  <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-ui-xs text-muted-foreground">{item.question}</span>
                    <span className={`block text-ui-base ${item.soft ? 'text-amber-700 dark:text-amber-300' : ''}`}>{item.answer}</span>
                  </span>
                  {!flow.readOnly && <Pencil aria-hidden className="mt-1 size-3.5 shrink-0 text-muted-foreground" />}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>, action,
    );
  };
  return playback && idea.workflow ? (
    <WorkflowPlayback workflow={idea.workflow} currentWorkflow={idea.currentWorkflow} problem={problem}
      readOnly={flow.readOnly || feedback !== null || busy}
      headline={idea.id === 'sample-retail' ? 'Spot the shortage before the shopper does' : undefined}
      onChange={flow.updateWorkflow} onCurrentChange={flow.updateCurrentWorkflow} renderWithEditor={review} />
  ) : review(null, null);
}
