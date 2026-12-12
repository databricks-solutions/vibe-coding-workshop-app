import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Compass,
  Copy,
  Database,
  ExternalLink,
  FileCode2,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Upload,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { apiClient, type BuildStepGuide, type ImageMetadata } from '../../api/client';
import {
  isStepRequired,
  type WorkflowSection,
  type WorkflowStep,
  type WorkshopLevel,
} from '../../constants/workflowSections';
import { getPreviousOutputsForStep, type GoldTableTarget } from '../../utils/stepPreviousOutputs';
import { deriveSchemaName, deriveUserPrefix, slugify } from '../../utils/naming';
import { STEP_21_TRUNCATED_PLAN_NOTICE } from '../../utils/truncationFlag';
import { useSkillBlueprint } from '../../hooks/useSkillBlueprint';
import { TruncationWarningBanner } from '../TruncationWarningBanner';
import { LakehouseParamsEditor } from '../LakehouseParamsEditor';
import { CsvUploadPanel } from '../CsvUploadPanel';
import { GoldTableTargetEditor } from '../GoldTableTargetEditor';
import { AgentToolInputsEditor } from '../AgentToolInputsEditor';
import { MarkdownContent } from '../MarkdownContent';
import { ImageGallery } from '../ImageGallery';
import { ExpandableOutputModal } from '../ExpandableOutputModal';
import { VerificationLinks } from '../VerificationLinks';
import { SkillBlueprintTab, SkillBlueprintFullScreenModal } from '../SkillBlueprintTab';
import {
  CONFIRM_GATES,
  assistantDisplayName,
  buildVerificationPrompt,
  unresolvedParams,
  videoForStep,
  type StepModeIconKey,
  type StepModeOption,
} from './focusBridge';
import { StepVideoCard } from './StepVideoCard';

const STEP_MODE_ICONS: Record<StepModeIconKey, LucideIcon> = {
  database: Database,
  sparkles: Sparkles,
  upload: Upload,
  copy: Copy,
  file: FileCode2,
  'bar-chart': BarChart3,
};

export type PromptingMode = 'help' | 'self';

const guideMemoryCache = new Map<string, BuildStepGuide>();

function hashString(input: string): string {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return String(h >>> 0);
}

function realEmail(user?: string): string | undefined {
  return user && user.includes('@') && user !== 'user@databricks.com' ? user : undefined;
}

function derivedNamesHint(user: string | undefined, project: string): string {
  const snake = slugify(project || '') || 'vibe_coding';
  const prefix = deriveUserPrefix(realEmail(user) || '');
  return `app ${prefix.replace(/_/g, '-')}-${snake.replace(/_/g, '-')}, schema prefix ${prefix}_${snake}`;
}

