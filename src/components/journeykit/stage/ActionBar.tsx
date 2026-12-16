import { useEffect, useId, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Loader2, MessageSquareWarning, PenLine, RefreshCw, Swords, X } from 'lucide-react';
import { RefineButton } from '../ui/RefineButton';
import { VoiceTextarea } from '../ui/VoiceTextarea';
import { GhostButton, PrimaryButton, SecondaryButton } from '../ui/primitives';
import { StepDock, type DockProgress } from './StepDock';

interface ActionBarProps {
  onBack?: () => void;
  backLabel?: string;
  /** Quiet actions between Back and the primary button. */
  secondary?: ReactNode;
  primaryLabel?: ReactNode;
  onPrimary?: () => void;
  primaryDisabled?: boolean;
  /** Small helper line under the bar, e.g. what happens next. */
  note?: ReactNode;
  /** Replaces the primary button, e.g. with "Continue" on an approved step. */
  primary?: ReactNode;
  /**
   * Pins the buttons to the bottom of the screen beside the journey progress. The bar renders
   * with `display: contents` so the dock can stick for the whole height of the step above it.
   */
  dock?: DockProgress;
  children?: ReactNode;
}

/** The bottom row of every guided screen: Back left, quiet actions middle, one primary action right. */
export function ActionBar({ onBack, backLabel = 'Back', secondary, primaryLabel, onPrimary, primaryDisabled, note, primary, dock, children }: ActionBarProps) {
  const main = primary ?? (onPrimary && (
    <PrimaryButton size="lg" onClick={onPrimary} disabled={primaryDisabled}>
      {primaryLabel} <ArrowRight className="w-4 h-4" />
    </PrimaryButton>
  ));
  if (dock) {
    return (
      <div className="contents">
        {children && <div className="@container/refine mt-5 space-y-3">{children}</div>}
        <StepDock
          {...dock}
          back={onBack && (
            <SecondaryButton onClick={onBack} title={backLabel} aria-label={backLabel} className="min-h-11 shrink-0 @max-sm/dock:w-11 @max-sm/dock:px-0">
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden @sm/dock:inline">Back</span>
            </SecondaryButton>
          )}
          secondary={secondary}
          note={note}
          actions={main}
        />
      </div>
    );
  }
  return (
    <div className="mt-8 pt-5 border-t border-border/60 space-y-3">
      {children}
      <div className="flex flex-wrap items-center gap-2">
        {onBack && <SecondaryButton onClick={onBack}><ArrowLeft className="w-4 h-4" /> {backLabel}</SecondaryButton>}
        {secondary}
        <div className="ml-auto flex items-center gap-3">{main}</div>
      </div>
      {note && <p className="text-ui-sm text-muted-foreground text-right">{note}</p>}
    </div>
  );
}

interface StepActionsProps {
  canApprove: boolean;
  /** A preview may differ from the saved choice. Require an explicit action there. */
  allowEnter?: boolean;
  requirement?: string;
  approveLabel: string;
  onApprove: () => void;
  onChange: (feedback: string) => void;
  onChallenge: () => void;
  /** Label for the challenge button, e.g. "Pressure-test" on the numbers. */
  challengeLabel?: string;
  challenging: boolean;
  pushbacks: string[] | null;
  onDismissPushbacks: () => void;
  busy: boolean;
  approved: boolean;
  /** Shown instead of the approve button when the step is already approved and not the current step. */
  onContinue?: () => void;
  continueLabel?: string;
  onBack?: () => void;
  backLabel?: string;
  /** Extra quiet action, e.g. "Skip this step". */
  extra?: ReactNode;
  showKeyHint?: boolean;
  dock?: DockProgress;
}

/**
 * The AI-DLC gate for every idea step, built on ActionBar: approve (Enter),
 * ask for a targeted change (voice or text), or have the AI push back.
 */
