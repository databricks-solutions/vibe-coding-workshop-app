import { useState, type DragEvent, type ReactNode } from 'react';
import { ChevronRight, HeartHandshake, Inbox, LayoutDashboard, List, Pencil, Plus, Sparkles, Trash2, ToggleLeft } from 'lucide-react';
import type { CollectionKind, LibraryCollection } from '../../api/library';
import type { LibraryModel } from './model';
import type { LibraryActions } from './useLibrary';
import { KINDS, collectionTint, tintStyle } from './theme';
import { CollectionGlyph, RowMenu, Switch } from './ui';
import { cx } from './cx';
import { isRepositoryManagedCollection } from './curation';
import { defaultCollapsedGroups } from './collectionHelpers';

export type LibraryView = { name: 'home' } | { name: 'all' } | { name: 'contributed' } | { name: 'review' } | { name: 'skills' } | { name: 'collection'; id: string };

interface Props {
  model: LibraryModel;
  view: LibraryView;
  actions: LibraryActions;
  onNavigate: (path: string) => void;
  onCreateCollection: (kind: CollectionKind) => void;
  onEditCollection: (c: LibraryCollection) => void;
  onDeleteCollection: (c: LibraryCollection) => void;
}

function NavItem({ icon, label, active, onClick, trailing }: { icon: ReactNode; label: string; active: boolean; onClick: () => void; trailing?: ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cx(
        'group w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-ui-sm font-medium transition-colors',
        active ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-secondary/60',
      )}
    >
      <span className={cx('w-4 h-4 inline-flex items-center justify-center', active ? 'text-primary' : '')}>{icon}</span>
      <span className="flex-1 text-left truncate">{label}</span>
      {trailing}
    </button>
  );
}

