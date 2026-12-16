import { useEffect, useId, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowDown, ArrowUp, Check, ChevronRight, Clock, FlaskConical, Info, MessagesSquare, RotateCcw, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react';
import type { IdeaFlow } from '../engine/useIdeaFlow';
import type { ShapeOption } from '../engine/types';
import { placementLabel, shapeBuild } from '../engine/surfaces';
import { DecisionPreview } from '../ui/DecisionPreview';
import { decisionScenario, decisionSummary, isDecisionComparison } from '../ui/decisionScene';
import { approachStyle } from '../ui/approachStyle';
import { SurfaceChips } from '../ui/SurfaceChips';
import { SHAPE_KINDS } from '../modes';

const NO_SHAPES: ShapeOption[] = [];
const EFFORT: Record<string, string> = { S: 'Small', M: 'Medium', L: 'Large' };
const LEVER: Record<string, string> = { cost_avoided: 'Cost avoided', revenue_uplift: 'Revenue', time_saved: 'Time freed' };
const SHARE: Record<string, string> = { 'mostly hard': 'Hard dollars', mixed: 'Hard and soft', 'mostly soft': 'Mostly soft' };

export function ShapeStep({ flow }: { flow: IdeaFlow }) {
  return <Approaches key={flow.idea!.id} flow={flow} />;
}

function Approaches({ flow }: { flow: IdeaFlow }) {
  const idea = flow.idea!;
  const shapes = idea.shapes ?? NO_SHAPES;
  const [preview, setPreview] = useState({ id: '', play: 0 });
  const previewRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const groupId = useId();
  const reduce = useReducedMotion();
  const comparing = isDecisionComparison(idea);
  const rec = shapes.find(s => s.recommended) ?? null;
  const { readOnly, chooseShape } = flow;

  useEffect(() => {
    if (readOnly && !comparing) return;
    const onKey = (e: KeyboardEvent) => {
      // Native buttons and <summary> keep Enter/Space. Never commit from a preview control.
      const fromChoice = comparing && e.target instanceof Node && listRef.current?.contains(e.target);
      if ((e.target !== document.body && !fromChoice) || e.defaultPrevented || e.repeat || e.isComposing
        || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const option = !comparing && e.key === 'Enter' && !idea.chosenShapeId ? rec : shapes[Number(e.key) - 1];
      if (!option) return;
      e.preventDefault();
      if (comparing) setPreview(prev => ({ id: option.id, play: prev.play + 1 }));
      else chooseShape(option.id);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [chooseShape, readOnly, shapes, rec, idea.chosenShapeId, comparing]);

  if (!comparing) {
    return <InsightsCards flow={flow} />;
  }

  const saved = shapes.find(s => s.id === idea.chosenShapeId);
  const active = shapes.find(s => s.id === preview.id) ?? saved ?? rec ?? shapes[0];
  if (!active) return null;
  const scene = decisionScenario(idea);
  const build = shapeBuild(active);
  const chosen = active === saved;
  const label = SHAPE_KINDS[active.kind].label;
  const jumpTo = (target: HTMLElement | null) => {
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start', behavior: reduce ? 'instant' : 'smooth' });
  };
  const value = [active.valueSize, active.valueLever && LEVER[active.valueLever], active.hardShare && SHARE[active.hardShare],
    active.timeToValue && `Value in ${active.timeToValue}`].filter(Boolean);

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <div className="grid items-start gap-3 @min-[50rem]/step:grid-cols-[clamp(310px,40%,450px)_minmax(0,1fr)] @min-[50rem]/step:gap-5">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
            <h2 className="text-ui-md font-semibold">Compare {shapes.length} approaches</h2>
            {saved ? (
              <span className="inline-flex items-center gap-1 text-ui-xs font-medium">
                <Check aria-hidden className="size-3.5" />{idea.sample ? 'Sample choice' : 'Saved'}: {SHAPE_KINDS[saved.kind].label}
              </span>
            ) : <span className="hidden text-ui-xs text-muted-foreground @min-[50rem]/step:inline">Preview with 1–{shapes.length}</span>}
          </div>
          <div ref={listRef} role="group" aria-label="Preview an approach" className="grid gap-2 @min-[50rem]/step:gap-3">
            {shapes.map(s => {
              const { Icon, tint, selected, accent } = approachStyle(s.kind);
              const current = active === s;
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={current}
                  aria-controls={groupId}
                  onClick={() => setPreview(prev => ({ id: s.id, play: prev.play + 1 }))}
                  className={`relative flex min-w-0 scroll-mt-20 items-start gap-2.5 rounded-2xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none @min-[50rem]/step:gap-3 @min-[50rem]/step:p-4 [@media(max-height:760px)]:py-2.5 ${
                    current ? selected : 'border-border bg-card hover:border-foreground/35 hover:bg-secondary/60'
                  }`}
                >
                  {current && (
                    <motion.span aria-hidden layoutId={reduce ? undefined : `${groupId}-indicator`} transition={{ duration: 0.18 }}
                      className={`absolute inset-y-4 left-0 w-1 rounded-r-full ${accent}`} />
                  )}
                  <span className={`grid size-9 shrink-0 place-items-center rounded-xl @min-[50rem]/step:size-10 ${tint}`}>
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-ui-md2 font-semibold leading-tight">{SHAPE_KINDS[s.kind].label}</span>
                      {s.policyConflicts?.length ? <ShieldAlert className="size-4 text-amber-700 dark:text-amber-300" aria-label="Policy conflict" /> : null}
                      <span className={`ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-ui-2xs font-semibold ${current ? tint : 'text-muted-foreground'}`}>
                        {current ? 'Previewing' : <>Preview <ChevronRight aria-hidden className="size-3" /></>}
                      </span>
                    </span>
                    <span className="mt-1 block text-ui-base leading-snug text-foreground/85">{decisionSummary(scene, s)}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <button type="button" onClick={() => {
            jumpTo(previewRef.current);
            setPreview(prev => ({ id: active.id, play: prev.play + 1 }));
          }}
            className="mt-1 flex min-h-9 items-center gap-1.5 text-ui-sm font-medium @min-[50rem]/step:hidden">
            See {label} in action <ArrowDown className="size-4" />
          </button>
        </div>
        <div ref={previewRef} tabIndex={-1} id={groupId} className="min-w-0 scroll-mt-16 rounded-2xl focus-visible:outline-primary">
          <DecisionPreview scene={scene} shape={active} play={preview.play} />
          <p className="mt-1.5 text-ui-xs text-muted-foreground">Illustration only · No actions are taken</p>
          <button type="button" onClick={() => jumpTo(listRef.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]') ?? null)}
            className="mt-1 flex min-h-9 items-center gap-1.5 text-ui-sm font-medium @min-[50rem]/step:hidden">
            <ArrowUp className="size-4" /> Back to approaches
          </button>
        </div>
      </div>

      <div className="space-y-2 text-ui-sm text-muted-foreground">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-ui-md font-semibold text-foreground">{active.title}</h3>
          {!readOnly && !chosen && (
            <button
              type="button"
              onClick={() => chooseShape(active.id)}
              className="inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-ui-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              Choose {label}
            </button>
          )}
        </div>
        {active.policyConflicts?.length ? (
          <div className="rounded-lg border border-amber-500/35 bg-amber-500/[0.06] p-2 text-foreground">
            <p className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
              <ShieldAlert className="size-4" /> Policy tension to resolve
            </p>
            {active.policyConflicts.map(conflict => <p key={conflict}>{conflict}</p>)}
          </div>
        ) : null}
        <p><span className="font-medium text-foreground">First test: </span>{active.cheapTest || 'Compare one example with the decision you would make.'}</p>
        {(scene.constraints.length > 0 || scene.scope) && (
          <p><span className="font-medium text-foreground">Constraints: </span>
            {[...scene.constraints, scene.scope && `Out of scope: ${scene.scope}`].filter(Boolean).join(' · ')}
          </p>
        )}
        {rec && (
          <p><Sparkles className="mr-1 inline size-3.5 text-primary" aria-hidden />
            <span className="font-medium text-foreground">Recommended: {SHAPE_KINDS[rec.kind].label}</span>
            {rec.recommendedWhy && ` · ${rec.recommendedWhy}`}
          </p>
        )}
        <details className="rounded-lg border border-border bg-card px-3 text-ui-xs">
          <summary className="cursor-pointer py-2.5 font-medium text-foreground">Effort, proposed build &amp; assumptions</summary>
          <div className="space-y-2 pb-3">
            <p>{active.value}</p>
            <p>{EFFORT[active.effort] ?? active.effort} effort{value.length > 0 && ` · ${value.join(' · ')}`}</p>
            {flow.ideaStudioVersion === 'v2' && (active.decisionStyle || active.cadence) && (
              <p>{[active.decisionStyle, active.cadence].filter(Boolean).join(' · ')}</p>
            )}
            <SurfaceChips surfaces={build.visible} size="sm" />
            <p>These are proposed features. The workshop build may support fewer actions.</p>
            {build.genie ? <p>{placementLabel(build)}{build.askExamples.length > 0 && `: ${build.askExamples.join(' ')}`}</p>
              : build.noGenieWhy && <p>No Genie: {build.noGenieWhy}</p>}
            {active.riskiestAssumption && <p><span className="font-medium text-foreground">Key assumption: </span>{active.riskiestAssumption}</p>}
          </div>
        </details>
      </div>
    </div>
  );
}

/** Direct Idea-to-Build compares delivery surfaces, not levels of delegation. */
function InsightsCards({ flow }: { flow: IdeaFlow }) {
  const idea = flow.idea!;
  const shapes = idea.shapes ?? NO_SHAPES;
  const [flipped, setFlipped] = useState<Record<string, boolean>>({});
  const rec = shapes.find(s => s.recommended) ?? null;
  const { readOnly, chooseShape } = flow;

  return (
    <div className="space-y-4">
      <div className="grid gap-2 @4xl/step:grid-cols-[1fr_2fr] @4xl/step:gap-4 animate-fade-in">
        <div>
          <p className="text-ui-lg font-semibold text-foreground leading-snug">Which approach should we take?</p>
          <p className="flex items-start gap-1.5 text-ui-xs text-muted-foreground mt-1">
            <Info className="w-3 h-3 mt-0.5 shrink-0" /> Decides who does the work, what we build, and how the value is sized.
          </p>
        </div>
        <p className="max-w-[90ch] text-ui-sm text-muted-foreground">
          {rec ? <>We recommend <span className="text-foreground font-medium">{rec.title}</span>. </> : 'Pick one. '}
          Every approach comes with Genie, so people can ask their own questions. Tap <span className="text-foreground">What to validate</span> to see the key assumption and a simple first test.
          {!readOnly && <span className="hidden @3xl/step:inline text-muted-foreground/80"> Press 1 to {shapes.length}{rec && !idea.chosenShapeId ? ', or Enter for the recommended one' : ''}.</span>}
        </p>
      </div>
      <div className="grid grid-cols-1 gap-4 @2xl/step:grid-cols-2 @5xl/step:grid-cols-3 items-stretch">
        {shapes.map((s, i) => {
          const k = SHAPE_KINDS[s.kind] ?? SHAPE_KINDS.copilot;
          const Icon = k.icon;
          const chosen = idea.chosenShapeId === s.id;
          const isRec = s === rec;
          const isFlipped = !!flipped[s.id];
          const toggle = () => setFlipped(f => ({ ...f, [s.id]: !f[s.id] }));
          const build = shapeBuild(s);
          const ring = chosen ? 'border-primary ring-2 ring-primary/30' : isRec ? 'border-primary/40 ring-1 ring-primary/15' : 'border-border';
          const chips = [
            s.valueSize && { key: 'size', text: s.valueSize, tone: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 font-semibold' },
            s.valueLever && { key: 'lever', text: LEVER[s.valueLever], tone: 'text-foreground/80 bg-secondary' },
            s.hardShare && { key: 'share', text: SHARE[s.hardShare], tone: 'text-foreground/80 bg-secondary' },
          ].filter(Boolean) as { key: string; text: string; tone: string }[];
          const footer = (label: string) => (
            <div className="flex flex-wrap items-center gap-2 mt-auto pt-4">
              <button
                onClick={toggle}
                aria-expanded={isFlipped}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-ui-xs text-muted-foreground hover:text-foreground hover:bg-secondary/60"
              >
                <RotateCcw className="w-3 h-3" /> {label}
              </button>
              {readOnly
                ? chosen && <span className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-ui-sm font-medium bg-primary text-primary-foreground"><Check className="w-3.5 h-3.5" /> Chosen</span>
                : <ChooseButton chosen={chosen} onClick={() => chooseShape(s.id)} />}
            </div>
          );
          return (
            <div key={s.id} className="ideate-flip h-full animate-cascade-in" style={{ animationDelay: `${i * 120}ms` }}>
              <div className={`ideate-flip-inner ${isFlipped ? 'is-flipped' : ''}`}>
                <div
                  inert={isFlipped}
                  aria-hidden={isFlipped}
                  className={`ideate-flip-face rounded-2xl border p-4 flex flex-col bg-card transition-colors ${ring} ${isRec && !chosen ? 'bg-primary/[0.03]' : ''}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${k.tint}`}>
                      <Icon className="w-5 h-5" />
                    </span>
                    <span className="flex-auto basis-24">
                      <span className="block text-ui-sm font-semibold text-foreground">{k.label}</span>
                      <span className="block text-ui-2xs text-muted-foreground">{EFFORT[s.effort] ?? s.effort} effort</span>
                    </span>
                    {isRec ? (
                      <span className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-primary/10 text-primary text-ui-2xs font-medium">
                        <Sparkles className="w-3 h-3" /> Recommended
                      </span>
                    ) : (
                      <kbd className="shrink-0 w-6 h-6 rounded-md bg-secondary text-ui-2xs font-semibold text-muted-foreground flex items-center justify-center">{i + 1}</kbd>
                    )}
                  </div>
                  <p className="text-ui-lg font-semibold text-foreground mt-3 leading-snug break-words">{s.title}</p>
                  <p className="text-ui-sm text-muted-foreground mt-2 break-words">{s.value}</p>
                  {isRec && s.recommendedWhy && <p className="text-ui-xs text-primary/90 mt-2 break-words">{s.recommendedWhy}</p>}

                  {flow.ideaStudioVersion === 'v2' && (s.decisionStyle || s.cadence) && (
                    <div className="mt-4 rounded-xl border border-primary/20 bg-primary/[0.04] p-3">
                      <p className="text-ui-2xs uppercase tracking-wider font-semibold text-primary">How decisions happen</p>
                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        {s.decisionStyle && (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-ui-xs font-medium text-primary">
                            <MessagesSquare className="w-3.5 h-3.5" /> {s.decisionStyle}
                          </span>
                        )}
                        {s.cadence && (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-ui-xs text-muted-foreground">
                            <Clock className="w-3.5 h-3.5" /> {s.cadence}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="mt-4 rounded-xl border border-border/70 bg-secondary/30 p-3 space-y-2">
                    <p className="text-ui-2xs uppercase tracking-wider font-semibold text-muted-foreground">What you'll build</p>
                    <SurfaceChips surfaces={build.visible} />
                    {build.genie ? (
                      <p className="flex items-start gap-1.5 text-ui-xs text-muted-foreground break-words">
                        <MessagesSquare className="w-3.5 h-3.5 shrink-0 mt-px text-teal-600 dark:text-teal-400" aria-hidden />
                        <span>
                          <span className="text-foreground/90">{placementLabel(build)}</span>
                          {build.askExamples[0] && <>: <span className="italic">"{build.askExamples[0]}"</span></>}
                        </span>
                      </p>
                    ) : build.noGenieWhy && (
                      <p className="text-ui-xs text-muted-foreground break-words">No Genie: {build.noGenieWhy}</p>
                    )}
                  </div>

                  {s.policyConflicts?.length ? (
                    <div className="mt-3 rounded-xl border border-amber-500/35 bg-amber-500/[0.06] p-2.5 space-y-1">
                      <p className="flex items-center gap-1.5 text-ui-2xs uppercase tracking-wider font-semibold text-amber-700 dark:text-amber-300">
                        <ShieldAlert className="w-3.5 h-3.5 shrink-0" /> Policy tension to resolve
                      </p>
                      {s.policyConflicts.map(conflict => (
                        <p key={conflict} className="text-ui-xs text-foreground/90 break-words">{conflict}</p>
                      ))}
                    </div>
                  ) : (idea.spark?.constraints?.length ?? 0) > 0 && (
                    <p className="mt-3 inline-flex items-center gap-1 text-ui-2xs font-medium text-emerald-600 dark:text-emerald-400">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" /> Aligns with stated constraints
                    </p>
                  )}

                  {(chips.length > 0 || s.timeToValue) && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-3">
                      {chips.map(c => <span key={c.key} className={`px-1.5 py-0.5 rounded text-ui-2xs ${c.tone}`}>{c.text}</span>)}
                      {s.timeToValue && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-ui-2xs text-muted-foreground bg-secondary/60">
                          <Clock className="w-3 h-3" /> Value in {s.timeToValue}
                        </span>
                      )}
                    </div>
                  )}
                  {footer('What to validate')}
                </div>

                <div
                  inert={!isFlipped}
                  aria-hidden={!isFlipped}
                  className={`ideate-flip-face ideate-flip-back rounded-2xl border p-4 flex flex-col bg-card ${chosen ? 'border-primary ring-2 ring-primary/30' : 'border-amber-500/30'}`}
                >
                  <p className="text-ui-2xs uppercase tracking-wider font-semibold text-amber-500">Key assumption to validate</p>
                  <p className="text-ui-base text-foreground mt-2 break-words">{s.riskiestAssumption}</p>
                  {s.cheapTest && (
                    <>
                      <p className="flex items-center gap-1 text-ui-2xs uppercase tracking-wider font-semibold text-muted-foreground mt-4">
                        <FlaskConical className="w-3 h-3" /> Simple first test
                      </p>
                      <p className="text-ui-sm text-muted-foreground mt-1 break-words">{s.cheapTest}</p>
                    </>
                  )}
                  {build.askExamples.length > 1 && (
                    <>
                      <p className="flex items-center gap-1 text-ui-2xs uppercase tracking-wider font-semibold text-muted-foreground mt-4">
                        <MessagesSquare className="w-3 h-3" /> People could ask
                      </p>
                      <ul className="mt-1 space-y-1">
                        {build.askExamples.map(q => <li key={q} className="text-ui-sm text-muted-foreground italic break-words">"{q}"</li>)}
                      </ul>
                    </>
                  )}
                  {footer('See approach')}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ChooseButton({ chosen, onClick }: { chosen: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-ui-sm font-medium transition-all active:scale-95 ${
        chosen ? 'bg-primary text-primary-foreground' : 'bg-secondary text-foreground hover:bg-primary/15 hover:text-primary'
      }`}
    >
      {chosen && <Check className="w-3.5 h-3.5 animate-scale-in" />} {chosen ? 'Chosen' : 'Choose this'}
    </button>
  );
}