export function StepActions({
  allowEnter = true,
  canApprove, requirement, approveLabel, onApprove, onChange, onChallenge, challengeLabel = 'Challenge me', challenging, pushbacks, onDismissPushbacks, busy, approved, onContinue, continueLabel, onBack, backLabel, extra, showKeyHint = false, dock,
}: StepActionsProps) {
  const [editing, setEditing] = useState(false);
  const [feedback, setFeedback] = useState('');
  const noteId = useId();
  const continuing = approved && !!onContinue;
  const note = continuing ? undefined
    : busy ? 'Working…'
    : canApprove ? continueLabel : requirement;

  const submit = (text: string) => {
    if (!text.trim()) return;
    onChange(text.trim());
    setFeedback('');
    setEditing(false);
    onDismissPushbacks();
  };

  useEffect(() => {
    if (!allowEnter) return;
    const onKey = (e: KeyboardEvent) => {
      // Enter on a focused control should only activate that control, never approve the idea.
      if (e.defaultPrevented || e.repeat || e.isComposing || e.target !== document.body) return;
      if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.shiftKey && !editing && !busy) {
        if (approved && onContinue) onContinue();
        else if (canApprove) onApprove();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [allowEnter, approved, busy, canApprove, editing, onApprove, onContinue]);

  const secondary = !editing && extra;

  const refine = !editing && (
    <div className="grid grid-cols-1 @xl/refine:grid-cols-2 @4xl/refine:grid-cols-[1fr_auto_auto] items-center gap-2 rounded-xl border border-dashed border-border bg-secondary/30 p-2">
      <p className="col-span-full @4xl/refine:col-auto text-ui-sm text-muted-foreground px-2">
        <span className="font-semibold text-foreground">{approved ? 'Want to revisit it?' : 'Not quite right?'}</span>{' '}
        {approved ? 'You can still change it.' : 'Refine it before you approve.'}
      </p>
      <RefineButton icon={PenLine} tone="primary" label="Change something" hint="Say or type what to fix" onClick={() => setEditing(true)} disabled={busy} />
      <RefineButton
        icon={challenging ? Loader2 : Swords}
        spin={challenging}
        tone="violet"
        label={challengeLabel}
        hint="Hear what a reviewer would push back on"
        onClick={onChallenge}
        disabled={busy || challenging}
      />
    </div>
  );

  const primary = continuing ? (
    <PrimaryButton size="lg" onClick={onContinue}>
      {continueLabel ?? 'Continue'} <ArrowRight className="w-4 h-4" />
    </PrimaryButton>
  ) : (
    <>
      {allowEnter && showKeyHint && canApprove && !busy && <span className="hidden @6xl/dock:inline text-ui-2xs text-muted-foreground whitespace-nowrap">Press Enter ↵</span>}
      <PrimaryButton size="lg" onClick={onApprove} disabled={!canApprove || busy} aria-describedby={note ? noteId : undefined}>
        {approveLabel} <ArrowRight className="w-4 h-4" />
      </PrimaryButton>
    </>
  );

  return (
    <ActionBar onBack={onBack} backLabel={backLabel} secondary={secondary} primary={primary} note={note && <span id={noteId}>{note}</span>} dock={dock}>
      {refine}
      {pushbacks && (
        <div className="rounded-xl border border-violet-500/30 bg-violet-500/5 p-3.5 animate-slide-up-fade">
          <div className="flex items-center justify-between mb-2">
            <p className="flex items-center gap-1.5 text-ui-xs font-semibold text-violet-500 dark:text-violet-300">
              <MessageSquareWarning className="w-3.5 h-3.5" /> A product lead would push back on…
            </p>
            <button onClick={onDismissPushbacks} aria-label="Dismiss" className="p-1 text-muted-foreground hover:text-foreground"><X className="w-3.5 h-3.5" /></button>
          </div>
          <div className="flex flex-wrap gap-2">
            {pushbacks.map((p, i) => (
              <button
                key={p}
                onClick={() => submit(p)}
                title="Apply this as feedback"
                className="text-left text-ui-sm px-3 py-1.5 rounded-lg border border-violet-500/25 bg-card hover:border-violet-400 hover:bg-violet-500/10 text-foreground transition-all animate-cascade-in"
                style={{ animationDelay: `${i * 70}ms` }}
              >
                {p}
              </button>
            ))}
          </div>
          <p className="text-ui-2xs text-muted-foreground mt-2">Tap one to apply it.</p>
        </div>
      )}

      {editing && (
        <div className="animate-slide-up-fade">
          <VoiceTextarea
            value={feedback}
            onChange={setFeedback}
            autoFocus
            rows={2}
            placeholder="What should change? Speak or type. Ctrl+Enter to apply."
            onSubmit={() => submit(feedback)}
          />
          <div className="flex justify-end gap-2 mt-2">
            <GhostButton onClick={() => { setEditing(false); setFeedback(''); }}>Cancel</GhostButton>
            <SecondaryButton onClick={() => submit(feedback)} disabled={!feedback.trim()}>
              <RefreshCw className="w-3.5 h-3.5" /> Apply change
            </SecondaryButton>
          </div>
        </div>
      )}
    </ActionBar>
  );
}

