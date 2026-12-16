import { useState } from 'react';
import { ArrowUpRight, Code2, FileCode2, LayoutDashboard, Link2, RotateCcw } from 'lucide-react';
import { useCopyToClipboard } from '../../../hooks/useCopyToClipboard';
import { DlcAssetsModal, GhostButton, SecondaryButton, needsBuildUpdate, useIdeas } from '../../journeykit';
import type { AddOn } from '../recipes';
import { reviewsInInsights } from '../reviewTarget';
import type { WorkspaceLinks } from '../types';
import { GenieCheck, type GenieCheckProps } from './GenieCheck';

interface FinishScreenProps extends Pick<GenieCheckProps, 'questions' | 'priorityTest' | 'sampleData'> {
  name: string;
  sessionId: string | null;
  links: WorkspaceLinks;
  addOns?: AddOn[];
  onTune: () => void;
  onChangeData: () => void;
  onRevisit: () => void;
  onSwitchToTechnical: () => void;
}

export function FinishScreen({
  name, sessionId, questions, priorityTest, sampleData, links, addOns = [],
  onTune, onChangeData, onRevisit, onSwitchToTechnical,
}: FinishScreenProps) {
  const { copied, handleCopy } = useCopyToClipboard();
  const { ideas } = useIdeas();
  const idea = sessionId ? ideas.find(i => i.sessionId === sessionId && reviewsInInsights(i)) : undefined;
  const [assetsOpen, setAssetsOpen] = useState(false);
  const [useful, setUseful] = useState(false);
  const appSelected = addOns.includes('copilot') || addOns.includes('app_view');

  return (
    <div className="@container mx-auto max-w-3xl min-w-0 wrap-anywhere py-4 space-y-4">
      <header className="space-y-1">
        <p className="text-ui-sm font-semibold uppercase tracking-wider text-primary">Decision check · {name || 'Your Genie'}</p>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">Could you make the decision?</h1>
      </header>
      <div className="rounded-3xl border border-border bg-card shadow-sm divide-y divide-border">
        <div className="p-4 @xl:p-6">
          <GenieCheck questions={questions} priorityTest={priorityTest} sampleData={sampleData} genieLink={links.genie} />
        </div>
        <div className="p-4 @xl:p-6 space-y-3">
          <p className="text-ui-sm text-muted-foreground">Your call for this exercise only. Nothing is saved or approved.</p>
          <div role="group" aria-label="Could you make the decision?" className="flex flex-wrap gap-2">
            <SecondaryButton type="button" aria-pressed={useful} onClick={() => setUseful(!useful)} className="aria-pressed:border-primary aria-pressed:bg-primary/10">
              Yes
            </SecondaryButton>
            <SecondaryButton type="button" onClick={onTune}>Wrong answer</SecondaryButton>
            <SecondaryButton type="button" onClick={onChangeData}>Missing data</SecondaryButton>
          </div>
          <p role="status" className="text-ui-sm text-muted-foreground">
            {useful
              ? 'You could decide on this example. Try an exception next and check when a person should step in.'
              : 'Wrong answer opens tuning. Missing data takes you back to your data source. Then retry the same question.'}
          </p>
        </div>
      </div>
      {idea && (
        <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-border p-4 @xl:p-5">
          <div className="min-w-0 flex-auto basis-64">
            <h2 className="text-ui-md font-semibold text-foreground">Production handoff</h2>
            <p className="text-ui-sm text-muted-foreground">
              {needsBuildUpdate(idea)
                ? 'The pack reflects the latest idea, which differs from this build.'
                : 'Share the brief and tests with your team for review.'}
            </p>
          </div>
          <SecondaryButton type="button" onClick={() => setAssetsOpen(true)}>
            <FileCode2 aria-hidden className="size-4" /> AI-DLC pack (.zip)
          </SecondaryButton>
          {assetsOpen && <DlcAssetsModal idea={idea} open readOnly onClose={() => setAssetsOpen(false)} />}
        </section>
      )}
      <div className="flex flex-wrap gap-1">
        <GhostButton type="button" onClick={onRevisit}><RotateCcw aria-hidden className="size-4" /> Revisit any step</GhostButton>
        {links.dashboards && (
          <a href={links.dashboards} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-ui-sm font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/50">
            <LayoutDashboard aria-hidden className="size-4" /> Open dashboards <ArrowUpRight aria-hidden className="size-4" />
          </a>
        )}
        <GhostButton type="button" onClick={() => handleCopy(window.location.href)}>
          <Link2 aria-hidden className="size-4" /> {copied ? 'Link copied' : 'Copy project link'}
        </GhostButton>
        {!appSelected && <GhostButton type="button" onClick={onSwitchToTechnical}><Code2 aria-hidden className="size-4" /> Open in Technical</GhostButton>}
      </div>
    </div>
  );
}
