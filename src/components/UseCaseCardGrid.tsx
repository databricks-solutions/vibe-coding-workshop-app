import { Check } from 'lucide-react';
import type { SelectOption } from '../api/client';
import { CertifiedBadge } from './CertifiedBadge';
import { UseCaseBadges } from './provenance/ProvenanceBadges';
import { hasContributions } from './provenance/provenance';

interface UseCaseCardGridProps {
  useCases: SelectOption[];
  selectedUseCase: string;
  onSelect: (useCase: string) => void;
  disabled?: boolean;
}

export function UseCaseCardGrid({ useCases, selectedUseCase, onSelect, disabled }: UseCaseCardGridProps) {
  // Certified use cases sort to the top of the flat grid; preserve the original
  // (backend) order otherwise via a stable sort.
  const filtered = useCases
    .filter(uc => uc.value !== '' && uc.path_type !== 'skill')
    .sort((a, b) => (a.is_certified ? 0 : 1) - (b.is_certified ? 0 : 1));

  if (filtered.length === 0) return null;
  const showNative = hasContributions(filtered);

  return (
    <div className="mb-6 animate-slide-up-fade">
      <div className="flex items-center gap-2 mb-3">
        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-secondary text-foreground text-ui-2xs font-semibold tabular-nums">
          2
        </span>
        <label className="text-ui-xs font-semibold text-muted-foreground tracking-wide">
          Use Case
        </label>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
        {filtered.map((uc, idx) => {
          const isSelected = selectedUseCase === uc.value;
          const siblingSelected = selectedUseCase !== '' && !isSelected;

          return (
            <button
              key={uc.value}
              type="button"
              onClick={() => !disabled && onSelect(uc.value)}
              disabled={disabled}
              className={`group relative text-left px-4 py-3.5 rounded-xl border transition-all duration-150 animate-slide-up-fade ${
                disabled ? 'cursor-default' : 'cursor-pointer'
              } ${
                isSelected
                  ? 'border-foreground bg-secondary/55 ring-1 ring-foreground/15 shadow-xs'
                  : siblingSelected
                    ? 'border-border/70 bg-card/85 opacity-75 hover:opacity-100 hover:border-foreground/30'
                    : 'border-border/80 bg-card hover:border-foreground/30 hover:bg-secondary/25 hover:shadow-xs'
              }`}
              style={{ animationDelay: `${idx * 35}ms` }}
            >
              <div className="flex items-start justify-between gap-2.5">
                <h4 className="text-ui-base font-semibold text-foreground leading-snug">
                  {uc.label}
                </h4>
                <div className="flex items-center gap-1.5 flex-shrink-0 pt-0.5">
                  {uc.is_certified && <CertifiedBadge size="md" className="animate-scale-in" />}
                  {isSelected && (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white animate-scale-in">
                      <Check className="w-3 h-3 stroke-[2.5]" />
                    </span>
                  )}
                </div>
              </div>
              {uc.home_label && (
                <p className="mt-1 text-ui-2xs font-medium text-muted-foreground">
                  From {uc.home_label}
                </p>
              )}
              <UseCaseBadges
                provenance={uc.provenance}
                contribution={uc.contribution}
                showNative={showNative}
                className="mt-2"
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
