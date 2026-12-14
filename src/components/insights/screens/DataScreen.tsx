import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, BadgeCheck, Check, Database, ExternalLink, FileUp, FlaskConical, HelpCircle, Info, Loader2, Plus, ShieldCheck, Sparkles, TriangleAlert, X } from 'lucide-react';
import type { DataSource } from '../brief';
import { useBlueprintCatalog, useInstalledModels } from '../blueprint/blueprintApi';
import type { ModelHint } from '../blueprint/industryMap';
import { useModelPick } from '../blueprint/useModelPick';
import { MiniConstellation } from '../blueprint/MiniConstellation';
import {
  addToLocation, isSourceId, locationEntries, matchTables, removeFromLocation, sourcesIn, useApprovedSources, useCheckedSources,
  useSourceTaxonomy, type ApprovedSource, type CheckedSource,
} from '../sources/sourcesApi';
import type { ReactNode } from 'react';
import { FadeIn, GhostButton, Headline, PrimaryButton } from '../../journeykit';
import { BuildStep } from '../studio/BuildStep';
import { CatalogSchemaPicker } from '../sources/CatalogSchemaPicker';
import { ServicePopover } from '../../ServicePopover';

type Option = { id: DataSource; icon: typeof Database | null; title: string; body: string; tag?: string; footnote?: string; slug?: string; loading?: boolean };

const OPTIONS: Option[] = [
  {
    id: 'existing', icon: Database,
    title: 'Use data already in Databricks',
    body: 'Start from governed schemas, then narrow to business domains, subdomains, and tables. Nothing gets moved or copied.',
  },
  {
    id: 'upload', icon: FileUp,
    title: 'I have a schema definition file',
    body: 'Upload a metadata CSV that defines your tables and columns. Genie Code will propose matching sample data.',
  },
  {
    id: 'sample', icon: FlaskConical,
    title: 'Generate synthetic sample data',
    body: 'Create realistic sample data from your idea and questions, without an existing schema.',
  },
];

interface DataScreenProps {
  hint: ModelHint;
  value: DataSource | null;
  location: string;
  /** Hard constraints carried forward from Idea Studio. */
  constraints?: string[];
  /** Scan only tables tagged certified in Unity Catalog. On by default. */
  certifiedOnly: boolean;
  onCertifiedOnlyChange: (v: boolean) => void;
  progress?: ReactNode;
  /** Shown beside Back, e.g. a way back to an existing build. */
  tools?: ReactNode;
  onChange: (v: DataSource) => void;
  onLocationChange: (v: string) => void;
  onBack: () => void;
  onNext: () => void;
  onOpenInstalled?: (slug: string) => void;
}

function useBlueprintOption(hint: ModelHint): Option | null {
  const { data, loading } = useBlueprintCatalog();
  const pick = useModelPick(hint);
  if (!data) {
    return loading ? {
      id: 'blueprint',
      icon: null,
      loading: true,
      tag: 'Loading',
      title: 'Start from an industry data model',
      body: 'Loading the ready-made industry models that best fit your idea…',
      footnote: 'From Databricks Industry Solutions · lakehouse-industry-data-models',
    } : null;
  }
  const match = data.industries.find(i => i.slug === pick.slug);
  const size = match ? ` ${match.counts.tables} connected tables and ${match.counts.kpiSets} sets of KPIs, set up with realistic sample data.` : '';
  return {
    id: 'blueprint',
    icon: null,
    slug: match?.slug,
    tag: 'New',
    title: 'Start from an industry data model',
    body: match
      ? `Best fit for your idea: the ${match.label} model.${pick.why ? ` ${pick.why}` : ''}${size}`
      : pick.loading
        ? 'Finding the closest of the ready-made industry models for your idea…'
        : `Pick from ${data.industries.length} ready-made industry models with connected tables and KPIs, set up with realistic sample data.`,
    footnote: 'From Databricks Industry Solutions · lakehouse-industry-data-models',
  };
}

