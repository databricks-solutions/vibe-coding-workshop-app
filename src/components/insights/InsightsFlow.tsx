import { Component, Suspense, lazy, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { Hammer } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { ASSISTANT_CATALOG } from '../../constants/codingAssistants';
import { WORKSHOP_LEVELS } from '../../constants/workflowSections';
import {
  BusinessCaseSheet, JourneyProgress, JourneyScreen, REVIEW_IDEA_EVENT, SHAPE_KINDS, answerFor, buildLines, caseFigures, chosenShape,
  collectAffectedSystems, collectConstraints, matchingContext, money, questionRequirements,
  PageLoader, needsBuildUpdate, placedLeaf, seedFromUseCase, useEnabledAddOns, useIdeaCelebrations, useIdeas,
  type Idea, type ReviewIdeaDetail, type StepKey,
} from '../journeykit';
import { composeBrief, fitName, parseBrief, toSlug, type DataSource, type IdeaBrief } from './brief';
import type { ModelHint } from './blueprint/industryMap';
import type { BlueprintChoice, SourceChoice } from './blueprint/types';
import { sourceKey, sourcesIn } from './sources/sourcesApi';
import { INDUSTRY_IDEAS } from './journey';
import { assessPortfolioPriority } from './priorityAssessment';
import { ADD_ON_LABEL, addOnAvailable, defaultAddOns, momentsFor, normalizeAddOns, offeredAddOns, requiredAddOns, tagsFor, useTagAvailability, type AddOn } from './recipes';
import { insightsPhases, type InsightsStage } from './progress';
import { reviewTarget } from './reviewTarget';
import { insightsIndustryFor } from './usecases/useCaseApi';
import { DataScreen } from './screens/DataScreen';
import { IdeaLockedScreen } from './screens/IdeaLockedScreen';
import { IdeaStage } from './screens/IdeaStage';
import { LaunchScreen } from './screens/LaunchScreen';
import { NoticeScreen } from './screens/NoticeScreen';
import { ReadyScreen } from './screens/ReadyScreen';
import { StartScreen } from './screens/StartScreen';
import { InsightsStudio } from './studio/InsightsStudio';
import type { InsightsFlowProps, WorkspaceLinks } from './types';

const BlueprintScreen = lazy(() => import('./blueprint/BlueprintScreen'));
const SourceScreen = lazy(() => import('./sources/SourceScreen'));

const DATA_LABELS: Record<DataSource, string> = {
  existing: 'data already in Databricks',
  upload: 'sample data built from your schema definition CSV',
  sample: 'synthetic sample data generated from your idea',
  blueprint: 'an industry data model',
};

class InsightsErrorBoundary extends Component<{ children: ReactNode; onSwitchToTechnical: () => void }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('[Insights] crashed:', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <NoticeScreen
        title="Idea-to-Build hit a snag"
        body="Your progress is saved in your project. Try again, or carry on in the Technical view."
        primaryLabel="Try again"
        onPrimary={() => this.setState({ error: null })}
        onSwitchToTechnical={this.props.onSwitchToTechnical}
      />
    );
  }
}

/** Keeps a blueprint failure inside its own step; the rest of onboarding stays usable. */
class BlueprintBoundary extends Component<{ children: ReactNode; onBack: () => void; onSwitchToTechnical: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.error('[Insights] blueprint step crashed:', error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <NoticeScreen
        title="The industry model could not be shown"
        body="Nothing was changed. Go back and pick another way to bring in your data."
        primaryLabel="Back to data options"
        onPrimary={this.props.onBack}
        onSwitchToTechnical={this.props.onSwitchToTechnical}
      />
    );
  }
}