export function CollectionNavigator({ model, view, actions, onNavigate, onCreateCollection, onEditCollection, onDeleteCollection }: Props) {
  const activeKind: CollectionKind | undefined =
    view.name === 'collection' ? model.byId[view.id]?.kind : undefined;
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() =>
    defaultCollapsedGroups(activeKind),
  );
  const [prevActiveKind, setPrevActiveKind] = useState<CollectionKind | undefined>(activeKind);
  if (activeKind !== prevActiveKind) {
    setPrevActiveKind(activeKind);
    if (activeKind && collapsed[activeKind]) {
      setCollapsed(prev => ({ ...prev, [activeKind]: false }));
    }
  }
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  const toggleGroup = (kind: string) => {
    setCollapsed(prev => ({ ...prev, [kind]: !prev[kind] }));
  };

  const onDrop = (kind: CollectionKind, targetId: string) => (e: DragEvent) => {
    e.preventDefault();
    const list = model.byKind[kind].map(c => c.collection_id);
    if (!dragId || dragId === targetId || !list.includes(dragId)) { setDragId(null); setOverId(null); return; }
    const without = list.filter(id => id !== dragId);
    without.splice(without.indexOf(targetId), 0, dragId);
    void actions.reorderCollections(kind, without);
    setDragId(null);
    setOverId(null);
  };

  const reviewCount = model.pendingReview.length;

  return (
    <aside className="flex flex-col flex-1 min-h-0 xl:flex-none xl:w-72 xl:border-r border-border bg-card/40">
      <nav aria-label="Library navigation" className="min-h-0 overflow-y-auto overscroll-contain px-2.5 py-3 lib-scroll">
        <div className="space-y-0.5">
          <NavItem icon={<LayoutDashboard className="w-4 h-4" />} label="Overview" active={view.name === 'home'} onClick={() => onNavigate('/library')} />
          <NavItem
            icon={<List className="w-4 h-4" />}
            label="All use cases"
            active={view.name === 'all'}
            onClick={() => onNavigate('/library/all')}
          />
          <NavItem
            icon={<HeartHandshake className="w-4 h-4" />}
            label="Contributed"
            active={view.name === 'contributed'}
            onClick={() => onNavigate('/library/contributed')}
          />
          <NavItem
            icon={<Inbox className="w-4 h-4" />}
            label="Needs review"
            active={view.name === 'review'}
            onClick={() => onNavigate('/library/review')}
            trailing={reviewCount > 0 ? (
              <span className="min-w-[1.25rem] px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 ring-1 ring-amber-500/30 text-ui-2xs font-semibold tabular-nums">{reviewCount}</span>
            ) : undefined}
          />
          <NavItem icon={<Sparkles className="w-4 h-4" />} label="Skills" active={view.name === 'skills'} onClick={() => onNavigate('/library/skills')} />
        </div>

        <p className="mt-3 border-t border-border px-2 pt-3 text-ui-xs text-muted-foreground">
          Collection switches control attendee access. They don’t change which use cases are live.
        </p>

        {KINDS.map(kind => {
          const list = model.byKind[kind.id];
          const isCollapsed = !!collapsed[kind.id];
          const KindIcon = kind.icon;
          return (
            <div key={kind.id} className="mt-5">
              <div className="group flex items-center gap-1.5 px-1.5 mb-1">
                <button onClick={() => toggleGroup(kind.id)} className="flex items-center gap-1.5 flex-1 min-w-0 text-left py-1" aria-expanded={!isCollapsed}>
                  <ChevronRight className={cx('w-3 h-3 text-muted-foreground transition-transform', !isCollapsed && 'rotate-90')} />
                  <span style={tintStyle(kind.tint)} className="lib-ink inline-flex"><KindIcon className="w-3.5 h-3.5" /></span>
                  <span className="text-ui-2xs font-semibold uppercase tracking-wider text-muted-foreground truncate">{kind.label}</span>
                  <span className="text-ui-2xs text-muted-foreground/60 tabular-nums">{list.length}</span>
                </button>
                <button
                  onClick={() => onCreateCollection(kind.id)}
                  className="p-1 rounded-md text-muted-foreground opacity-60 group-hover:opacity-100 hover:text-foreground hover:bg-secondary transition"
                  aria-label={`New ${kind.singular.toLowerCase()}`}
                  title={`New ${kind.singular.toLowerCase()}`}
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              {!isCollapsed && (
                <div className="space-y-0.5">
                  {list.length === 0 && (
                    <button
                      onClick={() => onCreateCollection(kind.id)}
                      className="w-full text-left px-3 py-2 rounded-lg text-ui-xs text-muted-foreground border border-dashed border-border hover:border-primary/40 hover:text-foreground transition-colors"
                    >
                      + Add your first {kind.singular.toLowerCase()}
                    </button>
                  )}
                  {list.map(c => {
                    const s = model.stats[c.collection_id];
                    const visibility = !c.is_enabled ? 'Hidden' : model.attendeeCollections.includes(c) ? 'Visible' : 'Enabled, no live content';
                    const active = view.name === 'collection' && view.id === c.collection_id;
                    return (
                      <div
                        key={c.collection_id}
                        draggable
                        onDragStart={e => { setDragId(c.collection_id); e.dataTransfer.effectAllowed = 'move'; }}
                        onDragOver={e => { if (dragId && model.byKind[kind.id].some(x => x.collection_id === dragId)) { e.preventDefault(); setOverId(c.collection_id); } }}
                        onDragLeave={() => setOverId(o => (o === c.collection_id ? null : o))}
                        onDrop={onDrop(kind.id, c.collection_id)}
                        onDragEnd={() => { setDragId(null); setOverId(null); }}
                        style={tintStyle(collectionTint(c))}
                        className={cx(
                          'group relative flex items-center gap-1 pl-2 pr-1.5 rounded-lg transition-colors',
                          active ? 'bg-secondary' : 'hover:bg-secondary/60',
                          dragId === c.collection_id && 'opacity-40',
                          overId === c.collection_id && dragId !== c.collection_id && 'ring-1 ring-primary/50',
                        )}
                      >
                        {active && <span className="lib-dot absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-full" />}
                        <button
                          onClick={() => onNavigate(`/library/c/${c.collection_id}`)}
                          aria-current={active ? 'page' : undefined}
                          className="flex flex-1 min-w-0 items-center gap-2 py-2 text-left rounded-md"
                        >
                          <CollectionGlyph collection={c} size="sm" off={!c.is_enabled} />
                          <span className="min-w-0">
                            <span className="block truncate text-ui-sm font-medium text-foreground" title={c.label}>{c.label}</span>
                            <span className="block text-ui-2xs text-muted-foreground tabular-nums">
                              {visibility} · {s.live} of {s.total} live
                            </span>
                          </span>
                        </button>
                        <RowMenu
                          label={`Manage ${c.label}`}
                          items={[
                            ...(!isRepositoryManagedCollection(c.collection_id)
                              ? [{ label: 'Edit details', icon: <Pencil className="w-3.5 h-3.5" />, onSelect: () => onEditCollection(c) }]
                              : []),
                            { label: c.is_enabled ? 'Hide from attendees' : 'Show to attendees', icon: <ToggleLeft className="w-3.5 h-3.5" />, onSelect: () => void actions.updateCollection(c.collection_id, { is_enabled: !c.is_enabled }) },
                            ...(!isRepositoryManagedCollection(c.collection_id)
                              ? [{ label: 'Delete…', icon: <Trash2 className="w-3.5 h-3.5" />, danger: true, onSelect: () => onDeleteCollection(c) }]
                              : []),
                          ]}
                        />
                        <Switch checked={c.is_enabled} label={`Enable ${c.label} for attendees`} onChange={v => void actions.updateCollection(c.collection_id, { is_enabled: v })} />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
