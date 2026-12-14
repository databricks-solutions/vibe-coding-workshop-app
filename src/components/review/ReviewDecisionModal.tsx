import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, Loader2, RotateCcw, X } from 'lucide-react';
import type { IdeaReviewDecision } from '../../api/client';
import { REVIEW_DECISION_META } from './reviewDecisionMeta';

interface Props {
  action: IdeaReviewDecision;
  ideaTitle: string;
  revision?: number;
  initialNote?: string;
  warningBanner?: string | null;
  submitting?: boolean;
  error?: string | null;
  onConfirm: (note: string) => Promise<void> | void;
  onCancel: () => void;
}

/** Focused modal to capture a required reviewer comment for any decision (approve, return, or reject). */
export function ReviewDecisionModal({
  action,
  ideaTitle,
  revision,
  initialNote = '',
  warningBanner = null,
  submitting = false,
  error = null,
  onConfirm,
  onCancel,
}: Props) {
  const [note, setNote] = useState(initialNote);
  const [seedKey, setSeedKey] = useState(`${action}::${initialNote}`);
  const nextSeedKey = `${action}::${initialNote}`;
  if (seedKey !== nextSeedKey) {
    setSeedKey(nextSeedKey);
    setNote(initialNote);
  }
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const meta = REVIEW_DECISION_META[action];

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [action]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onCancel, submitting]);

  const trimmed = note.trim();
  const handleSubmit = () => {
    if (!trimmed || submitting) return;
    void onConfirm(trimmed);
  };

  const ActionIcon = action === 'approve' ? Check : action === 'changes_requested' ? RotateCcw : X;

  return createPortal(
    <div
      className="fixed inset-0 z-[1200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
      onMouseDown={() => !submitting && onCancel()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-decision-modal-title"
        className="relative w-full max-w-lg rounded-2xl border border-border bg-card shadow-2xl overflow-hidden animate-scale-in"
        onMouseDown={e => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onCancel}
          disabled={submitting}
          aria-label="Cancel"
          className="absolute top-3.5 right-3.5 p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary/70 disabled:opacity-40"
        >
          <X className="w-4 h-4" />
        </button>

        <header className={`px-6 pt-5 pb-4 border-b border-border bg-gradient-to-b ${meta.accentHeader}`}>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-ui-2xs font-semibold ${meta.accentBadge}`}
          >
            <ActionIcon className="w-3 h-3" />
            {meta.title}
            {revision ? ` · rev ${revision}` : ''}
          </span>
          <h3 id="review-decision-modal-title" className="text-ui-lg font-semibold text-foreground mt-2 pr-8">
            {ideaTitle}
          </h3>
          <p className="text-ui-xs text-muted-foreground mt-1">{meta.subtitle}</p>
        </header>

        <div className="px-6 py-4 space-y-3.5">
          {warningBanner && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/[0.08] px-3.5 py-2.5 text-ui-xs text-amber-800 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <span>{warningBanner}</span>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label htmlFor="review-decision-note" className="text-ui-sm font-semibold text-foreground">
                {meta.prompt}
              </label>
              <span className="text-ui-2xs font-medium text-muted-foreground">Required</span>
            </div>

            <div className="flex flex-wrap gap-1.5 mb-2.5">
              {meta.chips.map(chip => (
                <button
                  key={chip}
                  type="button"
                  disabled={submitting}
                  onClick={() =>
                    setNote(prev => (prev.trim() ? `${prev.trim()}\n- ${chip}` : `${chip}: `))
                  }
                  className="px-2.5 py-1 rounded-full border border-border bg-secondary/40 text-ui-2xs font-medium text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors disabled:opacity-40"
                >
                  + {chip}
                </button>
              ))}
            </div>

            <textarea
              id="review-decision-note"
              ref={textareaRef}
              value={note}
              onChange={e => setNote(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              rows={4}
              placeholder={meta.placeholder}
              disabled={submitting}
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-ui-sm text-foreground placeholder:text-muted-foreground/70 outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/20 resize-y"
            />
          </div>

          {error && <p className="text-ui-xs text-rose-500 font-medium">{error}</p>}
        </div>

        <footer className="px-6 py-3.5 border-t border-border bg-secondary/20 flex items-center gap-2.5">
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="px-3.5 py-2 rounded-xl text-ui-sm font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/70 disabled:opacity-40"
          >
            Cancel
          </button>
          <span className="text-ui-2xs text-muted-foreground hidden sm:inline">⌘↵ to submit</span>
          <button
            type="button"
            disabled={!trimmed || submitting}
            onClick={handleSubmit}
            className={`ml-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-ui-sm font-semibold shadow-sm transition-colors disabled:opacity-40 ${meta.confirmButton}`}
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ActionIcon className="w-4 h-4" />}
            {submitting ? meta.submittingLabel : meta.confirmLabel}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
