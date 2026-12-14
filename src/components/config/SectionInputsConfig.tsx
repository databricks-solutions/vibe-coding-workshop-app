import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronRight, Plus, Search } from 'lucide-react';
import { apiClient, type SectionInput } from '../../api/client';
import {
  DEFAULT_ASSISTANT_KEY, FORKABLE_ASSISTANTS, isForkableAssistantId, labelForAssistantKey,
  type ForkableAssistantId,
} from '../../constants/codingAssistantForks';
import { WORKFLOW_SECTIONS } from '../../constants/workflowSections';
import { PromptEditor } from './PromptEditor';
import { confirmLeavePrompt, draftKey, usePromptDrafts, usePromptGuard } from './promptDrafts';

interface SectionInputsConfigProps {
  onToast: (message: string, type: 'success' | 'error') => void;
}

type Assistant = typeof DEFAULT_ASSISTANT_KEY | ForkableAssistantId;
type Catalog = Record<Assistant, SectionInput[]>;

const chapters = new Map<string, string>();
for (const group of WORKFLOW_SECTIONS) {
  for (const step of group.steps) {
    if (step?.sectionTag) chapters.set(step.sectionTag, group.chapter === 'Workshop' ? 'Agent Skills' : group.chapter);
    if (step?.sectionTag === 'bronze_table_metadata') {
      chapters.set('bronze_table_metadata_upload', group.chapter);
      chapters.set('bronze_table_metadata_generate', group.chapter);
    }
  }
}
const order = new Map([...chapters.keys()].map((tag, index) => [tag, index]));

function groupSections(rows: SectionInput[], search: string) {
  const query = search.trim().toLowerCase();
  const groups = new Map<string, SectionInput[]>();
  const position = (row: SectionInput) => order.get(row.section_tag) ?? (order.size + (row.order_number ?? 999));
  for (const row of [...rows].sort((a, b) => position(a) - position(b))) {
    const chapter = chapters.get(row.section_tag) || 'Other';
    if (![chapter, row.section_tag, row.section_title, row.order_number].join(' ').toLowerCase().includes(query)) continue;
    if (!groups.has(chapter)) groups.set(chapter, []);
    groups.get(chapter)!.push(row);
  }
  return [...groups];
}

export function SectionInputsConfig({ onToast }: SectionInputsConfigProps) {
  const [data, setData] = useState<{ catalog: Catalog; user: string; unavailable: ForkableAssistantId[] }>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.getLatestSectionInputs(DEFAULT_ASSISTANT_KEY),
      apiClient.getLatestSectionInputs('genie-code').catch(() => null),
      apiClient.getLatestSectionInputs('coda').catch(() => null),
      apiClient.getCurrentUser().catch(() => null),
    ]).then(([shared, genie, coda, identity]) => {
      if (!active) return;
      const unavailable: ForkableAssistantId[] = [];
      if (!genie) unavailable.push('genie-code');
      if (!coda) unavailable.push('coda');
      setData({
        catalog: { [DEFAULT_ASSISTANT_KEY]: shared, 'genie-code': genie ?? [], coda: coda ?? [] },
        user: identity?.user ?? '',
        unavailable,
      });
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt]);

  if (failed) return (
    <p role="alert">Could not load section prompts.{' '}
      <button className="underline" onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>Retry</button>
    </p>
  );
  if (!data) return <p role="status">Loading section prompts…</p>;
  return <PromptWorkspace {...data} onToast={onToast} />;
}