function useWorkspaceLinks(): WorkspaceLinks {
  const [links, setLinks] = useState<WorkspaceLinks>({});
  useEffect(() => {
    let cancelled = false;
    apiClient.getWorkshopParametersDict()
      .then(dict => {
        if (cancelled) return;
        const raw = (dict?.workspace_url || '').trim();
        if (!raw) return;
        const base = raw.endsWith('/') ? raw : `${raw}/`;
        const org = (dict?.workspace_org_id || '').trim();
        const q = org ? `?o=${org}` : '';
        setLinks({ home: `${base}${q}`, genie: `${base}genie${q}`, dashboards: `${base}sql/dashboards${q}` });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  return links;
}

/** The shaped idea as the labelled lines the build prompts read. */
function ideaBriefOf(idea: Idea): IdeaBrief {
  const shape = chosenShape(idea);
  const figures = caseFigures(idea);
  const who = placedLeaf(idea)?.personas ?? idea.useCaseContext?.personas.map(p => p.name) ?? [];
  const notDoingRaw = answerFor(idea, 'scope');
  const notDoing = notDoingRaw ? notDoingRaw.split(';').map(s => s.trim()).filter(Boolean) : undefined;
  const constraints = collectConstraints(idea);
  const affectedSystems = collectAffectedSystems(idea);
  return {
    headline: idea.title,
    priorityTest: idea.priorityTest,
    problem: idea.spark?.statement,
    who: answerFor(idea, 'user') ?? who.join(', '),
    action: answerFor(idea, 'functional'),
    trigger: answerFor(idea, 'trigger'),
    questionRequirements: questionRequirements(idea),
    decisionGrain: idea.spark?.primaryEntity,
    affectedSystems: affectedSystems.length ? affectedSystems : undefined,
    constraints: constraints.length ? constraints : undefined,
    metric: answerFor(idea, 'business'),
    approach: shape ? [`${shape.title} (${SHAPE_KINDS[shape.kind].label}): ${shape.value}`, ...buildLines(shape)].join('. ') : undefined,
    notDoing: notDoing?.length ? notDoing : undefined,
    pilotSuccess: idea.summary?.pilotSuccess,
    killCriterion: idea.summary?.killCriterion,
    value: figures ? `about ${money(figures.value.expected)} a year from ${figures.driverLabel.toLowerCase()}` : undefined,
    origin: idea.sourceUseCase ? `the approved use case "${idea.sourceUseCase.label}"` : 'their own idea',
  };
}

function industryIdOf(idea: Idea | undefined, fallback: string): string {
  if (!idea) return fallback;
  if (idea.sourceUseCase) return insightsIndustryFor(idea.sourceUseCase.industry) || fallback;
  return INDUSTRY_IDEAS.find(i => i.label === idea.industry)?.id
    || insightsIndustryFor(idea.spark?.catalogIndustry ?? '')
    || fallback;
}

function InsightsFlowInner(props: InsightsFlowProps) {
  const navigate = useNavigate();
  const {
    sessionId, isSessionLoaded, readOnly, currentUser, workshopLevel, codingAssistant, onWorkspaceChange,
    selectedIndustry, selectedIndustryLabel, selectedUseCase, selectedUseCaseLabel, customUseCaseLabel, customDescription,
    stepPrompts, completedSteps, skippedSteps, onStepPromptGenerated, onCompletedStepsChange, onSkippedStepsChange, onStart, onNewSession, onSwitchToTechnical,
  } = props;

  const links = useWorkspaceLinks();
  const parsed = useMemo(() => parseBrief(customDescription || stepPrompts[1] || ''), [customDescription, stepPrompts]);
  const { ideas, createIdea, updateIdea } = useIdeas();

  const [stage, setStage] = useState<InsightsStage>('start');
  const [ideaId, setIdeaId] = useState<string | null>(null);
  const [lockSeen, setLockSeen] = useState<string | undefined>();
  const [startIndustry, setStartIndustry] = useState('');
  const [dataSource, setDataSource] = useState<DataSource | null>(null);
  const [dataLocation, setDataLocation] = useState('');
  const [includeUncertified, setIncludeUncertified] = useState(false);
  const [blueprint, setBlueprint] = useState<BlueprintChoice | null>(null);
  const [source, setSource] = useState<SourceChoice | null>(null);
  const [preferredSlug, setPreferredSlug] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [launching, setLaunching] = useState(false);
  const [seededFor, setSeededFor] = useState<string | null | undefined>(undefined);
  const [caseOpen, setCaseOpen] = useState(false);
  // Looking back at the idea behind a build, or choosing to keep a build its idea has moved on from.
  const [reviewing, setReviewing] = useState(false);
  const [keepCurrent, setKeepCurrent] = useState(false);
  const [retryData, setRetryData] = useState(false);
  // Add-ons picked on the plan screen; null follows the idea's approach.
  const [addOnChoice, setAddOnChoice] = useState<AddOn[] | null>(null);
  const enabledAddOns = useEnabledAddOns();
  const availability = useTagAvailability();

  const idea = ideaId ? ideas.find(i => i.id === ideaId) : undefined;

  // Each project starts from its linked idea, if it has one. A project created from
  // an unlinked idea keeps it, so starting the build never loses your place.
  if (isSessionLoaded && seededFor !== sessionId) {
    setSeededFor(sessionId);
    setRetryData(false);
    setReviewing(false);
    setKeepCurrent(false);
    setAddOnChoice(null);
    const carried = idea && !idea.sessionId ? idea : undefined;
    if (!carried) {
      const linked = sessionId ? ideas.find(i => (i.mode === 'insights' || i.buildTarget === 'insights') && i.sessionId === sessionId) : undefined;
      const draft = linked?.setupDraft;
      setIdeaId(linked?.id ?? null);
      setLockSeen(linked?.lockedAt);
      setStage(linked ? (linked.lockedAt ? (linked.buildStage === 'data' ? 'data' : 'locked') : 'idea') : 'start');
      setDataSource(draft?.dataSource ?? (parsed.questions.length ? parsed.dataSource : null));
      setDataLocation(draft?.dataLocation ?? parsed.dataLocation);
      setBlueprint((draft?.blueprint as BlueprintChoice | null | undefined) ?? parsed.blueprint);
      setSource((draft?.source as SourceChoice | null | undefined) ?? parsed.source);
      setPreferredSlug(draft?.preferredSlug ?? null);
      setIncludeUncertified(draft?.includeUncertified ?? parsed.includeUncertified);
      setName(draft?.name ?? fitName(linked?.title ?? (parsed.questions.length ? (customUseCaseLabel || selectedUseCaseLabel) : '')));
      setAddOnChoice((draft?.addOns as AddOn[] | null | undefined) ?? null);
      setStartIndustry(INDUSTRY_IDEAS.find(i => i.label === selectedIndustryLabel)?.id ?? insightsIndustryFor(selectedIndustry));
    }
  }

  // Locking the brief hands the idea to the build.
  if (stage === 'idea' && idea?.lockedAt && idea.lockedAt !== lockSeen) {
    setLockSeen(idea.lockedAt);
    setName(fitName(idea.title));
    setStage('locked');
  }
  // Building needs a locked idea; editing one sends you back to finish it.
  if ((stage === 'locked' || stage === 'data' || stage === 'blueprint' || stage === 'source' || stage === 'ready') && !idea?.lockedAt) {
    setStage(idea ? 'idea' : 'start');
  }

  useEffect(() => {
    if (idea && !idea.sessionId && sessionId && !readOnly) updateIdea(idea.id, { sessionId });
  }, [idea, sessionId, readOnly, updateIdea]);

  useEffect(() => {
    if (!idea?.lockedAt || readOnly || stage === 'idea' || stage === 'start') return;
    const next = {
      dataSource,
      dataLocation,
      includeUncertified,
      blueprint,
      source,
      preferredSlug,
      name,
      addOns: addOnChoice,
    };
    const prior = idea.setupDraft;
    const comparable = prior && {
      dataSource: prior.dataSource,
      dataLocation: prior.dataLocation,
      includeUncertified: prior.includeUncertified,
      blueprint: prior.blueprint,
      source: prior.source,
      preferredSlug: prior.preferredSlug,
      name: prior.name,
      addOns: prior.addOns,
    };
    if (JSON.stringify(comparable) === JSON.stringify(next)) return;
    updateIdea(idea.id, { setupDraft: { ...next, updatedAt: new Date().toISOString() } });
  }, [addOnChoice, blueprint, dataLocation, dataSource, idea, includeUncertified, name, preferredSlug, readOnly, source, stage, updateIdea]);

  useEffect(() => {
    document.querySelector('main .overflow-auto')?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [stage, launching, reviewing]);

  useEffect(() => {
    const onReview = (e: Event) => {
      const detail = (e as CustomEvent<ReviewIdeaDetail>).detail;
      if (!detail || !idea || detail.ideaId !== idea.id) return;
      e.preventDefault();
      setReviewing(true);
      setKeepCurrent(false);
      setLockSeen(idea.lockedAt);
      setStage(reviewTarget(detail.to, idea.lockedAt));
    };
    window.addEventListener(REVIEW_IDEA_EVENT, onReview);
    return () => window.removeEventListener(REVIEW_IDEA_EVENT, onReview);
  }, [idea]);

  const isGeniePath = workshopLevel === 'genie-accelerator';
  const sessionName = customUseCaseLabel || selectedUseCaseLabel;
  // The project's set-up only belongs to its linked idea if this idea did it. A project
  // reused from something else (another idea, an older use case) resumes at the data step.
  const builtFromIdea = !idea
    || idea.buildStage === 'studio'
    || (parsed.ideaHeadline ? parsed.ideaHeadline === idea.title.replace(/\s+/g, ' ').trim() : fitName(idea.title) === sessionName);
  const ready = isGeniePath && completedSteps.has(1) && !!selectedUseCase && builtFromIdea;
  const updatePending = ready && !!idea?.lockedAt && needsBuildUpdate(idea) && !keepCurrent;
  const showStudio = ready && (readOnly || (!reviewing && !updatePending));

  // Projects set up before builds were tracked are recognised once, so renaming the idea later cannot unlink them.
  useEffect(() => {
    if (ready && idea && idea.buildStage !== 'studio' && !readOnly) updateIdea(idea.id, { buildStage: 'studio', builtRevision: idea.revision ?? 0 });
  }, [ready, idea, readOnly, updateIdea]);
  const builtElsewhere = !isGeniePath && Array.from(completedSteps).some(s => s >= 2);
  const assistantName = ASSISTANT_CATALOG.find(a => a.id === codingAssistant)?.name ?? 'Genie Code';

  const questions = idea?.genieQuestions ?? [];
  const useCase = idea?.sourceUseCase ?? null;
  const industryId = industryIdOf(idea, startIndustry);
  const ideaText = useMemo(() => matchingContext(idea), [idea]);
  const modelHint: ModelHint = {
    industryId,
    industry: idea?.spark?.industry || idea?.sourceUseCase?.industryLabel,
    text: [ideaText, ...questions].filter(Boolean).join('\n'),
  };
  // A different table scope is a different scan, so an earlier exploration no longer applies.
  const setCertifiedOnly = (on: boolean) => {
    if (on === !includeUncertified) return;
    setIncludeUncertified(!on);
    setSource(null);
  };
  const usingBlueprint = dataSource === 'blueprint';
  const pickedSources = dataSource === 'existing' ? sourcesIn(dataLocation) : [];
  const exploringTables = pickedSources.length > 0;
  // An earlier exploration only counts while the data step still points at the same sources.
  const usingSource = exploringTables && !!source && sourceKey(source.sources) === sourceKey(pickedSources);
  const required = requiredAddOns(idea);
  const optionalOffered = offeredAddOns(idea, enabledAddOns)
    .filter(a => !required.includes(a) && addOnAvailable(a, availability));
  const offered = normalizeAddOns([...required, ...optionalOffered]);
  const chosenAddOns = normalizeAddOns([
    ...required,
    ...(addOnChoice ?? defaultAddOns(idea, enabledAddOns)).filter(a => offered.includes(a)),
  ]);
  const missingRequired = availability.loaded ? required.filter(a => !addOnAvailable(a, availability)) : [];
  const requiredBuildChecking = required.length > 0 && !availability.loaded;
  const requiredBuildBlocker = availability.loaded && missingRequired.length > 0
    ? `The ${ADD_ON_LABEL[missingRequired[0]].title.toLowerCase()} build steps are not available for Genie Code. Required prompts: ${tagsFor(missingRequired[0]).join(', ')}.`
    : null;
  const toggleAddOn = (a: AddOn) => setAddOnChoice(chosenAddOns.includes(a) ? chosenAddOns.filter(x => x !== a) : [...chosenAddOns, a]);
  const effectiveBuiltAddOns = normalizeAddOns([...required, ...parsed.addOns]);
  const builtMoments = momentsFor(effectiveBuiltAddOns);
  const priority = idea ? assessPortfolioPriority(idea) : null;
  const portfolio = priority ? [priority] : [];

  const phases = (viewStep?: StepKey | null) => insightsPhases({ stage, idea, viewStep, blueprint: usingBlueprint, tables: exploringTables });
  const openPhase = (key: string) => {
    if (!idea) return;
    setKeepCurrent(false);
    if (ready) setReviewing(true);
    if (key === 'idea') {
      setLockSeen(idea.lockedAt);
      setStage('idea');
    } else if (key === 'data') {
      setStage('data');
    } else if (key === 'model') {
      setStage(usingBlueprint ? 'blueprint' : exploringTables ? 'source' : 'data');
    } else if (key === 'plan') {
      setStage('ready');
    }
  };
  const progress = <JourneyProgress phases={phases()} onSelectPhase={openPhase} trailing="then 4 build chapters" />;

  const openIdea = (next: Idea) => {
    setAddOnChoice(null);
    setIdeaId(next.id);
    setLockSeen(undefined);
    setStage('idea');
  };

  const leaveIdea = () => {
    setIdeaId(null);
    setStage('start');
  };

  const editIdea = (step?: StepKey) => {
    if (step && idea && !readOnly) updateIdea(idea.id, { step });
    setLockSeen(idea?.lockedAt);
    setStage('idea');
    if (ready) setReviewing(true);
  };
  const celebrationOverlay = useIdeaCelebrations(idea, { readOnly, onRaise: editIdea });

  const backToBuild = () => {
    setRetryData(false);
    setReviewing(false);
    setKeepCurrent(true);
  };

  const backToBuildButton = (
    <button onClick={backToBuild} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-ui-sm font-medium text-primary hover:bg-primary/10 transition-colors">
      <Hammer className="w-4 h-4" /> <span className="sr-only sm:not-sr-only">Back to the build</span>
    </button>
  );

  const openCase = idea?.brief ? () => setCaseOpen(true) : undefined;

  const start = () => {
    if (!dataSource || readOnly || !idea) return;
    const industry = INDUSTRY_IDEAS.find(i => i.id === industryId);
    const finalName = fitName(name) || fitName(idea.title) || 'My Genie';
    const useBlueprint = dataSource === 'blueprint' && blueprint;
    onStart({
      industry: useCase?.industry ?? industry?.id ?? 'general',
      industryLabel: useCase?.industryLabel ?? industry?.label ?? 'General',
      useCase: useCase?.useCase ?? (toSlug(finalName) || 'insights_genie'),
      useCaseLabel: finalName,
      resetPrompts: retryData,
      description: composeBrief({
        name: finalName,
        industryLabel: industry?.label ?? (useBlueprint ? blueprint.label : ''),
        questions,
        dataSource: useBlueprint ? 'blueprint' : dataSource === 'blueprint' ? 'existing' : dataSource,
        dataLocation: useBlueprint ? blueprint.catalog : dataLocation.trim(),
        blueprint: useBlueprint ? blueprint : null,
        source: usingSource ? source : null,
        useCase,
        idea: ideaBriefOf(idea),
        addOns: chosenAddOns,
        includeUncertified,
      }),
    });
    markBuilt(idea, 'Set up the build');
    setReviewing(false);
    setKeepCurrent(false);
    setLaunching(true);
  };

  const markBuilt = (built: Idea, note: string) => updateIdea(built.id, i => ({
    buildStage: 'studio',
    builtRevision: i.revision ?? 0,
    decisions: [...i.decisions, { at: new Date().toISOString(), text: note }],
  }));

  /** Rewrites the project's brief from the idea's latest answers, keeping its data choices. */
  const updateBuild = () => {
    if (readOnly || !idea) return;
    const finalName = fitName(idea.title) || sessionName;
    onStart({
      industry: selectedIndustry,
      industryLabel: selectedIndustryLabel,
      useCase: selectedUseCase,
      useCaseLabel: finalName,
      description: composeBrief({
        name: finalName,
        industryLabel: INDUSTRY_IDEAS.find(i => i.id === industryId)?.label ?? parsed.blueprint?.label ?? '',
        questions,
        dataSource: parsed.dataSource,
        dataLocation: parsed.dataLocation,
        blueprint: parsed.blueprint,
        source: parsed.source,
        useCase,
        idea: ideaBriefOf(idea),
        addOns: effectiveBuiltAddOns,
        includeUncertified: parsed.includeUncertified,
      }),
      resetPrompts: true,
    });
    markBuilt(idea, 'Updated the build with the latest answers');
    setName(finalName);
    setReviewing(false);
    setKeepCurrent(false);
  };

  let content: ReactNode;
  let key: string;

  if (!isSessionLoaded) {
    key = 'loading';
    // App's session overlay is the loading indicator here.
    content = <div className="min-h-[50vh]" />;
  } else if (launching) {
    key = 'launch';
    content = <LaunchScreen name={name} onDone={() => setLaunching(false)} />;
  } else if (builtElsewhere) {
    key = 'elsewhere';
    const levelLabel = WORKSHOP_LEVELS[workshopLevel]?.label ?? 'another path';
    content = (
      <NoticeScreen
        title="This project lives in the Technical view"
        body={`It is set up for the ${levelLabel} path and already has progress. Idea-to-Build creates Genie spaces and dashboards on existing data, so it works best as a fresh project.`}
        primaryLabel={readOnly ? undefined : 'Start a new Idea-to-Build project'}
        onPrimary={readOnly ? undefined : onNewSession}
        onSwitchToTechnical={onSwitchToTechnical}
      />
    );
  } else if (showStudio) {
    key = 'studio';
    content = (
      <InsightsStudio
        name={idea ? fitName(idea.title) || sessionName : sessionName}
        questions={parsed.questions}
        priorityTest={parsed.priorityTest}
        retryData={retryData}
        onChangeData={idea?.lockedAt && !needsBuildUpdate(idea) && !readOnly ? () => {
          setRetryData(true);
          openPhase('data');
        } : undefined}
        dataSource={parsed.dataSource}
        blueprint={parsed.blueprint}
        moments={builtMoments}
        addOns={effectiveBuiltAddOns}
        industry={selectedIndustry}
        useCase={selectedUseCase}
        sessionId={sessionId}
        currentUser={currentUser}
        codingAssistant={codingAssistant}
        assistantName={assistantName}
        links={links}
        readOnly={readOnly}
        stepPrompts={stepPrompts}
        completedSteps={completedSteps}
        skippedSteps={skippedSteps}
        onStepPromptGenerated={onStepPromptGenerated}
        onCompletedStepsChange={onCompletedStepsChange}
        onSkippedStepsChange={onSkippedStepsChange}
        onSwitchToTechnical={onSwitchToTechnical}
      />
    );
  } else if (readOnly) {
    key = 'readonly';
    content = (
      <NoticeScreen
        title="Nothing to show here yet"
        body="This shared project has not been started in Idea-to-Build. You can still look around in the Technical view."
        onSwitchToTechnical={onSwitchToTechnical}
      />
    );
  } else if (stage === 'start' || !idea) {
    key = 'start';
    content = (
      <JourneyScreen progress={progress}>
        <StartScreen
          industryId={startIndustry}
          onIndustryChange={setStartIndustry}
          replacingExisting={completedSteps.has(1)}
          onApproved={(uc, qs, preview) => openIdea(seedFromUseCase(createIdea, {
            uc,
            context: { summary: preview.summary, personas: preview.personas, entities: preview.entities, capabilities: preview.capabilities, valueProfile: preview.valueProfile ?? null },
            questions: qs,
            sessionId,
          }))}
          onOwn={(text, overlapDecision) => {
            const created = createIdea(text, INDUSTRY_IDEAS.find(i => i.id === startIndustry)?.label ?? '', {
              mode: 'insights',
              sessionId,
              startPath: 'own',
            });
            if (overlapDecision) updateIdea(created.id, {
              overlapDecision,
              decisions: [...created.decisions, { at: new Date().toISOString(), text: 'Continued independently after reviewing related ideas' }],
            });
            openIdea(created);
          }}
        />
      </JourneyScreen>
    );
  } else if (stage === 'idea') {
    key = `idea-${idea.id}`;
    content = (
      <IdeaStage
        key={idea.id}
        ideaId={idea.id}
        industryId={industryId}
        tools={ready ? backToBuildButton : undefined}
        onBackFromFirst={idea.approved.length === 0 ? leaveIdea : undefined}
        onChangeUseCase={leaveIdea}
        onContinueAfterBrief={() => setStage('data')}
      />
    );
  } else if (stage === 'locked') {
    key = 'locked';
    content = (
      <JourneyScreen width="embedded" progress={progress}>
        <IdeaLockedScreen
          idea={idea}
          readOnly={readOnly}
          onEdit={editIdea}
          onOpenCase={openCase}
          onNext={() => {
            if (idea && !readOnly && idea.buildStage !== 'studio') updateIdea(idea.id, { buildStage: 'data' });
            setStage('data');
          }}
          build={ready ? { changed: needsBuildUpdate(idea), onUpdate: updateBuild, onOpen: backToBuild } : undefined}
        />
      </JourneyScreen>
    );
  } else if (stage === 'data') {
    key = 'data';
    content = (
      <DataScreen
        hint={modelHint}
        value={dataSource}
        location={dataLocation}
        constraints={idea ? collectConstraints(idea) : undefined}
        progress={progress}
        onChange={setDataSource}
        onLocationChange={setDataLocation}
        certifiedOnly={!includeUncertified}
        onCertifiedOnlyChange={setCertifiedOnly}
        tools={ready ? backToBuildButton : undefined}
        onBack={() => setStage('locked')}
        onOpenInstalled={slug => {
          setDataSource('blueprint');
          setPreferredSlug(slug);
          if (blueprint && blueprint.slug !== slug) setBlueprint(null);
          setStage('blueprint');
        }}
        onNext={() => {
          if (dataSource === 'blueprint') {
            setStage('blueprint');
            return;
          }
          if (exploringTables) {
            setStage('source');
            return;
          }
          if (!name.trim()) setName(fitName(idea.title));
          setStage('ready');
        }}
      />
    );
  } else if (stage === 'source') {
    key = 'source';
    content = (
      <BlueprintBoundary onBack={() => setStage('data')} onSwitchToTechnical={onSwitchToTechnical}>
        <Suspense fallback={<PageLoader label="Loading your tables…" />}>
          <SourceScreen
            questions={questions}
            priorityQuestion={idea?.priorityTest?.question}
            context={ideaText}
            sources={pickedSources}
            initialChoice={source}
            certifiedOnly={!includeUncertified}
            onCertifiedOnlyChange={setCertifiedOnly}
            progress={progress}
            onSourcesChange={s => setDataLocation(s.join(', '))}
            onBack={() => setStage('data')}
            onNext={choice => {
              setSource(choice);
              if (!name.trim()) setName(fitName(idea.title));
              setStage('ready');
            }}
          />
        </Suspense>
      </BlueprintBoundary>
    );
  } else if (stage === 'blueprint') {
    key = 'blueprint';
    content = (
      <BlueprintBoundary onBack={() => setStage('data')} onSwitchToTechnical={onSwitchToTechnical}>
        <Suspense fallback={<PageLoader label="Loading the industry model…" />}>
          <BlueprintScreen
            questions={questions}
            priorityQuestion={idea?.priorityTest?.question}
            initialSlug={preferredSlug}
            hint={modelHint}
            context={ideaText}
            initialChoice={blueprint}
            progress={progress}
            onBack={() => setStage('data')}
            onNext={choice => {
              setBlueprint(choice);
              if (!name.trim()) setName(fitName(idea.title || `${choice.label} Genie`));
              setStage('ready');
            }}
          />
        </Suspense>
      </BlueprintBoundary>
    );
  } else {
    key = 'ready';
    const shape = chosenShape(idea);
    content = (
      <ReadyScreen
        progress={progress}
        idea={{ headline: idea.title, problem: idea.spark?.statement, approach: shape ? { label: shape.title, kind: shape.kind } : undefined }}
        onEditIdea={() => editIdea()}
        onOpenCase={openCase}
        name={name}
        onNameChange={setName}
        retryData={retryData}
        questionCount={questions.length}
        dataLabel={usingBlueprint && blueprint
          ? `the ${blueprint.label} industry data model`
          : usingSource && source
            ? `${source.certified ? 'approved ' : ''}tables in ${source.sources.join(', ')}`
            : DATA_LABELS[dataSource && dataSource !== 'blueprint' ? dataSource : 'existing']}
        blueprint={usingBlueprint ? blueprint : null}
        useCase={useCase}
        onBack={() => setStage(usingBlueprint ? 'blueprint' : 'data')}
        onStart={start}
        readOnly={readOnly}
        moments={momentsFor(chosenAddOns)}
        offeredAddOns={offered}
        requiredAddOns={required}
        addOns={chosenAddOns}
        onToggleAddOn={toggleAddOn}
        buildChecking={requiredBuildChecking}
        buildBlocker={requiredBuildBlocker}
        priority={priority}
        portfolio={portfolio}
        onImproveValue={() => editIdea('impact')}
        onImproveFeasibility={() => setStage(usingBlueprint ? 'blueprint' : exploringTables ? 'source' : 'data')}
        onOpenPriorityIdea={targetId => navigate(`/ideate/view/${encodeURIComponent(targetId)}`)}
      />
    );
  }

  // Use the screen actually shown: a restored build can still have stage === 'start'.
  const phase = key === 'studio' ? 'build' : key.startsWith('idea-') ? 'idea'
    : ['start', 'elsewhere', 'readonly', 'loading'].includes(key) ? null : 'setup';
  const completed = builtMoments.filter(m => completedSteps.has(m.step) || skippedSteps.has(m.step)).length;
  const total = builtMoments.length;
  useLayoutEffect(() => {
    if (isSessionLoaded) onWorkspaceChange(phase ? { phase, completed, total } : null);
  }, [onWorkspaceChange, isSessionLoaded, phase, completed, total]);
  useLayoutEffect(() => () => onWorkspaceChange(null), [onWorkspaceChange]);

  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={key} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="pb-4">
          {content}
        </motion.div>
      </AnimatePresence>
      {caseOpen && idea && (
        <BusinessCaseSheet ideaId={idea.id} onClose={() => setCaseOpen(false)} onAddNumbers={() => { setCaseOpen(false); editIdea(); }} />
      )}
      {celebrationOverlay}
    </>
  );
}

export default function InsightsFlow(props: InsightsFlowProps) {
  return (
    <MotionConfig reducedMotion="user">
      <InsightsErrorBoundary onSwitchToTechnical={props.onSwitchToTechnical}>
        <InsightsFlowInner {...props} />
      </InsightsErrorBoundary>
    </MotionConfig>
  );
}
