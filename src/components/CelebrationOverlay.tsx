/**
 * CelebrationOverlay — Editorial spring-animated celebrations for Build Studio
 * and Idea Studio.
 *
 * - Step completion: Non-blocking floating top-center reward pill with points
 *   and subtle confetti (auto-dismisses cleanly without dimming the workspace).
 * - Chapter/Milestone: Crisp editorial modal (matching ChapterCelebration) with
 *   warm hero illustration, high-contrast score strip, emerald-check learning
 *   summary, interactive Databricks service chips, chapter feedback, and CTA.
 */

import { useEffect, useState, useCallback, useMemo, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  Check,
  ExternalLink,
  Info,
  Trophy,
  Sparkles,
  ThumbsUp,
  ThumbsDown,
  X,
  Globe,
  HardDrive,
  Database,
  Layers,
  Zap,
  Bot,
  LayoutDashboard,
  Brain,
  FileCode,
  MessageSquareText,
  BookOpen,
  RefreshCw,
  Cpu,
  Wrench,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { CHAPTER_LEARNING } from '../constants/chapterLearning';
import { buildServiceNameMap, renderTextWithServices } from './TypingText.utils';
import { ServicePopover } from './ServicePopover';
import { serviceData } from './ServicePopover.utils';
import type { ServiceKey } from './ServicePopover';
import { apiClient } from '../api/client';
import { ConfettiBurst } from './celebration/ConfettiBurst';
import { AnimatedPoints } from './celebration/AnimatedPoints';

const CELEBRATE_ART = '/ideate/celebrate.webp';

// ============== Service Icon Mapping ==============
// Maps each service key to its lucide icon + light/dark calibrated color

const SERVICE_ICONS: Record<string, { icon: LucideIcon; colorClass: string }> = {
  databricksApp:        { icon: Globe,             colorClass: 'text-[#FF3621]' },
  lakebase:             { icon: HardDrive,         colorClass: 'text-violet-600 dark:text-violet-400' },
  dataIngestion:        { icon: Database,          colorClass: 'text-teal-600 dark:text-teal-400' },
  bronze:               { icon: Layers,            colorClass: 'text-orange-600 dark:text-orange-400' },
  silver:               { icon: Sparkles,          colorClass: 'text-slate-500 dark:text-slate-300' },
  gold:                 { icon: Zap,               colorClass: 'text-amber-600 dark:text-amber-400' },
  sdp:                  { icon: Layers,            colorClass: 'text-teal-600 dark:text-teal-300' },
  tvf:                  { icon: Database,          colorClass: 'text-amber-600 dark:text-amber-400' },
  metricViews:          { icon: FileCode,          colorClass: 'text-cyan-600 dark:text-cyan-400' },
  metricViewSynonyms:   { icon: FileCode,          colorClass: 'text-cyan-600 dark:text-cyan-300' },
  genieSpaces:          { icon: Brain,             colorClass: 'text-blue-600 dark:text-blue-400' },
  genieAgent:           { icon: MessageSquareText, colorClass: 'text-sky-600 dark:text-sky-400' },
  discoverOntology:     { icon: Globe,             colorClass: 'text-violet-600 dark:text-violet-400' },
  discoverDomains:      { icon: Globe,             colorClass: 'text-violet-600 dark:text-violet-400' },
  discoverPages:        { icon: BookOpen,          colorClass: 'text-violet-600 dark:text-violet-300' },
  discoverRouting:      { icon: Sparkles,          colorClass: 'text-violet-600 dark:text-violet-400' },
  syncedTables:         { icon: RefreshCw,         colorClass: 'text-emerald-600 dark:text-emerald-400' },
  aiBIDashboards:       { icon: LayoutDashboard,   colorClass: 'text-emerald-600 dark:text-emerald-400' },
  agents:               { icon: Bot,               colorClass: 'text-blue-600 dark:text-blue-400' },
  agentFramework:       { icon: Cpu,               colorClass: 'text-blue-600 dark:text-blue-400' },
  toolsMcp:             { icon: Wrench,            colorClass: 'text-cyan-600 dark:text-cyan-400' },
  lakebaseMemory:       { icon: HardDrive,         colorClass: 'text-violet-600 dark:text-violet-400' },
  mlflowPromptRegistry: { icon: FileCode,          colorClass: 'text-purple-600 dark:text-purple-400' },
  mlflowEval:           { icon: ShieldCheck,       colorClass: 'text-emerald-600 dark:text-emerald-400' },
  mlflowMonitoring:     { icon: Sparkles,          colorClass: 'text-amber-600 dark:text-amber-400' },
};

function ServiceIcon({ serviceKey }: { serviceKey: ServiceKey }) {
  const config = SERVICE_ICONS[serviceKey];
  if (!config) return null;
  const Icon = config.icon;
  return <Icon className={`w-3.5 h-3.5 flex-shrink-0 ${config.colorClass}`} />;
}

// ============== In-Card Editorial Confetti ==============
// Deterministic scatter (pure renders, matching ChapterCelebration.tsx)

const MODAL_CONFETTI_COLORS = [
  'bg-blue-500',
  'bg-emerald-500',
  'bg-indigo-400',
  'bg-amber-400',
  'bg-sky-400',
];

const scatter = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

function ModalConfetti() {
  const reduce = useReducedMotion();
  const pieces = useMemo(
    () =>
      Array.from({ length: 26 }, (_, i) => ({
        left: scatter(i, 1) * 100,
        delay: scatter(i, 2) * 0.35,
        duration: 1.6 + scatter(i, 3) * 1.1,
        rotate: scatter(i, 4) * 360,
        color: MODAL_CONFETTI_COLORS[i % MODAL_CONFETTI_COLORS.length],
        round: i % 3 === 0,
      })),
    [],
  );

  if (reduce) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden z-10">
      {pieces.map((p, i) => (
        <motion.span
          key={i}
          className={`absolute top-0 ${p.round ? 'w-2 h-2 rounded-full' : 'w-1.5 h-3 rounded-sm'} ${p.color}`}
          style={{ left: `${p.left}%` }}
          initial={{ y: -16, opacity: 0.95, rotate: 0 }}
          animate={{ y: 420, opacity: 0, rotate: p.rotate }}
          transition={{ duration: p.duration, delay: p.delay, ease: 'easeIn' }}
        />
      ))}
    </div>
  );
}

