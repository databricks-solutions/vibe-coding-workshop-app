import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { apiClient, type ConfigVersionInfo, type SectionInput } from '../../api/client';
import { DEFAULT_ASSISTANT_KEY, labelForAssistantKey } from '../../constants/codingAssistantForks';
import { Disclosure } from '../layout/PageHeader';
import { ImageGallery } from '../ImageGallery';
import { MarkdownWithCopy } from '../MarkdownWithCopy';
import { promptFields, type PromptDraft, type PromptFields, type PromptTab } from './promptDrafts';
import { usePromptTest } from './usePromptTest';

interface PromptEditorProps {
  shared: SectionInput;
  prompt: SectionInput;
  assistant: string;
  assistantPicker: ReactNode;
  variantActions: ReactNode;
  draft?: PromptDraft;
  onDraft: (draft: PromptDraft | null) => void;
  onBack: () => void;
  onSave: (row: SectionInput) => void;
  onImages: (row: SectionInput) => void;
  onToast: (message: string, type: 'success' | 'error') => void;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}

const fields = {
  system_prompt: { label: 'System prompt', hint: 'Instructions for the AI model.' },
  input_template: { label: 'Input template', hint: 'Use {use_case_description} to include the prompt template content.' },
  how_to_apply: { label: 'How to apply', hint: 'Instructions shown in the workflow. Markdown supported.' },
  expected_output: { label: 'Expected output', hint: 'Results and examples shown in the workflow. Markdown supported.' },
};
const secondary = 'rounded-md px-3 py-2 text-ui-sm font-medium hover:bg-secondary disabled:opacity-50';
const primary = 'rounded-md bg-primary px-4 py-2 text-ui-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50';
const input = 'mt-1 w-full rounded-md border border-border bg-card px-3 py-2 text-ui-base text-foreground focus-visible:ring-2 focus-visible:ring-ring';

