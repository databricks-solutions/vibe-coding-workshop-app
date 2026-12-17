import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, History, Loader2, RefreshCw, SkipForward, Sparkles } from 'lucide-react';
import { ExpandableErrorBanner } from '../../ExpandableErrorBanner';
import { STEP_ART } from '../art';
import { stepIndex, stepMeta, stepsOf } from '../engine/ideaContext';
import { canReach, hasOutput } from '../engine/reach';
import { hasBuild } from '../engine/handoff';
import type { IdeaFlow } from '../engine/useIdeaFlow';
import type { StepKey } from '../engine/types';
import { modeOf, SHAPE_KINDS } from '../modes';
import { isDecisionComparison } from '../ui/decisionScene';
import { BriefStep } from '../steps/BriefStep';
import { ClarifyStep } from '../steps/ClarifyStep';
import { ImpactStep } from '../steps/ImpactStep';
import { MapStep } from '../steps/MapStep';
import { QuestionsStep } from '../steps/QuestionsStep';
import { ShapeStep } from '../steps/ShapeStep';
import { SparkStep } from '../steps/SparkStep';
import { Thinking } from '../ui/Thinking';
import { JourneyThinkingArt } from '../ui/JourneyThinkingArt';
import { UseCaseBadge } from '../ui/UseCaseBadge';
import { GhostButton, PrimaryButton } from '../ui/primitives';
import { ActionBar, StepActions } from './ActionBar';
import { ideaProgressSteps, showsTrailhead } from './ideaProgress';
import { WelcomeBack } from './NextUpCard';
import { StepDock, type DockProgress } from './StepDock';
import { TrailheadIntro } from './TrailheadIntro';

const STEP_VIEWS: Record<StepKey, (p: { flow: IdeaFlow }) => ReactNode> = {
  spark: SparkStep, map: MapStep, clarify: ClarifyStep, shape: ShapeStep, questions: QuestionsStep, impact: ImpactStep, brief: BriefStep,
};

const THINKING_HELPER: Record<StepKey, string> = {
  spark: 'Turning what you shared into one clear idea.',
  map: 'Finding the main area and the related opportunities.',
  clarify: 'Using what you already shared, so you only answer what matters.',
  shape: 'Balancing what it builds, the effort, and the value it could create.',
  questions: 'Turning your goals into questions your Genie should answer well.',
  impact: 'Sizing pilot and full-rollout business impact from your inputs.',
  brief: 'Bringing your decisions together into a page you can share.',
};

const APPROVAL_REQUIREMENT: Record<StepKey, string> = {
  spark: 'Add an idea statement to continue.',
  map: 'A main spot is required. Use “Change something” to update the map.',
  clarify: 'Answer all the questions to continue.',
  shape: 'Choose an approach to continue.',
  questions: 'Add at least one business question.',
  impact: 'Finish the estimates or skip this step.',
  brief: 'Finish generating the brief to continue.',
};

interface IdeaStepStageProps {
  flow: IdeaFlow;
  /** Rendered instead of the error when the AI helper is not available at all. */
  unavailable?: ReactNode;
  /** Back from the first step, e.g. to the Start screen. */
  onBackFromFirst?: () => void;
  onChangeUseCase?: () => void;
  /** Where a completed Insights brief continues, normally the Data phase. */
  onContinueAfterBrief?: () => void;
}