// ============== Types ==============

export interface CelebrationData {
  type: 'step' | 'milestone';
  pointsEarned: number;
  stepTitle?: string;
  milestoneTitle?: string;  // Chapter display name for milestones
  chapterName?: string;     // Chapter key for learning content lookup (e.g. "Chapter 1")
  sessionId?: string;       // Session ID for feedback submission
  totalScore?: number;
  leaderboardMessage?: string;  // e.g., "5 points to Top 10!"
  // Optional milestone slots for other flows
  icon?: LucideIcon;            // replaces default hero banner with an icon emblem
  image?: string;               // explicit illustration above the title
  congratsTitle?: string;       // overrides "<Chapter> Complete!"
  body?: ReactNode;             // replaces "What you learned" and the services list
  hideFeedback?: boolean;
  primaryAction?: { label: string; onClick: () => void };
  closeLabel?: string;
}

interface CelebrationOverlayProps {
  celebration: CelebrationData | null;
  onComplete: () => void;
}

// ============== Step Celebration (Calm Non-Blocking Reward Pill) ==============

function StepCelebration({
  pointsEarned,
  stepTitle,
  onComplete,
}: {
  pointsEarned: number;
  stepTitle?: string;
  onComplete: () => void;
}) {
  const reduce = useReducedMotion();
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const exitTimer = setTimeout(() => setExiting(true), 1450);
    const completeTimer = setTimeout(onComplete, 1800);
    return () => {
      clearTimeout(exitTimer);
      clearTimeout(completeTimer);
    };
  }, [onComplete]);

  return (
    <div
      className="fixed inset-x-0 top-6 z-[100] flex justify-center px-4 pointer-events-none"
      role="status"
      aria-live="polite"
    >
      {!reduce && <ConfettiBurst count={24} centerX={50} centerY={10} spread={32} />}

      <motion.div
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: -18, scale: 0.94 }}
        animate={
          exiting
            ? reduce
              ? { opacity: 0 }
              : { opacity: 0, y: -12, scale: 0.96 }
            : { opacity: 1, y: 0, scale: 1 }
        }
        transition={
          exiting
            ? { duration: 0.28, ease: 'easeOut' }
            : { type: 'spring', stiffness: 360, damping: 26 }
        }
        className="relative z-10 inline-flex items-center gap-3 rounded-2xl border border-border/80 bg-card/95 backdrop-blur-md px-4 py-2.5 shadow-xl"
      >
        <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
          <Check className="w-4 h-4 stroke-[2.5]" />
        </span>

        <div className="min-w-0 pr-1">
          <div className="flex items-center gap-2">
            <span className="text-ui-sm font-semibold text-foreground">Step complete</span>
            <span className="inline-flex items-center rounded-full bg-emerald-500/12 px-2 py-0.5 text-ui-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
              <AnimatedPoints points={pointsEarned} duration={550} suffix=" pts" />
            </span>
          </div>
          {stepTitle && (
            <p className="text-ui-xs text-muted-foreground truncate max-w-[300px] mt-0.5">
              {stepTitle}
            </p>
          )}
        </div>
      </motion.div>
    </div>
  );
}

