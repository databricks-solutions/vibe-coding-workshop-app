import { Check, ChevronDown, MapPin, Plus, X } from 'lucide-react';
import type { IdeaFlow } from '../engine/useIdeaFlow';
import { alsoLeaves, placedLeaf } from '../engine/ideaContext';
import { MAX_ALSO_LEAVES } from '../engine/types';
import { PersonaChip } from '../ui/PersonaChip';
import { SurfaceChips } from '../ui/SurfaceChips';

export function MapStep({ flow }: { flow: IdeaFlow }) {
  const idea = flow.idea!;
  const map = idea.map;
  if (!map) return null;
  const placed = placedLeaf(idea);
  const also = alsoLeaves(idea);
  const alsoIds = also.map(l => l.id);
  const full = alsoIds.length >= MAX_ALSO_LEAVES;
  const personas = [...new Set([...(placed?.personas ?? []), ...also.flatMap(l => l.personas)])];

  const toggle = (leafId: string) => {
    if (leafId === map.placedLeafId || flow.readOnly) return;
    const leaf = map.branches.flatMap(b => b.leaves).find(l => l.id === leafId);
    if (alsoIds.includes(leafId)) {
      flow.revise('map', i => ({ map: { ...i.map!, alsoLeafIds: alsoIds.filter(a => a !== leafId) } }), `Removed ${leaf?.name ?? 'a spot'} from the industry map`);
    } else if (!full) {
      flow.revise('map', i => ({ map: { ...i.map!, alsoLeafIds: [...alsoIds, leafId] } }), `Added ${leaf?.name ?? 'a spot'} to the industry map`);
    }
  };

  const makeMain = (leafId: string) => {
    if (flow.readOnly || leafId === map.placedLeafId) return;
    const prev = map.placedLeafId;
    const leaf = map.branches.flatMap(b => b.leaves).find(l => l.id === leafId);
    flow.revise('map', i => ({
      map: {
        ...i.map!,
        placedLeafId: leafId,
        alsoLeafIds: alsoIds.flatMap(id => id === leafId ? prev ?? [] : id),
        adjacentLeafIds: i.map!.adjacentLeafIds.filter(a => a !== leafId),
        rationale: '',
      },
    }), `Made ${leaf?.name ?? 'a spot'} the main spot on the industry map`);
  };

  return (
    <div className="space-y-3 [overflow-wrap:anywhere]">
      {placed && (
        <section className="space-y-3 rounded-2xl border border-primary/30 bg-primary/5 p-4">
          <div>
            <p className="flex items-center gap-1.5 text-ui-xs font-semibold text-primary mb-1">
              <MapPin className="size-4 shrink-0" /> {idea.spark?.industry || 'Your industry'} · {placed.branch}
            </p>
            <h3 className="text-ui-lg font-semibold text-foreground">{placed.name}</h3>
            <p className="max-w-prose text-ui-base text-muted-foreground mt-1">{placed.problem}</p>
          </div>
          {personas.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {personas.map(p => <PersonaChip key={p} name={p} />)}
            </div>
          )}
          {also.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-ui-sm">
              <span className="text-muted-foreground">Also covers</span>
              {also.map(l => (
                <span key={l.id} className="inline-flex min-w-0 items-center gap-1 rounded-xl border border-primary/40 bg-card pl-3 pr-1 py-1">
                  {l.name}
                  {!flow.readOnly && (
                    <button type="button" onClick={() => toggle(l.id)} aria-label={`Remove ${l.name}`} className="p-2 rounded-full hover:bg-secondary">
                      <X className="size-3.5" />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
          {(map.rationale || placed.valuePool || placed.surfaces.length > 0) && (
            <details className="space-y-2 text-ui-sm text-muted-foreground">
              <summary className="cursor-pointer font-medium text-primary">{map.rationale ? 'Why here?' : 'Placement details'}</summary>
              {map.rationale && <p>{map.rationale}</p>}
              {placed.valuePool && <p>{placed.valuePool}</p>}
              {placed.surfaces.length > 0 && <SurfaceChips surfaces={placed.surfaces} size="sm" />}
            </details>
          )}
        </section>
      )}

      <details className="group" open={!placed || undefined}>
        <summary className="flex cursor-pointer items-center gap-1.5 py-2 text-ui-sm font-medium text-primary hover:underline">
          <ChevronDown className="size-4 group-open:rotate-180" />
          {flow.readOnly ? 'Explore the full map' : 'Explore the full map or change placement'}
        </summary>
        {!flow.readOnly && (
          <p className="mb-3 text-ui-xs text-muted-foreground">Choose a main spot or add related spots ({also.length} of {MAX_ALSO_LEAVES} added).</p>
        )}
        <div id="industry-map-grid" className="grid gap-4 @2xl/step:grid-cols-2 @5xl/step:grid-cols-3">
          {map.branches.map(branch => (
            <section key={branch.id} className="space-y-2">
              <h4 className="text-ui-sm font-semibold">{branch.name}</h4>
              {branch.leaves.map(leaf => {
                const main = leaf.id === map.placedLeafId;
                const added = alsoIds.includes(leaf.id);
                return (
                  <div key={leaf.id} className={`rounded-xl border p-3 text-ui-sm ${main || added ? 'border-primary/50 bg-primary/5' : 'border-border bg-card'}`}>
                    <p className="font-medium">
                      {leaf.name}
                      {!main && !added && map.adjacentLeafIds.includes(leaf.id) && (
                        <span className="ml-2 text-ui-xs text-primary">Related</span>
                      )}
                    </p>
                    {leaf.problem && <p className="mt-1 text-ui-xs text-muted-foreground">{leaf.problem}</p>}
                    {main ? (
                      <span className="mt-2 inline-flex items-center gap-1 text-ui-xs font-medium text-primary"><MapPin className="size-3.5" /> Main spot</span>
                    ) : flow.readOnly ? (
                      added && <span className="text-ui-xs text-primary">Also covered</span>
                    ) : (
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 text-ui-xs font-medium text-primary">
                        <button type="button" aria-label={`Make ${leaf.name} main`} onClick={() => makeMain(leaf.id)} className="py-2 hover:underline">
                          Make main
                        </button>
                        <button type="button" aria-label={`Also cover ${leaf.name}`} aria-pressed={added} disabled={full && !added} onClick={() => toggle(leaf.id)} className="inline-flex items-center gap-1 py-2 hover:underline disabled:opacity-50">
                          {added ? <><Check className="size-3.5" /> Added</> : <><Plus className="size-3.5" /> Add</>}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      </details>
    </div>
  );
}