/** Renders the current idea step the same way in every flow: header, body, and the approve gate. */
export function IdeaStepStage({ flow, unavailable, onBackFromFirst, onChangeUseCase, onContinueAfterBrief }: IdeaStepStageProps) {
  const { idea, viewStep, loading, error } = flow;
  const autoRan = useRef<string | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const [lastStep, setLastStep] = useState(viewStep);
  const [direction, setDirection] = useState(1);
  const mode = idea?.mode;
  if (viewStep !== lastStep) {
    setDirection(stepIndex(viewStep, mode) > stepIndex(lastStep, mode) ? 1 : -1);
    setLastStep(viewStep);
  }

  const missing = !!idea && !hasOutput(idea, viewStep) && canReach(idea, viewStep);

  useEffect(() => {
    if (!idea || !missing || loading || error) return;
    const key = `${idea.id}:${viewStep}`;
    if (autoRan.current === key) return;
    autoRan.current = key;
    flow.run(viewStep);
  }, [idea, missing, loading, error, viewStep, flow]);

  useEffect(() => {
    if (idea && hasOutput(idea, viewStep)) autoRan.current = null;
  }, [idea, viewStep]);

  useEffect(() => {
    stage.current?.closest('.overflow-y-auto, .overflow-auto')?.scrollTo({ top: 0, behavior: reduceMotion ? 'instant' : 'smooth' });
  }, [viewStep, reduceMotion]);

  if (!idea) return null;

  if (showsTrailhead(idea, flow.readOnly)) {
    return <TrailheadIntro idea={idea} ideaStudioVersion={flow.ideaStudioVersion} onStart={() => flow.patch({ trailSeenAt: new Date().toISOString() })} />;
  }

  const config = modeOf(idea);
  const steps = stepsOf(idea);
  const index = stepIndex(viewStep, idea.mode);
  const meta = stepMeta(idea, viewStep);
  const approved = idea.approved.includes(viewStep);
  const prefilled = !!idea.prefilled?.includes(viewStep);
  const streamingBrief = viewStep === 'brief' && loading === 'brief';
  const stepLoading = loading === viewStep && !streamingBrief;
  const showContent = hasOutput(idea, viewStep) || streamingBrief || (viewStep === 'brief' && !!flow.briefDraft);
  // Clarify owns both question drafts and review. Saved answers alone cannot
  // tell the generic step controls whether it's safe to advance.
  const clarifying = viewStep === 'clarify' && showContent && !stepLoading;

  const comparing = viewStep === 'shape' && isDecisionComparison(idea);
  const standaloneBrief = viewStep === 'brief' && config.briefOutcomes && !onContinueAfterBrief;
  const handoff = standaloneBrief && !!idea.brief?.trim() && !streamingBrief && (approved || flow.readOnly);
  const savedShape = comparing && idea.shapes?.find(shape => shape.id === idea.chosenShapeId);
  const continueWith = savedShape ? `Continue with ${SHAPE_KINDS[savedShape.kind].label}` : undefined;
  const canApprove = (() => {
    switch (viewStep) {
      case 'spark': return !!idea.spark?.statement.trim();
      case 'map': return !!idea.map?.placedLeafId;
      case 'clarify': return false;
      case 'shape': return comparing ? !!savedShape : !!idea.chosenShapeId;
      case 'questions': return !!idea.genieQuestions?.length;
      case 'impact': return !!idea.impact && (!!idea.impact.skipped || idea.impact.questions.every(q => idea.impact!.answers[q.key]));
      case 'brief': return !!idea.brief?.trim() && !streamingBrief && !approved;
    }
  })();

  const next = steps[Math.min(index + 1, steps.length - 1)].key;
  const onContinue = viewStep !== 'brief' && stepIndex(idea.step, idea.mode) > index ? () => flow.setViewStep(next) : undefined;
  const onBack = index > 0 ? () => flow.setViewStep(steps[index - 1].key) : onBackFromFirst;
  const prevLabel = index > 0 ? steps[index - 1].label : 'Start';
  const backLabel = `Back: ${prevLabel}`;
  const nextStep = index < steps.length - 1 ? steps[index + 1] : null;
  const dock: DockProgress = {
    steps: ideaProgressSteps(idea, viewStep),
    onSelectStep: k => flow.setViewStep(k as StepKey),
    beyondLabel: config.trail.beyond?.label,
  };
  const revising = idea.revisingFrom && !idea.approved.includes('brief') ? stepMeta(idea, idea.revisingFrom) : null;

  const retry = () => {
    flow.clearError();
    autoRan.current = null;
    if (hasOutput(idea, viewStep) && viewStep !== 'brief') return;
    flow.run(viewStep);
  };

  const StepView = STEP_VIEWS[viewStep];
  const canSkip = viewStep === 'impact' && canReach(idea, 'impact') && !approved && !idea.impact?.skipped;
  const subtitle = viewStep === 'clarify' && idea.sourceUseCase
    ? 'Only what your use case did not already answer. Pick answers, no essays needed.'
    : config.promise[viewStep];

  return (
    <div ref={stage} data-clarify={clarifying || undefined} className={`@container/step min-w-0 space-y-4 wrap-anywhere ${clarifying ? 'flex flex-1 flex-col' : ''}`}>
      {!flow.readOnly && !standaloneBrief && !clarifying && <WelcomeBack idea={idea} />}
      {!clarifying && <div className={`flex items-center gap-4 ${comparing ? 'mx-auto max-w-[1200px]' : ''}`}>
        <img
          src={STEP_ART[viewStep].image}
          alt=""
          width={60}
          height={60}
          className="hidden @lg/step:block size-15 shrink-0 rounded-xl object-cover ring-1 ring-border/60"
        />
        <div className="min-w-0 space-y-1">
          <p className="text-ui-2xs font-semibold uppercase tracking-wider text-primary">
            {`${config.phaseLabel} · Step ${index + 1} of ${steps.length}${meta.optional ? ' · Optional' : ''}`}
          </p>
          <h1 className="text-ui-2xl @2xl/step:text-ui-3xl font-semibold text-foreground text-balance">
            {standaloneBrief ? idea.title : comparing ? 'How much should AI handle?' : meta.hint}
          </h1>
          {!standaloneBrief && <p className="max-w-[80ch] text-ui-base text-muted-foreground">
            {comparing ? 'Select an approach to see who acts and where you step in.' : subtitle}
          </p>}
        </div>
      </div>}

      {flow.ideaStudioVersion === 'v2' && !flow.readOnly && viewStep === 'spark' && idea.spark && !idea.spark.primaryEntity && (
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-xl border border-primary/25 bg-primary/[0.04] px-3 py-2" role="status">
          <Sparkles className="w-4 h-4 text-primary shrink-0" />
          <p className="min-w-0 flex-auto basis-80 text-ui-sm text-muted-foreground">
            <span className="font-medium text-foreground">This idea was shaped in Classic.</span>{' '}
            Refresh it to add the V2 decision grain, action guidance, and Key Results.
          </p>
          <GhostButton onClick={() => flow.run('spark', 'Refresh this idea using Decision-Guided V2. Preserve its intent.')}>
            Refresh in V2
          </GhostButton>
        </div>
      )}

      {prefilled && idea.sourceUseCase && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-amber-400/30 bg-amber-400/[0.06] px-3 py-2 animate-fade-in">
          <span className="text-ui-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">Pre-filled from</span>
          <UseCaseBadge uc={idea.sourceUseCase} />
          <span className="text-ui-sm text-muted-foreground">Check it looks right, then confirm.</span>
          {onChangeUseCase && (
            <button onClick={onChangeUseCase} className="ml-auto text-ui-sm font-medium text-primary hover:underline">Change use case</button>
          )}
        </div>
      )}

      {revising && !flow.readOnly && (
        <div className="flex items-start gap-2.5 rounded-xl border border-sky-500/30 bg-sky-500/[0.06] px-3 py-2 animate-fade-in" role="status">
          <History className="w-4 h-4 mt-0.5 shrink-0 text-sky-600 dark:text-sky-400" />
          <p className="text-ui-sm text-muted-foreground">
            <span className="font-medium text-foreground">You changed {revising.label.toLowerCase()}.</span>{' '}
            Check each step after it, then confirm the brief again.
            {hasBuild(idea) && ' Your build keeps working on the previous version until you choose Update build.'}
          </p>
        </div>
      )}

      {error && (flow.aiUnavailable && unavailable ? unavailable : (
        <div className="space-y-2">
          <ExpandableErrorBanner error={error} summary="Something went wrong talking to the AI." />
          <GhostButton onClick={retry} className="text-primary hover:!text-primary">
            <RefreshCw className="w-3.5 h-3.5" /> Try again
          </GhostButton>
        </div>
      ))}

      {!canReach(idea, viewStep) && !hasOutput(idea, viewStep) ? (
        <p className="text-ui-base text-muted-foreground">Confirm the previous step first.</p>
      ) : stepLoading || (!showContent && !error) ? (
        <>
          <Thinking
            label={config.thinking[viewStep]}
            art={<JourneyThinkingArt step={viewStep} />}
            helper={THINKING_HELPER[viewStep]}
          />
          <StepDock
            {...dock}
            actions={
              <PrimaryButton size="lg" disabled>
                <Loader2 className="w-4 h-4 animate-spin" /> Working…
              </PrimaryButton>
            }
          />
        </>
      ) : showContent ? (
        <motion.div
          key={`${viewStep}-view`}
          className={clarifying ? 'flex flex-1 flex-col' : undefined}
          initial={reduceMotion ? false : { opacity: 0, x: 16 * direction }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
        >
          {viewStep === 'brief' ? (
            <BriefStep flow={flow} standalone={standaloneBrief} back={handoff && onBack ? { onBack, backLabel } : undefined} />
          ) : <StepView flow={flow} />}
          {handoff || clarifying ? null : flow.readOnly ? (
            <ActionBar
              onBack={onBack}
              backLabel={backLabel}
              dock={dock}
              primary={index < steps.length - 1 && (
                <PrimaryButton size="lg" onClick={() => flow.setViewStep(next)}>
                  Next: {steps[index + 1].label} <ArrowRight className="w-4 h-4" />
                </PrimaryButton>
              )}
            />
          ) : viewStep === 'brief' && approved ? (
            onContinueAfterBrief ? (
              <ActionBar
                onBack={onBack}
                backLabel={backLabel}
                dock={dock}
                primary={(
                  <PrimaryButton size="lg" onClick={onContinueAfterBrief}>
                    Continue to Data <ArrowRight className="w-4 h-4" />
                  </PrimaryButton>
                )}
              />
            ) : <ActionBar onBack={onBack} backLabel={backLabel} dock={dock} />
          ) : <StepActions
            canApprove={canApprove}
            requirement={APPROVAL_REQUIREMENT[viewStep]}
            allowEnter={!comparing && !standaloneBrief}
            approveLabel={continueWith ?? (approved && viewStep === 'brief' ? 'Approved' : config.approveLabel(viewStep, prefilled))}
            onApprove={() => flow.approve(viewStep)}
            onChange={fb => flow.run(viewStep, fb)}
            onChallenge={() => flow.challenge(viewStep)}
            challengeLabel={viewStep === 'impact' ? 'Pressure-test the numbers' : undefined}
            challenging={loading === 'challenge'}
            pushbacks={flow.pushbacks}
            onDismissPushbacks={flow.clearPushbacks}
            busy={!!loading && loading !== 'challenge'}
            approved={approved}
            onContinue={onContinue}
            continueLabel={approved && continueWith ? continueWith : nextStep ? `Next: ${nextStep.label}` : onContinueAfterBrief ? 'Next: Data' : undefined}
            onBack={onBack}
            backLabel={backLabel}
            showKeyHint={idea.approved.length === 0}
            dock={dock}
            extra={canSkip && (
              <GhostButton onClick={flow.skipImpact} className="shrink-0">
                {config.mode === 'ideate' ? 'Skip estimates' : 'Skip this step'} <SkipForward className="w-3.5 h-3.5" />
              </GhostButton>
            )}
          />}
        </motion.div>
      ) : null}
    </div>
  );
}