function readCachedGuide(cacheKey: string | null): BuildStepGuide | null {
  if (!cacheKey) return null;
  const fromMem = guideMemoryCache.get(cacheKey);
  if (fromMem) return fromMem;
  try {
    const fromStorage = window.sessionStorage.getItem(`v2v.guide.${cacheKey}`);
    if (fromStorage) {
      const parsed = JSON.parse(fromStorage) as BuildStepGuide;
      guideMemoryCache.set(cacheKey, parsed);
      return parsed;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function useStepGuide(
  cacheKey: string | null,
  payload: {
    tag: string;
    title: string;
    description: string;
    prompt: string;
    expected: string;
    assistant: string;
    project: string;
    names: string;
  },
): BuildStepGuide | null {
  const [fetched, setFetched] = useState<{ key: string; guide: BuildStepGuide } | null>(null);

  const cached = readCachedGuide(cacheKey);

  useEffect(() => {
    if (!cacheKey || readCachedGuide(cacheKey)) return;

    let alive = true;
    apiClient
      .getBuildStepGuide(payload)
      .then(res => {
        if (!alive || !res?.ok || !res.guide) return;
        setFetched({ key: cacheKey, guide: res.guide });
        if (!res.guide.fallback) {
          guideMemoryCache.set(cacheKey, res.guide);
          try {
            window.sessionStorage.setItem(`v2v.guide.${cacheKey}`, JSON.stringify(res.guide));
          } catch {
            /* ignore */
          }
        }
      })
      .catch(() => {
        /* fallback checks render below */
      });

    return () => {
      alive = false;
    };
  }, [cacheKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return cached ?? (fetched && fetched.key === cacheKey ? fetched.guide : null);
}

interface FocusStepCardProps {
  step: WorkflowStep;
  chapter: WorkflowSection;
  positionLabel: string;
  modes: StepModeOption[];
  promptingMode: PromptingMode;
  viaMcp: boolean;
  level: WorkshopLevel;
  assistant: string | null;
  sessionId: string | null;
  industry: string;
  useCase: string;
  useCaseLabel?: string;
  currentUser?: string;
  defaultCatalog?: string;
  stepPrompts: Record<number, string>;
  step20Truncated?: boolean;
  onStepPromptGenerated: (stepNumber: number, promptText: string, truncated?: boolean) => void;
  done: boolean;
  readOnly?: boolean;
  onWorked: () => void;
  onReopen: () => void;
}

const MODE_STORAGE_PREFIX = 'v2v.focus.stepMode.';
const TAG_STORAGE_PREFIX = 'v2v.focus.stepTag.';
const GOLD_STORAGE_KEY = 'v2v.focus.goldTarget';

function scopedKey(sessionId: string | null, suffix: string): string {
  return `${sessionId || 'local'}:${suffix}`;
}

export function FocusStepCard({
  step,
  chapter,
  positionLabel,
  modes,
  promptingMode,
  viaMcp,
  level,
  assistant,
  sessionId,
  industry,
  useCase,
  useCaseLabel,
  currentUser,
  defaultCatalog,
  stepPrompts,
  step20Truncated,
  onStepPromptGenerated,
  done,
  readOnly = false,
  onWorked,
  onReopen,
}: FocusStepCardProps) {
  const n = step.number;
  const required = isStepRequired(n);
  const who = assistantDisplayName(assistant) || 'your coding assistant';
  const selfGuided = promptingMode === 'self';

  const [dataMode, setDataModeState] = useState<string>(() => {
    if (!modes.length) return '';
    try {
      const saved = window.sessionStorage.getItem(scopedKey(sessionId, MODE_STORAGE_PREFIX + n));
      if (saved && modes.some(m => m.id === saved)) return saved;
      if (n === 12) {
        const m10 = window.sessionStorage.getItem(scopedKey(sessionId, MODE_STORAGE_PREFIX + 10));
        if (m10) return m10 === 'extract' ? 'clone' : 'generate';
      }
    } catch {
      /* ignore */
    }
    return modes[0].id;
  });

  const activeMode = modes.find(m => m.id === dataMode) ?? modes[0];
  const activeTag = activeMode?.tag || step.sectionTag || '';
  const isUploadMode = !!activeMode?.upload;

  const savedTagMatches = (() => {
    if (!modes.length) return true;
    try {
      const stored = window.sessionStorage.getItem(scopedKey(sessionId, TAG_STORAGE_PREFIX + n));
      return !stored || stored === activeTag;
    } catch {
      return true;
    }
  })();

  const initialCached = !!stepPrompts[n] && savedTagMatches;
  const [promptText, setPromptText] = useState<string>(initialCached ? stepPrompts[n] : '');
  const [genState, setGenState] = useState<'idle' | 'loading' | 'streaming' | 'done' | 'error'>(
    initialCached ? 'done' : 'idle',
  );
  const [genError, setGenError] = useState('');
  const [truncatedWarning, setTruncatedWarning] = useState<string | null>(
    n === 20 && step20Truncated
      ? 'Generation stopped at the token limit. The output may be incomplete — click Regenerate.'
      : null,
  );
  const [expectedOutput, setExpectedOutput] = useState('');
  const [expectedOutputImages, setExpectedOutputImages] = useState<ImageMetadata[]>([]);
  const [howToApply, setHowToApply] = useState('');
  const [howToApplyImages, setHowToApplyImages] = useState<ImageMetadata[]>([]);
  const [beat, setBeat] = useState<1 | 2>(done ? 2 : 1);
  const [checkedMap, setCheckedMap] = useState<Record<number, boolean>>({});
  const [showFullPrompt, setShowFullPrompt] = useState(false);
  const [showStuckPrompt, setShowStuckPrompt] = useState(false);
  const [showErrorHelper, setShowErrorHelper] = useState(false);
  const [showBlueprint, setShowBlueprint] = useState(false);
  const [showVideo, setShowVideo] = useState(false);
  const [showHowToApply, setShowHowToApply] = useState(false);
  const [showVerifyGuide, setShowVerifyGuide] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedVerify, setCopiedVerify] = useState(false);
  const [copiedFix, setCopiedFix] = useState(false);

  const skillBlueprint = useSkillBlueprint(activeTag);
  const skillCount = useMemo(
    () =>
      skillBlueprint
        ? skillBlueprint.sections.reduce((acc, s) => acc + s.skills.length, 0)
        : 0,
    [skillBlueprint],
  );
  const stepVideo = useMemo(() => videoForStep(activeTag), [activeTag]);

  const [goldTarget, setGoldTarget] = useState<GoldTableTarget>(() => {
    try {
      const raw = window.sessionStorage.getItem(scopedKey(sessionId, GOLD_STORAGE_KEY));
      if (raw) return JSON.parse(raw) as GoldTableTarget;
    } catch {
      /* ignore */
    }
    return {
      catalog: defaultCatalog || '',
      schema: currentUser ? deriveSchemaName(currentUser, useCaseLabel || useCase || 'build', 'gold') : '',
      prefix: '',
    };
  });

  const abortRef = useRef<AbortController | null>(null);
  const beat2Ref = useRef<HTMLElement>(null);

  // Sync incoming prompts from MCP / other tabs when not actively streaming
  const incomingPrompt = stepPrompts[n];
  const [lastIncomingPrompt, setLastIncomingPrompt] = useState<string | undefined>(incomingPrompt);
  if (incomingPrompt !== lastIncomingPrompt) {
    setLastIncomingPrompt(incomingPrompt);
    if (
      incomingPrompt &&
      incomingPrompt !== promptText &&
      genState !== 'loading' &&
      genState !== 'streaming' &&
      savedTagMatches
    ) {
      setPromptText(incomingPrompt);
      setGenState('done');
    }
  }

  // Fetch section metadata once per activeTag (how_to_apply + expected_output + screenshots)
  useEffect(() => {
    if (!activeTag) return;
    let alive = true;
    apiClient
      .getSectionMetadata(activeTag, industry, useCase, sessionId)
      .then(meta => {
        if (!alive) return;
        setExpectedOutput(meta.expected_output || '');
        setExpectedOutputImages(meta.expected_output_images || []);
        setHowToApply(meta.how_to_apply || '');
        setHowToApplyImages(meta.how_to_apply_images || []);
      })
      .catch(() => {
        /* ignore */
      });
    return () => {
      alive = false;
    };
  }, [activeTag, industry, useCase, sessionId]);

  const recordPrompt = (text: string, forTag: string, truncated?: boolean) => {
    onStepPromptGenerated(n, text, truncated);
    try {
      window.sessionStorage.setItem(scopedKey(sessionId, TAG_STORAGE_PREFIX + n), forTag);
    } catch {
      /* ignore */
    }
  };

  const runGenerate = (forTag = activeTag) => {
    if (!forTag || readOnly) return;
    abortRef.current?.abort();
    setPromptText('');
    setGenError('');
    setTruncatedWarning(null);
    setGenState('loading');

    let buffer = '';
    let hitTruncation = false;
    const prevOutputs = getPreviousOutputsForStep(n, stepPrompts, {
      goldTableTarget: goldTarget,
      workshopLevel: level,
    });

    abortRef.current = apiClient.generatePromptStream(
      industry,
      useCase,
      forTag,
      chunk => {
        buffer += chunk;
        setPromptText(buffer);
        setGenState('streaming');
      },
      () => {
        setGenState('done');
        if (buffer) {
          recordPrompt(buffer, forTag, hitTruncation);
        }
      },
      errMsg => {
        setGenError(errMsg);
        setGenState('error');
      },
      prevOutputs,
      sessionId,
      undefined,
      assistant || undefined,
      (code, message) => {
        if (code === 'truncated' || /truncat|token limit/i.test(message)) {
          hitTruncation = true;
          setTruncatedWarning(
            message || 'Generation stopped at the token limit. The output may be incomplete — click Regenerate.',
          );
        }
      },
    );
  };

  // Auto-generate when opening a step that does not yet have a cached prompt
  useEffect(() => {
    if (!initialCached && !isUploadMode && activeTag && !readOnly) {
      const timer = window.setTimeout(() => runGenerate(activeTag), 0);
      return () => {
        window.clearTimeout(timer);
        abortRef.current?.abort();
      };
    }
    return () => {
      abortRef.current?.abort();
    };
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDataModeSwitch = (modeId: string) => {
    if (modeId === dataMode) return;
    setDataModeState(modeId);
    try {
      window.sessionStorage.setItem(scopedKey(sessionId, MODE_STORAGE_PREFIX + n), modeId);
    } catch {
      /* ignore */
    }
    const nextMode = modes.find(m => m.id === modeId);
    abortRef.current?.abort();
    setBeat(1);
    setCheckedMap({});
    setShowBlueprint(false);
    setShowVideo(false);
    setShowHowToApply(false);
    setShowVerifyGuide(false);
    if (nextMode?.upload) {
      setPromptText('');
      setGenState('idle');
    } else if (nextMode) {
      runGenerate(nextMode.tag);
    }
  };

  const ready = genState === 'done' && !!promptText;
  const guideCacheKey = ready ? `${activeTag}.${assistant || ''}.${hashString(promptText)}` : null;

  const distilled = useStepGuide(guideCacheKey, {
    tag: activeTag,
    title: step.title,
    description: chapter.focus || chapter.description || '',
    prompt: promptText,
    expected: expectedOutput,
    assistant: who,
    project: useCaseLabel || useCase || '',
    names: derivedNamesHint(currentUser, useCaseLabel || useCase || ''),
  });

  const confirmGate = CONFIRM_GATES[activeTag] || CONFIRM_GATES[step.sectionTag || ''];
  const effectiveGuide: BuildStepGuide = useMemo(() => {
    const base: BuildStepGuide = distilled ?? {
      goal: chapter.focus || chapter.description || `Complete ${step.title}`,
      why: '',
      minutes: 10,
      needs: '',
      cover: [],
      dont: [],
      checks: [
        'Your assistant finished without errors',
        'You can see what this step created in your workspace',
      ],
    };
    if (!confirmGate) return base;
    return {
      ...base,
      checks: [confirmGate, ...base.checks.filter(c => !/publish/i.test(c))],
    };
  }, [distilled, chapter.focus, chapter.description, step.title, confirmGate]);

  const allChecksTicked =
    effectiveGuide.checks.length > 0 &&
    effectiveGuide.checks.every((_, idx) => !!checkedMap[idx]);

  const missingParams = ready ? unresolvedParams(promptText) : [];

  const advanceToBeat2 = () => {
    setBeat(2);
    window.setTimeout(() => {
      beat2Ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(promptText);
    } catch {
      /* ignore */
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
    advanceToBeat2();
  };

  const verifyPromptText = useMemo(
    () => buildVerificationPrompt(step.title, effectiveGuide.checks),
    [step.title, effectiveGuide.checks],
  );

  const handleCopyVerifyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(verifyPromptText);
    } catch {
      /* ignore */
    }
    setCopiedVerify(true);
    window.setTimeout(() => setCopiedVerify(false), 1800);
    if (beat < 2) setBeat(2);
  };

  const fixPromptText =
    'This failed with the error below. Fix it, then run the check again.\n\n[paste the error here]';

  const handleCopyFixPrompt = async () => {
    try {
      await navigator.clipboard.writeText(fixPromptText);
    } catch {
      /* ignore */
    }
    setCopiedFix(true);
    window.setTimeout(() => setCopiedFix(false), 1800);
  };

  const hasHowToApply = Boolean(howToApply.trim() || howToApplyImages.length > 0);
  const hasVerifyGuide = Boolean(expectedOutput.trim() || expectedOutputImages.length > 0);

  const collapsedPreview = useMemo(
    () => promptText.replace(/^\s*-{3,}\s*$/gm, '').replace(/\n\s*\n+/g, '\n').trim(),
    [promptText],
  );

  const promptBlock = (
    <div className="space-y-3">
      {genState === 'loading' && (
        <div className="flex items-center gap-2.5 py-2 text-ui-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin text-primary" />
          <span>Preparing your tailored prompt…</span>
        </div>
      )}

      {genState === 'error' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-ui-sm text-destructive">
          <span>{genError || 'Could not generate prompt.'}</span>
          <button
            type="button"
            onClick={() => runGenerate()}
            className="rounded-full border border-destructive/40 bg-card px-3 py-1 text-ui-xs font-semibold text-foreground hover:bg-secondary"
          >
            Try again
          </button>
        </div>
      )}

      {truncatedWarning && (
        <TruncationWarningBanner
          message={truncatedWarning}
          onRetry={readOnly ? undefined : () => runGenerate()}
        />
      )}

      {promptText && (
        <pre
          className={`relative m-0 whitespace-pre-wrap break-words rounded-xl border border-border/70 bg-secondary/70 dark:bg-secondary/45 px-5 py-4 font-mono text-ui-sm leading-[1.65] text-foreground ${
            showFullPrompt
              ? 'max-h-[60vh] overflow-auto'
              : 'max-h-[184px] overflow-hidden [mask-image:linear-gradient(#000_64%,transparent)] [-webkit-mask-image:linear-gradient(#000_64%,transparent)]'
          }`}
        >
          {showFullPrompt ? promptText : collapsedPreview}
        </pre>
      )}
    </div>
  );

  const copyActionsRow = (primary: boolean) => (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 pt-4">
        <button
          type="button"
          disabled={!ready}
          onClick={handleCopyPrompt}
          className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-ui-sm font-medium transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
            primary
              ? 'bg-primary text-primary-foreground shadow-sm hover:opacity-90'
              : 'border border-border bg-card text-foreground hover:bg-secondary/70'
          }`}
        >
          {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
          <span>{copied ? `Copied — paste into ${who}` : `Copy prompt for ${who}`}</span>
        </button>

        {promptText && (
          <button
            type="button"
            onClick={() => setShowFullPrompt(v => !v)}
            className="text-ui-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            {showFullPrompt ? 'Show less' : `View full prompt (${promptText.length.toLocaleString()} chars)`}
          </button>
        )}

        {promptText && (
          <ExpandableOutputModal
            content={promptText}
            title={`${step.title} — Prompt`}
            isStreaming={genState === 'streaming'}
            isLoading={genState === 'loading'}
            buttonColor="primary"
          />
        )}

        {hasHowToApply && (
          <button
            type="button"
            aria-expanded={showHowToApply}
            onClick={() => setShowHowToApply(v => !v)}
            className={`spotlight-pill-chip inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-ui-xs font-medium ${
              showHowToApply ? 'is-open' : ''
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>How to apply</span>
            <ChevronDown
              className={`w-3 h-3 opacity-70 transition-transform ${showHowToApply ? 'rotate-180' : ''}`}
            />
          </button>
        )}

        {ready && !isUploadMode && !readOnly && (
          <button
            type="button"
            onClick={() => runGenerate()}
            className="inline-flex items-center gap-1.5 text-ui-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Regenerate</span>
          </button>
        )}

        <span className="flex-1" />

        {ready &&
          (missingParams.length > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/12 px-3 py-1 text-ui-xs font-medium text-amber-700 dark:text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5" />
              Replace before sending: {missingParams.map(m => `{${m}}`).join(', ')}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-ui-xs font-medium text-emerald-700 dark:text-emerald-400">
              <Check className="w-3.5 h-3.5" />
              Workspace values filled
            </span>
          ))}
      </div>

      {showHowToApply && hasHowToApply && (
        <div className="rounded-xl border border-border/70 bg-secondary/40 dark:bg-secondary/25 overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-border/60 bg-card/60">
            <span className="inline-flex items-center gap-1.5 text-ui-xs font-semibold text-foreground">
              <BookOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              How to apply this step
            </span>
            {howToApply && (
              <ExpandableOutputModal
                content={howToApply}
                title={`${step.title} — How to Apply`}
                buttonColor="emerald"
              />
            )}
          </div>
          <div className="p-4 space-y-4">
            {howToApply && (
              <div className="prose-sm max-w-none">
                <MarkdownContent content={howToApply} />
              </div>
            )}
            {howToApplyImages.length > 0 && (
              <ImageGallery images={howToApplyImages} color="emerald" />
            )}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <article className="rounded-2xl border border-border/80 bg-card studio-sheet p-6 sm:p-8 space-y-7">
      {/* Step Header — quiet inline metadata, crisp Apple typography, anchored video preview */}
      <header className="space-y-3">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-ui-xs text-muted-foreground">
              <span className="font-medium text-foreground/80">{positionLabel}</span>
              <span className="opacity-40">·</span>
              <span>{required ? 'Required' : 'Optional'}</span>
              <span className="opacity-40">·</span>
              <span className="tabular-nums">~{effectiveGuide.minutes} min</span>
              {done && (
                <>
                  <span className="opacity-40">·</span>
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                    <Check className="w-3.5 h-3.5" />
                    Completed
                  </span>
                </>
              )}
            </div>

            <h1 className="text-ui-2xl font-semibold tracking-tight text-foreground">
              {step.title}
            </h1>
            <p className="text-ui-base text-muted-foreground max-w-[64ch] leading-relaxed">
              {effectiveGuide.goal}
            </p>
          </div>

          {/* Single Anchored Quick Video Overview Preview Card (zero overlap with footer controls) */}
          {stepVideo && (
            <button
              type="button"
              aria-expanded={showVideo}
              data-testid="step-video-preview-btn"
              onClick={() => setShowVideo(v => !v)}
              className={`group flex items-center gap-3 rounded-xl border p-2 pr-3 text-left transition-all duration-150 shrink-0 max-w-full md:max-w-[280px] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                showVideo
                  ? 'border-primary/50 bg-primary/[0.06] ring-1 ring-primary/15 shadow-xs'
                  : 'border-border/80 bg-secondary/40 hover:border-foreground/30 hover:bg-secondary/70 hover:shadow-xs'
              }`}
            >
              <div className="relative h-12 w-20 flex-shrink-0 overflow-hidden rounded-lg bg-slate-900">
                <img
                  src={`https://i.ytimg.com/vi/${stepVideo.id}/mqdefault.jpg`}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover opacity-90 transition-transform duration-200 group-hover:scale-105"
                />
                <span
                  className="absolute inset-0 flex items-center justify-center bg-black/30 group-hover:bg-black/20 transition-colors"
                  aria-hidden="true"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/95 text-slate-900 shadow-sm">
                    <Play className="w-3 h-3 fill-current ml-0.5" />
                  </span>
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <span className="block text-ui-3xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Quick video overview
                </span>
                <span className="block text-ui-xs font-semibold text-foreground leading-snug mt-0.5 line-clamp-2">
                  {stepVideo.overviewLabel}
                </span>
              </div>
              <ChevronDown
                className={`w-4 h-4 flex-shrink-0 text-muted-foreground transition-transform duration-200 ${
                  showVideo ? 'rotate-180 text-foreground' : ''
                }`}
              />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-ui-xs text-muted-foreground">
          {effectiveGuide.needs && (
            <span className="inline-flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>
                <strong className="font-medium text-foreground">Needs:</strong> {effectiveGuide.needs}
              </span>
            </span>
          )}
          {effectiveGuide.why && (
            <details className="group inline-block">
              <summary className="inline-flex cursor-pointer items-center gap-1 font-medium text-muted-foreground hover:text-foreground select-none list-none">
                <ChevronDown className="w-3.5 h-3.5 transition-transform group-open:rotate-180" />
                <span>Why this step</span>
              </summary>
              <p className="mt-2 text-ui-sm text-muted-foreground max-w-[64ch] leading-relaxed">
                {effectiveGuide.why}
              </p>
            </details>
          )}

          {skillBlueprint ? (
            <button
              type="button"
              aria-expanded={showBlueprint}
              onClick={() => setShowBlueprint(v => !v)}
              className={`spotlight-pill spotlight-pill--spark inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-ui-xs font-semibold ${
                showBlueprint ? 'is-open' : ''
              }`}
            >
              {!showBlueprint && (
                <span
                  className="h-1.5 w-1.5 rounded-full bg-current opacity-80"
                  aria-hidden="true"
                />
              )}
              <Workflow className="w-3.5 h-3.5" />
              <span>
                Skill Blueprint{skillCount > 0 ? ` · ${skillCount} skills` : ''}
              </span>
              <ChevronDown
                className={`w-3 h-3 opacity-75 transition-transform ${showBlueprint ? 'rotate-180' : ''}`}
              />
            </button>
          ) : (
            <a
              href="/skills"
              target="_blank"
              rel="noopener noreferrer"
              className="spotlight-pill spotlight-pill--spark inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-ui-xs font-semibold"
            >
              <span
                className="h-1.5 w-1.5 rounded-full bg-current opacity-80"
                aria-hidden="true"
              />
              <Compass className="w-3.5 h-3.5" />
              <span>Skills Navigator</span>
              <ExternalLink className="w-3 h-3 opacity-75" />
            </a>
          )}
        </div>

        {/* Inline Skill Blueprint panel (clickable skill cards + Skills Navigator link) */}
        {showBlueprint && skillBlueprint && (
          <div className="mt-3 rounded-xl border border-border/70 bg-secondary/35 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-border/60 bg-card/70">
              <span className="inline-flex items-center gap-1.5 text-ui-xs font-semibold text-foreground">
                <Workflow className="w-3.5 h-3.5 text-primary" />
                Agent skills used in this step
              </span>
              <div className="flex items-center gap-2">
                <a
                  href="/skills"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-card px-2.5 py-0.5 text-ui-2xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/70 transition-colors"
                >
                  <Compass className="w-3 h-3" />
                  <span>Open Skills Navigator</span>
                  <ExternalLink className="w-2.5 h-2.5 opacity-75" />
                </a>
                <SkillBlueprintFullScreenModal
                  config={skillBlueprint}
                  title={`${step.title} — Skill Blueprint`}
                />
              </div>
            </div>
            <div className="p-4">
              <SkillBlueprintTab config={skillBlueprint} shouldAnimate={false} />
            </div>
          </div>
        )}

        {/* Inline Topic Walkthrough Video panel */}
        {showVideo && stepVideo && (
          <div className="mt-3">
            <StepVideoCard
              video={stepVideo}
              variant="inline"
              onClose={() => setShowVideo(false)}
            />
          </div>
        )}
      </header>

      {/* Downstream truncation advisory on Step 21 */}
      {n === 21 && step20Truncated && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-ui-sm text-amber-800 dark:text-amber-200">
          {STEP_21_TRUNCATED_PLAN_NOTICE}
        </div>
      )}

      {/* Distinct Side-by-Side Option Cards for Data Source / Approach */}
      {modes.length > 1 && (
        <div
          className="space-y-2.5"
          role="radiogroup"
          aria-label={n === 60 || n === 12 ? 'Choose your approach' : 'Choose your data source'}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-ui-xs font-semibold text-foreground tracking-tight">
              {n === 60 || n === 12 ? 'Choose your approach' : 'Choose your data source'}
            </span>
            <span className="text-ui-2xs font-medium text-muted-foreground">
              Pick one
            </span>
          </div>
          <div
            className={`grid grid-cols-1 gap-2.5 ${
              modes.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
            }`}
          >
            {modes.map(m => {
              const selected = m.id === activeMode?.id;
              const ModeIcon = STEP_MODE_ICONS[m.icon] ?? Database;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => handleDataModeSwitch(m.id)}
                  style={selected ? { backgroundColor: 'var(--brand-spark-soft)' } : undefined}
                  className={`group relative flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    selected
                      ? 'border-[var(--brand-spark)] ring-1 ring-[var(--brand-spark)]/20 shadow-xs'
                      : 'border-border/80 bg-card hover:border-foreground/30 hover:bg-secondary/35'
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg transition-colors ${
                      selected
                        ? 'text-white'
                        : 'bg-secondary text-muted-foreground group-hover:text-foreground'
                    }`}
                    style={selected ? { backgroundColor: 'var(--brand-spark)' } : undefined}
                  >
                    <ModeIcon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1 pr-1">
                    <span className="block text-ui-sm font-semibold tracking-tight text-foreground leading-snug">
                      {m.label}
                    </span>
                    <span className="block text-ui-xs text-muted-foreground mt-0.5 leading-snug">
                      {m.description}
                    </span>
                  </div>
                  <span
                    className={`mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full transition-all ${
                      selected
                        ? 'bg-emerald-600 text-white'
                        : 'border border-border bg-background/70'
                    }`}
                    aria-hidden="true"
                  >
                    {selected && <Check className="w-3 h-3 stroke-[2.5]" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Inline Step Editors */}
      {(activeMode?.source || n === 26 || n === 39) && (
        <div className="rounded-xl bg-secondary/55 dark:bg-secondary/35 border border-border/60 p-4 space-y-2.5">
          {activeMode?.source && (
            <LakehouseParamsEditor sessionId={sessionId} isExpanded label="Your tables:" />
          )}
          {n === 26 && (
            <GoldTableTargetEditor
              value={goldTarget}
              onChange={next => {
                setGoldTarget(next);
                try {
                  window.sessionStorage.setItem(scopedKey(sessionId, GOLD_STORAGE_KEY), JSON.stringify(next));
                } catch {
                  /* ignore */
                }
              }}
              defaultValues={{
                catalog: defaultCatalog,
                schema: currentUser
                  ? deriveSchemaName(currentUser, useCaseLabel || useCase || 'build', 'gold')
                  : '',
              }}
            />
          )}
          {n === 39 && <AgentToolInputsEditor sessionId={sessionId} isExpanded />}
          {!isUploadMode && ready && !readOnly && (
            <p className="text-ui-xs text-muted-foreground">
              Updated values above?{' '}
              <button
                type="button"
                onClick={() => runGenerate()}
                className="font-medium text-foreground underline underline-offset-2 hover:opacity-80"
              >
                Regenerate prompt
              </button>{' '}
              to include them.
            </p>
          )}
        </div>
      )}

      {/* BEAT 1: Prompt it / Guide your assistant */}
      <section className={`border-t border-border/60 pt-6 transition-opacity ${beat === 1 ? 'opacity-100' : 'opacity-90'}`}>
        <div className="flex items-center gap-3 mb-4">
          <span
            className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-ui-xs font-semibold ${
              beat > 1
                ? 'bg-emerald-600 text-white'
                : 'text-white'
            }`}
            style={beat === 1 ? { backgroundColor: 'var(--brand-spark)' } : undefined}
          >
            {beat > 1 ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : '1'}
          </span>
          <h3 className="flex-1 text-ui-md font-semibold text-foreground">
            {viaMcp
              ? 'Genie Code runs this step'
              : isUploadMode && !ready
                ? 'Upload your CSV data dictionary'
                : selfGuided
                  ? `Guide ${who} in your own words`
                  : `Paste into a new ${who} chat`}
          </h3>
          {beat === 1 && (
            <span className="inline-flex items-center gap-1.5 text-ui-xs font-medium text-muted-foreground">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: 'var(--brand-spark)' }}
                aria-hidden="true"
              />
              Current
            </span>
          )}
        </div>

        {viaMcp ? (
          <div className="space-y-4">
            <p className="text-ui-base text-muted-foreground max-w-[64ch] leading-relaxed">
              In Genie Code, say <strong className="font-medium text-foreground">next step</strong>. It already has this step&apos;s certified prompt tailored for your build and will work through it.
            </p>
            {effectiveGuide.cover.length > 0 && (
              <ol className="space-y-2.5 max-w-[64ch]">
                {effectiveGuide.cover.map((line, i) => (
                  <li key={i} className="flex items-start gap-3 text-ui-base text-foreground">
                    <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-secondary text-ui-2xs font-semibold text-muted-foreground tabular-nums">
                      {i + 1}
                    </span>
                    <span>{line}</span>
                  </li>
                ))}
              </ol>
            )}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={advanceToBeat2}
                className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-ui-sm font-medium transition-all ${
                  beat === 1
                    ? 'bg-primary text-primary-foreground shadow-sm hover:opacity-90'
                    : 'border border-border bg-card text-foreground hover:bg-secondary/70'
                }`}
              >
                Genie Code finished it
              </button>
              <button
                type="button"
                onClick={() => setShowStuckPrompt(v => !v)}
                className="text-ui-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                {showStuckPrompt ? 'Hide prompt' : 'View prompt'}
              </button>
            </div>
            {showStuckPrompt && (
              <div className="pt-2">
                {promptBlock}
                {copyActionsRow(false)}
              </div>
            )}
          </div>
        ) : selfGuided ? (
          <div className="space-y-4">
            <p className="text-ui-base text-muted-foreground max-w-[64ch]">
              Ask <strong className="font-medium text-foreground">{who}</strong> to cover these steps:
            </p>
            {effectiveGuide.cover.length > 0 ? (
              <ol className="space-y-2.5 max-w-[64ch]">
                {effectiveGuide.cover.map((line, i) => (
                  <li key={i} className="flex items-start gap-3 text-ui-base text-foreground">
                    <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-secondary text-ui-2xs font-semibold text-muted-foreground tabular-nums">
                      {i + 1}
                    </span>
                    <span>{line}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="flex items-center gap-2 text-ui-sm text-muted-foreground py-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-foreground" />
                <span>Preparing plain-language checklist…</span>
              </div>
            )}

            {effectiveGuide.dont.length > 0 && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-4 py-2.5 text-ui-xs font-medium text-amber-800 dark:text-amber-200 max-w-[64ch]">
                {effectiveGuide.dont.join(' · ')}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={advanceToBeat2}
                className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-ui-sm font-medium transition-all ${
                  beat === 1
                    ? 'bg-primary text-primary-foreground shadow-sm hover:opacity-90'
                    : 'border border-border bg-card text-foreground hover:bg-secondary/70'
                }`}
              >
                I&apos;ve sent my prompt
              </button>
              <button
                type="button"
                onClick={() => setShowStuckPrompt(v => !v)}
                className="text-ui-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                {showStuckPrompt ? 'Hide suggested prompt' : 'Stuck? View suggested prompt'}
              </button>
            </div>
            {showStuckPrompt && (
              <div className="pt-2">
                {promptBlock}
                {copyActionsRow(false)}
              </div>
            )}
          </div>
        ) : isUploadMode && !ready ? (
          <CsvUploadPanel
            sessionId={sessionId}
            industry={industry}
            useCase={useCase}
            stepNumber={n}
            sectionTag={activeTag}
            isPreviousStepComplete
            onPromptGenerated={(_, text) => {
              setPromptText(text);
              setGenState('done');
              recordPrompt(text, activeTag);
            }}
          />
        ) : (
          <>
            <p className="text-ui-sm text-muted-foreground max-w-[66ch] leading-relaxed mb-3.5">
              Copy this prompt and paste it into a new{' '}
              <strong className="font-medium text-foreground">{who}</strong> chat — {who} uses your
              project&apos;s agent skills to build this step.
            </p>
            {promptBlock}
            {copyActionsRow(beat === 1)}
          </>
        )}
      </section>

      {/* BEAT 2: Check it worked — whisper hairline separator on the same pure white sheet */}
      <section
        ref={beat2Ref}
        className={`border-t border-border/60 pt-6 transition-opacity ${
          beat === 2 || done ? 'opacity-100' : 'opacity-80 hover:opacity-100'
        }`}
      >
        <div className="flex flex-wrap items-center gap-3 mb-2">
          <span
            className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-ui-xs font-semibold ${
              done
                ? 'bg-emerald-600 text-white'
                : beat === 2
                  ? 'text-white'
                  : 'bg-secondary text-muted-foreground'
            }`}
            style={beat === 2 && !done ? { backgroundColor: 'var(--brand-spark)' } : undefined}
          >
            {done ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : '2'}
          </span>
          <h3 className="flex-1 text-ui-md font-semibold text-foreground">Check it worked</h3>

          <button
            type="button"
            onClick={handleCopyVerifyPrompt}
            className={`${
              beat === 2 && !done ? 'spotlight-pill' : 'spotlight-pill-static'
            } spotlight-pill--spark ${
              copiedVerify ? 'is-open' : ''
            } inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-ui-xs font-semibold`}
            title={`Copy a verification prompt to paste into ${who}`}
          >
            {copiedVerify ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>
              {copiedVerify ? `Copied — paste into ${who}` : `Copy verify prompt for ${who}`}
            </span>
          </button>
        </div>

        <p className="text-ui-sm text-muted-foreground max-w-[66ch] leading-relaxed mb-4">
          Confirm each item below, or paste the verify prompt into{' '}
          <strong className="font-medium text-foreground">{who}</strong> to check your workspace and
          fix any issues automatically.
        </p>

        {/* Direct workspace verification links for deployed Databricks assets */}
        {activeTag && <VerificationLinks sectionTag={activeTag} sessionId={sessionId} />}

        <div className="space-y-2.5">
          {effectiveGuide.checks.map((checkLabel, idx) => {
            const isChecked = !!checkedMap[idx] || done;
            return (
              <label
                key={idx}
                className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-ui-base transition-all ${
                  isChecked
                    ? 'border-emerald-600/35 bg-emerald-500/[0.06] text-foreground'
                    : 'border-border/70 bg-secondary/35 text-foreground'
                } ${done || readOnly ? 'cursor-default' : 'cursor-pointer hover:border-foreground/30 hover:bg-secondary/55'}`}
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  disabled={done || readOnly}
                  onChange={e => {
                    if (beat < 2) setBeat(2);
                    setCheckedMap(prev => ({
                      ...prev,
                      [idx]: e.target.checked,
                    }));
                  }}
                  className="mt-1 h-4 w-4 rounded accent-emerald-600"
                />
                <span className="leading-snug">{checkLabel}</span>
              </label>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-5">
          {done ? (
            <>
              <button
                type="button"
                onClick={onWorked}
                className="group inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-ui-sm font-medium text-primary-foreground shadow-sm hover:opacity-90 transition-all"
              >
                <span>Next step</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
              </button>
              {hasVerifyGuide && (
                <button
                  type="button"
                  aria-expanded={showVerifyGuide}
                  onClick={() => setShowVerifyGuide(v => !v)}
                  className={`spotlight-pill-chip inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-ui-xs font-medium ${
                    showVerifyGuide ? 'is-open' : ''
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Verify results guide</span>
                  <ChevronDown
                    className={`w-3 h-3 opacity-70 transition-transform ${showVerifyGuide ? 'rotate-180' : ''}`}
                  />
                </button>
              )}
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => {
                    onReopen();
                    setBeat(1);
                    setCheckedMap({});
                  }}
                  className="text-ui-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                >
                  Run this step again
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={!allChecksTicked || readOnly}
                onClick={onWorked}
                className="group inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-ui-sm font-medium text-primary-foreground shadow-sm transition-all hover:opacity-90 disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <span>It worked — Next step</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
              </button>

              {hasVerifyGuide && (
                <button
                  type="button"
                  aria-expanded={showVerifyGuide}
                  onClick={() => setShowVerifyGuide(v => !v)}
                  className={`spotlight-pill-chip inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-ui-xs font-medium ${
                    showVerifyGuide ? 'is-open' : ''
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Verify results guide</span>
                  <ChevronDown
                    className={`w-3 h-3 opacity-70 transition-transform ${showVerifyGuide ? 'rotate-180' : ''}`}
                  />
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowErrorHelper(v => !v)}
                className="text-ui-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                Something went wrong?
              </button>

              <span className="flex-1" />

              {!allChecksTicked && !confirmGate && !readOnly && (
                <button
                  type="button"
                  onClick={onWorked}
                  className="text-ui-xs text-muted-foreground/80 hover:text-foreground transition-colors"
                >
                  Skip verification
                </button>
              )}
            </>
          )}
        </div>

        {/* Full Verify Results Guide (expected_output markdown + screenshots) */}
        {showVerifyGuide && hasVerifyGuide && (
          <div className="mt-4 rounded-xl border border-border/70 bg-secondary/40 dark:bg-secondary/25 overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-border/60 bg-card/60">
              <span className="inline-flex items-center gap-1.5 text-ui-xs font-semibold text-foreground">
                <CheckCircle2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                Expected results &amp; verification guide
              </span>
              {expectedOutput && (
                <ExpandableOutputModal
                  content={expectedOutput}
                  title={`${step.title} — Verify Results`}
                  buttonColor="amber"
                />
              )}
            </div>
            <div className="p-4 space-y-4">
              {expectedOutput && (
                <div className="prose-sm max-w-none">
                  <MarkdownContent content={expectedOutput} />
                </div>
              )}
              {expectedOutputImages.length > 0 && (
                <ImageGallery images={expectedOutputImages} color="amber" />
              )}
            </div>
          </div>
        )}

        {showErrorHelper && (
          <div className="mt-4 rounded-xl bg-secondary/60 border border-border/70 p-4 text-ui-xs text-muted-foreground space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-foreground font-medium">
                Paste the error back into {who} with this line — it usually resolves in one or two tries:
              </p>
              <button
                type="button"
                onClick={handleCopyFixPrompt}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-ui-2xs font-medium text-foreground hover:bg-secondary/75 transition-colors"
              >
                {copiedFix ? (
                  <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3 text-muted-foreground" />
                )}
                <span>{copiedFix ? 'Copied' : 'Copy fix prompt'}</span>
              </button>
            </div>
            <pre className="m-0 whitespace-pre-wrap rounded-lg border border-border/70 bg-card px-3.5 py-2.5 font-mono text-ui-xs text-foreground">
              {fixPromptText}
            </pre>
            <p>Still stuck after three tries? Ask your facilitator.</p>
          </div>
        )}
      </section>
    </article>
  );
}
