import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, ChevronDown, Pencil, RotateCcw } from 'lucide-react';
import type { SelectOption } from '../api/client';
import { useUseCaseBuilder } from '../hooks/useUseCaseBuilder';
import { UseCaseBuilderPanel } from './UseCaseBuilderPanel';
import { UseCaseDescriptionBox } from './UseCaseDescriptionBox';
import { SupportingResourceCard } from './library/SupportingResourceCard';
import { featuredResourceOf } from './library/supportingResource';
import { ContributionPanel } from './provenance/ContributionPanel';
import { useCaseOverview } from './useCasePresentation';
import { derivePills } from './outcomeMapTheme';

interface PreviewProps {
  previewRef: (node: HTMLElement | null) => void;
  option: SelectOption;
  title: string;
  content: string;
  brandUrl: string;
  edited: boolean;
  started: boolean;
  continuation?: ReactNode;
  canStart: boolean;
  onStart: () => void;
  onChange: () => void;
  onApply: (name: string, description: string, url: string) => void;
  onReset: () => void;
}

const quiet = 'inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-ui-sm font-medium text-muted-foreground hover:text-foreground hover:bg-secondary focus-visible:outline-primary';
const primary = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-ui-base font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed';
const input = 'mt-1.5 block w-full rounded-lg border border-border bg-background px-3 py-2 text-ui-base font-normal focus-visible:outline-primary';

/** The card answers why. This preview tells the learner what they'll build. */
export function LibraryUseCasePreview({
  previewRef, option, title, content, brandUrl, edited, started, continuation, canStart, onStart, onChange, onApply, onReset,
}: PreviewProps) {
  const id = useId();
  const [panel, setPanel] = useState<'details' | 'customize' | null>(null);
  const detailsButton = useRef<HTMLButtonElement>(null);
  const customizeButton = useRef<HTMLButtonElement>(null);
  const [name, setName] = useState(title);
  const [url, setUrl] = useState(brandUrl);
  const draft = useUseCaseBuilder();
  const stop = draft.handleStopStreaming;
  useEffect(() => () => stop(), [stop]);
  const text = draft.isEditing ? draft.editText : draft.outputText;
  const resource = featuredResourceOf(option);
  const overview = useCaseOverview(option, content);
  const capabilities = panel === 'details' && content ? derivePills(edited ? '' : option.value, content) : [];
  const close = () => {
    if (draft.isStreaming) draft.handleStopStreaming();
    (panel === 'customize' ? customizeButton : detailsButton).current?.focus({ preventScroll: true });
    setPanel(null);
  };

  function customize() {
    if (panel === 'customize') return close();
    setName(title);
    setUrl(brandUrl);
    draft.setOutputText(content);
    draft.setEditText(content);
    draft.setError(null);
    draft.setRefineFeedback('');
    setPanel('customize');
  }

  return (
    <section
      ref={previewRef}
      aria-label="Selected use case"
      className="@container/preview min-w-0 scroll-my-4 rounded-2xl border border-border bg-secondary/25 p-4 sm:p-5 wrap-anywhere motion-safe:animate-fade-in"
      onKeyDown={event => {
        if (event.key === 'Escape' && panel && !event.defaultPrevented) {
          event.preventDefault();
          close();
        }
      }}
    >
      <div className="flex flex-col gap-3 @3xl/preview:flex-row @3xl/preview:items-center @3xl/preview:justify-between">
        <div className="min-w-0 max-w-[68ch]">
          <p className="text-ui-xs font-medium text-muted-foreground">{started ? 'Selected use case' : 'What you’ll build'}</p>
          <h3 className="mt-1 text-ui-lg font-semibold tracking-tight text-foreground">
            {title}
            {edited && <span className="ml-2 text-ui-xs font-medium text-muted-foreground">Edited</span>}
          </h3>
          {!started && <p className="mt-1 text-ui-base leading-relaxed text-muted-foreground">
            {content.trim() ? overview : 'This use case has no brief yet. Choose another to get started.'}
          </p>}
        </div>
        {panel !== 'customize' && (started ? continuation : (
          <button type="button" className={`${primary} shrink-0`} disabled={!canStart} onClick={onStart}>
            Get Started <ArrowRight className="size-4" />
          </button>
        ))}
      </div>
      <div className="mt-2 -ml-2 flex flex-wrap items-center gap-1">
        <button
          type="button" ref={detailsButton} className={quiet} aria-expanded={panel === 'details'}
          aria-controls={panel === 'details' ? id : undefined}
          onClick={() => panel === 'details' ? close() : setPanel('details')}
          disabled={panel === 'customize'}
        >
          <ChevronDown className={`size-4 ${panel === 'details' ? 'rotate-180' : ''}`} />
          {panel === 'details' ? 'Hide details' : 'View details'}
        </button>
        {started ? (
          <button type="button" className={quiet} onClick={onChange}>
            <RotateCcw className="size-4" /> Change use case
          </button>
        ) : content.trim() && (
          <button
            type="button" ref={customizeButton} className={quiet} aria-expanded={panel === 'customize'}
            aria-controls={panel === 'customize' ? id : undefined} onClick={customize}
          >
            <Pencil className="size-3.5" /> {panel === 'customize' ? 'Cancel' : 'Customize'}
          </button>
        )}
      </div>
      {panel && (
        <div id={id} className="mt-3 space-y-4 border-t border-border pt-4">
          {panel === 'details' ? (
            <>
              {capabilities.length > 0 && (
                <ul aria-label="Capabilities" className="flex flex-wrap gap-2">
                  {capabilities.map(capability => <li key={capability} className="rounded-md bg-secondary px-2 py-1 text-ui-xs">{capability}</li>)}
                </ul>
              )}
              {content ? <UseCaseDescriptionBox inline heading="Full brief" useCase={title} content={content} />
                : <p className="text-ui-sm text-muted-foreground">No brief is available for this use case.</p>}
              {resource && <SupportingResourceCard resource={resource} />}
              {option.contribution && <ContributionPanel contribution={option.contribution} />}
            </>
          ) : (
            <>
              <div className="grid gap-4 @2xl/preview:grid-cols-2">
                <label className="text-ui-sm font-medium">Use case name
                  <input className={input} value={name} maxLength={Math.max(30, option.label.length)} onChange={e => setName(e.target.value)} />
                </label>
                <label className="text-ui-sm font-medium">Branding URL (optional)
                  <input className={input} type="url" value={url} placeholder="https://example.com" onChange={e => setUrl(e.target.value)} />
                </label>
              </div>
              <UseCaseBuilderPanel builder={draft} compact hideInputs hideSave />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button type="button" className={quiet} onClick={() => { onReset(); close(); }}>
                  <RotateCcw className="size-4" /> Reset to default
                </button>
                <button
                  type="button" className={primary} disabled={!name.trim() || !text.trim() || draft.isStreaming}
                  onClick={() => { onApply(name.trim(), text, url.trim()); close(); }}
                >
                  Apply changes
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
