import { X } from 'lucide-react';

export const LAKEBASE_UNAVAILABLE_TEXT =
  "Progress can't be saved right now. Your work in this browser tab is kept, but it won't be saved to your session. Retry, or tell your facilitator.";

/**
 * Tells the learner their progress is not being saved (Lakebase is off or
 * unreachable, or a save just failed). Amber like TruncationWarningBanner.
 * It is an in-flow strip at the top of <main>, not a fixed overlay, so it
 * takes its own space and can never sit on top of (or intercept clicks on) the
 * header, navigation or the other notices.
 */
export function LakebaseUnavailableBanner({
  open,
  onDismiss,
}: {
  open: boolean;
  onDismiss: () => void;
}) {
  if (!open) return null;
  return (
    <div
      data-testid="lakebase-unavailable-banner"
      className="flex shrink-0 items-start gap-2 border-b border-amber-500/20 bg-amber-500/10 px-4 py-2.5 text-ui-sm text-amber-300"
      role="status"
    >
      <div className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
      <p className="min-w-0 flex-1">{LAKEBASE_UNAVAILABLE_TEXT}</p>
      <button
        onClick={onDismiss}
        aria-label="Dismiss"
        className="shrink-0 rounded-lg p-1 text-amber-300/80 hover:bg-amber-500/20 hover:text-amber-200"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
