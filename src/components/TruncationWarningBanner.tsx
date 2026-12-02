import { RefreshCw } from 'lucide-react';

interface TruncationWarningBannerProps {
  message: string;
  className?: string;
  /** When set, the banner shows a Regenerate button that calls it. */
  onRetry?: () => void;
}

/**
 * Shared amber banner shown when LLM generation stops at the token limit.
 * Used across all generation surfaces for a consistent look.
 */
export function TruncationWarningBanner({ message, className = '', onRetry }: TruncationWarningBannerProps) {
  return (
    <div
      className={`flex items-start gap-2 px-3 py-2.5 bg-amber-500/10 border border-amber-500/20 rounded-lg text-amber-300 text-ui-sm ${className}`}
    >
      <div className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0 mt-1.5" />
      <p className={onRetry ? 'min-w-0 flex-1' : undefined}>{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="shrink-0 flex items-center gap-1.5 rounded-lg px-2 py-1 text-amber-200 hover:bg-amber-500/20 hover:text-amber-100"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Regenerate
        </button>
      )}
    </div>
  );
}
