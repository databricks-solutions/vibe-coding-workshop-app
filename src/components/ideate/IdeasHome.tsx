import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { calculateIdeaScore } from '../../constants/scoring';
import { apiClient, type SimilarIdeaMatch } from '../../api/client';
import { ArrowRight, ArrowUpRight, BookOpenCheck, Check, CheckCircle2, Clock, Copy, Hammer, History, Inbox, Lightbulb, Loader2, Menu, MoreHorizontal, Pencil, RotateCcw, Send, ShieldCheck, Trash2, X } from 'lucide-react';
import { IDEA_STUDIO_VIDEO } from '../build/focusBridge';
import { QuickVideoPreviewButton, StepVideoCard } from '../build/StepVideoCard';
import {
  ApprovalTracker, ART, BUILD_TARGET_LABEL, IndustryBadge, MakeItMineButton, PrimaryButton, ReviewDialog, SAMPLES, SimilarIdeasGate, STEP_ART, SubmitDialog, SummitTrail,
  isApproved, personName, useReviewRefresh, useReviewer, SurfaceChips, TierBadge, VoiceTextarea,
  caseFigures, chosenShape, ideaProgressSteps, ideaTrail, isBuilding, money, needsBuildUpdate, openBuildHref, shapeBuild, startBuildHref, stepMeta, stepsOf, useEnabledAddOns, useIdeas, useIdeaStudioVersion,
  type Idea, type IdeaStatus,
} from '../journeykit';