// ============== Milestone Celebration (Editorial Apple/Linear Sheet) ==============

function MilestoneCelebration({
  pointsEarned,
  milestoneTitle,
  chapterName,
  sessionId,
  totalScore,
  leaderboardMessage,
  icon,
  image,
  congratsTitle,
  body,
  hideFeedback,
  primaryAction,
  closeLabel,
  onComplete,
}: Omit<CelebrationData, 'type'> & {
  onComplete: () => void;
}) {
  const reduce = useReducedMotion();
  const [exiting, setExiting] = useState(false);
  const [feedbackGiven, setFeedbackGiven] = useState<'up' | 'down' | null>(null);
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);

  const chapterKey = chapterName || milestoneTitle || '';
  const learning = body ? undefined : CHAPTER_LEARNING[chapterKey];

  const handleClose = useCallback(() => {
    setExiting(true);
    setTimeout(onComplete, 220);
  }, [onComplete]);

  useEscapeKey(true, handleClose);

  const handleFeedback = useCallback(
    async (rating: 'up' | 'down') => {
      if (feedbackGiven || feedbackSubmitting) return;
      setFeedbackGiven(rating);
      setFeedbackSubmitting(true);

      if (sessionId && chapterKey) {
        try {
          await apiClient.submitChapterFeedback({
            session_id: sessionId,
            chapter_name: chapterKey,
            rating,
          });
        } catch (err) {
          console.error('Failed to submit chapter feedback:', err);
        }
      }

      setFeedbackSubmitting(false);
    },
    [feedbackGiven, feedbackSubmitting, sessionId, chapterKey],
  );

  const CustomIcon = icon;
  const heroImage = image ?? (!CustomIcon ? CELEBRATE_ART : undefined);
  const headline = congratsTitle || learning?.congratsTitle || `${milestoneTitle || 'Chapter'} Complete!`;
  const eyebrow = milestoneTitle
    ? `${milestoneTitle} complete`
    : chapterName
      ? `${chapterName} complete`
      : 'Milestone complete';
  const resolvedCloseLabel = closeLabel || 'Keep going';
  const showArrowOnClose = !closeLabel && !primaryAction;

  const serviceNameMap = useMemo(
    () => (learning ? buildServiceNameMap(learning.services) : new Map()),
    [learning],
  );

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={headline}
      initial={{ opacity: 0 }}
      animate={{ opacity: exiting ? 0 : 1 }}
      transition={{ duration: exiting ? 0.2 : 0.25 }}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-background/65 backdrop-blur-sm"
      onClick={handleClose}
    >
      <motion.div
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.93, y: 18 }}
        animate={
          exiting
            ? reduce
              ? { opacity: 0 }
              : { opacity: 0, scale: 0.96, y: 10 }
            : { opacity: 1, scale: 1, y: 0 }
        }
        transition={
          exiting
            ? { duration: 0.2, ease: 'easeIn' }
            : { type: 'spring', stiffness: 320, damping: 26 }
        }
        onClick={e => e.stopPropagation()}
        className="relative w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-3xl border border-border/80 bg-card shadow-2xl"
      >
        <ModalConfetti />

        {/* Frosted Close Button */}
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close celebration"
          className="absolute top-3.5 right-3.5 z-20 flex h-8 w-8 items-center justify-center rounded-full border border-border/60 bg-card/85 backdrop-blur-sm text-muted-foreground hover:text-foreground hover:bg-card transition-colors shadow-xs"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Warm Editorial Hero Banner */}
        {heroImage ? (
          <div className="relative overflow-hidden bg-secondary/30">
            <img
              src={heroImage}
              alt=""
              width={512}
              height={240}
              className="w-full h-40 object-cover"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-card to-transparent"
            />
          </div>
        ) : (
          <div className="pt-8 pb-2 flex justify-center">
            <div
              className="flex h-14 w-14 items-center justify-center rounded-2xl border border-border/70 shadow-sm"
              style={{
                backgroundColor: 'var(--brand-spark-soft)',
                color: 'var(--brand-spark)',
              }}
            >
              {CustomIcon ? <CustomIcon className="w-7 h-7" /> : <Trophy className="w-7 h-7" />}
            </div>
          </div>
        )}

        {/* Title & Compact Score Strip */}
        <div className="px-6 sm:px-7 pt-4 pb-5 text-center space-y-3">
          <p
            className="text-ui-2xs font-semibold uppercase tracking-[0.14em]"
            style={{ color: 'var(--brand-spark)' }}
          >
            {eyebrow}
          </p>

          <h2 className="text-2xl font-semibold tracking-tight text-foreground leading-snug">
            {headline}
          </h2>

          {/* Compact High-Contrast Score & Momentum Strip */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 border border-emerald-500/25 px-3 py-1 text-ui-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
              <AnimatedPoints points={pointsEarned} duration={700} suffix=" pts" />
            </span>

            {totalScore !== undefined && (
              <span className="inline-flex items-center gap-1 rounded-full bg-secondary/80 border border-border/60 px-3 py-1 text-ui-xs font-medium tabular-nums text-muted-foreground">
                Total: <strong className="font-semibold text-foreground">{totalScore} pts</strong>
              </span>
            )}

            {leaderboardMessage && (
              <span
                className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-ui-xs font-medium"
                style={{
                  backgroundColor: 'var(--brand-spark-soft)',
                  color: 'var(--brand-spark)',
                }}
              >
                {leaderboardMessage}
              </span>
            )}
          </div>
        </div>

        {/* Custom Body Slot (e.g., Idea Studio Scorecard) */}
        {body && <div className="px-6 sm:px-7 pb-5">{body}</div>}

        {/* Inset "What You Built & Learned" Summary Card */}
        {learning && (
          <div className="px-6 sm:px-7 pb-5">
            <div className="rounded-2xl border border-border/60 bg-secondary/45 dark:bg-secondary/30 p-4 sm:p-5 space-y-3 text-left">
              <h3 className="text-ui-2xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                What you built &amp; learned
              </h3>

              <p className="text-ui-sm text-foreground leading-relaxed">
                {renderTextWithServices(learning.summary, serviceNameMap)}
              </p>

              <ul className="space-y-2 pt-0.5">
                {learning.bullets.map((bullet, i) => (
                  <motion.li
                    key={i}
                    initial={reduce ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: reduce ? 0 : 0.12 + i * 0.04, duration: 0.25 }}
                    className="flex items-start gap-2.5 text-ui-sm text-foreground/85 leading-relaxed"
                  >
                    <span className="mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                    <span>{renderTextWithServices(bullet, serviceNameMap)}</span>
                  </motion.li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* Compact Interactive Databricks Services & Official Docs */}
        {learning && learning.services.length > 0 && (
          <div className="px-6 sm:px-7 pb-5 text-left space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-ui-2xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                Databricks services &amp; docs
              </h3>
              <span className="text-ui-3xs text-muted-foreground/80">Click chip for overview · Docs opens guide</span>
            </div>

            <div className="flex flex-wrap gap-2">
              {learning.services.map(key => {
                const service = serviceData[key];
                if (!service) return null;
                return (
                  <div
                    key={key}
                    className="inline-flex items-center rounded-full border border-border/75 bg-card shadow-2xs overflow-hidden"
                  >
                    <ServicePopover serviceKey={key} position="right">
                      <div className="inline-flex items-center gap-1.5 pl-3 pr-2.5 py-1.5 text-ui-xs font-medium text-foreground/90 hover:bg-secondary/60 transition-colors cursor-pointer group">
                        <ServiceIcon serviceKey={key} />
                        <span>{service.name}</span>
                        <Info
                          className="w-3 h-3 opacity-55 group-hover:opacity-100 transition-opacity"
                          style={{ color: 'var(--brand-spark)' }}
                        />
                      </div>
                    </ServicePopover>
                    {service.docUrl && (
                      <a
                        href={service.docUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Open official ${service.name} documentation`}
                        aria-label={`${service.name} documentation`}
                        className="inline-flex items-center gap-1 border-l border-border/60 px-2.5 py-1.5 text-ui-3xs font-medium text-muted-foreground hover:bg-secondary/70 hover:text-foreground transition-colors"
                      >
                        <span>Docs</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Subtle Chapter Feedback Strip */}
        {!hideFeedback && (
          <div className="px-6 sm:px-7 pb-4">
            <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-3.5">
              <span className="text-ui-xs text-muted-foreground">
                {feedbackGiven ? 'Thanks for your feedback!' : 'How was this chapter?'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleFeedback('up')}
                  disabled={feedbackGiven !== null}
                  aria-label="Thumbs up"
                  title="Helpful chapter"
                  className={`inline-flex items-center justify-center rounded-full border p-1.5 transition-all ${
                    feedbackGiven === 'up'
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 scale-105'
                      : feedbackGiven === 'down'
                        ? 'border-transparent text-muted-foreground/30 cursor-not-allowed'
                        : 'border-border/70 bg-card text-muted-foreground hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-400'
                  }`}
                >
                  <ThumbsUp className={`w-4 h-4 ${feedbackGiven === 'up' ? 'fill-current' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => handleFeedback('down')}
                  disabled={feedbackGiven !== null}
                  aria-label="Thumbs down"
                  title="Could be improved"
                  className={`inline-flex items-center justify-center rounded-full border p-1.5 transition-all ${
                    feedbackGiven === 'down'
                      ? 'border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-400 scale-105'
                      : feedbackGiven === 'up'
                        ? 'border-transparent text-muted-foreground/30 cursor-not-allowed'
                        : 'border-border/70 bg-card text-muted-foreground hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400'
                  }`}
                >
                  <ThumbsDown className={`w-4 h-4 ${feedbackGiven === 'down' ? 'fill-current' : ''}`} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Full-Width Apple Pill CTA */}
        <div className="px-6 sm:px-7 pb-6 flex gap-2.5">
          {primaryAction && (
            <button
              type="button"
              onClick={() => {
                primaryAction.onClick();
                handleClose();
              }}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-ui-sm font-medium text-primary-foreground shadow-sm hover:opacity-90 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-foreground/25"
            >
              <span>{primaryAction.label}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={handleClose}
            autoFocus={!primaryAction}
            className={
              primaryAction
                ? 'flex-1 inline-flex items-center justify-center gap-2 rounded-full border border-border bg-card px-5 py-3 text-ui-sm font-medium text-foreground hover:bg-secondary/75 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-foreground/25'
                : 'group w-full inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-ui-sm font-medium text-primary-foreground shadow-sm hover:opacity-90 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-foreground/25'
            }
          >
            <span>{resolvedCloseLabel}</span>
            {showArrowOnClose && (
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            )}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ============== Main Export ==============

export function CelebrationOverlay({ celebration, onComplete }: CelebrationOverlayProps) {
  const handleComplete = useCallback(() => {
    onComplete();
  }, [onComplete]);

  if (!celebration) return null;

  if (celebration.type === 'milestone') {
    return <MilestoneCelebration {...celebration} onComplete={handleComplete} />;
  }

  return (
    <StepCelebration
      pointsEarned={celebration.pointsEarned}
      stepTitle={celebration.stepTitle}
      onComplete={handleComplete}
    />
  );
}

export default CelebrationOverlay;
