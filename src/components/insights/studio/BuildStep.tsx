import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { GhostButton, JourneyScreen } from '../../journeykit';

interface BuildStepProps {
  progress?: ReactNode;
  tools?: ReactNode;
  onBack: () => void;
  children: ReactNode;
}

/** Keep data selection, both explorers and the plan aligned with the idea handoff. */
export function BuildStep({ progress, tools, onBack, children }: BuildStepProps) {
  return (
    <div className="@container min-w-0 wrap-anywhere">
      <JourneyScreen
        width="embedded"
        progress={progress}
        tools={
          <>
            {tools}
            <GhostButton onClick={onBack}><ArrowLeft className="w-4 h-4" /> Back</GhostButton>
          </>
        }
      >
        {children}
      </JourneyScreen>
    </div>
  );
}
