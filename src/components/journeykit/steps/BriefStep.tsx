import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import {
  Check, ChevronDown, Copy, Download, FileCode2, FileText, FlaskConical, Loader2,
  MessageSquareShare, Pencil, Search, ShieldAlert, TriangleAlert, UserRound,
} from 'lucide-react';
import { BusinessCaseSheet, InlineBusinessCase } from '../ui/BusinessCase';
import { BriefHandoff, type BriefBack } from '../ui/BriefHandoff';
import { DlcAssetsModal } from '../ui/DlcAssetsModal';
import type { IdeaFlow } from '../engine/useIdeaFlow';
import { useCopyToClipboard } from '../../../hooks/useCopyToClipboard';
import { MARKDOWN_COMPONENTS, REMARK_PLUGINS } from '../../MarkdownContent.utils';
import { briefAsMarkdown, caseFigures, chosenShape } from '../engine/ideaContext';
import { buildStakeholderReviewRequest, collectConstraints, decisionChecks, priorityBenchmark } from '../engine/dlcAssets';
import { money, units } from '../engine/businessCase';
import { DIMENSIONS, type ShapeKind } from '../engine/types';
import { avatarFor } from '../art';
import { Scorecard } from '../ui/Scorecard';

const SECTIONS = ['Headline', 'Problem', "Who It's For", 'Chosen Shape', 'Success Metric', 'Scope', 'Top Risks', 'Test Scenarios', 'Open Questions'];
const INSIGHTS_SECTIONS = ['Headline', 'Problem', "Who It's For", 'Chosen Shape', 'Questions It Will Answer', 'Data It Needs', 'Success Metric', 'Scope', 'Top Risks', 'Open Questions'];
const ROLES: Record<ShapeKind, { ai: string; human: string }> = {
  insight: { ai: 'Highlight what changed.', human: 'Decide whether to act and what to do.' },
  copilot: { ai: 'Suggest a next step.', human: 'Review, change or reject the suggestion before acting.' },
  automation: { ai: 'Check the rules and stop if permission is unclear.', human: 'Set the limits and review exceptions before proceeding.' },
  ask: { ai: 'Answer questions in Genie.', human: 'Check the answer and decide what to do.' },
  monitor: { ai: 'Show key measures on a scorecard.', human: 'Review changes and decide how to respond.' },
  signal: { ai: 'Flag changes that may need attention.', human: 'Check the signal and decide how to respond.' },
};

const link = 'inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-ui-sm font-medium hover:bg-secondary focus-visible:outline-2 focus-visible:outline-primary';
const summary = 'flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-ui-base font-medium [&::-webkit-details-marker]:hidden';
const panel = 'group min-w-0 rounded-2xl border border-border bg-card';

