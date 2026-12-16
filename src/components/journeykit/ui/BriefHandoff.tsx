import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Archive, ArrowLeft, ArrowRight, Check, CopyPlus, FileText, Hammer, History,
  ListChecks, Pencil, Send, ShieldCheck, Shuffle, Sparkles,
} from 'lucide-react';
import { isApproved, personName, useCanReview, useReviewRefresh } from '../engine/approval';
import { briefNext, type BriefNext } from '../engine/briefNext';
import { isBuilding, needsBuildUpdate, openBuildHref, startBuildHref, updateBuildHref } from '../engine/handoff';
import { useSyncState } from '../engine/useIdeas';
import type { IdeaFlow } from '../engine/useIdeaFlow';
import { MakeItMineButton } from './SampleBanner';
import { ReviewDialog } from './ReviewDialog';
import { SubmitDialog } from './SubmitDialog';
import { PrimaryButton } from './primitives';

const steps = ['Brief', 'Approval', 'Build'];
const nextActions = {
  copy: { icon: CopyPlus, phase: 0, title: 'Make this example your own', label: 'Create editable copy',
    detail: 'Save a copy in My Ideas and stay on Step 7. You can edit all the sample answers before submitting for approval.' },
  confirm: { icon: ListChecks, phase: 0, title: 'Check your decisions', label: 'Confirm my brief',
    detail: 'Check who acts, what a correct answer looks like and when to stop. Confirming your brief doesn’t send it to a reviewer.' },
  submit: { icon: Send, phase: 1, title: 'Ready to submit for approval', label: 'Submit for approval',
    detail: 'Review the name and library collection before sending. Approval publishes this revision to the library and lets you start a build.' },
  track: { icon: History, phase: 1, title: 'Waiting for approval', label: 'Track in My Ideas',
    detail: 'Your brief is with a reviewer. Follow the decision in My Ideas. You don’t need to submit it again.' },
  review: { icon: ShieldCheck, phase: 1, title: 'A decision is needed', label: 'Review submission',
    detail: 'Review the submitted revision. You can approve it, ask for changes or decline it.' },
  revise: { icon: Pencil, phase: 0, title: 'Revise your brief', label: 'Revise the idea',
    detail: 'Change the relevant answers, confirm the updated brief and submit the new revision for approval.' },
  start: { icon: Hammer, phase: 2, title: 'Approved for building', label: 'Start building',
    detail: 'Open Idea-to-Build with your questions and test criteria. Next, choose the data for your prototype.' },
  continue: { icon: ArrowRight, phase: 2, title: 'Your project is linked', label: 'Continue build',
    detail: 'Return to your existing Idea-to-Build project. Your progress stays intact.' },
  update: { icon: History, phase: 2, title: 'Your changes are approved', label: 'Update build',
    detail: 'Apply the approved revision to your linked project. Review the data and run your tests again.' },
} satisfies Record<BriefNext, { icon: typeof Send; phase: number; title: string; label: string; detail: string }>;

const link = 'inline-flex min-h-9 items-center gap-1.5 rounded-lg text-ui-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-primary';

export interface BriefBack { onBack: () => void; backLabel: string }