function SourceChip({ source: s, tables, on, added, certifiedOnly, onToggle, onRemove }: {
  source: ApprovedSource | CheckedSource;
  tables: string[];
  on: boolean;
  added?: boolean;
  certifiedOnly: boolean;
  onToggle: () => void;
  onRemove?: () => void;
}) {
  const loading = 'loading' in s && s.loading;
  const failed = !loading && !s.readable;
  const certified = s.certifiedCount ?? 0;
  const noneCertified = certifiedOnly && !loading && !failed && s.tableCount > 0 && certified === 0;
  const taxonomy = useSourceTaxonomy(s.id, on && !loading && !failed);
  const provenance = taxonomy.data?.provenance === 'model'
    ? 'Model domains'
    : taxonomy.data?.provenance === 'tags'
      ? 'Tagged business domains'
      : 'Suggested business areas';
  return (
    <div className={`relative rounded-xl border transition-colors ${on ? 'border-primary/60 bg-primary/[0.06]' : 'border-border bg-card hover:border-foreground/25'}`}>
      <button onClick={onToggle} aria-pressed={on} title={s.note || s.id} className="w-full text-left px-3 py-2.5">
        <span className="flex flex-wrap items-center gap-2 pr-5">
          <span className={`flex items-center justify-center w-4 h-4 rounded border shrink-0 ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-border'}`}>
            {on && <Check className="w-3 h-3" strokeWidth={3} />}
          </span>
          <span className={`text-ui-sm font-semibold text-foreground ${added ? 'font-mono' : ''}`}>{s.label}</span>
          {added && <span className="px-1.5 rounded bg-secondary text-[11px] font-medium text-muted-foreground shrink-0">Your source</span>}
          <span className="ml-auto text-ui-xs text-muted-foreground tabular-nums shrink-0">
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : failed ? 'no access' : `${s.tableCount} tables`}
          </span>
        </span>
        {!added && <span className="block font-mono text-ui-xs text-muted-foreground mt-0.5 pl-6">{s.id}</span>}
        {!loading && !failed && s.tableCount > 0 && (
          <span className={`flex items-center gap-1 text-ui-xs mt-1 pl-6 ${certified ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}`}>
            <BadgeCheck className="w-3 h-3 shrink-0" />
            {certified === s.tableCount ? `All ${certified} certified` : `${certified} of ${s.tableCount} certified`}
          </span>
        )}
        {loading ? (
          <span className="block text-ui-xs text-muted-foreground mt-1 pl-6">Scanning its tables…</span>
        ) : failed ? (
          <span className="flex items-start gap-1 text-ui-xs text-amber-600 dark:text-amber-400 mt-1 pl-6">
            <TriangleAlert className="w-3 h-3 mt-0.5 shrink-0" />
            <span>The app can't read this schema. Check the name, or grant the app's service principal USE CATALOG, USE SCHEMA and SELECT.</span>
          </span>
        ) : noneCertified ? (
          <span className="flex items-start gap-1 text-ui-xs text-amber-600 dark:text-amber-400 mt-1 pl-6">
            <TriangleAlert className="w-3 h-3 mt-0.5 shrink-0" />
            <span>No certified tables here. Untick "Certified assets only" to scan it.</span>
          </span>
        ) : tables.length > 0 ? (
          <span className="block text-ui-xs text-primary/90 mt-1 pl-6">Matches your questions: {tables.join(', ')}</span>
        ) : (
          <span className="block text-ui-xs text-muted-foreground/80 mt-1 pl-6">No obvious table matches. Explore to let the AI check.</span>
        )}
        {taxonomy.loading && (
          <span className="flex items-center gap-1.5 text-ui-xs text-muted-foreground mt-2 pl-6">
            <Loader2 className="w-3 h-3 animate-spin" /> Reading domain and subdomain metadata…
          </span>
        )}
        {taxonomy.data && (
          <span className="block mt-2 pl-6">
            <span className="block text-ui-xs font-medium text-foreground">
              {provenance} · {taxonomy.data.domainCount} domain{taxonomy.data.domainCount === 1 ? '' : 's'}
              {taxonomy.data.subdomainCount > 0 && ` · ${taxonomy.data.subdomainCount} subdomains`}
            </span>
            <span className="flex flex-wrap gap-1 mt-1">
              {taxonomy.data.domains.slice(0, 4).map(d => (
                <span key={d.name} className="px-1.5 py-0.5 rounded-md bg-secondary text-ui-2xs text-foreground/80">
                  {d.label} · {d.tableCount}
                </span>
              ))}
            </span>
          </span>
        )}
      </button>
      {onRemove && (
        <button onClick={onRemove} title="Remove" aria-label={`Remove ${s.id}`} className="absolute top-2 right-2 p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-secondary">
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

export function DataScreen({ hint, value, location, constraints = [], certifiedOnly, onCertifiedOnlyChange, progress, tools, onChange, onLocationChange, onBack, onNext, onOpenInstalled }: DataScreenProps) {
  const blueprintOption = useBlueprintOption(hint);
  const { data: catalog, loading: catalogLoading } = useBlueprintCatalog();
  // Only the model that fits this idea; other installed models are a distraction here.
  const installed = useInstalledModels()
    .filter(m => m.ready && m.slug && m.slug === blueprintOption?.slug)
    .map(m => ({ ...m, label: catalog?.industries.find(i => i.slug === m.slug)?.label ?? m.slug }));
  const options = blueprintOption ? [OPTIONS[0], blueprintOption, ...OPTIONS.slice(1)] : OPTIONS;
  const matchInstalled = installed.length > 0;
  const { sources: approved, loading: approvedLoading } = useApprovedSources();
  const picked = locationEntries(location);
  const addedIds = picked.filter(p => isSourceId(p) && !approved.some(a => a.id.toLowerCase() === p.toLowerCase()));
  const hints = picked.filter(p => !isSourceId(p));
  const added = useCheckedSources(addedIds);
  const [draft, setDraft] = useState('');
  const [adding, setAdding] = useState(false);
  const [typing, setTyping] = useState(false);
  const matches = approved.filter(s => s.readable).map(s => ({ source: s, tables: matchTables(s, hint.text ?? '', 4, certifiedOnly) }));
  const addedMatches = added.map(s => ({ source: s, tables: s.readable ? matchTables(s, hint.text ?? '', 4, certifiedOnly) : [] }));
  const pickedSummaries = [...approved, ...added].filter(s => picked.includes(s.id) && s.readable);
  const pickedTotal = pickedSummaries.reduce((n, s) => n + s.tableCount, 0);
  const pickedCertified = pickedSummaries.reduce((n, s) => n + (s.certifiedCount ?? 0), 0);
  const bestMatch = [...matches, ...addedMatches].sort((a, b) => b.tables.length - a.tables.length)[0];
  const strongApproved = !!bestMatch && bestMatch.tables.length >= 3;
  const recommended: { id: DataSource; why: string } = strongApproved
    ? { id: 'existing', why: `${addedIds.includes(bestMatch.source.id) ? 'Tables' : 'Approved tables'} in ${bestMatch.source.label} match your idea: ${bestMatch.tables.join(', ')}.` }
    : matchInstalled
      ? { id: 'blueprint', why: 'A matching industry model is already in your workspace, with data ready to ask questions of.' }
      : { id: 'existing', why: 'Most teams already have this data in Databricks. Nothing moves, and the answers are on real numbers.' };
  const toggleSource = (id: string) => onLocationChange(picked.includes(id) ? removeFromLocation(location, id) : addToLocation(location, id));
  const addDraft = () => {
    if (!draft.trim()) return;
    onLocationChange(addToLocation(location, draft));
    setDraft('');
  };
  const explorable = value === 'existing' && sourcesIn(location).length > 0;

  useEffect(() => {
    if (!catalogLoading && !blueprintOption && value === 'blueprint') onChange('existing');
  }, [blueprintOption, catalogLoading, onChange, value]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if ((t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.isContentEditable)) || e.metaKey || e.ctrlKey || e.altKey) return;
      const n = Number(e.key);
      if (n >= 1 && n <= options.length) {
        if (!options[n - 1].loading) onChange(options[n - 1].id);
      } else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        if (value) onNext();
        else if (!catalogLoading) onChange(recommended.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <BuildStep progress={progress} tools={tools} onBack={onBack}>
      <FadeIn delay={0.05}>
        <Headline
          title="How should your Genie start with data?"
          subtitle="Use governed tables, a ready-made model, your schema definition, or idea-grounded synthetic data."
        />
        <p className="flex items-center gap-1.5 text-ui-xs text-muted-foreground mt-3">
          <Info className="w-3 h-3 shrink-0" /> Decides what Genie Code sets up first. You can change it later.
          <span className="hidden @3xl:inline text-muted-foreground/70"> Press 1 to {options.length}, Enter to {value ? 'continue' : 'take the recommendation'}.</span>
        </p>
        {catalogLoading && (
          <p role="status" className="flex items-center gap-1.5 text-ui-xs text-muted-foreground mt-1.5 animate-fade-in">
            <Loader2 className="w-3 h-3 animate-spin text-primary" /> Matching your idea to ready-made industry models…
          </p>
        )}
        {constraints.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-500/25 bg-amber-500/[0.04] px-3 py-2">
            <span className="inline-flex items-center gap-1 text-ui-xs font-semibold text-amber-700 dark:text-amber-300 mr-1">
              <ShieldCheck className="w-3.5 h-3.5" /> Constraints in effect:
            </span>
            {constraints.map(c => (
              <span key={c} className="rounded-full border border-amber-500/30 bg-card px-2 py-0.5 text-ui-2xs text-foreground">
                {c}
              </span>
            ))}
          </div>
        )}
      </FadeIn>

      <div role="radiogroup" className={`grid grid-cols-1 gap-4 ${
        value === 'existing'
          ? '@5xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] @5xl:grid-rows-[auto_auto_auto_1fr] @5xl:items-start @5xl:[&>:first-child]:row-span-4'
          : '@4xl:grid-cols-2 @4xl:[&>:last-child:nth-child(odd)]:col-span-2'
      }`}>
        {options.map((opt, i) => {
          const selected = value === opt.id;
          const isRec = opt.id === recommended.id;
          const Icon = opt.icon;
          return (
            <FadeIn key={opt.id} delay={0.1 + i * 0.05}>
              <div
                className={`@container flex h-full flex-col rounded-2xl border bg-card transition-all ${
                  selected ? 'border-primary/60 ring-4 ring-primary/10 shadow-sm' : isRec ? 'border-primary/35 ring-1 ring-primary/10 hover:border-primary/55' : 'border-border hover:border-foreground/25'
                }`}
              >
                <button
                  role="radio"
                  aria-checked={selected}
                  aria-disabled={opt.loading || undefined}
                  onClick={() => !opt.loading && onChange(opt.id)}
                  className={`w-full grow flex items-start gap-2 p-4 @lg:gap-4 @lg:p-5 text-left ${opt.loading ? 'cursor-progress' : ''}`}
                >
                  <span className={`flex items-center justify-center size-9 @lg:size-11 rounded-xl shrink-0 transition-colors ${selected ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground'}`}>
                    {opt.loading ? <Loader2 className="w-5 h-5 animate-spin text-primary" /> : Icon ? <Icon className="w-5 h-5" /> : <MiniConstellation nodes={8} size={30} active={selected} />}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-ui-lg font-semibold text-foreground">{opt.title}</span>
                      {isRec ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/10 text-primary text-ui-xs font-medium">
                          <Sparkles className="w-3 h-3" /> Recommended
                        </span>
                      ) : opt.tag && (
                        <span className={`px-2 py-0.5 rounded-full text-ui-xs font-medium ${opt.id === 'blueprint' && !opt.loading ? 'bg-primary/10 text-primary' : 'bg-secondary text-muted-foreground'}`}>{opt.tag}</span>
                      )}
                      <kbd className="hidden @xl:flex ml-auto w-6 h-6 rounded-md bg-secondary text-ui-2xs font-semibold text-muted-foreground items-center justify-center">{i + 1}</kbd>
                    </span>
                    <span className="block max-w-prose text-ui-md text-muted-foreground mt-1">{opt.body}</span>
                    {isRec && <span className="block max-w-prose text-ui-sm text-primary/90 mt-1.5">{recommended.why}</span>}
                    {opt.footnote && <span className="block text-ui-xs text-muted-foreground/80 mt-1.5">{opt.footnote}</span>}
                  </span>
                  <span className={`mt-1 flex items-center justify-center w-6 h-6 rounded-full border-2 shrink-0 transition-all ${selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border'}`}>
                    {selected && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                  </span>
                </button>
                {opt.id === 'blueprint' && installed.length > 0 && onOpenInstalled && (
                  <div className="flex flex-wrap items-center gap-1.5 px-4 pb-4 @lg:pl-20 -mt-1">
                    <span className="flex items-center gap-1.5 text-ui-xs font-medium text-muted-foreground mr-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Already in your workspace, ready to explore:
                    </span>
                    {installed.map(m => (
                      <button
                        key={m.catalog}
                        onClick={() => onOpenInstalled(m.slug)}
                        title={`Open the ${m.label} model, installed as ${m.catalog}`}
                        className="h-7 inline-flex items-center gap-1 px-2.5 rounded-full border border-emerald-500/30 bg-emerald-500/[0.06] text-ui-xs font-medium text-foreground hover:border-emerald-500/60 transition-colors"
                      >
                        {m.label} <ArrowRight className="w-3 h-3 text-muted-foreground" />
                      </button>
                    ))}
                  </div>
                )}
                <AnimatePresence initial={false}>
                  {selected && opt.id === 'existing' && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden has-[[aria-expanded=true]]:overflow-visible">
                      <div className="px-4 pb-4 @lg:px-5 @lg:pb-5">
                        <p className="flex flex-wrap items-center gap-1.5 text-ui-sm text-muted-foreground mb-2">
                          {approvedLoading ? (
                            <><Loader2 className="w-3.5 h-3.5 animate-spin text-primary" /> Loading your sources <span className="opacity-70">· reading tables and certification from Unity Catalog</span></>
                          ) : matches.length > 0 ? (
                            <><ShieldCheck className="w-3.5 h-3.5 text-emerald-500" /> Governed schemas <span className="opacity-70">· pick one or more to explore domains, subdomains, and tables</span></>
                          ) : (
                            <>Know where it is? <span className="opacity-70">· optional, add a catalog and schema to scan</span></>
                          )}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 mb-3 text-ui-xs">
                          <ServicePopover serviceKey="discoverDomains" position="right">
                            <button type="button" className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline">
                              <HelpCircle className="w-3.5 h-3.5" /> What are Domains &amp; Subdomains?
                            </button>
                          </ServicePopover>
                          <a href="https://docs.databricks.com/aws/en/uc-semantics/domains" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
                            Databricks documentation <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                        <div className="grid grid-cols-1 gap-3 @2xl:grid-cols-2">
                          {approvedLoading && [0, 1, 2, 3].map(i => (
                            <div key={i} aria-hidden className="min-h-[96px] rounded-xl border border-border bg-card px-3 py-2.5 space-y-2 animate-pulse">
                              <div className="flex items-center gap-2">
                                <span className="w-4 h-4 rounded border border-border" />
                                <span className="h-3.5 w-28 rounded bg-secondary" />
                                <span className="ml-auto h-3 w-14 rounded bg-secondary" />
                              </div>
                              <span className="block h-3 w-2/3 rounded bg-secondary/80 ml-6" />
                              <span className="block h-3 w-24 rounded bg-secondary/60 ml-6" />
                            </div>
                          ))}
                          {matches.map(({ source: s, tables }) => (
                            <SourceChip key={s.id} source={s} tables={tables} on={picked.includes(s.id)} certifiedOnly={certifiedOnly} onToggle={() => toggleSource(s.id)} />
                          ))}
                          {addedMatches.map(({ source: s, tables }) => (
                            <SourceChip
                              key={s.id}
                              source={s}
                              tables={tables}
                              on
                              added
                              certifiedOnly={certifiedOnly}
                              onToggle={() => toggleSource(s.id)}
                              onRemove={() => onLocationChange(removeFromLocation(location, s.id))}
                            />
                          ))}
                          {!adding && (
                            <button
                              type="button"
                              onClick={() => setAdding(true)}
                              className="group flex items-center gap-3 min-h-[76px] rounded-xl border border-dashed border-border bg-card/40 px-3 py-2.5 text-left transition-colors hover:border-primary/50 hover:bg-primary/[0.03]"
                            >
                              <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-secondary text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary transition-colors shrink-0">
                                <Plus className="w-4 h-4" />
                              </span>
                              <span className="min-w-0">
                                <span className="block text-ui-sm font-semibold text-foreground">Add another source</span>
                                <span className="block text-ui-xs text-muted-foreground mt-0.5">Pick a catalog and schema from your workspace</span>
                              </span>
                            </button>
                          )}
                        </div>
                        {adding && (
                          <div className="mt-2 rounded-xl border border-primary/30 bg-card px-3.5 py-3">
                            <div className="flex items-center justify-between mb-2">
                              <p className="text-ui-sm font-semibold text-foreground">Add another source</p>
                              <button type="button" onClick={() => { setAdding(false); setTyping(false); }} aria-label="Close" className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-secondary">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <CatalogSchemaPicker
                              existing={picked.filter(isSourceId)}
                              onAdd={id => { onLocationChange(addToLocation(location, id)); setAdding(false); setTyping(false); }}
                            />
                            {typing ? (
                              <div className="flex gap-2 mt-3 pt-3 border-t border-border/60">
                                <input
                                  autoFocus
                                  aria-label="Table name"
                                  value={draft}
                                  onChange={e => setDraft(e.target.value)}
                                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); addDraft(); } }}
                                  placeholder="e.g. orders or main.sales.orders"
                                  className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-secondary/50 border border-transparent text-ui-sm outline-none focus:border-primary/40 focus:bg-card transition-colors"
                                />
                                <GhostButton onClick={addDraft} disabled={!draft.trim()} className="h-9 border border-border">
                                  <Plus className="w-4 h-4" /> Add
                                </GhostButton>
                              </div>
                            ) : (
                              <button type="button" onClick={() => setTyping(true)} className="mt-2 text-ui-xs font-medium text-primary hover:underline">
                                Know a table name instead? Type it
                              </button>
                            )}
                          </div>
                        )}
                        {hints.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {hints.map(h => (
                              <span key={h} className="inline-flex items-center gap-1 min-h-7 pl-2.5 pr-1 rounded-full border border-border bg-card text-ui-xs text-foreground/85">
                                {h}
                                <button onClick={() => onLocationChange(removeFromLocation(location, h))} aria-label={`Remove ${h}`} className="p-0.5 rounded-full text-muted-foreground hover:text-foreground hover:bg-secondary">
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                        <label className="mt-3 flex items-start gap-2.5 rounded-xl border border-border bg-card/60 px-3 py-2.5 cursor-pointer hover:border-foreground/25 transition-colors">
                          <input
                            type="checkbox"
                            checked={certifiedOnly}
                            onChange={e => onCertifiedOnlyChange(e.target.checked)}
                            className="mt-0.5 h-4 w-4 rounded border-border accent-[hsl(var(--primary))] shrink-0"
                          />
                          <span className="min-w-0">
                            <span className="flex items-center gap-1.5 text-ui-sm font-semibold text-foreground">
                              <BadgeCheck className="w-3.5 h-3.5 text-emerald-500" /> Certified assets only
                            </span>
                            <span className="block text-ui-xs text-muted-foreground mt-0.5">
                              {certifiedOnly
                                ? 'Scans only tables tagged certified in Unity Catalog (system.certification_status). Untick to include uncertified tables.'
                                : 'Scans every table, certified or not. Tick to stick to tables tagged certified in Unity Catalog.'}
                              {pickedTotal > 0 && ` ${pickedCertified.toLocaleString()} of ${pickedTotal.toLocaleString()} tables in your picks are certified.`}
                            </span>
                            {!certifiedOnly && constraints.some(c => /\b(certified|governed|pii)\b/i.test(c)) && (
                              <span className="block text-ui-xs text-amber-600 dark:text-amber-400 mt-1 font-medium">
                                Heads up: one of your idea constraints calls for certified/governed data or PII isolation.
                              </span>
                            )}
                          </span>
                        </label>
                        <p className="text-ui-xs text-muted-foreground mt-1.5">
                          {explorable
                            ? 'Next, you will see how these tables connect and answer your questions.'
                            : 'Not sure? Leave it blank and Genie Code will look for it. Pick a catalog and schema to scan its tables first.'}
                        </p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </FadeIn>
          );
        })}
      </div>

      <FadeIn delay={0.3} className="flex justify-end">
        <PrimaryButton size="lg" className="w-full @md:w-auto" disabled={!value} onClick={onNext}>
          {value === 'blueprint' ? 'Next: explore the model' : explorable ? 'Next: explore domains & tables' : 'Next: your plan'} <ArrowRight className="w-4 h-4" />
        </PrimaryButton>
      </FadeIn>
    </BuildStep>
  );
}
