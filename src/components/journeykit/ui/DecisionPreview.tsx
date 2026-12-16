import { useEffect, useRef, useState } from 'react';
import { motion, useInView, useReducedMotion } from 'framer-motion';
import {
  BellRing, Check, ChevronDown, FilePenLine, GitBranch, Inbox, RotateCcw,
  ShieldAlert, ShieldCheck, SkipForward, TriangleAlert,
} from 'lucide-react';
import { avatarFor } from '../art';
import type { ShapeOption } from '../engine/types';
import { SHAPE_KINDS } from '../modes';
import { approachStyle } from './approachStyle';
import { decisionOutcome, type DecisionScenario } from './decisionScene';

const control = 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2 text-ui-xs font-medium hover:bg-secondary focus-visible:outline-2 focus-visible:outline-primary';

type Outcome = ReturnType<typeof decisionOutcome>;

/** The same track carries an alert, a draft, or a case that must clear a rule. */
function Handoff({ result, playing, shape }: { result: Outcome; playing: boolean; shape: ShapeOption }) {
  const { tint, accent } = approachStyle(shape.kind);
  const draft = result.state === 'draft';
  const routed = result.state === 'notification';
  const blocked = result.state === 'review';
  const ObjectIcon = blocked ? ShieldAlert : routed ? Inbox : draft ? FilePenLine : BellRing;
  const label = blocked ? 'Needs review' : routed ? 'Review queue' : draft ? 'Draft for approval' : 'Alert';
  const tone = blocked ? 'bg-amber-500/10 text-amber-800 dark:text-amber-300' : tint;
  const stopsAtRule = blocked || routed;
  return (
    <div aria-hidden className="relative flex h-14 items-center pl-[3.25rem]">
      <span className="absolute inset-y-0 left-5 w-px bg-border" />
      <motion.span
        className={`absolute inset-y-0 left-5 w-0.5 origin-top ${blocked ? 'bg-amber-500' : accent}`}
        initial={playing ? { scaleY: 0 } : false}
        animate={{ scaleY: blocked ? 0.5 : 1 }}
        transition={{ delay: 0.5, duration: blocked ? 0.5 : 0.95 }}
      />
      <ChevronDown className="absolute bottom-0 left-[13px] size-3.5 text-muted-foreground" />
      {playing && (
        <motion.span
          className="absolute left-5 top-0 z-10 -ml-3.5 -mt-3.5 rounded-lg bg-card shadow-sm ring-1 ring-border"
          initial={{ y: 0, opacity: 0 }}
          animate={{
            y: stopsAtRule ? [0, 28, 28, blocked ? 28 : 56] : draft ? [0, 0, 0, 56] : [0, 18, 38, 56],
            opacity: [0, 1, 1, 0],
          }}
          transition={{ delay: 0.4, duration: 1.2, times: draft ? [0, 0.1, 0.55, 1] : [0, 0.35, 0.65, 1] }}
        >
          <span className={`grid size-7 place-items-center rounded-lg ${tone}`}>
            {draft ? (
              <span className="grid h-5 w-4 content-center gap-0.5 rounded-sm border border-current px-0.5">
                {[0, 1, 2].map(line => (
                  <motion.span key={line} className="h-px origin-left bg-current last:w-2/3"
                    initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 0.52 + line * 0.13, duration: 0.15 }} />
                ))}
              </span>
            ) : <ObjectIcon className="size-4" />}
          </span>
        </motion.span>
      )}
      <div className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-ui-xs font-semibold ${tone}`}>
        {shape.kind === 'automation' ? (
          <motion.span animate={playing ? { scale: [1, 1.35, 1] } : { scale: 1 }} transition={{ delay: 0.85, duration: 0.3 }}>
            {routed ? <ShieldCheck className="size-4" /> : <ShieldAlert className="size-4" />}
          </motion.span>
        ) : draft ? (
          <FilePenLine className="size-4" />
        ) : (
          <motion.span animate={playing && !blocked ? { rotate: [0, -18, 15, -10, 0] } : { rotate: 0 }}
            transition={{ delay: 0.65, duration: 0.4 }}>
            <ObjectIcon className="size-4" />
          </motion.span>
        )}
        {label}
      </div>
    </div>
  );
}

/** Local illustration. No approval, project mutation or network callbacks. */
export function DecisionPreview({ scene, shape, play }: { scene: DecisionScenario; shape: ShapeOption; play: number }) {
  const reduce = useReducedMotion();
  const track = useRef<HTMLDivElement>(null);
  const inView = useInView(track, { amount: 0.6 });
  const [run, setRun] = useState({ shapeId: shape.id, play, sequence: 0, exception: false, approved: false, done: true });
  const restart = (exception = run.exception) => {
    const approved = run.shapeId === shape.id && run.approved && (shape.kind === 'automation' || exception === run.exception);
    setRun({ shapeId: shape.id, play, sequence: run.sequence + 1, exception, approved, done: false });
  };
  // Switching cards keeps the counterexample, never another card's practice approval.
  if (run.play !== play || run.shapeId !== shape.id) restart();

  useEffect(() => {
    if (run.done || (!reduce && !inView)) return;
    const timer = window.setTimeout(() => {
      setRun(current => current === run ? { ...run, done: true } : current);
    }, reduce ? 0 : 1950);
    return () => window.clearTimeout(timer);
  }, [run, reduce, inView]);

  const playing = !reduce && inView && !run.done;
  const key = playing ? run.sequence : 'still';
  const result = decisionOutcome(scene, shape, run.exception, run.approved);
  const { Icon, tint } = approachStyle(shape.kind);
  const blocked = result.state === 'review';
  const approved = run.approved && result.canApprove;
  const OutcomeIcon = blocked ? ShieldAlert : approved ? Check : Icon;
  const label = SHAPE_KINDS[shape.kind].label;

  return (
    <section aria-label="Decision preview" className="@container/preview min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <div className="px-4 pt-3 @md/preview:px-5">
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-ui-xs font-semibold ${tint}`}>
            <Icon aria-hidden className="size-3.5" /> {label} preview
          </span>
          <div className="flex flex-wrap items-center gap-1">
            <button type="button" aria-pressed={run.exception} onClick={() => restart(!run.exception)}
              className={`${control} ${run.exception ? 'bg-amber-500/10 text-amber-800 dark:text-amber-300' : ''}`}>
              {run.exception ? <TriangleAlert className="size-3.5" /> : <GitBranch className="size-3.5" />} Try an exception
            </button>
            {!reduce && (
              <button type="button" className={`${control} min-w-20 text-muted-foreground`}
                onClick={() => playing ? setRun({ ...run, done: true }) : restart()}>
                {playing ? <><SkipForward className="size-3.5" /> Skip<span className="sr-only"> to outcome</span></>
                  : <><RotateCcw className="size-3.5" /> Replay</>}
              </button>
            )}
          </div>
        </div>
        <h3 className="mt-2 text-ui-lg font-semibold leading-snug tracking-tight">{scene.trigger}</h3>
        {scene.stockExample && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-ui-xs text-muted-foreground">
            <span aria-hidden className="relative block h-1.5 w-28 rounded-full bg-secondary">
              <motion.span key={key} className="block h-full w-full origin-left rounded-full bg-amber-500"
                initial={playing ? { scaleX: 0.95 } : false} animate={{ scaleX: 0.6 }} transition={{ duration: 0.4 }} />
              <span className="absolute -top-0.5 left-[80%] h-2.5 border-l-2 border-foreground" />
            </span>
            Below the 48-hour threshold
          </div>
        )}
        <div ref={track} className="my-4 [@media(max-height:760px)]:my-2">
          <div className="flex items-center gap-3">
            <motion.span key={key} aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-orange-500/10"
              animate={playing ? { scale: [1, 1.12, 1] } : { scale: 1 }} transition={{ delay: 0.3, duration: 0.4 }}>
              <img src="/ideate/ai-lamp.svg" width={32} height={32} alt="" />
            </motion.span>
            <div className="min-w-0 text-ui-base leading-snug">
              <p className="font-semibold">AI assistant</p>
              <p className="text-foreground/85">{result.ai}</p>
            </div>
          </div>
          <Handoff key={key} shape={shape} result={result} playing={playing} />
          <div className="flex items-center gap-3">
            <span className="relative size-10 shrink-0">
              <img src={avatarFor(scene.actor.trim().toLowerCase())} alt="" width={40} height={40} className="size-10 rounded-full object-cover" />
              <motion.span key={key} aria-hidden className="absolute -bottom-1 -right-1 rounded-full bg-card p-0.5 ring-2 ring-card"
                initial={playing ? { scale: 0 } : false} animate={{ scale: 1 }} transition={{ delay: playing ? 1.5 : 0, duration: playing ? 0.25 : 0 }}>
                <OutcomeIcon className="size-3.5" />
              </motion.span>
            </span>
            <div className="min-w-0 text-ui-base leading-snug">
              <p className="font-semibold">{scene.actor}</p>
              <p className="text-foreground/85">{result.human}</p>
            </div>
          </div>
        </div>
      </div>
      <div className={`flex min-h-14 flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2 @md/preview:px-5 ${blocked ? 'bg-amber-500/[0.07]' : 'bg-secondary/40'}`}>
        <p className="min-w-0 flex-auto basis-44 text-ui-sm font-medium">{result.outcome}</p>
        {result.canApprove && (
          <button type="button" aria-pressed={approved} className={`${control} border border-border bg-card shadow-sm`}
            onClick={() => setRun({ ...run, sequence: run.sequence + 1, approved: !approved, done: shape.kind !== 'automation' })}>
            {shape.kind === 'automation' ? (approved ? 'Remove example rule' : 'Try auto-routing for review')
              : (approved ? 'Undo approval' : 'Try approving')}
          </button>
        )}
      </div>
      <p role="status" aria-atomic="true" className="sr-only">
        {run.done && `${label} illustration. ${result.ai} ${scene.actor}: ${result.human} ${result.outcome}`}
      </p>
    </section>
  );
}