export function BriefHandoff({ flow, back, openCase, children }: {
  flow: IdeaFlow; back?: BriefBack; openCase: () => void; children: ReactNode;
}) {
  const idea = flow.idea!;
  const navigate = useNavigate();
  const location = useLocation();
  const sync = useSyncState();
  const reduced = useReducedMotion();
  const canReview = useCanReview();
  const next = briefNext(idea, canReview);
  const { icon: Icon, phase, title, detail, label } = nextActions[next];
  const copied = next === 'submit' && !idea.catalogRef && location.state?.copiedSampleRevision === (idea.revision ?? 1);
  const [dialog, setDialog] = useState<'submit' | 'review' | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(next);
  useReviewRefresh(idea.review?.status === 'pending');

  useEffect(() => {
    // Don't steal focus on background review refreshes, or from a review dialog.
    if (previous.current === 'confirm' && next !== 'confirm') {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'instant' : 'smooth' });
    }
    previous.current = next;
  }, [next, reduced]);

  const build = () => {
    const linked = isBuilding(idea) && idea.buildTarget === 'insights';
    if (linked) navigate(needsBuildUpdate(idea) ? updateBuildHref(idea) : openBuildHref(idea)!);
    else navigate(`${startBuildHref(idea)}&target=insights${idea.sessionId ? '&fresh=1' : ''}`);
  };
  const act = () => {
    switch (next) {
      case 'submit': return setDialog('submit');
      case 'review': return setDialog('review');
      case 'track': return navigate(`/ideate?focus=${encodeURIComponent(idea.id)}&event=submitted`);
      case 'revise': return flow.setViewStep('spark');
      case 'start': case 'update': case 'continue': return build();
    }
  };
  const action = next === 'copy' ? <MakeItMineButton idea={idea} label={label} /> : (
    <PrimaryButton onClick={act} disabled={!!flow.loading && flow.loading !== 'summary'}>
      {label} <ArrowRight className="size-4 shrink-0" />
    </PrimaryButton>
  );
  const localOnly = sync === 'local' || sync === 'offline' || sync === 'storage-full';
  const existing = openBuildHref(idea);

  return (
    <>
      <div className="grid min-w-0 items-start gap-4 @min-[53rem]/step:grid-cols-[minmax(0,1.85fr)_minmax(300px,1fr)] @min-[53rem]/step:gap-5">
        <aside aria-label="What happens next" className="contents @min-[53rem]/step:col-start-2 @min-[53rem]/step:row-start-1 @min-[53rem]/step:block @min-[53rem]/step:rounded-2xl @min-[53rem]/step:border @min-[53rem]/step:border-border @min-[53rem]/step:bg-card @min-[53rem]/step:p-5 @min-[53rem]/step:shadow-sm @min-[53rem]/step:[@media(min-height:46rem)]:sticky @min-[53rem]/step:top-32">
          <div className="order-first min-w-0 space-y-3 rounded-2xl border border-border bg-card p-4 @min-[53rem]/step:border-0 @min-[53rem]/step:p-0">
            <div className="flex items-center gap-2 text-ui-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <Icon aria-hidden className="size-4" />
              {next === 'copy' ? 'Read-only sample' : `Up next · Revision ${idea.revision ?? 1}`}
            </div>
            <motion.div key={next} initial={reduced ? false : { opacity: 0.5, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
              <h2 ref={heading} tabIndex={-1} aria-live="polite" className="scroll-mt-32 text-ui-xl font-semibold leading-tight tracking-tight outline-none">
                {copied ? 'Your editable copy' : next === 'submit' && needsBuildUpdate(idea) ? 'Submit your changes for approval' : title}
              </h2>
              <p className="mt-2 text-ui-base leading-relaxed text-foreground/80">
                {copied ? 'Check the assumptions below. Nothing has been sent for review. After approval, you can start building.'
                  : next === 'submit' && needsBuildUpdate(idea) ? 'Your existing build is unchanged. Submit this revision for approval before applying it.'
                  : detail}
              </p>
            </motion.div>
            {next === 'continue' && !isApproved(idea) ? (
              <p className="text-ui-sm text-muted-foreground">Opening this project won’t apply any unapproved changes.</p>
            ) : <ol aria-label="Path to a build" className="flex flex-wrap items-center gap-1.5 text-ui-xs font-medium">
              {steps.map((name, index) => (
                <li key={name} aria-current={index === phase ? 'step' : undefined}
                  className={`flex items-center gap-1 ${index === phase ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>
                  {index > 0 && (
                    <span aria-hidden className="mr-0.5 h-px w-4 bg-border">
                      <motion.span className="block h-full origin-left bg-emerald-500" initial={false}
                        animate={{ scaleX: index <= phase ? 1 : 0 }} transition={{ duration: reduced ? 0 : 0.25 }} />
                    </span>
                  )}
                  {index < phase ? <><Check aria-hidden className="size-3.5 text-emerald-600 dark:text-emerald-400" /><span className="sr-only">Complete: </span></>
                    : <span aria-hidden className={`size-2 rounded-full ${index === phase ? 'bg-[var(--brand-spark)] ring-2 ring-[var(--brand-spark-soft)]' : 'border border-muted-foreground/50'}`} />}
                  {name}
                </li>
              ))}
            </ol>}
            {copied && (
              <div className="flex flex-wrap gap-x-3">
                <button className={link} onClick={() => flow.setViewStep('shape')}>Check approach</button>
                <button className={link} onClick={() => flow.setViewStep('questions')}>Check tests</button>
                <button className={link} onClick={() => flow.setViewStep('impact')}>Check estimates</button>
              </div>
            )}
            {next === 'submit' && (copied || localOnly) && (
              <p role="status" className="text-ui-sm text-muted-foreground">
                {sync === 'storage-full' ? 'Browser storage is full. Download your brief before leaving.'
                  : localOnly ? 'Workspace save unavailable. Keep this page open and reconnect before submitting.'
                  : sync === 'saved' ? 'Saved in My Ideas.' : 'Saving to My Ideas…'}
              </p>
            )}
            {next === 'revise' && idea.review?.note && (
              <div className="rounded-xl bg-secondary/60 p-3 text-ui-sm">
                <p><strong>{personName(idea.review.reviewer)}:</strong> {idea.review.note}</p>
                <button className={link} onClick={() => flow.run('brief', `Apply reviewer feedback: ${idea.review!.note}`)}>
                  <Sparkles className="size-4" /> Apply notes with AI
                </button>
              </div>
            )}
            {existing && needsBuildUpdate(idea) && (
              <button className={link} onClick={() => navigate(existing)}>Open unchanged build</button>
            )}
            {next === 'copy' && <button className={link} onClick={openCase}><FileText className="size-4" /> View sample business case</button>}
            {next === 'confirm' && <p className="text-ui-sm font-medium">After you confirm, you can submit for approval.</p>}
          </div>
          {back && (
            <div className="sticky bottom-0 z-20 order-last flex items-center gap-2 border-t border-border bg-background/95 py-2.5 backdrop-blur-md @min-[53rem]/step:static @min-[53rem]/step:mt-4 @min-[53rem]/step:flex-col-reverse @min-[53rem]/step:border-0 @min-[53rem]/step:bg-transparent @min-[53rem]/step:py-0 @min-[53rem]/step:backdrop-blur-none">
              <button onClick={back.onBack} aria-label={back.backLabel} className={`${link} shrink-0 justify-center px-2 text-muted-foreground`}>
                <ArrowLeft className="size-4" /> <span className="hidden @sm/step:inline">Back</span>
              </button>
              <div className="min-w-0 flex-1 @min-[53rem]/step:w-full [&>button]:h-auto [&>button]:min-h-11 [&>button]:w-full [&>button]:justify-center [&>button]:px-3 [&>button]:py-2 [&>button]:text-ui-md">
                {action}
              </div>
            </div>
          )}
          {back && !flow.readOnly && (
            <div className="order-2 flex flex-wrap justify-center gap-x-4 text-muted-foreground">
              <button className={link} onClick={flow.pivot}><Shuffle className="size-3.5" /> Pivot</button>
              <button className={link} onClick={() => { flow.setStatus('parked', 'Parked for later'); navigate('/ideate'); }}>
                <Archive className="size-3.5" /> Park for later
              </button>
            </div>
          )}
        </aside>
        <div className="min-w-0 space-y-3 @min-[53rem]/step:col-start-1 @min-[53rem]/step:row-start-1">{children}</div>
      </div>
      {dialog === 'submit' && <SubmitDialog idea={idea} onClose={() => setDialog(null)} />}
      {dialog === 'review' && <ReviewDialog idea={idea} onClose={() => setDialog(null)} onStartBuild={build} />}
    </>
  );
}