const STATUS: Record<IdeaStatus, { label: string; cls: string }> = {
  exploring: { label: 'Exploring', cls: 'bg-sky-500/10 text-sky-600 dark:text-sky-400' },
  committed: { label: 'Committed', cls: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' },
  parked: { label: 'Parked', cls: 'bg-amber-500/10 text-amber-600 dark:text-amber-400' },
};

const PROMPTS = [
  'Field techs waste hours finding the right repair manual…',
  'Claims adjusters re-key the same data into three systems…',
  'Store managers never know which shelves will run empty…',
];

interface IdeaExample {
  id: string;
  industry: string;
  shortIndustry?: string;
  catalogKey?: string;
  title: string;
  summary: string;
  prompt: string;
}

/** Ready-to-use seeds for people who aren't sure how much to write. */
const IDEA_EXAMPLES: IdeaExample[] = [
  {
    id: 'qsr',
    industry: 'Quick Service Restaurants',
    shortIndustry: 'QSR',
    catalogKey: 'retail',
    title: 'Loyalty next best offer',
    summary: 'Pick the right offer and send time per member to lift check size.',
    prompt: 'Our loyalty members get generic or poorly timed offers, and most get ignored or just discount orders they would have placed anyway. Can you help us pick the single best offer for each member, and when to send it, so redemptions and check size go up?',
  },
  {
    id: 'cpg',
    industry: 'CPG',
    catalogKey: 'cpg',
    title: 'Promotion profitability',
    summary: 'See which retailer promos made money after trade spend.',
    prompt: 'We spend a lot on retailer promotions, but we don’t know which ones actually make money after the discount and trade spend. Can you help me see which promotions worked, which lost money, and what we should change before agreeing to the next one?',
  },
  {
    id: 'retail',
    industry: 'Retail',
    catalogKey: 'retail',
    title: 'Preventing stockouts',
    summary: 'Spot shelves likely to run out in 48h and what to move.',
    prompt: 'Customers keep finding empty shelves even though we still have inventory elsewhere. Can you help store managers see which products are likely to run out in the next 48 hours and what they should reorder or move before sales are lost?',
  },
  {
    id: 'airlines',
    industry: 'Airlines',
    catalogKey: 'travel',
    title: 'Preventing flight delays',
    summary: 'Flag flights likely to leave late in the next hour and why.',
    prompt: 'One late arrival can create problems with gates, crews, and the next flight. Can you help our operations team see which flights are most likely to leave late in the next hour, understand what is causing the risk, and decide what action to take before the delay happens?',
  },
  {
    id: 'hotels',
    industry: 'Hotels',
    catalogKey: 'travel',
    title: 'Late cancellations',
    summary: 'Find hotels and channels with last-48h drops to tune overbooking.',
    prompt: 'Too many hotel bookings get cancelled in the last 48 hours, and we end up with empty rooms. I want to see which hotels, booking channels and seasons have the most late cancellations so revenue managers can adjust deposits and overbooking.',
  },
];

function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

const approvedForBuild = isApproved;

/** What just happened to an idea, so the home page can point at it and say what to do next. */
type CoachEvent = 'submitted' | 'approved' | 'changes_requested' | 'rejected';
interface Coach { id: string; event: CoachEvent; by?: string | null; self?: boolean }
const COACH_EVENTS = new Set<CoachEvent>(['submitted', 'approved', 'changes_requested', 'rejected']);

/** Ideate hands approved ideas to Insights. A stale Technical link starts a fresh Insights project. */
const insightsBuildHref = (idea: Idea) =>
  `${startBuildHref(idea)}&target=insights${idea.sessionId && idea.buildTarget !== 'insights' ? '&fresh=1' : ''}`;

export function IdeasHome({ onOpenMobileNav }: { onOpenMobileNav?: () => void }) {
  const ideaStudioVersion = useIdeaStudioVersion();
  const { ideas, createIdea, updateIdea, deleteIdea, duplicateIdea } = useIdeas();
  useEnabledAddOns();
  const navigate = useNavigate();
  const [seed, setSeed] = useState('');
  const [industry, setIndustry] = useState('');
  const [activeExampleId, setActiveExampleId] = useState<string | null>(null);
  const [exampleIndustry, setExampleIndustry] = useState<string>('all');
  const seedRef = useRef<HTMLTextAreaElement>(null);
  const [filter, setFilter] = useState<IdeaStatus | 'all' | 'pending' | 'changes_requested' | 'rejected' | 'approved' | 'building'>('all');
  const [sort, setSort] = useState<'recent' | 'value'>('recent');
  const [submitting, setSubmitting] = useState<Idea | null>(null);
  const [reviewing, setReviewing] = useState<Idea | null>(null);
  const me = useReviewer();
  const canReview = me.canReview;
  const [promptIdx, setPromptIdx] = useState(0);
  const [searchParams, setSearchParams] = useSearchParams();
  const [coach, setCoach] = useState<Coach | null>(null);
  const [pulse, setPulse] = useState<{ id: string; n: number } | null>(null);
  const [queueCount, setQueueCount] = useState(0);
  const [checkingSimilar, setCheckingSimilar] = useState(false);
  const [similarGate, setSimilarGate] = useState<{
    matches: SimilarIdeaMatch[];
    fingerprint: string;
    matcherVersion: string;
    text: string;
    industry: string;
  } | null>(null);

  const spotlight = (next: Coach) => {
    setCoach(next);
    setPulse(p => ({ id: next.id, n: (p?.n ?? 0) + 1 }));
  };

  const focusParam = searchParams.get('focus');
  const [seenFocus, setSeenFocus] = useState<string | null>(null);
  const [showOverviewVideo, setShowOverviewVideo] = useState(false);
  if (focusParam !== seenFocus) {
    setSeenFocus(focusParam);
    if (focusParam) {
      const event = searchParams.get('event') as CoachEvent | null;
      setFilter('all');
      spotlight({ id: focusParam, event: event && COACH_EVENTS.has(event) ? event : 'submitted' });
    }
  }

  useEffect(() => {
    if (!focusParam) return;
    const next = new URLSearchParams(searchParams);
    next.delete('focus');
    next.delete('event');
    setSearchParams(next, { replace: true });
  }, [focusParam, searchParams, setSearchParams]);

  useEffect(() => {
    if (!pulse) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const frame = requestAnimationFrame(() =>
      document.getElementById(`idea-card-${pulse.id}`)?.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' }));
    return () => cancelAnimationFrame(frame);
  }, [pulse]);

  const coachIdea = coach ? ideas.find(i => i.id === coach.id) : undefined;
  const anyPending = ideas.some(i => i.review?.status === 'pending');
  useReviewRefresh(anyPending, changes => {
    const decided = changes.find(c => c.from === 'pending' && c.idea.review?.status !== 'pending' && c.idea.review?.status !== 'draft');
    if (!decided) return;
    const status = decided.idea.review!.status as CoachEvent;
    spotlight({ id: decided.idea.id, event: status, by: decided.idea.review?.reviewer });
  });

  useEffect(() => {
    if (!canReview) return;
    let alive = true;
    const load = () => void apiClient.ideaReviews('pending')
      .then(list => alive && setQueueCount(list.filter(r => r.owner?.email?.toLowerCase() !== me.email).length))
      .catch(() => undefined);
    load();
    const timer = setInterval(load, 60_000);
    return () => { alive = false; clearInterval(timer); };
  }, [canReview, me.email]);

  useEffect(() => {
    if (seed) return;
    const t = setInterval(() => setPromptIdx(i => (i + 1) % PROMPTS.length), 3500);
    return () => clearInterval(t);
  }, [seed]);

  const activeExample = activeExampleId ? IDEA_EXAMPLES.find(e => e.id === activeExampleId) ?? null : null;
  const isExampleActive = !!activeExample && seed.trim().length > 0;
  const isExampleCustomized = isExampleActive && seed.trim() !== activeExample.prompt.trim();
  const activeExampleLabel = activeExample ? (activeExample.shortIndustry ?? activeExample.industry) : '';
  const exampleIndustries = useMemo(
    () => Array.from(new Map(IDEA_EXAMPLES.map(e => [e.industry, e.shortIndustry ?? e.industry])).entries()),
    [],
  );
  const filteredExamples = useMemo(
    () => (exampleIndustry === 'all' ? IDEA_EXAMPLES : IDEA_EXAMPLES.filter(e => e.industry === exampleIndustry)),
    [exampleIndustry],
  );
  const isExampleFiltered = exampleIndustry !== 'all';

  const handleSeedChange = (next: string) => {
    setSeed(next);
    if (!next.trim()) setActiveExampleId(null);
  };

  const applyExample = (example: IdeaExample) => {
    setSeed(example.prompt);
    setIndustry(example.industry);
    setActiveExampleId(example.id);
    requestAnimationFrame(() => {
      const el = seedRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  };

  const clearExample = () => {
    setSeed('');
    setIndustry('');
    setActiveExampleId(null);
    requestAnimationFrame(() => seedRef.current?.focus());
  };

  const createFromSeed = (text: string, pickedIndustry: string, overlapDecision?: Idea['overlapDecision']) => {
    const idea = createIdea(text, pickedIndustry);
    if (overlapDecision) updateIdea(idea.id, {
      overlapDecision,
      decisions: [...idea.decisions, { at: new Date().toISOString(), text: 'Continued independently after reviewing related ideas' }],
    });
    navigate(`/ideate/${idea.id}`);
  };

  const start = async () => {
    const text = seed.trim();
    if (!text || checkingSimilar) return;
    setCheckingSimilar(true);
    try {
      const result = await apiClient.findSimilarIdeas({ text, industry: industry.trim() });
      if (result.matches.length) {
        setSimilarGate({ ...result, text, industry: industry.trim() });
        return;
      }
    } catch {
      // Similarity guidance must never block creating an idea.
    } finally {
      setCheckingSimilar(false);
    }
    createFromSeed(text, industry.trim());
  };

  const values = useMemo(() => new Map(ideas.map(i => [i.id, caseFigures(i)?.value.expected ?? 0])), [ideas]);
  const visible = useMemo(() => {
    const list = ideas.filter(i =>
      filter === 'all' || (filter === 'building'
        ? isBuilding(i) && i.buildStatus !== 'later'
        : ['pending', 'changes_requested', 'rejected', 'approved'].includes(filter)
          ? (filter === 'approved'
            ? i.review?.status === 'approved' && i.review.approvedRevision === (i.revision ?? 0)
            : i.review?.status === filter)
          : i.status === filter));
    return sort === 'value' ? [...list].sort((a, b) => (values.get(b.id) ?? 0) - (values.get(a.id) ?? 0)) : list;
  }, [ideas, filter, sort, values]);
  const reviewFilters = (['pending', 'changes_requested', 'rejected', 'approved'] as const).filter(s => ideas.some(i =>
    s === 'approved' ? i.review?.status === s && i.review.approvedRevision === (i.revision ?? 0) : i.review?.status === s));
  const anyBuilding = ideas.some(i => isBuilding(i) && i.buildStatus !== 'later');
  const sized = ideas.filter(i => i.status !== 'parked' && (values.get(i.id) ?? 0) > 0);
  const portfolio = sized.reduce((a, i) => a + (values.get(i.id) ?? 0), 0);
  const open = (idea: Idea) => {
    if (isBuilding(idea) && idea.buildStatus !== 'later') {
      navigate(idea.buildTarget === 'insights' || idea.mode === 'insights'
        ? openBuildHref(idea)!
        : approvedForBuild(idea)
          ? insightsBuildHref(idea)
          : `/ideate/${idea.id}`);
      return;
    }
    navigate(idea.mode === 'insights' ? (openBuildHref(idea) ?? '/?view=insights') : `/ideate/${idea.id}`);
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-background">
      <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Quiet Studio Top Bar — mirrors BuildStageHeader directly on canvas */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-0.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {onOpenMobileNav && (
              <button onClick={onOpenMobileNav} className="md:hidden p-2 -ml-2 rounded-lg hover:bg-secondary" aria-label="Open navigation">
                <Menu className="w-5 h-5" />
              </button>
            )}
            <span className="inline-flex items-center gap-2 text-ui-lg font-semibold tracking-tight text-foreground">
              <Lightbulb className="w-5 h-5" style={{ color: 'var(--brand-spark)' }} /> Idea Studio
            </span>
            <span className="px-1.5 py-0.5 rounded text-ui-2xs font-semibold uppercase tracking-wide bg-amber-500/15 text-amber-600 dark:text-amber-400">Beta</span>
            {ideaStudioVersion === 'v2' && (
              <span
                className="px-2 py-0.5 rounded-full text-ui-2xs font-semibold border border-border/60"
                style={{ backgroundColor: 'var(--brand-spark-soft)', color: 'var(--brand-spark)' }}
              >
                Decision-Guided · v2
              </span>
            )}
          </div>
        </div>

        {/* Full-Width Elevated Studio Sheet — mirrors Build Studio's Define sheet */}
        <div className="rounded-2xl border border-border/80 bg-card studio-sheet overflow-hidden animate-fade-in">
          <div className="px-6 sm:px-8 pt-6 pb-5 border-b border-border/60">
            <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
              <div className="min-w-0 flex-1">
                <h1 className="text-ui-2xl sm:text-ui-3xl font-semibold tracking-tight text-foreground leading-tight">
                  Say the messy version.<br />I'll ask the questions.
                </h1>
                <p className="text-ui-base text-muted-foreground leading-relaxed mt-2.5 max-w-2xl">
                  A few short steps turn a rough idea into a one-page brief and a business case you can submit. You pick, the AI does the heavy lifting.
                </p>
                {ideaStudioVersion === 'v2' && (
                  <p className="text-ui-xs text-muted-foreground mt-2 max-w-2xl">
                    V2 connects the decision grain and lead time to action-ready Genie questions and measurable Key Results.
                  </p>
                )}
              </div>
              <QuickVideoPreviewButton
                video={IDEA_STUDIO_VIDEO}
                open={showOverviewVideo}
                onToggle={() => setShowOverviewVideo(v => !v)}
                testId="ideate-video-preview-btn"
              />
            </div>

            {showOverviewVideo && (
              <div className="mt-4">
                <StepVideoCard
                  video={IDEA_STUDIO_VIDEO}
                  variant="inline"
                  onClose={() => setShowOverviewVideo(false)}
                />
              </div>
            )}
          </div>

          <div className="px-6 sm:px-8 py-5 sm:py-6 animate-slide-up-fade">
            <div className="flex flex-wrap items-center justify-between gap-2 -mt-1 mb-2">
              <p className="text-ui-sm text-muted-foreground">
                Who’s stuck, what decision do they need to make, and what would improve? Include any limits you know.
              </p>
              {isExampleActive && (
                <div
                  role="status"
                  className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 pl-2.5 pr-1 py-0.5 text-ui-xs font-medium text-primary"
                >
                  <span>
                    {isExampleCustomized
                      ? `Customized from ${activeExampleLabel}`
                      : `${activeExampleLabel} example loaded · edit freely`}
                  </span>
                  <button
                    type="button"
                    onClick={clearExample}
                    className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-ui-2xs font-semibold text-foreground/80 transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    aria-label="Clear loaded example"
                  >
                    <X className="w-3 h-3" /> Clear
                  </button>
                </div>
              )}
            </div>
            <VoiceTextarea
              ref={seedRef}
              value={seed}
              onChange={handleSeedChange}
              size="lg"
              rows={3}
              autoFocus
              placeholder={PROMPTS[promptIdx]}
              onSubmit={start}
              className={isExampleActive ? 'border-primary/50' : ''}
            />
            <div className="flex flex-wrap items-center gap-3 mt-4">
              <input
                value={industry}
                onChange={e => setIndustry(e.target.value)}
                placeholder="Industry (optional)"
                className="flex-1 min-w-[10rem] bg-secondary/60 rounded-xl px-3.5 py-2.5 text-ui-sm outline-none border border-border/60 focus:border-foreground/30 transition-colors"
                onKeyDown={e => e.key === 'Enter' && start()}
              />
              <PrimaryButton onClick={() => void start()} disabled={!seed.trim() || checkingSimilar} className="!rounded-full !px-5">
                {checkingSimilar ? <><Loader2 className="w-4 h-4 animate-spin" /> Checking related work…</> : <>Start ideating <ArrowRight className="w-4 h-4" /></>}
              </PrimaryButton>
            </div>
          </div>

          <div
            className="border-t border-border/60 bg-secondary/25 px-6 sm:px-8 py-4 sm:py-5"
            role="region"
            aria-label="Starter examples"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="text-ui-xs font-semibold text-foreground">Start from an example</span>
                <span className="text-ui-xs text-muted-foreground">
                  Click any card to pre-fill the prompt and industry — then make it yours.
                </span>
              </div>
              <div
                role="group"
                aria-label="Filter examples by industry"
                className="inline-flex flex-wrap items-center rounded-full bg-secondary/90 p-0.5 border border-border/60"
              >
                <button
                  type="button"
                  aria-pressed={exampleIndustry === 'all'}
                  onClick={() => setExampleIndustry('all')}
                  className={`px-2.5 py-0.5 rounded-full text-ui-2xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                    exampleIndustry === 'all'
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  All
                </button>
                {exampleIndustries.map(([fullName, shortLabel]) => {
                  const active = exampleIndustry === fullName;
                  return (
                    <button
                      key={fullName}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setExampleIndustry(active ? 'all' : fullName)}
                      className={`px-2.5 py-0.5 rounded-full text-ui-2xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                        active
                          ? 'bg-card text-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
            <div
              className={`grid gap-2.5 mt-3 ${
                isExampleFiltered
                  ? filteredExamples.length === 1
                    ? 'grid-cols-1'
                    : 'grid-cols-1 sm:grid-cols-2'
                  : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5'
              }`}
            >
              {filteredExamples.map(example => {
                const selected = isExampleActive && activeExample.id === example.id;
                return (
                  <button
                    key={example.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => applyExample(example)}
                    className={`group flex flex-col text-left rounded-xl border bg-card transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                      isExampleFiltered ? 'p-4' : 'p-3'
                    } ${
                      selected
                        ? 'border-primary/60 ring-2 ring-primary/15 shadow-xs'
                        : 'border-border/70 hover:border-foreground/25 hover:-translate-y-px hover:shadow-xs'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <IndustryBadge
                        industry={isExampleFiltered ? example.industry : (example.shortIndustry ?? example.industry)}
                        catalogKey={example.catalogKey}
                        size="sm"
                      />
                      {isExampleFiltered ? (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-ui-2xs font-semibold transition-colors ${
                            selected
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-secondary/80 text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary'
                          }`}
                        >
                          {selected ? (
                            <><Check className="w-3 h-3" /> Loaded</>
                          ) : (
                            <>Use this <ArrowUpRight className="w-3 h-3" /></>
                          )}
                        </span>
                      ) : (
                        <span
                          aria-hidden="true"
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors ${
                            selected
                              ? 'bg-primary text-primary-foreground'
                              : 'text-muted-foreground/60 group-hover:text-foreground'
                          }`}
                        >
                          {selected ? <Check className="w-3 h-3" /> : <ArrowUpRight className="w-3.5 h-3.5" />}
                        </span>
                      )}
                    </div>
                    <span className={`${isExampleFiltered ? 'text-ui-sm' : 'text-ui-xs'} font-semibold text-foreground mt-2 leading-snug`}>
                      {example.title}
                    </span>
                    <span
                      className={
                        isExampleFiltered
                          ? 'text-ui-xs text-muted-foreground mt-1.5 leading-relaxed'
                          : 'text-ui-2xs text-muted-foreground mt-1 leading-relaxed line-clamp-2'
                      }
                    >
                      {isExampleFiltered ? example.prompt : example.summary}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {ideas.length > 0 && (
          <section className="pt-2">
            <div className="flex flex-wrap items-center gap-3 mb-4">
              <h2 className="text-ui-lg font-semibold tracking-tight text-foreground">My ideas</h2>
              <div className="inline-flex flex-wrap items-center rounded-full bg-secondary/90 p-0.5 border border-border/60">
                {(['all', 'exploring', 'parked', ...reviewFilters, ...(anyBuilding ? ['building' as const] : [])] as const).map(f => (
                  <button
                    key={f}
                    onClick={() => setFilter(f)}
                    className={`px-3 py-1 rounded-full text-ui-xs font-medium transition-all ${
                      filter === f
                        ? 'bg-card text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {f === 'all' ? `All ${ideas.length}` : f === 'pending' ? 'Pending approval' : f === 'changes_requested' ? 'Changes requested' : f === 'rejected' ? 'Rejected' : f === 'approved' ? 'Approved' : f === 'building' ? 'Building' : STATUS[f].label}
                  </button>
                ))}
              </div>
              <div className="ml-auto flex flex-wrap items-center gap-2.5">
                {queueCount > 0 && (
                  <button
                    onClick={() => navigate('/library/review')}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-ui-xs font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 transition-colors"
                    title="Ideas from other people waiting for an approver"
                  >
                    <Inbox className="w-3.5 h-3.5" /> {queueCount} waiting for your review
                  </button>
                )}
                {portfolio > 0 && (
                  <span className="hidden sm:inline text-ui-xs text-muted-foreground tabular-nums" title="Sum of the expected yearly value of ideas that are not parked">
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{money(portfolio)}</span> a year across {sized.length} idea{sized.length === 1 ? '' : 's'}
                  </span>
                )}
                <button
                  onClick={() => setSort(x => (x === 'recent' ? 'value' : 'recent'))}
                  className="rounded-full border border-border/70 bg-card/80 px-3 py-1 text-ui-xs font-medium text-muted-foreground transition-colors hover:bg-secondary/80 hover:text-foreground"
                >
                  {sort === 'recent' ? 'Sort by value' : 'Sort by recent'}
                </button>
              </div>
            </div>
            {coachIdea && coach && (
              <CoachBanner
                key={`${coach.id}-${coach.event}`}
                coach={coach}
                idea={coachIdea}
                canReview={canReview}
                everyone={me.everyone}
                onReview={() => setReviewing(coachIdea)}
                onBuild={() => navigate(insightsBuildHref(coachIdea))}
                onOpen={() => navigate(`/ideate/${coachIdea.id}`)}
                onDismiss={() => setCoach(null)}
              />
            )}
            <div className="grid gap-4 grid-cols-1 md:grid-cols-2 xl:grid-cols-3">
              {visible.map((idea, i) => (
                <IdeaCard
                  key={idea.id}
                  idea={idea}
                  delay={i * 50}
                  value={values.get(idea.id) ?? 0}
                  onOpen={() => open(idea)}
                  onBuild={() => navigate(insightsBuildHref(idea))}
                  onRename={title => updateIdea(idea.id, { title })}
                  onDuplicate={() => duplicateIdea(idea.id)}
                  onDelete={() => deleteIdea(idea.id)}
                  onSubmit={() => setSubmitting(idea)}
                  onReview={canReview ? () => setReviewing(idea) : undefined}
                  spotlit={pulse?.id === idea.id ? pulse.n : 0}
                />
              ))}
              {visible.length === 0 && (
                <div className="md:col-span-2 xl:col-span-3 flex flex-col items-center rounded-2xl border border-border/80 bg-card studio-sheet py-8 text-center">
                  <img src={ART.empty} alt="" width={200} height={133} className="w-48 rounded-2xl opacity-90" />
                  <p className="text-ui-sm text-muted-foreground mt-3">
                    No matching ideas yet.
                  </p>
                </div>
              )}
            </div>
          </section>
        )}

        <SamplesSection onOpen={id => navigate(`/ideate/${id}`)} />
      </div>
      {submitting && <SubmitDialog idea={ideas.find(i => i.id === submitting.id) ?? submitting} onClose={() => setSubmitting(null)} />}
      {similarGate && (
        <SimilarIdeasGate
          matches={similarGate.matches}
          mode="create"
          currentDraft={{ text: similarGate.text, industry: similarGate.industry }}
          onClose={() => setSimilarGate(null)}
          onContinue={(reasonCode, reasonText) => {
            createFromSeed(similarGate.text, similarGate.industry, {
              action: 'continue_independently',
              reasonCode,
              reasonText,
              similarIdeaIds: similarGate.matches.map(m => m.id),
              matcherVersion: similarGate.matcherVersion,
              fingerprint: similarGate.fingerprint,
              acknowledgedAt: new Date().toISOString(),
            });
            setSimilarGate(null);
          }}
        />
      )}
      {reviewing && (
        <ReviewDialog
          idea={ideas.find(i => i.id === reviewing.id) ?? reviewing}
          onClose={() => setReviewing(null)}
          onDecided={action => spotlight({
            id: reviewing.id,
            event: action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'changes_requested',
            by: me.email,
            self: true,
          })}
          onStartBuild={() => {
            const idea = ideas.find(i => i.id === reviewing.id) ?? reviewing;
            setReviewing(null);
            navigate(insightsBuildHref(idea));
          }}
        />
      )}
    </div>
  );
}

interface IdeaCardProps {
  idea: Idea;
  delay: number;
  onOpen: () => void;
  onRename: (title: string) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onSubmit: () => void;
  onBuild: () => void;
  onReview?: () => void;
  value: number;
  /** Bumps each time the card should draw attention; 0 for no spotlight. */
  spotlit: number;
}

function IdeaCard({ idea, delay, value, onOpen, onRename, onDuplicate, onDelete, onSubmit, onBuild, onReview, spotlit }: IdeaCardProps) {
  const building = isBuilding(idea);
  const later = idea.buildStatus === 'later';
  const reviewApproved = approvedForBuild(idea);
  const canBuild = idea.mode !== 'insights' && !!idea.brief && ((reviewApproved && !building) || (building && later));
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const score = calculateIdeaScore(idea);
  const stepLabel = stepMeta(idea, idea.step).label;
  const status = STATUS[idea.status];
  const StepIcon = STEP_ART[idea.step].icon;

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) { setMenu(false); setConfirmDelete(false); } };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menu]);

  const reviewStatus = idea.review?.status;
  const action: CardAction | null =
    canBuild ? { kind: 'build', label: later ? 'Resume build' : 'Start building', onClick: onBuild }
    : idea.buildTarget === 'technical' && building && reviewApproved ? { kind: 'build', label: 'Move to Idea-to-Build', onClick: onBuild }
    : reviewStatus === 'pending' && onReview ? { kind: 'review', label: 'Review & approve', onClick: onReview }
    : reviewStatus === 'pending' ? { kind: 'waiting', label: `Waiting for review${idea.review?.submittedAt ? ` · ${timeAgo(idea.review.submittedAt)}` : ''}` }
    : reviewStatus === 'changes_requested' || reviewStatus === 'rejected' ? { kind: 'revise', label: 'Revise and resubmit', onClick: onOpen }
    : idea.status === 'committed' && idea.brief && idea.mode !== 'insights' && !reviewApproved ? { kind: 'submit', label: reviewStatus === 'approved' ? 'Resubmit this revision' : 'Submit for approval', onClick: onSubmit }
    : null;
  const tracked = idea.mode !== 'insights' && !!reviewStatus && reviewStatus !== 'draft';

  return (
    <div
      id={`idea-card-${idea.id}`}
      onClick={() => !renaming && onOpen()}
      className={`group relative flex flex-col text-left rounded-2xl border bg-card studio-sheet p-5 cursor-pointer scroll-mt-24 transition-all hover:border-foreground/25 animate-cascade-in ${spotlit ? 'border-[var(--brand-spark)]' : 'border-border/80'}`}
      style={{ animationDelay: `${delay}ms` }}
    >
      {spotlit > 0 && <span key={spotlit} aria-hidden className="pointer-events-none absolute inset-0 rounded-2xl animate-spotlight" />}
      <div className="flex items-start gap-2.5">
        <span
          className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{ backgroundColor: 'var(--brand-spark-soft)', color: 'var(--brand-spark)' }}
          title={`At: ${stepLabel}`}
        >
          <StepIcon className="w-4 h-4" />
        </span>
        {renaming ? (
          <input
            autoFocus
            defaultValue={idea.title}
            onClick={e => e.stopPropagation()}
            onBlur={e => { onRename(e.target.value.trim() || idea.title); setRenaming(false); }}
            onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenaming(false); }}
            className="flex-1 bg-transparent text-ui-base font-semibold outline-none border-b border-primary/50"
          />
        ) : (
          <p className="flex-1 text-ui-base font-semibold text-foreground line-clamp-1 mt-1">{idea.title}</p>
        )}
        <div ref={ref} className="relative" onClick={e => e.stopPropagation()}>
          <button onClick={() => setMenu(m => !m)} className="p-1 rounded-md text-muted-foreground opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-secondary" aria-label="Idea actions">
            <MoreHorizontal className="w-4 h-4" />
          </button>
          {menu && (
            <div className="absolute right-0 top-7 z-20 w-40 rounded-xl border border-border bg-popover p-1 shadow-lg animate-scale-in">
              <MenuItem icon={Pencil} label="Rename" onClick={() => { setRenaming(true); setMenu(false); }} />
              <MenuItem icon={Copy} label="Duplicate" onClick={() => { onDuplicate(); setMenu(false); }} />
              <MenuItem
                icon={Trash2}
                label={confirmDelete ? 'Click to confirm' : 'Delete'}
                danger
                onClick={() => (confirmDelete ? onDelete() : setConfirmDelete(true))}
              />
            </div>
          )}
        </div>
      </div>
      <p className="text-ui-sm text-muted-foreground line-clamp-2 mt-1 min-h-[2.5em]">{idea.spark?.statement ?? idea.seed}</p>
      {(idea.review?.status === 'changes_requested' || idea.review?.status === 'rejected') && idea.review.note && (
        <p className={`mt-2 rounded-lg px-2.5 py-2 text-ui-xs text-muted-foreground line-clamp-2 border-l-2 ${idea.review.status === 'rejected' ? 'bg-red-500/5 border-red-500/60' : 'bg-sky-500/5 border-sky-500/60'}`}>
          <span className="font-semibold text-foreground">{personName(idea.review.reviewer)}:</span> {idea.review.note}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 mt-3">
        {building && later ? (
          <span className="px-2 py-0.5 rounded-full text-ui-2xs font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400">Build later</span>
        ) : idea.buildTarget && building ? (
          <span className="px-2 py-0.5 rounded-full text-ui-2xs font-semibold bg-primary/10 text-primary">Building in {BUILD_TARGET_LABEL[idea.buildTarget]}</span>
        ) : idea.mode === 'insights' ? (
          <span className="px-2 py-0.5 rounded-full text-ui-2xs font-semibold bg-primary/10 text-primary">{idea.lockedAt ? 'Building in Idea-to-Build' : 'Shaping in Idea-to-Build'}</span>
        ) : (
          <span className={`px-2 py-0.5 rounded-full text-ui-2xs font-semibold ${status.cls}`}>{status.label}</span>
        )}
        {needsBuildUpdate(idea) && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-ui-2xs font-semibold bg-sky-500/10 text-sky-600 dark:text-sky-400" title="You changed approved answers. Open the brief to update the build.">
            <History className="w-3 h-3" /> Changes to apply
          </span>
        )}
        {value > 0 && <span className="text-ui-2xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">{money(value)}/yr</span>}
        <span className="min-w-0 flex"><IndustryBadge industry={idea.spark?.industry || idea.industry} catalogKey={idea.spark?.catalogIndustry ?? idea.sourceUseCase?.industry} size="sm" /></span>
        <span className="ml-auto shrink-0 text-ui-2xs text-muted-foreground">{stepLabel} · {timeAgo(idea.updatedAt)}</span>
      </div>
      <div className="flex-1" />
      {(tracked || action) && (
        <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-border/60">
          {tracked && <ApprovalTracker idea={idea} building={building && !later} />}
          {action && <CardActionButton action={action} />}
        </div>
      )}
      <div className="flex items-center gap-3 mt-3">
        <div className="flex-1 min-w-0">
          <SummitTrail steps={ideaProgressSteps(idea, null)} size="xs" {...ideaTrail(idea)} />
        </div>
        <TierBadge total={score.total} size="xs" />
        <span className="shrink-0 text-ui-2xs font-semibold tabular-nums text-foreground" title={score.quality == null ? 'Climb and outcome points. Finish the brief for your quality score.' : undefined}>
          {score.total.toLocaleString()} pts
        </span>
      </div>
    </div>
  );
}

