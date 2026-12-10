import { Link, Navigate, useParams } from 'react-router-dom';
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

function IdeaFlowView({ ideaId, onOpenMobileNav }: IdeaFlowProps & { ideaId: string }) {
  const flow = useIdeaFlow(ideaId);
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
          <div className="flex flex-wrap items-center justify-between gap-3 px-0.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              {onOpenMobileNav && (
                <button onClick={onOpenMobileNav} className="md:hidden p-2 -ml-2 rounded-lg hover:bg-secondary" aria-label="Open navigation">
                  <Menu className="w-5 h-5" />
                </button>
              )}
              <Link
                to="/ideate"
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-ui-xs font-medium text-muted-foreground transition-colors hover:bg-secondary/80 hover:text-foreground shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> <span className="hidden sm:inline">{flow.readOnly ? 'Ideas' : 'My ideas'}</span>
              </Link>
              <span className="hidden sm:inline-block h-3.5 w-px bg-border/80 shrink-0" aria-hidden="true" />
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: 'var(--brand-spark)' }}
                aria-hidden="true"
              />
              <Lightbulb className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-spark)' }} />
              {flow.ideaStudioVersion === 'v2' && (
                <span
                  className="hidden sm:inline-flex shrink-0 px-2 py-0.5 rounded-full text-ui-2xs font-semibold border border-border/60"
                  style={{ backgroundColor: 'var(--brand-spark-soft)', color: 'var(--brand-spark)' }}
                >
                  Decision-Guided · v2
                </span>
              )}
              <p className="min-w-0 flex-1 text-ui-sm font-semibold tracking-tight text-foreground truncate">{idea.title}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!flow.readOnly && <SaveStatus />}
              <IdeaTools flow={flow} />
            </div>
          </div>
        }
        navigation={showsTrailhead(idea, flow.readOnly) ? undefined : <IdeaStepNav steps={ideaProgressSteps(idea, viewStep)} onSelectStep={k => flow.setViewStep(k as StepKey)} />}
      >
        {flow.readOnly && <SampleBanner idea={idea} />}
        <IdeaStepStage flow={flow} />
      </JourneyScreen>
      {celebrationOverlay}
    </div>
  );
}
