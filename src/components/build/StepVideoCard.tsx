import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ChevronDown, ExternalLink, Minimize2, Play, X } from 'lucide-react';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import type { StepVideo } from './focusBridge';

interface QuickVideoPreviewButtonProps {
  video: StepVideo;
  open: boolean;
  onToggle: () => void;
  testId?: string;
}

/**
 * Compact anchored "Quick video overview" trigger card used across Build Studio
 * and Idea Studio. Pairs with `<StepVideoCard variant="inline" />` below the header.
 */
export function QuickVideoPreviewButton({
  video,
  open,
  onToggle,
  testId,
}: QuickVideoPreviewButtonProps) {
  return (
    <button
      type="button"
      aria-expanded={open}
      data-testid={testId}
      onClick={onToggle}
      className={`group flex items-center gap-3 rounded-xl border p-2 pr-3 text-left transition-all duration-150 shrink-0 max-w-full md:max-w-[280px] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
        open
          ? 'border-primary/50 bg-primary/[0.06] ring-1 ring-primary/15 shadow-xs'
          : 'border-border/80 bg-secondary/40 hover:border-foreground/30 hover:bg-secondary/70 hover:shadow-xs'
      }`}
    >
      <div className="relative h-12 w-20 flex-shrink-0 overflow-hidden rounded-lg bg-slate-900">
        <img
          src={`https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`}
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
          {video.overviewLabel}
        </span>
      </div>
      <ChevronDown
        className={`w-4 h-4 flex-shrink-0 text-muted-foreground transition-transform duration-200 ${
          open ? 'rotate-180 text-foreground' : ''
        }`}
      />
    </button>
  );
}

interface StepVideoCardProps {
  video: StepVideo;
  /** 'rail' sits quietly in the FocusBuildView sticky sidebar; 'inline' expands inside FocusStepCard. */
  variant?: 'rail' | 'inline';
  onClose?: () => void;
}