function DecisionSummary({ flow }: { flow: IdeaFlow }) {
  const idea = flow.idea!;
  const shape = chosenShape(idea);
  const figures = caseFigures(idea);
  const test = priorityBenchmark(idea);
  const { failure, issues } = decisionChecks(idea);
  const constraints = collectConstraints(idea);
  const boundaries = constraints.filter(c => /\b(human|manual|approval|approve|supervisor|sign[- ]?off)\b/i.test(c));
  const extraReview = idea.catalogRef || shape?.policyConflicts?.length || boundaries.length
    || [idea.seed, idea.spark?.statement, ...constraints].some(c =>
      c && /\b(pii|phi|sensitive|personal|confidential|regulated|shared|external|public|privacy)\b/i.test(c));
  const linked = idea.genieQuestions?.filter(q => idea.questionDetails?.[q]?.drivesAction).length ?? 0;
  const details = [
    idea.spark?.primaryEntity, shape?.decisionStyle, shape?.cadence,
    linked ? `${linked} of ${idea.genieQuestions?.length} questions linked to an action` : null,
  ].filter(Boolean);
  const actor = idea.workflow?.find(node => node.kind === 'persona')?.actor;
  const ai = shape?.aiAction?.trim();

  return (
    <section aria-label="Decision summary" className="@container/brief min-w-0 rounded-2xl border border-border bg-card p-4 text-ui-base @3xl/step:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-ui-lg font-semibold tracking-tight">{shape?.title || 'Your decision'}</h2>
        {figures && (
          <span className="rounded-lg bg-emerald-500/10 px-2.5 py-1 text-ui-xs font-medium text-emerald-800 dark:text-emerald-300"
            title={`${money(figures.hard)} hard and ${money(figures.soft)} soft dollars a year. Pilot: ${money(figures.pilot.value)} a year.`}>
            Estimate: ~{money(figures.value.expected)} a year{figures.rollout ? ` across ${units(figures.rollout.units, figures.rollout.unit)}` : ''}
          </span>
        )}
      </div>
      <dl className="mt-3 grid gap-4 @lg/brief:grid-cols-2 [&_dt]:mb-1 [&_dt]:font-semibold [&_dd]:text-foreground/85">
        <div className="col-span-full">
          <dt>Today’s problem</dt>
          <dd>{idea.summary?.problemToday || idea.seed || idea.spark?.statement}</dd>
        </div>
        {shape && (
          <div className="col-span-full grid gap-4 border-t border-border pt-4 @lg/brief:grid-cols-2">
            <div>
              <dt className="flex items-center gap-2">
                {ai && <img src="/ideate/ai-lamp.svg" alt="" className="size-7 rounded-full bg-orange-500/10" />}
                What AI does
              </dt>
              <dd>{ai || ROLES[shape.kind]?.ai || 'To be defined.'}</dd>
            </div>
            <div>
              <dt className="flex items-center gap-2">
                {actor ? <img src={avatarFor(actor.trim().toLowerCase())} alt="" className="size-7 rounded-full" /> : <UserRound aria-hidden className="size-5" />}
                What stays human
              </dt>
              <dd>{shape.humanAction?.trim() || ROLES[shape.kind]?.human || 'To be defined.'}</dd>
              {boundaries.filter(c => c !== shape.humanAction).map(c => <dd key={c} className="mt-1 text-ui-sm">{c}</dd>)}
            </div>
          </div>
        )}
        <div className="col-span-full rounded-xl bg-secondary/60 px-3 py-2.5">
          <dt className="flex flex-wrap items-center gap-1.5">
            <FlaskConical aria-hidden className="size-4" /> First test{test && ` · Q${test.number}`}
            {!flow.readOnly && (
              <button type="button" className={`${link} ml-auto`} onClick={() => flow.setViewStep('questions')}>
                <Pencil className="size-3" /> {test ? 'Edit test' : 'Pick a question'}
              </button>
            )}
          </dt>
          <dd>{test?.question || 'No priority question selected. This is optional.'}</dd>
          {test && <dd className="mt-1 whitespace-pre-wrap text-ui-sm"><strong>Expected result:</strong> {test.expectedResult || 'Not specified.'}</dd>}
        </div>
        <div>
          <dt>Failure case to try</dt>
          <dd className="text-ui-sm">{failure || 'No failure case specified. When should a person step in?'}</dd>
        </div>
        <div>
          <dt>Open issues{issues.length > 0 && ` (${issues.length})`}</dt>
          <dd className="text-ui-sm">
            {issues[0] || 'No issues recorded.'}
            {issues.length > 1 && (
              <details className="mt-1">
                <summary className="cursor-pointer py-1 font-medium">{issues.length - 1} more to review</summary>
                <ul className="list-disc space-y-1 pl-4">{issues.slice(1).map(issue => <li key={issue}>{issue}</li>)}</ul>
              </details>
            )}
          </dd>
        </div>
      </dl>
      {extraReview && (
        <p className="mt-3 flex items-start gap-2 border-t border-border pt-3 text-ui-sm text-muted-foreground">
          <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          Consider an extra review with the data owner or an affected team before sharing. This doesn’t replace formal approval.
        </p>
      )}
      {flow.ideaStudioVersion === 'v2' && (!!details.length || !!idea.summary?.keyResults?.length) && (
        <details className="mt-3 border-t border-border pt-2 text-ui-sm">
          <summary className="cursor-pointer py-1 font-medium">Decision details and targets</summary>
          <p className="text-muted-foreground">{details.join(' · ')}</p>
          {idea.summary?.keyResults?.map(({ kr, target }, index) => <p key={index}>{kr}: {target}</p>)}
        </details>
      )}
    </section>
  );
}

