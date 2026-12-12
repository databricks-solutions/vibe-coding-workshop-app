import { AlertTriangle, ArrowLeftRight, X } from 'lucide-react';

/** What the background session sync or explicit session switch tells the learner. */
export type SessionSyncMessage =
  | { kind: 'updated'; text: string }
  | { kind: 'newer'; sessionId: string; text: string }
  | { kind: 'load_error'; sessionId: string; text: string };

/**
 * A quiet notice when this session changed in Genie Code (or another tab), when
 * Genie Code started a newer session the learner may want to open, or when
 * switching to a saved session failed transiently.
 * Styled like BundleUpdateNotice and stacked above it.
 */
export function SessionSyncNotice({
  message,
  onOpen,
  onDismiss,
}: {
  message: SessionSyncMessage | null;
  onOpen: (sessionId: string) => void;
  onDismiss: () => void;
}) {
  if (!message) return null;
  const isError = message.kind === 'load_error';
  return (
    <div
      data-testid="session-sync-notice"
      className={`fixed inset-x-4 bottom-24 z-[100] mx-auto flex max-w-md items-center gap-3 rounded-2xl border bg-card/95 px-4 py-3 shadow-xl backdrop-blur ${
        isError ? 'border-amber-500/40' : 'border-primary/30'
      }`}
      role={isError ? 'alert' : 'status'}
    >
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
          isError ? 'bg-amber-500/15 text-amber-500' : 'bg-primary/10 text-primary'
        }`}
      >
        {isError ? <AlertTriangle className="h-4 w-4" /> : <ArrowLeftRight className="h-4 w-4" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-ui-sm font-semibold text-foreground">
          {message.kind === 'newer'
            ? 'New session in Genie Code'
            : isError
              ? 'Could not open saved session'
              : 'Updated from Genie Code'}
        </span>
        <span className="block text-ui-xs text-muted-foreground">{message.text}</span>
      </span>
      {(message.kind === 'newer' || isError) && (
        <button
          onClick={() => onOpen(message.sessionId)}
          className="shrink-0 rounded-lg bg-primary px-3 py-2 text-ui-sm font-semibold text-primary-foreground hover:opacity-90"
        >
          {isError ? 'Retry' : 'Open'}
        </button>
      )}
      <button
        onClick={onDismiss}
        aria-label="Dismiss"
        className="shrink-0 rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
