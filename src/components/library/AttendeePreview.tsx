import { useMemo, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { SelectOption } from '../../api/client';
import { OutcomeMapGrid } from '../OutcomeMapGrid';
import { UseCaseCardGrid } from '../UseCaseCardGrid';
import type { LibraryModel } from './model';
import { KINDS, collectionTint, tintStyle } from './theme';
import { CollectionGlyph, EmptyState, Modal, SegmentedControl } from './ui';
import { cx } from './cx';

interface Props {
  model: LibraryModel;
  initialCollection: string | null;
  onClose: () => void;
}

/** What attendees see in the workshop's use case picker, built from live data only. */
export function AttendeePreview({ model, initialCollection, onClose }: Props) {
  const visible = model.attendeeCollections;
  const kinds = KINDS.filter(k => visible.some(c => c.kind === k.id));
  const [active, setActive] = useState(initialCollection);
  const [selected, setSelected] = useState('');
  const current = visible.find(c => c.collection_id === active) ?? visible[0];
  const tabs = visible.filter(c => c.kind === current?.kind);
  const chooseCollection = (id: string | null) => { setActive(id); setSelected(''); };
  const requestedHidden = initialCollection && !visible.some(c => c.collection_id === initialCollection) ? model.byId[initialCollection] : null;

  const { options, templates } = useMemo(() => {
    if (!current) return { options: [] as SelectOption[], templates: {} as Record<string, string> };
    const entries = (model.entriesByCollection[current.collection_id] || []).filter(e => e.uc.is_active);
    const templates: Record<string, string> = {};
    const options = entries.map<SelectOption>(e => {
      templates[e.key] = e.uc.prompt_template;
      return {
        value: e.key,
        label: e.uc.use_case_label,
        category: e.category || undefined,
        category_order: e.categoryOrder ?? undefined,
        display_order: e.displayOrder ?? undefined,
        is_certified: e.uc.is_certified,
        contribution: e.uc.contribution,
        provenance: e.uc.provenance,
        home_industry: e.isHome ? undefined : e.uc.industry,
        home_label: e.isHome ? undefined : model.byId[e.uc.industry]?.label,
      };
    });
    return { options, templates };
  }, [current, model]);

  const Picker = options.some(o => o.category) ? OutcomeMapGrid : UseCaseCardGrid;
  const pickerProps = { useCases: options, selectedUseCase: selected, onSelect: setSelected, promptTemplates: templates };

  return (
    <Modal
      open
      onClose={onClose}
      width="max-w-6xl"
      icon={<span className="w-9 h-9 rounded-xl bg-primary/15 text-primary inline-flex items-center justify-center"><Eye className="w-4 h-4" /></span>}
      title="Preview as attendee"
      subtitle="Explore live use cases in enabled collections. Selections here won’t change the workshop."
    >
      {requestedHidden && (
        <div className="mb-4 flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/10 ring-1 ring-amber-500/30 text-ui-sm text-amber-600 dark:text-amber-300">
          <EyeOff className="w-4 h-4 shrink-0" />{requestedHidden.label} {requestedHidden.is_enabled ? 'has no live content.' : 'is hidden from attendees.'}
        </div>
      )}
      {visible.length === 0 ? (
        <EmptyState icon={<EyeOff className="w-6 h-6" />} title="Attendees would see nothing" body="Turn on at least one collection with a live use case." />
      ) : (
        <>
          {kinds.length > 1 && (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="text-ui-xs text-muted-foreground">Explore by</span>
              <SegmentedControl
                id="preview-kind"
                size="sm"
                value={current.kind}
                onChange={k => chooseCollection(visible.find(c => c.kind === k)?.collection_id ?? null)}
                options={kinds.map(k => ({ id: k.id, label: k.singular, icon: <k.icon className="w-3.5 h-3.5" /> }))}
              />
            </div>
          )}
          <div className="flex items-end gap-1 border-b border-border mb-4 overflow-x-auto lib-scroll">
            {tabs.map(c => {
              const on = c.collection_id === current?.collection_id;
              return (
                <button
                  key={c.collection_id}
                  onClick={() => chooseCollection(c.collection_id)}
                  aria-pressed={on}
                  style={tintStyle(collectionTint(c))}
                  className={cx('relative inline-flex items-center gap-2 px-3 pb-2.5 pt-1.5 text-ui-sm whitespace-nowrap transition-colors', on ? 'text-foreground font-semibold' : 'text-muted-foreground hover:text-foreground')}
                >
                  <CollectionGlyph collection={c} size="xs" off={!on} />{c.label}
                  {on && <span className="lib-bar absolute left-2 right-2 -bottom-px h-0.5 rounded-full" />}
                </button>
              );
            })}
          </div>
          {current?.description && <p className="text-ui-sm text-muted-foreground mb-4">{current.description}</p>}
          {options.length === 0 ? (
            <p className="text-ui-sm text-muted-foreground">This collection has live skills but no live use cases.</p>
          ) : (
            <Picker key={current.collection_id} {...pickerProps} />
          )}
        </>
      )}
    </Modal>
  );
}