function BriefTools({ flow, openCase }: { flow: IdeaFlow; openCase: () => void }) {
  const idea = flow.idea!;
  const [assetsOpen, setAssetsOpen] = useState(false);
  const { copied, handleCopy } = useCopyToClipboard();
  const { copied: reviewCopied, handleCopy: copyReview } = useCopyToClipboard();
  const gaps = idea.gaps?.filter(g => !g.covered) ?? [];
  const confirmed = idea.approved.includes('brief') && !flow.readOnly;
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([briefAsMarkdown(idea)], { type: 'text/markdown' }));
    a.download = `${(idea.title || 'idea').replace(/[^\w-]+/g, '-').toLowerCase()}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <>
      <details className={panel}>
        <summary className={summary}>
          <FileText className="size-4" /> Full brief
          <ChevronDown className="ml-auto size-4 group-open:rotate-180" />
        </summary>
        <div className="prose-sm max-w-[85ch] border-t border-border p-4">
          <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={MARKDOWN_COMPONENTS}>{idea.brief}</ReactMarkdown>
        </div>
      </details>
      {confirmed && (
        <>
          <details className={panel}>
            <summary className={summary}>Business case <ChevronDown className="ml-auto size-4 group-open:rotate-180" /></summary>
            <div className="min-w-0 p-3"><InlineBusinessCase flow={flow} onOpenFull={openCase} /></div>
          </details>
          <details className={panel}>
            <summary className={summary}>Quality score <ChevronDown className="ml-auto size-4 group-open:rotate-180" /></summary>
            <div className="p-4"><Scorecard idea={idea} editable autoScore onRaise={flow.setViewStep} /></div>
          </details>
        </>
      )}
      <details className={panel}>
        <summary className={summary}>Share &amp; export <ChevronDown className="ml-auto size-4 group-open:rotate-180" /></summary>
        <div className="flex flex-wrap gap-2 border-t border-border p-3">
          {!confirmed && !flow.readOnly && <button className={link} onClick={openCase}><FileText className="size-4" /> View business case</button>}
          <button className={link} onClick={() => setAssetsOpen(true)}><FileCode2 className="size-4" /> AI-DLC assets (.zip)</button>
          <button className={link} onClick={() => copyReview(buildStakeholderReviewRequest(idea))}>
            <MessageSquareShare className="size-4" /> {reviewCopied ? 'Review request copied' : 'Copy review request'}
          </button>
          <button className={link} onClick={() => handleCopy(briefAsMarkdown(idea))}>
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? 'Copied' : 'Copy brief'}
          </button>
          <button className={link} onClick={download}><Download className="size-4" /> Download brief</button>
        </div>
      </details>
      {!confirmed && (
        <div className="space-y-1 text-ui-sm text-muted-foreground">
          {!flow.readOnly && (
            <button className={link} onClick={() => flow.findGaps()} disabled={!!flow.loading}>
              {flow.loading === 'gaps' ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Find gaps
            </button>
          )}
          {idea.gaps?.length && !gaps.length ? <p>Content check: {idea.gaps.length} areas covered. This is not an approval.</p> : null}
          {gaps.map(g => (
            <p key={g.key} className="flex items-start gap-2">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-500" />
              <span><strong>{DIMENSIONS.find(d => d.key === g.key)?.label ?? g.key}:</strong> {g.gap}</span>
            </p>
          ))}
          {!flow.readOnly && gaps.length > 0 && (
            <button className={link} disabled={!!flow.loading} onClick={() => flow.run('brief', `Fill these gaps: ${gaps.map(g => `${DIMENSIONS.find(d => d.key === g.key)?.label ?? g.key}: ${g.gap}`).join('; ')}`)}>
              Fill gaps
            </button>
          )}
        </div>
      )}
      <DlcAssetsModal idea={idea} open={assetsOpen} readOnly={flow.readOnly} onClose={() => setAssetsOpen(false)}
        onUpdateConstraints={flow.readOnly ? undefined : constraints => flow.revise('spark', i => ({ spark: { ...i.spark!, constraints } }), 'Updated constraints before AI-DLC export')} />
    </>
  );
}

export function BriefStep({ flow, standalone = false, back }: { flow: IdeaFlow; standalone?: boolean; back?: BriefBack }) {
  const idea = flow.idea!;
  const navigate = useNavigate();
  const location = useLocation();
  const [caseOpen, setCaseOpen] = useState(false);
  const openCase = () => {
    if (standalone && location.pathname.startsWith('/ideate')) {
      navigate(`/ideate/${idea.id}/business-case`, { state: { fromBrief: true } });
    } else setCaseOpen(true);
  };
  const text = flow.briefDraft;
  const sectionNames = idea.mode === 'insights' ? INSIGHTS_SECTIONS : SECTIONS;
  const done = useMemo(() => {
    const heads = (text.match(/^##\s+(.+)$/gm) ?? []).map(h => h.replace(/^##\s+/, '').toLowerCase());
    return new Set(sectionNames.filter(s => heads.some(h => h.startsWith(s.toLowerCase()))));
  }, [text, sectionNames]);

  if (flow.loading === 'brief' || !idea.brief) {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {sectionNames.map(s => (
            <span key={s} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-ui-xs ${done.has(s) ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300' : 'bg-secondary text-muted-foreground'}`}>
              {done.has(s) && <Check className="size-3" />} {s}
            </span>
          ))}
        </div>
        <div className="prose-sm max-w-[85ch] rounded-2xl border border-border bg-card p-4">
          {text && <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={MARKDOWN_COMPONENTS}>{text}</ReactMarkdown>}
          {flow.loading === 'brief' && <p role="status" className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> Writing your brief…</p>}
        </div>
      </div>
    );
  }

  const content = (
    <>
      <DecisionSummary flow={flow} />
      <BriefTools flow={flow} openCase={openCase} />
    </>
  );
  return (
    <>
      {standalone ? <BriefHandoff flow={flow} back={back} openCase={openCase}>{content}</BriefHandoff>
        : <div className="space-y-3">{content}</div>}
      {caseOpen && <BusinessCaseSheet ideaId={idea.id} onClose={() => setCaseOpen(false)}
        onAddNumbers={() => { setCaseOpen(false); flow.setViewStep('impact'); }} />}
    </>
  );
}