export function StepVideoCard({ video, variant = 'rail', onClose }: StepVideoCardProps) {
  const [playingId, setPlayingId] = useState<string | null>(null);
  const isPlaying = playingId === video.id;

  const watchUrl = `https://www.youtube.com/watch?v=${video.id}`;
  const embedUrl = `https://www.youtube-nocookie.com/embed/${video.id}?rel=0&modestbranding=1&autoplay=1`;
  const thumbUrl = `https://img.youtube.com/vi/${video.id}/hqdefault.jpg`;

  if (variant === 'inline') {
    return (
      <div className="rounded-xl border border-border/70 bg-secondary/35 overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-border/60 bg-card/70">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-white"
              style={{ backgroundColor: 'var(--brand-spark)' }}
              aria-hidden="true"
            >
              <Play className="w-3 h-3 fill-current ml-0.5" />
            </span>
            <div className="min-w-0">
              <div className="text-ui-2xs font-medium text-muted-foreground">
                Short walkthrough · {video.topic}
              </div>
              <div className="text-ui-xs font-semibold text-foreground truncate">
                {video.title}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <a
              href={watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-card px-2.5 py-1 text-ui-2xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/70 transition-colors"
            >
              <span>YouTube</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close video walkthrough"
                className="rounded-full p-1 text-muted-foreground hover:text-foreground hover:bg-secondary/70 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="p-4 flex flex-col items-center gap-2.5">
          <div
            className={`w-full overflow-hidden rounded-xl border border-border/60 bg-slate-950 ${
              video.short ? 'max-w-[260px] aspect-[9/16]' : 'max-w-[560px] aspect-video'
            }`}
          >
            {isPlaying ? (
              <iframe
                src={embedUrl}
                title={video.title}
                loading="lazy"
                allowFullScreen
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                className="h-full w-full border-0"
              />
            ) : (
              <button
                type="button"
                onClick={() => setPlayingId(video.id)}
                className="group relative block h-full w-full cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-foreground/25"
                aria-label={`Play ${video.title}`}
              >
                <img
                  src={thumbUrl}
                  alt={video.title}
                  loading="lazy"
                  className="h-full w-full object-cover opacity-90 transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/20 group-hover:bg-slate-950/10 transition-colors"
                >
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-950/75 text-white ring-1 ring-white/40 shadow-lg backdrop-blur-sm transition-transform duration-200 group-hover:scale-110">
                    <Play className="h-5 w-5 fill-current ml-0.5" />
                  </span>
                </span>
              </button>
            )}
          </div>
          <p className="text-ui-xs text-muted-foreground text-center max-w-[46ch]">
            {video.subtitle}
          </p>
        </div>
      </div>
    );
  }

  // Calm desktop sidebar rail card
  return (
    <div className="rounded-2xl border border-border/80 bg-card studio-sheet overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border/60">
        <div className="min-w-0">
          <div className="text-ui-3xs font-semibold uppercase tracking-wider text-muted-foreground">
            Short walkthrough
          </div>
          <div className="text-ui-xs font-semibold text-foreground truncate mt-0.5">
            {video.topic}
          </div>
        </div>
        <a
          href={watchUrl}
          target="_blank"
          rel="noopener noreferrer"
          title="Open on YouTube"
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-ui-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/70 transition-colors flex-shrink-0"
        >
          <span>YouTube</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      <div className="p-3 space-y-2.5">
        <div
          className={`w-full overflow-hidden rounded-xl border border-border/60 bg-slate-950 ${
            isPlaying && video.short ? 'aspect-[9/16] max-h-[340px] mx-auto' : 'aspect-video'
          }`}
        >
          {isPlaying ? (
            <iframe
              src={embedUrl}
              title={video.title}
              loading="lazy"
              allowFullScreen
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              className="h-full w-full border-0"
            />
          ) : (
            <button
              type="button"
              onClick={() => setPlayingId(video.id)}
              className="group relative block h-full w-full cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-foreground/25"
              aria-label={`Play ${video.title}`}
            >
              <img
                src={thumbUrl}
                alt={video.title}
                loading="lazy"
                className="h-full w-full object-cover opacity-90 transition-transform duration-300 group-hover:scale-[1.03]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/20 group-hover:bg-slate-950/10 transition-colors"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-950/75 text-white ring-1 ring-white/40 shadow-md backdrop-blur-sm transition-transform duration-200 group-hover:scale-110">
                  <Play className="h-4 w-4 fill-current ml-0.5" />
                </span>
              </span>
              <span className="pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-slate-950/70 px-2 py-0.5 text-ui-3xs font-medium text-white ring-1 ring-white/25 backdrop-blur-sm">
                Play inline
              </span>
            </button>
          )}
        </div>
        <div className="px-0.5">
          <div className="text-ui-xs font-medium text-foreground leading-snug">{video.title}</div>
          <p className="text-ui-2xs text-muted-foreground leading-relaxed mt-0.5">
            {video.subtitle}
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Whisper-light floating Picture-in-Picture walkthrough dock anchored cleanly
 * in the bottom-right corner on desktop (md+).
 *
 * - Resting state: compact frosted pill with mini thumbnail + "Watch · <Topic>"
 * - Expanded state: 1-click inline youtube-nocookie player right alongside the step
 * - Tucked state: tiny unobtrusive Play icon pill if the learner minimizes it
 */
export function FloatingVideoDock({ video }: { video: StepVideo | null }) {
  const reduce = useReducedMotion();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [tucked, setTucked] = useState(false);

  const isExpanded = Boolean(video && expandedId === video.id);
  useEscapeKey(isExpanded, () => setExpandedId(null));

  if (!video) return null;

  const watchUrl = `https://www.youtube.com/watch?v=${video.id}`;
  const embedUrl = `https://www.youtube-nocookie.com/embed/${video.id}?rel=0&modestbranding=1&autoplay=1`;
  const thumbUrl = `https://img.youtube.com/vi/${video.id}/hqdefault.jpg`;

  return (
    <div className="fixed bottom-5 right-5 z-40 hidden md:block">
      {isExpanded ? (
        <motion.div
          key={`pip-${video.id}`}
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 340, damping: 28 }}
          className={`rounded-2xl border border-border/80 bg-card/95 backdrop-blur-md shadow-2xl overflow-hidden ${
            video.short ? 'w-[272px]' : 'w-[356px]'
          }`}
          role="dialog"
          aria-label={`Walkthrough video: ${video.title}`}
        >
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-border/60 bg-card/90">
            <div className="min-w-0">
              <div className="text-ui-3xs font-semibold uppercase tracking-wider text-muted-foreground">
                Short walkthrough · {video.topic}
              </div>
              <div className="text-ui-xs font-semibold text-foreground truncate mt-0.5">
                {video.title}
              </div>
            </div>
            <div className="flex items-center gap-1 flex-shrink-0">
              <a
                href={watchUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Open on YouTube"
                className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-ui-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/75 transition-colors"
              >
                <span>YouTube</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <button
                type="button"
                onClick={() => setExpandedId(null)}
                aria-label="Minimize walkthrough player"
                title="Minimize"
                className="rounded-full p-1 text-muted-foreground hover:text-foreground hover:bg-secondary/75 transition-colors"
              >
                <Minimize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="p-2.5 bg-slate-950/95">
            <div
              className={`w-full overflow-hidden rounded-xl bg-slate-950 ${
                video.short ? 'aspect-[9/16] max-h-[420px] mx-auto' : 'aspect-video'
              }`}
            >
              <iframe
                src={embedUrl}
                title={video.title}
                loading="lazy"
                allowFullScreen
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                className="h-full w-full border-0"
              />
            </div>
          </div>
        </motion.div>
      ) : tucked ? (
        <button
          type="button"
          onClick={() => setTucked(false)}
          aria-label={`Show ${video.topic} walkthrough video`}
          title={`Watch: ${video.topic}`}
          className="spotlight-pill-static spotlight-pill--media inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-ui-xs font-semibold shadow-lg backdrop-blur-md"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>{video.topic}</span>
        </button>
      ) : (
        <motion.div
          key={`dock-${video.id}`}
          initial={reduce ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          className="group flex items-center gap-2 rounded-full border border-border/80 bg-card/95 backdrop-blur-md pl-1.5 pr-2 py-1.5 shadow-lg hover:shadow-xl hover:border-foreground/20 transition-all"
        >
          <button
            type="button"
            onClick={() => setExpandedId(video.id)}
            aria-label={`Play short walkthrough: ${video.title}`}
            className="flex items-center gap-2.5 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-foreground/25 rounded-full pr-1"
          >
            <span className="relative block h-8 w-12 flex-shrink-0 overflow-hidden rounded-full bg-slate-950 border border-border/60">
              <img
                src={thumbUrl}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover opacity-85 transition-transform duration-300 group-hover:scale-105"
              />
              <span
                aria-hidden="true"
                className="absolute inset-0 flex items-center justify-center bg-slate-950/25"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-950/80 text-white ring-1 ring-white/40">
                  <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
                </span>
              </span>
            </span>

            <span className="min-w-0 leading-tight">
              <span className="block text-ui-xs font-semibold text-foreground whitespace-nowrap">
                Watch · {video.topic}
              </span>
              <span className="block text-ui-3xs text-muted-foreground whitespace-nowrap">
                Short walkthrough
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setTucked(true)}
            aria-label="Minimize walkthrough pill"
            title="Minimize"
            className="rounded-full p-1 text-muted-foreground/70 hover:text-foreground hover:bg-secondary/80 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </motion.div>
      )}
    </div>
  );
}
