import { useRef, useState, type ReactNode } from 'react';
import { motion, useInView, useReducedMotion } from 'framer-motion';
import { Check, ChevronDown, Cog, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { avatarsForList } from '../art';
import type { WorkflowActorKind, WorkflowNode } from '../engine/types';

interface WorkflowPlaybackProps {
  workflow: WorkflowNode[];
  currentWorkflow?: WorkflowNode[];
  problem?: string;
  readOnly?: boolean;
  headline?: string;
  onChange?: (workflow: WorkflowNode[]) => void;
  onCurrentChange?: (workflow: WorkflowNode[]) => void;
  renderWithEditor?: (content: ReactNode, editor: {
    save: () => void;
    cancel: () => void;
    valid: boolean;
    dirty: boolean;
  } | null) => ReactNode;
}

const MAX_STEPS = 4;
const MIN_STEPS = 2;
type Side = 'today' | 'proposed';

const KIND_LABELS: { kind: WorkflowActorKind; label: string }[] = [
  { kind: 'persona', label: 'Team role' },
  { kind: 'system', label: 'Automated step' },
  { kind: 'customer', label: 'Customer' },
];

const JARGON_ACTORS = /\b(?:databricks\s+app|ai\/bi\s+dashboard|unity\s+catalog|declarative\s+pipelines?|model\s+serving|data\s+warehouse|lakehouse|lakebase|databricks|dwh|genie(?:\s+space)?|dashboard|app)\b/gi;
const JARGON_ACTIONS = /\s+\b(?:in|on|via|through|inside|using|from)\s+(?:the\s+)?(?:databricks\s+app|ai\/bi\s+dashboard|unity\s+catalog|lakehouse|lakebase|databricks|data\s+warehouse|dwh|genie(?:\s+space)?|app|dashboard)\b/gi;

function cleanActorLabel(actor: string, kind: WorkflowActorKind): string {
  if (kind === 'system' || JARGON_ACTORS.test(actor)) {
    JARGON_ACTORS.lastIndex = 0;
    const stripped = actor.replace(JARGON_ACTORS, '').replace(/^[\s\-–—:/,.]+|[\s\-–—:/,.]+$/g, '').replace(/\s+/g, ' ');
    return stripped || 'Automated alert';
  }
  return actor;
}

function cleanActionText(action: string): string {
  return action
    .replace(JARGON_ACTIONS, '')
    .replace(JARGON_ACTORS, 'the system')
    .replace(/\s+/g, ' ')
    .trim();
}

const actorKey = (node: WorkflowNode) => cleanActorLabel(node.actor, node.kind).trim().toLowerCase();
const contribution = (node: WorkflowNode) => node.kind !== 'system' ? node.aiAction?.trim() : undefined;

// A stable ref on the keyed editor scrolls only when opening or switching steps.
function revealEditor(element: HTMLDivElement | null) {
  element?.scrollIntoView({ block: 'nearest' });
}

function aiSentence(action: string) {
  const text = cleanActionText(action);
  if (/^AI\b/i.test(text)) return text;
  return `AI ${text.replace(/^[A-Z](?=[a-z])/, letter => letter.toLowerCase())}`;
}

// Only the emphasis animates. The full story is readable before playback starts.
function Pulse({ delay }: { delay: number }) {
  return (
    <motion.span
      aria-hidden
      className="pointer-events-none absolute inset-0 rounded-full border-2 border-primary"
      initial={{ opacity: 0 }}
      animate={{ opacity: [0, 0.85, 0], scale: [0.95, 1.12, 1.4] }}
      transition={{ duration: 0.6, delay, ease: 'easeOut' }}
    />
  );
}

export function WorkflowPlayback({
  workflow, currentWorkflow, problem, readOnly = false, headline,
  onChange: onProposedChange, onCurrentChange, renderWithEditor,
}: WorkflowPlaybackProps) {
  const reduce = useReducedMotion();
  const firstHandoff = useRef<HTMLSpanElement>(null);
  const visible = useInView(firstHandoff, { once: true, amount: 0.75 });
  const [playKey, setPlayKey] = useState<number | null>(0);
  const [edit, setEdit] = useState<{
    side: Side;
    index: number;
    initial: WorkflowNode;
    draft: WorkflowNode;
  } | null>(null);

  const proposed = workflow.slice(0, MAX_STEPS);
  if (proposed.length < MIN_STEPS) return renderWithEditor ? renderWithEditor(null, null) : null;
  const today = currentWorkflow && currentWorkflow.length >= MIN_STEPS ? currentWorkflow.slice(0, MAX_STEPS) : [];
  const comparing = today.length > 0;
  const editSide = edit?.side ?? 'proposed';
  const editingIdx = edit?.index ?? null;
  const draft = edit?.draft;
  const isToday = editSide === 'today';
  const steps = isToday ? today : proposed;
  const onChange = isToday ? onCurrentChange : onProposedChange;
  const aiIndex = proposed.findIndex(contribution);
  const hasAI = aiIndex >= 0;
  const play = hasAI && !reduce && playKey !== null && (visible || playKey > 0);
  const timelines: Side[] = comparing ? ['today', 'proposed'] : ['proposed'];
  // Give the proposed decision owner first choice of face, as in the next step.
  const people = [...proposed, ...today].filter(node => node.kind !== 'system');
  const actors = [...new Set([...people.filter(node => node.kind === 'persona'), ...people].map(actorKey))];
  const avatars = avatarsForList(actors);
  const canEdit = !readOnly && !!onChange;
  const adding = editingIdx === steps.length;
  const insertAt = steps.at(-1)?.kind === 'customer' ? steps.length - 1 : steps.length;
  const hasNext = adding ? insertAt < steps.length : editingIdx !== null && editingIdx < steps.length - 1;
  const valid = !!draft?.actor.trim() && !!draft.action.trim();
  // Compare with what the user saw on open, not the uncleaned workflow text.
  const dirty = !!edit && !!draft && (
    draft.kind !== edit.initial.kind ||
    draft.actor.trim() !== edit.initial.actor.trim() ||
    draft.action.trim() !== edit.initial.action.trim() ||
    (draft.handoff ?? '').trim() !== (edit.initial.handoff ?? '').trim() ||
    (!isToday && (contribution(draft) || '') !== (contribution(edit.initial) || ''))
  );

  const setDraft = (draft: WorkflowNode) => {
    if (edit) setEdit({ ...edit, draft });
  };
  const cancelEdit = () => setEdit(null);

  const startEdit = (side: Side, idx: number) => {
    if (dirty) return;
    setPlayKey(null);
    if (editSide === side && editingIdx === idx) {
      cancelEdit();
      return;
    }
    const current = (side === 'today' ? today : proposed)[idx];
    const initial: WorkflowNode = current ? {
      ...current,
      actor: cleanActorLabel(current.actor, current.kind),
      action: cleanActionText(current.action),
    } : { id: crypto.randomUUID(), actor: '', kind: 'persona', action: '' };
    setEdit({ side, index: idx, initial, draft: initial });
  };

  const saveEdit = () => {
    if (editingIdx === null || !draft || !onChange || !valid) return;
    if (!dirty) {
      cancelEdit();
      return;
    }
    const actor = draft.actor.trim();
    const action = draft.action.trim();
    const next = [...steps];
    next.splice(adding ? insertAt : editingIdx, adding ? 0 : 1, {
      ...draft, actor, action, handoff: draft.handoff?.trim() || undefined,
      aiAction: isToday ? undefined : contribution(draft) || undefined,
    });
    if (adding && insertAt > 0) next[insertAt - 1] = { ...next[insertAt - 1], handoff: undefined };
    next[next.length - 1] = { ...next[next.length - 1], handoff: undefined };
    onChange(next);
    cancelEdit();
  };

  const removeStep = (idx: number) => {
    if (!onChange || steps.length <= MIN_STEPS) return;
    const next = steps.filter((_, i) => i !== idx).map((s, i, arr) => (
      i === idx - 1 || i === arr.length - 1 ? { ...s, handoff: undefined } : s
    ));
    onChange(next);
    cancelEdit();
  };

  const editor = edit && canEdit ? { save: saveEdit, cancel: cancelEdit, valid, dirty } : null;

  const content = (
    <section
      aria-label="How the workflow plays out"
      className="rounded-2xl border border-border bg-card shadow-sm [overflow-wrap:anywhere]"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3 @2xl/step:px-6">
        <h3 className="text-ui-lg font-semibold leading-snug tracking-tight">
          {headline || (comparing ? 'How the work changes' : 'How the work could look')}
        </h3>
        {hasAI && !reduce && (
          <button
            type="button"
            disabled={editingIdx !== null}
            onClick={() => setPlayKey(k => (k ?? 0) + 1)}
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-ui-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"
          >
            <RotateCcw aria-hidden className="size-3.5" /> Replay
          </button>
        )}
      </div>
      {!comparing && problem && (
        <p className="px-4 pb-4 text-ui-base text-muted-foreground @2xl/step:px-6">
          <span className="block text-ui-xs font-semibold text-foreground">The problem you described</span>
          {problem}
        </p>
      )}
      <div
        role="group"
        aria-label={comparing ? 'Compare workflows' : 'Proposed workflow'}
        className={`grid min-w-0 border-t border-border ${comparing ? '@2xl/step:grid-cols-[minmax(0,4fr)_minmax(0,5fr)]' : ''}`}
      >
        {timelines.map(side => {
          const before = side === 'today';
          const nodes = before ? today : proposed;
          const title = before ? 'Today' : hasAI ? 'With AI' : 'Proposed workflow';
          const editable = !readOnly && !!(before ? onCurrentChange : onProposedChange);
          return (
            <section
              key={side}
              aria-label={title}
              className={`min-w-0 p-4 @2xl/step:px-6 @2xl/step:py-5 ${before ? 'border-b border-border bg-secondary/25 @2xl/step:rounded-bl-2xl @2xl/step:border-r @2xl/step:border-b-0' : ''}`}
            >
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h4 className="text-ui-md2 font-semibold tracking-tight">{title}</h4>
                {!before && hasAI && (
                  <span className="rounded-full border border-border px-2 py-0.5 text-ui-2xs font-medium text-muted-foreground">Proposed</span>
                )}
                {editable && nodes.length < MAX_STEPS && (
                  <button
                    type="button"
                    aria-label={`Add step to ${title}`}
                    disabled={dirty}
                    onClick={() => startEdit(side, nodes.length)}
                    className="ml-auto inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-ui-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"
                  >
                    <Plus aria-hidden className="size-3.5" /> Add step
                  </button>
                )}
              </div>
              <ol>
                {nodes.map((node, index) => {
                  const ai = !before && contribution(node);
                  const first = !before && index === aiIndex;
                  const last = index === nodes.length - 1;
                  const selected = editSide === side && editingIdx === index;
                  const actor = cleanActorLabel(node.actor, node.kind);
                  const content = (
                    <>
                      {ai && (
                        <span ref={first ? firstHandoff : undefined} className="relative mb-5 flex items-center gap-3 rounded-xl bg-orange-500/[0.07] py-2 pl-1 pr-3">
                          {first && play && (
                            <motion.span
                              key={playKey}
                              aria-hidden
                              className="pointer-events-none absolute inset-0 origin-left rounded-xl bg-orange-400/20"
                              initial={{ opacity: 0, scaleX: 0 }}
                              animate={{ opacity: [0, 1, 0], scaleX: [0, 1, 1] }}
                              transition={{ delay: 0.5, duration: 0.85, ease: 'easeOut' }}
                            />
                          )}
                          <span className="relative grid size-8 shrink-0 place-items-center rounded-full bg-card ring-1 ring-primary/15">
                            <img src="/ideate/ai-lamp.svg" width={28} height={28} alt="" />
                            {first && play && <Pulse key={playKey} delay={0.5} />}
                          </span>
                          <span className="relative text-ui-base font-medium leading-snug">{aiSentence(ai)}</span>
                          <span aria-hidden className="absolute left-5 top-full h-5 w-0.5 -translate-x-1/2 bg-primary/30">
                            {first && play && (
                              <motion.span
                                key={playKey}
                                className="absolute left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-primary"
                                initial={{ top: 0, opacity: 0 }}
                                animate={{ top: '100%', opacity: [0, 1, 1, 0] }}
                                transition={{ delay: 0.95, duration: 0.45 }}
                              />
                            )}
                            <ChevronDown className="absolute -bottom-1 left-1/2 size-3.5 -translate-x-1/2 text-primary" />
                          </span>
                        </span>
                      )}
                      <span className="relative flex items-start gap-3 px-1">
                        {!last && (
                          <span aria-hidden className="absolute bottom-1 left-5 top-9 w-px bg-border">
                            <ChevronDown className="absolute -bottom-1 left-1/2 size-3.5 -translate-x-1/2 text-muted-foreground" />
                          </span>
                        )}
                        <span className={`relative grid size-8 shrink-0 place-items-center rounded-full bg-secondary ${ai ? 'ring-2 ring-primary/30' : ''}`}>
                          {node.kind === 'system'
                            ? <Cog aria-hidden className="size-4 text-muted-foreground" />
                            : <img src={avatars[actors.indexOf(actorKey(node))]} alt="" width={32} height={32} className="size-8 rounded-full object-cover" />}
                          {play && first && <Pulse key={playKey} delay={1.35} />}
                          {play && before && index === 0 && (
                            <span className="hidden @2xl/step:block"><Pulse key={playKey} delay={0} /></span>
                          )}
                        </span>
                        <span className={`min-w-0 flex-1 ${last ? '' : 'pb-5'}`}>
                          <span className="flex items-center justify-between gap-1 text-ui-base font-semibold">
                            {actor}
                            {editable && !dirty && <Pencil aria-hidden className="size-3.5 shrink-0 text-muted-foreground group-hover:text-primary" />}
                          </span>
                          <span className="mt-0.5 block text-ui-base leading-snug text-foreground/85">{cleanActionText(node.action)}</span>
                          {!last && node.handoff && (
                            <span className="mt-1.5 block text-ui-xs text-muted-foreground">
                              {cleanActionText(node.handoff)}
                            </span>
                          )}
                        </span>
                      </span>
                    </>
                  );
                  return (
                    <li key={node.id}>
                      {editable ? (
                        <button
                          type="button"
                          aria-expanded={selected}
                          disabled={dirty}
                          onClick={() => startEdit(side, index)}
                          className={`group block w-full rounded-xl text-left enabled:hover:bg-secondary/60 focus-visible:outline-2 focus-visible:outline-primary ${selected ? 'ring-2 ring-primary/40' : ''}`}
                        >
                          <span className="sr-only">Edit {title} step {index + 1}: </span>
                          {content}
                        </button>
                      ) : content}
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}
      </div>

      {editingIdx !== null && draft && canEdit && (
        <div
          key={`${editSide}-${editingIdx}`}
          ref={revealEditor}
          onKeyDown={e => { if (e.key === 'Escape') cancelEdit(); }}
          className="space-y-3 border-t border-primary/30 p-4 [@media(min-height:32rem)]:scroll-mt-40 [@media(min-height:32rem)]:scroll-mb-28"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-ui-xs font-semibold text-foreground">
              {isToday ? 'Today' : 'Proposal'} · {adding ? `Add step ${insertAt + 1}` : `Edit step ${editingIdx + 1} of ${steps.length}`}
            </span>
            <div className="flex flex-wrap items-center gap-1">
              {KIND_LABELS.map(k => (
                <button
                  key={k.kind}
                  type="button"
                  aria-pressed={draft.kind === k.kind}
                  onClick={() => setDraft({ ...draft, kind: k.kind })}
                  className={`px-2 py-0.5 rounded-md text-ui-2xs font-medium transition-colors ${
                    draft.kind === k.kind
                      ? k.kind === 'customer'
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 ring-1 ring-emerald-500/30'
                        : 'bg-primary/15 text-primary ring-1 ring-primary/30'
                      : 'bg-secondary/60 text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {k.label}
                </button>
              ))}
            </div>
          </div>

          {!isToday && draft.kind !== 'system' && (
            <label className="block space-y-1">
              <span className="text-ui-xs font-medium">What AI does before this step (optional)</span>
              <input
                type="text"
                value={draft.aiAction ?? ''}
                maxLength={110}
                onChange={e => setDraft({ ...draft, aiAction: e.target.value })}
                onKeyDown={e => { if (e.key === 'Enter') saveEdit(); }}
                className="w-full rounded-lg border border-border bg-background px-2.5 py-2 text-ui-sm outline-none focus:ring-2 focus:ring-primary/40"
                placeholder="e.g. Flags items at risk of selling out"
              />
            </label>
          )}
          <div className="grid gap-2.5 @2xl/step:grid-cols-3">
            <label className="block space-y-1">
              <span className="text-ui-2xs text-muted-foreground">Who (actor)</span>
              <input
                type="text"
                autoFocus
                value={draft.actor}
                maxLength={44}
                onChange={e => setDraft({ ...draft, actor: e.target.value })}
                onKeyDown={e => {
                  if (e.key === 'Enter') { e.preventDefault(); saveEdit(); }
                  if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
                }}
                className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-ui-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                placeholder="e.g. Store manager"
              />
            </label>

            <label className={`block space-y-1 ${hasNext ? '' : '@2xl/step:col-span-2'}`}>
              <span className="text-ui-2xs text-muted-foreground">What happens</span>
              <input
                type="text"
                value={draft.action}
                maxLength={110}
                onChange={e => setDraft({ ...draft, action: e.target.value })}
                onKeyDown={e => {
                  if (e.key === 'Enter') { e.preventDefault(); saveEdit(); }
                  if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
                }}
                className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-ui-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                placeholder="Short action taken at this step"
              />
            </label>

            {hasNext && (
              <label className="block space-y-1">
                <span className="text-ui-2xs text-muted-foreground">Arrow to next step</span>
                <input
                  type="text"
                  value={draft.handoff ?? ''}
                  maxLength={28}
                  onChange={e => setDraft({ ...draft, handoff: e.target.value })}
                  onKeyDown={e => {
                    if (e.key === 'Enter') { e.preventDefault(); saveEdit(); }
                    if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
                  }}
                  className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-ui-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                  placeholder="e.g. Clicks approve"
                />
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 empty:hidden">
            {!adding && steps.length > MIN_STEPS && (
              <button
                type="button"
                onClick={() => removeStep(editingIdx)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-ui-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" /> Remove step
              </button>
            )}
            {!renderWithEditor && (
              <div className="ml-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={cancelEdit}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-ui-xs text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                >
                  <X className="w-3.5 h-3.5" /> Cancel
                </button>
                <button
                  type="button"
                  onClick={saveEdit}
                  disabled={!valid}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-primary text-primary-foreground text-ui-xs font-medium hover:opacity-90 disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" /> Done
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );

  return renderWithEditor ? renderWithEditor(content, editor) : content;
}