function MenuItem({ icon: Icon, label, onClick, danger }: { icon: typeof Pencil; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-ui-sm hover:bg-secondary ${danger ? 'text-red-400' : 'text-foreground'}`}>
      <Icon className="w-3.5 h-3.5" /> {label}
    </button>
  );
}

interface CardAction { kind: 'build' | 'review' | 'waiting' | 'revise' | 'submit'; label: string; onClick?: () => void }

const ACTION_STYLE: Record<CardAction['kind'], string> = {
  build: 'bg-primary text-primary-foreground shadow-sm hover:opacity-90',
  review: 'bg-amber-500 text-white shadow-sm hover:bg-amber-400 animate-pulse-glow',
  waiting: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 cursor-default',
  revise: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 hover:bg-sky-500/20',
  submit: 'bg-primary/10 text-primary hover:bg-primary/20',
};
const ACTION_ICON = { build: Hammer, review: ShieldCheck, waiting: Clock, revise: Pencil, submit: Send } as const;

/** The one thing to do next with this idea. */
function CardActionButton({ action }: { action: CardAction }) {
  const Icon = ACTION_ICON[action.kind];
  const cls = `ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-ui-xs font-semibold transition-all active:scale-[0.97] ${ACTION_STYLE[action.kind]}`;
  if (!action.onClick) {
    return <span className={cls} title="Building unlocks as soon as an approver signs off. This card updates on its own."><Icon className="w-3.5 h-3.5" /> {action.label}</span>;
  }
  const run = action.onClick;
  return (
    <button onClick={e => { e.stopPropagation(); run(); }} className={cls}>
      <Icon className="w-3.5 h-3.5" /> {action.label}
      {action.kind === 'build' && <ArrowRight className="w-3.5 h-3.5" />}
    </button>
  );
}

interface CoachBannerProps {
  coach: Coach;
  idea: Idea;
  canReview: boolean;
  everyone: boolean;
  onReview: () => void;
  onBuild: () => void;
  onOpen: () => void;
  onDismiss: () => void;
}

/** One sentence about what just happened to an idea, with the next step one click away. */
function CoachBanner({ coach, idea, canReview, everyone, onReview, onBuild, onOpen, onDismiss }: CoachBannerProps) {
  const status = idea.review?.status;
  const by = coach.self ? 'You' : personName(coach.by ?? idea.review?.reviewer);
  const title = `"${idea.title}"`;
  let copy: { icon: typeof Hammer; tone: string; head: string; body: string; cta?: { label: string; run: () => void } };
  if (isApproved(idea)) {
    copy = {
      icon: CheckCircle2, tone: 'border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-600 dark:text-emerald-400',
      head: coach.self ? 'Approved. Ready to build.' : `${by} approved ${title}`,
      body: 'Start the Idea-to-Build project now, or pick it up any time from this card.',
      cta: { label: 'Start building', run: onBuild },
    };
  } else if (status === 'pending') {
    copy = canReview
      ? {
          icon: ShieldCheck, tone: 'border-amber-500/30 bg-amber-500/[0.06] text-amber-600 dark:text-amber-400',
          head: `Submitted ${title} for approval`,
          body: everyone ? "You're an approver, so you can review and approve it right now." : 'You can review it yourself, or leave it for another approver.',
          cta: { label: 'Review & approve', run: onReview },
        }
      : {
          icon: Clock, tone: 'border-amber-500/30 bg-amber-500/[0.06] text-amber-600 dark:text-amber-400',
          head: `Submitted ${title} for approval`,
          body: 'An approver takes it from here. This card updates the moment they decide, so there is no need to refresh.',
        };
  } else if (status === 'changes_requested' || status === 'rejected') {
    copy = {
      icon: RotateCcw, tone: status === 'rejected' ? 'border-red-500/30 bg-red-500/[0.05] text-red-500' : 'border-sky-500/30 bg-sky-500/[0.06] text-sky-600 dark:text-sky-400',
      head: status === 'rejected' ? `${by} did not approve ${title}` : `${by} sent ${title} back with notes`,
      body: idea.review?.note || 'Revise the idea and resubmit it.',
      cta: coach.self ? undefined : { label: 'Revise and resubmit', run: onOpen },
    };
  } else {
    return null;
  }
  const Icon = copy.icon;
  return (
    <div role="status" className={`flex items-start gap-3 rounded-2xl border px-4 py-3 mb-3 animate-slide-up-fade ${copy.tone}`}>
      <Icon className="w-5 h-5 mt-0.5 shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-ui-sm font-semibold text-foreground">{copy.head}</p>
        <p className="text-ui-xs text-muted-foreground mt-0.5 line-clamp-2">{copy.body}</p>
      </div>
      {copy.cta && (
        <button onClick={copy.cta.run} className="shrink-0 self-center inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-foreground text-background text-ui-xs font-semibold hover:opacity-90 active:scale-[0.97]">
          {copy.cta.label} <ArrowRight className="w-3.5 h-3.5" />
        </button>
      )}
      <button onClick={onDismiss} className="shrink-0 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary/60" aria-label="Dismiss">
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

/** Finished examples, one per featured industry, to show what a complete idea looks like. */
function SamplesSection({ onOpen }: { onOpen: (id: string) => void }) {
  return (
    <section className="pt-4" aria-labelledby="ideate-samples">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-4">
        <h2 id="ideate-samples" className="flex items-center gap-2 text-ui-lg font-semibold tracking-tight text-foreground">
          <BookOpenCheck className="w-4 h-4" style={{ color: 'var(--brand-spark)' }} /> Samples
        </h2>
        <p className="text-ui-sm text-muted-foreground">Finished ideas from the use case library. Walk through every step, or make one yours.</p>
      </div>
      <div className="grid gap-4 grid-cols-1 md:grid-cols-2 xl:grid-cols-3">
        {SAMPLES.map((sample, i) => <SampleCard key={sample.id} sample={sample} delay={i * 60} onOpen={() => onOpen(sample.id)} />)}
      </div>
    </section>
  );
}

function SampleCard({ sample, delay, onOpen }: { sample: Idea; delay: number; onOpen: () => void }) {
  const shape = chosenShape(sample);
  const figures = caseFigures(sample);
  return (
    <div
      role="link"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={e => { if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(); }}
      className="group flex flex-col min-w-0 rounded-2xl border border-border/80 bg-card studio-sheet p-5 cursor-pointer transition-all hover:border-foreground/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/20 animate-cascade-in"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex items-center gap-2 min-w-0">
        <IndustryBadge industry={sample.industry} catalogKey={sample.sourceUseCase?.industry} />
        <span className="ml-auto shrink-0 text-ui-2xs text-muted-foreground">All {stepsOf(sample).length} steps</span>
      </div>
      <p className="text-ui-base font-semibold text-foreground mt-3 leading-snug">{sample.title}</p>
      <p className="text-ui-sm text-muted-foreground line-clamp-3 mt-1">{sample.spark?.statement}</p>
      {sample.sourceUseCase && <p className="text-ui-2xs text-muted-foreground/80 mt-2 truncate">From {sample.sourceUseCase.label}</p>}
      {shape && (
        <div className="mt-3 space-y-1.5">
          <p className="text-ui-2xs text-muted-foreground"><span className="text-foreground/80 font-medium">{shape.title}</span> builds</p>
          <SurfaceChips surfaces={shapeBuild(shape).visible} size="sm" />
        </div>
      )}
      <div className="flex-1" />
      <div className="flex items-center gap-2 mt-4 pt-3 border-t border-border/60">
        {figures && <span className="text-ui-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">~{money(figures.value.expected)}/yr</span>}
        <span
          className="ml-auto inline-flex items-center gap-1 text-ui-xs font-medium group-hover:underline"
          style={{ color: 'var(--brand-spark)' }}
        >
          View <ArrowRight className="w-3.5 h-3.5" />
        </span>
        <span onClick={e => e.stopPropagation()}><MakeItMineButton idea={sample} size="sm" /></span>
      </div>
    </div>
  );
}
