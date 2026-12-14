import { useMemo } from 'react';
import { ArrowRight, Eye, Grid3x3, Inbox, Layers, Plus } from 'lucide-react';
import type { CollectionKind, LibraryCollection, LibraryUseCase } from '../../api/library';
import { Disclosure } from '../layout/PageHeader';
import { intersect, keyOf, type LibraryModel } from './model';
import { KINDS, KIND_BY_ID, collectionTint, relativeTime, tintStyle } from './theme';
import { Avatar, CollectionGlyph } from './ui';
import { cx } from './cx';
import { BTN_PRIMARY, BTN_SECONDARY } from '../skills/uiStyles';
import { isRepositoryManagedCollection } from './curation';

interface Props {
  model: LibraryModel;
  onNavigate: (path: string) => void;
  onOpen: (uc: LibraryUseCase) => void;
  onPreview: () => void;
  onCreateCollection: (kind: CollectionKind) => void;
  onCreateIn: (homeId: string, alsoIn: string) => void;
}

function CoverageMap({ model, onNavigate, onCreateIn, onCreateCollection }: Pick<Props, 'model' | 'onNavigate' | 'onCreateIn' | 'onCreateCollection'>) {
  const rows = model.byKind.industry;
  const cols = useMemo(
    () => [...model.byKind.function, ...model.byKind.solution].filter(c => !isRepositoryManagedCollection(c.collection_id)),
    [model],
  );
  const industryIds = useMemo(() => new Set(rows.map(r => r.collection_id)), [rows]);

  const cross = useMemo(() => {
    const out: Record<string, number> = {};
    cols.forEach(c => {
      out[c.collection_id] = (model.entriesByCollection[c.collection_id] || []).filter(e => {
        if (industryIds.has(e.uc.industry)) return false;
        return !(model.membersByKey[e.key] || []).some(m => industryIds.has(m.collection_id));
      }).length;
    });
    return out;
  }, [cols, model, industryIds]);

  const cells = useMemo(() => {
    const out: Record<string, number> = {};
    rows.forEach(r => cols.forEach(c => { out[`${r.collection_id}|${c.collection_id}`] = intersect(model, r.collection_id, c.collection_id).length; }));
    return out;
  }, [rows, cols, model]);
  const max = Math.max(1, ...Object.values(cells), ...Object.values(cross));

  if (cols.length === 0) {
    return (
      <div className="py-4 text-center">
        <Grid3x3 className="w-6 h-6 mx-auto text-muted-foreground mb-2" />
        <p className="text-ui-sm text-muted-foreground mb-4">Add a business function or technical solution to compare industries.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button className={BTN_SECONDARY} onClick={() => onCreateCollection('function')}>{(() => { const I = KIND_BY_ID.function.icon; return <I className="w-4 h-4" />; })()}Business function</button>
          <button className={BTN_SECONDARY} onClick={() => onCreateCollection('solution')}>{(() => { const I = KIND_BY_ID.solution.icon; return <I className="w-4 h-4" />; })()}Technical solution</button>
        </div>
      </div>
    );
  }

  const isFirstSolution = (i: number) => cols[i].kind === 'solution' && i > 0 && cols[i - 1].kind !== 'solution';

  const Cell = ({ row, col, count, divider }: { row: LibraryCollection | null; col: LibraryCollection; count: number; divider?: boolean }) => {
    const t = collectionTint(col);
    const off = !col.is_enabled || (row && !row.is_enabled);
    if (count === 0) {
      return (
        <td className={cx('p-1', off && 'lib-hatch', divider && 'border-l border-border')}>
          {row ? (
            <button
              onClick={() => onCreateIn(row.collection_id, col.collection_id)}
              aria-label={`Create ${col.label} use case for ${row.label}`}
              title={`Create ${col.label} use case for ${row.label}`}
              className="w-full h-11 rounded-lg border border-dashed border-border text-muted-foreground hover:text-foreground hover:border-primary/50 hover:bg-primary/5 inline-flex items-center justify-center"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          ) : <div className="h-11 rounded-lg text-center leading-[2.75rem] text-muted-foreground/30">·</div>}
        </td>
      );
    }
    const alpha = 0.12 + 0.55 * (count / max);
    return (
      <td className={cx('p-1', off && 'lib-hatch', divider && 'border-l border-border')}>
        <button
          onClick={() => onNavigate(row ? `/library/all?in=${row.collection_id},${col.collection_id}` : `/library/c/${col.collection_id}`)}
          aria-label={row ? `${row.label} and ${col.label}: ${count}` : `Open ${col.label} collection`}
          style={{ ...tintStyle(t), '--a': String(alpha) } as React.CSSProperties}
          className={cx('lib-heat w-full h-11 rounded-lg text-ui-md font-semibold tabular-nums text-foreground hover:ring-2 hover:ring-primary/50 transition', off && 'opacity-50')}
        >
          {count}
        </button>
      </td>
    );
  };

  return (
    <div className="overflow-x-auto bg-card">
      <table aria-label="Coverage by industry" className="w-full border-separate border-spacing-0">
        <thead>
          <tr>
            <th className="sm:sticky left-0 bg-card z-10 text-left px-4 py-3 text-ui-2xs font-semibold uppercase tracking-wider text-muted-foreground min-w-36 md:min-w-[13rem]">Industry</th>
            <th className="px-2 py-3 text-ui-2xs font-semibold uppercase tracking-wider text-muted-foreground w-20">Total</th>
            {cols.map((c, i) => {
              return (
                <th key={c.collection_id} className={cx('px-1.5 py-3 min-w-[6.5rem] align-bottom', isFirstSolution(i) && 'border-l border-border')}>
                  <button onClick={() => onNavigate(`/library/c/${c.collection_id}`)} className="w-full flex flex-col items-center gap-1.5 group">
                    <CollectionGlyph collection={c} size="sm" off={!c.is_enabled} />
                    <span className="text-ui-2xs font-medium text-muted-foreground group-hover:text-foreground leading-tight text-center line-clamp-2">{c.label}</span>
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map(r => {
            const s = model.stats[r.collection_id];
            return (
              <tr key={r.collection_id} className="border-t border-border">
                <td className="sm:sticky left-0 bg-card z-10 px-4 py-1 border-t border-border/60 max-w-60 [overflow-wrap:anywhere]">
                  <button onClick={() => onNavigate(`/library/c/${r.collection_id}`)} className="flex items-center gap-2.5 group">
                    <CollectionGlyph collection={r} size="sm" off={!r.is_enabled} />
                    <span className={cx('text-ui-sm font-medium group-hover:underline underline-offset-2', r.is_enabled ? 'text-foreground' : 'text-muted-foreground')}>{r.label}</span>
                  </button>
                </td>
                <td className="px-2 py-1 border-t border-border/60 text-center">
                  <div className="text-ui-md font-semibold tabular-nums text-foreground">{s?.total ?? 0}</div>
                  <div className="text-ui-3xs text-muted-foreground tabular-nums">{s?.live ?? 0} live</div>
                </td>
                {cols.map((c, i) => (
                  <Cell key={c.collection_id} row={r} col={c} divider={isFirstSolution(i)} count={cells[`${r.collection_id}|${c.collection_id}`]} />
                ))}
              </tr>
            );
          })}
          <tr>
            <td className="sm:sticky left-0 bg-card z-10 px-4 py-2 border-t border-border">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-secondary inline-flex items-center justify-center text-muted-foreground"><Layers className="w-3.5 h-3.5" /></span>
                <div>
                  <div className="text-ui-sm font-medium text-foreground">Cross-industry</div>
                  <div className="text-ui-3xs text-muted-foreground">Plays not tied to an industry</div>
                </div>
              </div>
            </td>
            <td className="border-t border-border" />
            {cols.map((c, i) => <Cell key={c.collection_id} row={null} col={c} divider={isFirstSolution(i)} count={cross[c.collection_id] || 0} />)}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function LibraryHome({ model, onNavigate, onOpen, onPreview, onCreateCollection, onCreateIn }: Props) {
  const recent = useMemo(
    () => [...model.useCases].filter(u => u.updated_at).sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || '')).slice(0, 6),
    [model],
  );
  const catalog = model.useCases.filter(u => u.path_type !== 'skill');
  const live = catalog.filter(u => u.is_active);
  const pending = model.pendingReview.length;
  const visible = model.attendeeCollections;

  return (
    <div className="px-4 md:px-6 py-5 max-w-[90rem] mx-auto">
      <section aria-labelledby="attendee-heading" className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="attendee-heading" className="text-ui-lg font-semibold text-foreground">What attendees see</h2>
          <p className="mt-1 text-ui-base text-muted-foreground tabular-nums" aria-live="polite">
            {model.attendeeUseCaseCount} use case{model.attendeeUseCaseCount === 1 ? '' : 's'} · {visible.length} collection{visible.length === 1 ? '' : 's'} · {model.attendeeCertifiedCount} certified
          </p>
        </div>
        <button className={BTN_PRIMARY} onClick={onPreview}><Eye className="w-4 h-4" />Preview as attendee</button>
      </section>

      {pending > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-ui-sm">
          <button onClick={() => onNavigate('/library/review')} className="inline-flex items-center gap-2 py-1 font-medium text-amber-700 dark:text-amber-300 hover:underline">
            <Inbox className="w-4 h-4" />{pending} {pending === 1 ? 'idea needs' : 'ideas need'} review <ArrowRight className="w-3.5 h-3.5" />
          </button>
          {model.pendingReview.slice(0, 3).map(u => (
            <button
              key={keyOf(u)}
              onClick={() => onNavigate(`/library/review?id=${encodeURIComponent(`catalog:${keyOf(u)}`)}`)}
              className="truncate max-w-full py-1 text-muted-foreground hover:text-foreground hover:underline"
            >
              {u.use_case_label}
            </button>
          ))}
        </div>
      )}

      <section className="mt-5 border-t border-border py-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-ui-md font-semibold">Visible collections</h2>
          <button className={BTN_SECONDARY} onClick={() => onCreateCollection('industry')}><Plus className="w-4 h-4" />New collection</button>
        </div>
        {visible.length === 0 ? (
          <p className="mt-2 text-ui-sm text-muted-foreground">Nothing is visible yet. Enable a collection with live content to show it to attendees.</p>
        ) : (
          <>
            <p className="mt-1 mb-3 text-ui-sm text-muted-foreground">
              Only live use cases appear in enabled collections. A use case in multiple collections counts once above.
            </p>
            {KINDS.map(k => {
              const list = visible.filter(c => c.kind === k.id);
              if (!list.length) return null;
              return (
                <div key={k.id} className="grid gap-1 py-2 md:grid-cols-[9rem_minmax(0,1fr)]">
                  <h3 className="py-2 text-ui-sm font-medium text-muted-foreground">{k.label}</h3>
                  <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-x-4">
                    {list.map(c => (
                      <button
                        key={c.collection_id}
                        onClick={() => onNavigate(`/library/c/${c.collection_id}`)}
                        className="flex items-center gap-2 rounded-md px-1 py-2 text-left text-ui-sm font-medium hover:bg-secondary"
                      >
                        <CollectionGlyph collection={c} size="xs" />
                        <span className="flex-1 [overflow-wrap:anywhere]">{c.label}</span>
                        <span className="text-ui-xs text-muted-foreground tabular-nums">
                          {model.stats[c.collection_id].live ? `${model.stats[c.collection_id].live} live` : 'Skills only'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </>
        )}
      </section>

      <Disclosure title="Catalog totals">
        <div className="space-y-2 text-ui-sm text-muted-foreground tabular-nums">
          <p>{model.collections.filter(c => c.is_enabled).length} of {model.collections.length} collections enabled, including any without live content.</p>
          <p>
            <button className="font-medium text-foreground underline underline-offset-2" onClick={() => onNavigate('/library/all')}>{catalog.length} use cases</button>
            {' · '}{live.length} live · {catalog.filter(u => u.is_certified).length} certified · {live.filter(u => !u.is_certified).length} live but not certified
          </p>
          <p>
            <button className="font-medium text-foreground underline underline-offset-2" onClick={() => onNavigate('/library/contributed')}>{model.contributed.length} contributed</button>
            {' · '}{model.contributed.filter(u => u.is_active).length} live
          </p>
          <button className="font-medium text-foreground underline underline-offset-2" onClick={() => onNavigate('/library/skills')}>{model.skills.length} skills</button>
        </div>
      </Disclosure>
      <Disclosure title="Coverage map">
        <p className="mb-3 text-ui-sm text-muted-foreground">Select a number to see matching use cases, or a plus sign to create one for both collections. Stripes mark hidden collections.</p>
        <CoverageMap model={model} onNavigate={onNavigate} onCreateIn={onCreateIn} onCreateCollection={onCreateCollection} />
      </Disclosure>
      <Disclosure title="Recently edited">
        {recent.length === 0 && <p className="text-ui-sm text-muted-foreground">No edits yet.</p>}
        {recent.map(u => (
          <button key={keyOf(u)} onClick={() => onOpen(u)} className="w-full flex items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-secondary">
            <span className="flex-1 min-w-0">
              <span className="block text-ui-sm font-medium text-foreground truncate">{u.use_case_label}</span>
              <span className="block text-ui-xs text-muted-foreground truncate">{model.byId[u.industry]?.label} · v{u.version}</span>
            </span>
            <Avatar email={u.created_by} size="xs" />
            <span className="text-ui-xs text-muted-foreground tabular-nums w-16 text-right">{relativeTime(u.updated_at)}</span>
          </button>
        ))}
      </Disclosure>
    </div>
  );
}
