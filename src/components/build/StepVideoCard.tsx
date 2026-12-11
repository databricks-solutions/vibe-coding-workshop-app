import { useState } from 'react';
import { ExternalLink, Play, X } from 'lucide-react';
import type { StepVideo } from './focusBridge';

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