// The parent keys this component by (section, assistant), so previews, history
// requests and streams cannot carry over to a different prompt.
export function PromptEditor({
  shared, prompt, assistant, assistantPicker, variantActions, draft, onDraft, onBack,
  onSave, onImages, onToast, busy, setBusy,
}: PromptEditorProps) {
  const tag = shared.section_tag;
  const isVariant = assistant !== DEFAULT_ASSISTANT_KEY;
  const [editing, setEditing] = useState(!!draft);
  const [tab, setTab] = useState<PromptTab>(draft?.tab ?? 'system_prompt');
  const [history, setHistory] = useState<ConfigVersionInfo[] | null>();
  const [old, setOld] = useState<SectionInput>();
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const saveDialog = useRef<HTMLDialogElement>(null);
  const sharedTab = tab === 'how_to_apply' || tab === 'expected_output';
  const saved = promptFields(prompt, shared);
  const display = old ? promptFields(old, isVariant ? shared : old) : saved;
  // Default's shared fields may have changed while a variant draft was parked.
  const values = draft && isVariant ? {
    ...saved,
    input_template: draft.values.input_template,
    system_prompt: draft.values.system_prompt,
    bypass_llm: draft.values.bypass_llm,
  } : draft?.values ?? display;
  const test = usePromptTest(tag, assistant, values, onToast);
  const label = labelForAssistantKey(assistant);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    let active = true;
    apiClient.getSectionInputVersions(tag, assistant)
      .then(rows => { if (active) setHistory(rows); })
      .catch(() => { if (active) setHistory(null); });
    return () => { active = false; };
  }, [tag, assistant, prompt.version]);

  function change(changes: Partial<PromptFields>) {
    const next = { ...values, ...changes };
    const same = (Object.keys(next) as (keyof PromptFields)[]).every(field => saved[field] === next[field]);
    onDraft(same ? null : { values: next, tab, version: draft?.version ?? prompt.version });
  }

  function cancel() {
    if (draft && !window.confirm('Discard unsaved changes to this prompt?')) return;
    onDraft(null);
    setEditing(false);
    test.clear();
  }

  async function selectVersion(version: number) {
    if (draft && !window.confirm(`Discard unsaved changes and view version ${version}?`)) return;
    setBusy(true);
    try {
      const row = version === prompt.version ? undefined : await apiClient.getSectionInputByVersion(tag, version, assistant);
      // Only release the draft if the selected version was actually available.
      onDraft(null);
      setOld(row);
      setEditing(false);
      test.clear();
      body.current?.scrollTo(0, 0);
    } catch {
      onToast('Could not load version. Your changes are intact.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!draft || busy) return;
    setSaving(true);
    setBusy(true);
    try {
      const row = await apiClient.createSectionInput({
        ...values, section_tag: tag, coding_assistant: assistant, order_number: prompt.order_number,
      });
      onSave({ ...prompt, ...row, how_to_apply_images: shared.how_to_apply_images, expected_output_images: shared.expected_output_images });
      onDraft(null);
      setEditing(false);
      onToast(`Saved ${label} version ${row.version}`, 'success');
    } catch (error) {
      onToast(error instanceof Error ? `Save failed: ${error.message}` : 'Could not save changes.', 'error');
    } finally {
      saveDialog.current?.close();
      setBusy(false);
      setSaving(false);
    }
  }

  async function changeImage(field: 'how_to_apply' | 'expected_output', image: File | string) {
    const key = field === 'how_to_apply' ? 'how_to_apply_images' : 'expected_output_images';
    const images = shared[key] ?? [];
    setUploading(true);
    setBusy(true);
    try {
      if (typeof image === 'string') {
        await apiClient.deleteSectionImage(image, tag, field);
        onImages({ ...shared, [key]: images.filter(item => item.id !== image) });
        onToast('Image deleted', 'success');
      } else {
        const result = await apiClient.uploadSectionImage(image, tag, field);
        onImages({ ...shared, [key]: [...images, result.image] });
        onToast('Image uploaded', 'success');
      }
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Could not update images', 'error');
    } finally {
      setBusy(false);
      setUploading(false);
    }
  }

  return (
    <section aria-label="Prompt editor" className="flex min-w-0 flex-1 flex-col [overflow-wrap:anywhere]">
      <div className="max-h-[45dvh] shrink-0 overflow-y-auto border-b border-border pb-3">
        <div className="flex min-w-0 items-center gap-2">
          <button className="flex shrink-0 items-center gap-1 rounded-md py-2 pr-1 text-ui-sm hover:text-primary" disabled={busy} onClick={onBack}>
            <ArrowLeft size={16} aria-hidden /> Sections
          </button>
          <h2 ref={heading} tabIndex={-1} className="min-w-0 truncate text-ui-md2 font-semibold" title={shared.section_title || tag}>
            {shared.section_title || tag}
          </h2>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {assistantPicker}
            <span className="text-ui-sm text-muted-foreground">v{old?.version ?? prompt.version}{old && ' · Read-only'}</span>
            {draft && <span role="status" className="text-ui-sm font-medium text-primary">Unsaved changes</span>}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <button
              className={`${secondary} border border-border`}
              disabled={busy || test.disabled}
              onClick={() => { test.run(); body.current?.scrollTo(0, 0); }}
            >
              {test.running ? 'Testing…' : 'Test'}
            </button>
            {old ? (
              <>
                <button className={secondary} disabled={busy} onClick={() => selectVersion(prompt.version)}>View latest</button>
                <button className={primary} disabled={busy} onClick={() => {
                  onDraft({ values, tab, version: prompt.version });
                  setOld(undefined);
                  setEditing(true);
                }}>Copy to draft</button>
              </>
            ) : (
              <>
                {!editing && (
                  <button disabled={busy} className={draft ? secondary : primary} onClick={() => setEditing(true)}>Edit</button>
                )}
                {(editing || draft) && (
                  <>
                    <button className={secondary} disabled={busy} onClick={cancel}>Cancel</button>
                    <button className={primary} disabled={busy || !draft} onClick={() => saveDialog.current?.showModal()}>Save</button>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <div ref={body} className="min-h-0 flex-1 overflow-y-auto py-3">
        {test.panel}
        <p className="text-ui-xs text-muted-foreground">
          {shared.order_number != null && `Step ${shared.order_number} · `}{tag}
        </p>
        {draft && draft.version !== prompt.version && (
          <p className="mt-2" role="alert">This draft is based on v{draft.version}. The latest version is v{prompt.version}. Review your changes before saving.</p>
        )}
        {editing && (
          <div className="my-3 grid gap-3 @4xl/prompts:grid-cols-2">
            <label className="text-ui-sm">Section title
              <input className={input} disabled={isVariant || busy} value={values.section_title} onChange={e => change({ section_title: e.target.value })} />
            </label>
            <label className="text-ui-sm">Description
              <input className={input} disabled={isVariant || busy} value={values.section_description} onChange={e => change({ section_description: e.target.value })} />
            </label>
          </div>
        )}
        {isVariant && (
          <p className="my-2 text-ui-sm text-muted-foreground">Switch to Default to edit the shared title, description, instructions, expected output and images.</p>
        )}
        <div role="group" aria-label="Prompt fields" className="my-3 flex flex-wrap gap-x-3 gap-y-1 border-b border-border">
          {(Object.keys(fields) as PromptTab[]).map(field => (
            <button
              key={field}
              aria-pressed={tab === field}
              className="border-b-2 border-transparent py-2 text-ui-sm font-medium text-muted-foreground hover:text-foreground aria-pressed:border-primary aria-pressed:text-primary"
              onClick={() => {
                setTab(field);
                if (draft) onDraft({ ...draft, tab: field });
              }}
            >
              {fields[field].label}{field === 'input_template' && values.bypass_llm && ' · Bypass'}
            </button>
          ))}
        </div>
        <p className="mb-3 text-ui-sm text-muted-foreground">{fields[tab].hint}</p>
        {tab === 'input_template' && (
          <label className="mb-3 flex items-center gap-2 text-ui-sm">
            <input type="checkbox" checked={values.bypass_llm} disabled={!!old || busy} onChange={e => change({ bypass_llm: e.target.checked })} />
            Return this template as-is (skip LLM)
          </label>
        )}
        {sharedTab && (
          <>
            {!isVariant && !old && <p className="mb-2 text-ui-xs text-muted-foreground">Image changes are saved immediately.</p>}
            <ImageGallery
              key={tab}
              images={tab === 'how_to_apply' ? shared.how_to_apply_images : shared.expected_output_images}
              editable={!old && !isVariant && (!busy || uploading)}
              onUpload={file => changeImage(tab, file)}
              onDelete={id => changeImage(tab, id)}
              isLoading={uploading}
              color={tab === 'how_to_apply' ? 'emerald' : 'amber'}
            />
          </>
        )}
        {editing ? (
          <textarea
            key={tab}
            aria-label={fields[tab].label}
            className={`${input} mb-4 min-h-40 font-mono text-ui-sm read-only:text-muted-foreground`}
            rows={12}
            value={values[tab]}
            readOnly={busy || (sharedTab && isVariant)}
            onChange={event => change({ [tab]: event.target.value })}
          />
        ) : (
          <MarkdownWithCopy className="mb-5" content={values[tab] || `_No ${fields[tab].label.toLowerCase()} defined._`} />
        )}
        <Disclosure title="Version history" summary={label}>
          {history === undefined && <p role="status">Loading versions…</p>}
          {history === null && <p role="alert">Could not load version history.</p>}
          {history?.length === 0 && <p>No versions found.</p>}
          {history?.map(item => (
            <button
              key={item.version}
              className="flex w-full flex-wrap justify-between gap-2 rounded py-2 text-left text-ui-sm hover:bg-secondary aria-pressed:text-primary"
              disabled={busy}
              aria-pressed={!draft && (old?.version ?? prompt.version) === item.version}
              onClick={() => selectVersion(item.version)}
            >
              <span>Version {item.version}{item.version === prompt.version && ' (latest)'}</span>
              <span className="text-muted-foreground">{[item.created_by, item.inserted_at].filter(Boolean).join(' · ')}</span>
            </button>
          ))}
        </Disclosure>
        <Disclosure title="Assistant variants">{variantActions}</Disclosure>
      </div>

      <dialog
        ref={saveDialog}
        aria-labelledby="save-prompt-title"
        className="m-auto w-96 max-w-[90vw] rounded-lg border border-border bg-card p-5 text-foreground backdrop:bg-black/50"
        onCancel={event => { if (saving) event.preventDefault(); }}
      >
        <h2 id="save-prompt-title" className="text-ui-lg font-semibold">Save new version?</h2>
        <p className="my-4">This will make your changes the active {label} prompt for {shared.section_title || tag}.</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button className={secondary} disabled={saving} onClick={() => saveDialog.current?.close()}>Cancel</button>
          <button className={primary} disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save new version'}</button>
        </div>
      </dialog>
    </section>
  );
}