function PromptWorkspace({ catalog, user, unavailable, onToast }: SectionInputsConfigProps & {
  catalog: Catalog;
  user: string;
  unavailable: ForkableAssistantId[];
}) {
  const [rows, setRows] = useState(catalog);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [params, setParams] = useSearchParams();
  const { drafts, updateDraft } = usePromptDrafts(user);
  const searchBox = useRef<HTMLInputElement>(null);
  const addDialog = useRef<HTMLDialogElement>(null);
  const requestedTag = params.get('step');
  const selected = rows[DEFAULT_ASSISTANT_KEY].find(row => row.section_tag === requestedTag);
  const tag = selected?.section_tag ?? '';
  const requestedAssistant = params.get('assistant') ?? '';
  const variants = FORKABLE_ASSISTANTS.filter(({ id }) => rows[id].some(row => row.section_tag === tag));
  const assistant = isForkableAssistantId(requestedAssistant) && variants.some(item => item.id === requestedAssistant)
    ? requestedAssistant : DEFAULT_ASSISTANT_KEY;
  const prompt = rows[assistant].find(row => row.section_tag === tag);
  const key = draftKey(tag, assistant);
  const draft = drafts[key];
  usePromptGuard(!!draft);
  const groups = groupSections(rows[DEFAULT_ASSISTANT_KEY], search);
  const previousTag = useRef(tag);
  useEffect(() => {
    if (previousTag.current && !tag) searchBox.current?.focus();
    previousTag.current = tag;
  }, [tag]);

  function select(nextTag: string, nextAssistant: Assistant = DEFAULT_ASSISTANT_KEY) {
    if (tag === nextTag && assistant === nextAssistant) return;
    if (draft && !confirmLeavePrompt()) return;
    const next = new URLSearchParams(params);
    // The app shell may have added a session ID after the router initialized.
    const sessionId = new URLSearchParams(window.location.search).get('sessionId');
    if (sessionId) next.set('sessionId', sessionId);
    if (nextTag) next.set('step', nextTag);
    else next.delete('step');
    if (nextAssistant === DEFAULT_ASSISTANT_KEY) next.delete('assistant');
    else next.set('assistant', nextAssistant);
    setParams(next);
  }

  function upsert(id: Assistant, row: SectionInput) {
    setRows(current => ({
      ...current,
      [id]: [...current[id].filter(item => item.section_tag !== row.section_tag), row],
    }));
  }

  async function addSection(form: HTMLFormElement) {
    const values = new FormData(form);
    const newTag = String(values.get('tag')).trim().toLowerCase().replace(/\s+/g, '_');
    if (!newTag || rows[DEFAULT_ASSISTANT_KEY].some(row => row.section_tag === newTag)) {
      window.alert('Enter a new, unique section tag.');
      return;
    }
    setBusy(true);
    try {
      const row = await apiClient.createSectionInput({
        section_tag: newTag, section_title: String(values.get('title')).trim() || newTag,
        section_description: '', input_template: '', system_prompt: '',
      });
      upsert(DEFAULT_ASSISTANT_KEY, row);
      addDialog.current?.close();
      form.reset();
      setSearch('');
      onToast(`Created ${newTag}`, 'success');
    } catch {
      window.alert('Could not add the section. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function changeVariant(id: ForkableAssistantId, remove: boolean) {
    const label = labelForAssistantKey(id);
    if (remove && !window.confirm(`Remove the ${label} variant for ${tag}? This assistant will use Default. Version history is preserved.`)) return;
    setBusy(true);
    try {
      if (remove) {
        await apiClient.deleteSectionInputFork(tag, id);
        setRows(current => ({ ...current, [id]: current[id].filter(row => row.section_tag !== tag) }));
        if (id === assistant) select(tag);
      } else {
        const row = await apiClient.forkSectionInput(tag, id);
        upsert(id, row);
        select(tag, id);
      }
      onToast(`${remove ? 'Removed' : 'Created'} ${label} variant`, 'success');
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Could not update variant', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="@container/prompts flex h-full min-w-0 gap-5">
      <section
        aria-label="Sections"
        className={`min-w-0 flex-col ${selected
          ? 'hidden @3xl/prompts:flex @3xl/prompts:w-64 @3xl/prompts:shrink-0 @3xl/prompts:border-r @3xl/prompts:border-border @3xl/prompts:pr-4'
          : 'mx-auto flex w-full max-w-4xl'}`}
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-ui-md2 font-semibold">Sections</h2>
          <button disabled={busy} className="flex items-center gap-1 rounded px-2 py-2 text-ui-sm hover:bg-secondary" onClick={() => addDialog.current?.showModal()}>
            <Plus size={16} aria-hidden /> Add section
          </button>
        </div>
        <label className="mb-3 flex items-center gap-2 rounded-md border border-border bg-card px-3 focus-within:ring-2 focus-within:ring-ring">
          <Search className="shrink-0 text-muted-foreground" aria-hidden size={16} />
          <input
            ref={searchBox}
            type="search"
            aria-label="Search sections and chapters"
            placeholder="Search sections and chapters"
            className="w-full min-w-0 bg-transparent py-2 text-ui-sm outline-none"
            value={search}
            onChange={event => setSearch(event.target.value)}
          />
        </label>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {requestedTag && !selected && <p role="alert">Section not found. Choose another section.</p>}
          {groups.map(([chapter, items]) => (
            <div key={chapter} className="mb-4">
              <h3 className="flex justify-between border-b border-border py-2 text-ui-sm font-semibold">
                {chapter}<span className="font-normal text-muted-foreground">{items.length}</span>
              </h3>
              {items.map(row => {
                const active = row.section_tag === tag;
                const unsaved = [DEFAULT_ASSISTANT_KEY, ...FORKABLE_ASSISTANTS.map(item => item.id)]
                  .filter(id => drafts[draftKey(row.section_tag, id)]);
                return (
                  <button
                    key={row.section_tag}
                    disabled={busy}
                    aria-current={active ? 'true' : undefined}
                    onClick={() => { if (!active) select(row.section_tag); }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-2.5 text-left hover:bg-secondary focus-visible:outline-offset-[-2px] aria-[current=true]:bg-primary/10"
                  >
                    <span className="min-w-5 text-ui-xs tabular-nums text-muted-foreground">{row.order_number ?? '—'}</span>
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                      <span className="block font-medium">{row.section_title || row.section_tag}</span>
                      <span className="block text-ui-xs text-muted-foreground">{row.section_tag}{row.bypass_llm && ' · Bypass LLM'}</span>
                      {unsaved.length > 0 && <span className="block text-ui-xs font-medium text-primary">Unsaved: {unsaved.map(labelForAssistantKey).join(', ')}</span>}
                    </span>
                    <ChevronRight size={16} aria-hidden className="shrink-0 text-muted-foreground" />
                  </button>
                );
              })}
            </div>
          ))}
          {!groups.length && (
            <p role="status" className="py-3 text-muted-foreground">
              No sections found. {search && <button className="underline" onClick={() => setSearch('')}>Clear search</button>}
            </p>
          )}
        </div>
      </section>

      {selected && prompt && (
        <PromptEditor
          key={key}
          prompt={prompt}
          shared={selected}
          assistant={assistant}
          draft={draft}
          onDraft={value => updateDraft(key, value)}
          onBack={() => select('')}
          onSave={row => upsert(assistant, row)}
          onImages={row => upsert(DEFAULT_ASSISTANT_KEY, row)}
          onToast={onToast}
          busy={busy}
          setBusy={setBusy}
          assistantPicker={
            <label className="flex flex-wrap items-center gap-2 text-ui-sm text-muted-foreground">
              Assistant
              <select
                className="max-w-full rounded-md border border-border bg-card px-2 py-1.5 text-foreground"
                value={assistant}
                disabled={busy}
                onChange={event => select(tag, event.target.value as Assistant)}
              >
                <option value={DEFAULT_ASSISTANT_KEY}>Default{assistant !== DEFAULT_ASSISTANT_KEY && drafts[draftKey(tag, DEFAULT_ASSISTANT_KEY)] && ' · Unsaved'}</option>
                {variants.map(({ id, label }) => (
                  <option key={id} value={id}>{label}{assistant !== id && drafts[draftKey(tag, id)] && ' · Unsaved'}</option>
                ))}
              </select>
            </label>
          }
          variantActions={
            <>
              <p className="text-ui-sm text-muted-foreground">Assistants without a variant use Default. A new variant starts with the saved Default prompt.</p>
              {FORKABLE_ASSISTANTS.map(({ id, label }) => {
                const existing = rows[id].find(row => row.section_tag === tag);
                const unsaved = !!drafts[draftKey(tag, id)];
                return (
                  <div key={id} className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span>{label}{existing && ` · v${existing.version}`}{unsaved && ' · Unsaved'}</span>
                    {unavailable.includes(id) ? <span role="alert">Could not load variant</span> : (
                      <button
                        disabled={busy || !!draft || unsaved}
                        className="rounded-md border border-border px-3 py-2 text-ui-sm hover:bg-secondary disabled:opacity-50"
                        onClick={() => changeVariant(id, !!existing)}
                      >
                        {existing ? 'Remove' : 'Create'} {label} variant
                      </button>
                    )}
                  </div>
                );
              })}
              {draft && <p className="mt-2 text-ui-sm">Save or discard your changes before managing variants.</p>}
            </>
          }
        />
      )}

      <dialog ref={addDialog} aria-labelledby="add-section-title" className="m-auto w-96 max-w-[90vw] rounded-lg border border-border bg-card p-5 text-foreground backdrop:bg-black/50">
        <form className="space-y-4" onSubmit={event => { event.preventDefault(); void addSection(event.currentTarget); }}>
          <h2 id="add-section-title" className="text-ui-lg font-semibold">Add section</h2>
          <label className="block">Section tag
            <input required name="tag" placeholder="data_pipeline" className="mt-1 w-full rounded border border-border bg-background px-3 py-2" />
          </label>
          <label className="block">Display title
            <input name="title" placeholder="Data pipeline" className="mt-1 w-full rounded border border-border bg-background px-3 py-2" />
          </label>
          <div className="flex justify-end gap-3">
            <button type="button" disabled={busy} onClick={() => addDialog.current?.close()}>Cancel</button>
            <button disabled={busy} className="rounded-md bg-primary px-4 py-2 text-primary-foreground">{busy ? 'Adding…' : 'Add section'}</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
