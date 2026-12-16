import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Menu } from 'lucide-react';
import { BusinessCaseView, useIdeaFlow } from '../journeykit';

export function BusinessCasePage({ onOpenMobileNav }: { onOpenMobileNav?: () => void }) {
  const { ideaId = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const flow = useIdeaFlow(ideaId);

  if (!flow.idea) return <Navigate to="/ideate" replace />;
  const briefPath = `/ideate/${ideaId}`;
  const briefState = flow.readOnly ? { sampleBrief: true } : undefined;
  const fromSampleBrief = flow.readOnly && location.state?.fromBrief === true;
  const back = () => fromSampleBrief ? navigate(-1) : navigate(briefPath, { state: briefState });

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-background">
      <BusinessCaseView
        flow={flow}
        leading={
          <>
            {onOpenMobileNav && (
              <button onClick={onOpenMobileNav} className="md:hidden p-2 -ml-2 rounded-lg hover:bg-secondary" aria-label="Open navigation">
                <Menu className="w-5 h-5" />
              </button>
            )}
            <Link
              to={briefPath}
              state={briefState}
              onClick={event => {
                if (!fromSampleBrief || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                back();
              }}
              aria-label="Back to brief"
              className="flex items-center gap-1 py-1.5 text-ui-sm text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="w-4 h-4" /> <span className="hidden sm:inline">Back to brief</span>
            </Link>
          </>
        }
        onBackToFlow={back}
        onAddNumbers={back}
      />
    </div>
  );
}
