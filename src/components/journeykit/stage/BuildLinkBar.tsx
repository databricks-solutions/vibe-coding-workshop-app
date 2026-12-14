import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Archive, ArrowLeft, History, Lightbulb } from 'lucide-react';
import { useIdeas } from '../engine/useIdeas';
import { caseFigures } from '../engine/ideaContext';
import { money } from '../engine/businessCase';
import { needsBuildUpdate, reviewIdea, updateBuildHref } from '../engine/handoff';
import type { Idea } from '../engine/types';
import { reviewsInInsights } from '../../insights/reviewTarget';

/** Thin bar over the workflow that ties the project back to its idea, with a way to park the build. */
export function BuildLinkBar({ idea, readOnly, ideaTools }: { idea: Idea; readOnly?: boolean; ideaTools?: ReactNode }) {
  const navigate = useNavigate();
  const { updateIdea } = useIdeas();
  const figures = caseFigures(idea);
  const parked = idea.buildStatus === 'later';
  const insights = idea.mode === 'insights';
  const changed = !readOnly && !parked && needsBuildUpdate(idea) && idea.approved.includes('brief');

  const later = () => {
    updateIdea(idea.id, { buildStatus: 'later', status: 'parked', decisions: [...idea.decisions, { at: new Date().toISOString(), text: 'Parked the build for later' }] });
    navigate('/ideate');
  };
  const resume = () => updateIdea(idea.id, { buildStatus: 'building', status: 'committed' });
  // With no open Insights project to take it, an Ideate idea opens in Ideate.
  const builtInInsights = reviewsInInsights(idea);
  const backToIdea = () => {
    if (builtInInsights && reviewIdea({ ideaId: idea.id, to: 'idea' })) return;
    if (!insights) navigate(`/ideate/${idea.id}`);
  };
  const update = () => {
    if (builtInInsights && reviewIdea({ ideaId: idea.id, to: 'update' })) return;
    navigate(updateBuildHref(idea));
  };

  return (
    <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 ${ideaTools ? '' : 'mb-4 rounded-xl border border-border bg-card/60 px-4 py-2.5 animate-fade-in'}`}>
      <Lightbulb className="w-4 h-4 text-primary shrink-0" />
      <p className="min-w-0 flex-[1_1_13rem] text-ui-sm text-muted-foreground truncate" title={idea.title}>
        {parked ? 'Parked: ' : idea.lockedAt || idea.buildTarget ? 'Building ' : 'Shaping '}
        <span className="text-foreground font-medium">{idea.title}</span>
        {!ideaTools && figures && figures.value.expected > 0 && <span className="text-emerald-600 dark:text-emerald-400"> · ~{money(figures.value.expected)} a year</span>}
      </p>
      <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1.5">
        {changed && (
          <button onClick={update} title="Your approved answers changed. Carry them into the build." className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-ui-xs font-semibold bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20">
            <History className="w-3.5 h-3.5" /> Update build
          </button>
        )}
        {!ideaTools && (
          <button onClick={backToIdea} title="Open the seven idea steps, review every decision, and change any answer" className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-ui-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/60">
            <ArrowLeft className="w-3.5 h-3.5" /> Review idea
          </button>
        )}
        {!readOnly && (parked ? (
          <button onClick={resume} className="px-2.5 py-1 rounded-lg text-ui-xs font-medium text-primary hover:bg-primary/10">Resume building</button>
        ) : (
          <button onClick={later} title="Keep this project and come back to it from My ideas" className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-ui-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/60">
            <Archive className="w-3.5 h-3.5" /> Build later
          </button>
        ))}
        {ideaTools}
      </div>
    </div>
  );
}
