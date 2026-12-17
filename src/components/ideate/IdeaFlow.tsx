import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Lightbulb, Menu } from 'lucide-react';
import {
  IdeaStepNav, IdeaStepStage, IdeaTools, JourneyScreen, SampleBanner, SaveStatus, ideaProgressSteps, openBuildHref, showsTrailhead, useIdeaCelebrations, useIdeaFlow,
  type StepKey,
} from '../journeykit';

interface IdeaFlowProps {
  onOpenMobileNav?: () => void;
}

export function IdeaFlow(props: IdeaFlowProps) {
  const { ideaId = '' } = useParams();
  return <IdeaFlowView key={ideaId} ideaId={ideaId} {...props} />;
}

function useRoutedIdeaFlow(ideaId: string) {
  const flow = useIdeaFlow(ideaId);
  const location = useLocation();
  const navigate = useNavigate();
  if (!flow.readOnly) return flow;

  // Remember the brief on this history entry only. Browser Back restores it,
  // while a fresh link to the same sample still starts at Spark.
  const atBrief = location.state?.sampleBrief === true;
  const viewStep = atBrief ? 'brief' : flow.viewStep;
  const setViewStep: typeof flow.setViewStep = step => {
    const next = typeof step === 'function' ? step(viewStep) : step;
    if (next !== 'brief') flow.setViewStep(next);
    if (atBrief !== (next === 'brief')) {
      navigate(location, { replace: true, state: { ...location.state, sampleBrief: next === 'brief' } });
    }
  };
  return { ...flow, viewStep, setViewStep };
}

function IdeaFlowView({ ideaId, onOpenMobileNav }: IdeaFlowProps & { ideaId: string }) {
  const flow = useRoutedIdeaFlow(ideaId);
  const { idea, viewStep } = flow;
  const celebrationOverlay = useIdeaCelebrations(idea, { readOnly: flow.readOnly, onRaise: flow.setViewStep });

  if (!idea) return <Navigate to="/ideate" replace />;
  if (idea.mode === 'insights') return <Navigate to={openBuildHref(idea) ?? '/?view=insights'} replace />;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-background">
      <JourneyScreen
        sticky
        width="studio"
        header={
          <div className="@container/idea flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 flex-[1_1_18rem]">
              {onOpenMobileNav && (
                <button onClick={onOpenMobileNav} className="md:hidden p-2 -ml-2 rounded-lg hover:bg-secondary" aria-label="Open navigation">
                  <Menu className="w-5 h-5" />
                </button>
              )}
              <Link
                to="/ideate"
                onClick={event => { if (!flow.canLeaveStep()) event.preventDefault(); }}
                aria-label="Back to Idea Studio"
                className="inline-flex items-center gap-1.5 rounded-lg py-1.5 pr-2 text-ui-sm font-medium text-muted-foreground transition-colors hover:bg-secondary/80 hover:text-foreground shrink-0"
              >
                <ArrowLeft className="w-4 h-4" /> <span className="hidden @min-[32rem]/idea:inline">Idea Studio</span>
              </Link>
              <span className="hidden sm:inline-block h-3.5 w-px bg-border/80 shrink-0" aria-hidden="true" />
              <Lightbulb className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-spark)' }} />
              <p className="min-w-0 text-ui-base font-semibold tracking-tight text-foreground truncate" title={idea.title}>{idea.title}</p>
              {flow.ideaStudioVersion === 'v2' && (
                <span
                  className="hidden @min-[60rem]/idea:inline-flex shrink-0 px-2 py-0.5 rounded-full text-ui-2xs font-semibold border border-border/60"
                  style={{ backgroundColor: 'var(--brand-spark-soft)', color: 'var(--brand-spark)' }}
                >
                  Decision-Guided · v2
                </span>
              )}
            </div>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              {!flow.readOnly && !flow.draftPending && <SaveStatus />}
              <IdeaTools flow={flow} />
            </div>
          </div>
        }
        navigation={showsTrailhead(idea, flow.readOnly) ? undefined : <IdeaStepNav steps={ideaProgressSteps(idea, viewStep)} onSelectStep={k => flow.setViewStep(k as StepKey)} />}
      >
        {flow.readOnly && viewStep !== 'brief' && <SampleBanner idea={idea} />}
        <IdeaStepStage flow={flow} />
      </JourneyScreen>
      {celebrationOverlay}
    </div>
  );
}
