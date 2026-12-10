import { Layers, FileCode, ArrowRight, Check, CheckCircle2 } from 'lucide-react';

export type IntentPath = 'use_case' | 'skill' | null;

interface IntentPathSelectorProps {
  selectedPath: IntentPath;
  onSelectPath: (path: IntentPath) => void;
  disabled?: boolean;
  /** Compact Apple-clean horizontal tile layout used in Focus mode */
  compact?: boolean;
}

const paths = [
  {
    id: 'use_case' as const,
    title: 'Build a Use Case',
    subtitle: 'Pick from the industry library or describe your own with AI',
    Icon: Layers,
    gradient: 'from-primary/20 to-emerald-500/20',
    selectedBorder: 'border-primary/60',
    selectedBg: 'bg-primary/5',
    selectedRing: 'ring-primary/20',
    checkColor: 'text-primary',
  },
  {
    id: 'skill' as const,
    title: 'Build a Skill',
    subtitle: 'Author a custom Agent Skill following the agentskills.io standard',
    Icon: FileCode,
    gradient: 'from-violet-500/20 to-indigo-500/20',
    selectedBorder: 'border-violet-500/60',
    selectedBg: 'bg-violet-500/5',
    selectedRing: 'ring-violet-500/20',
    checkColor: 'text-violet-400',
  },
] as const;

export function IntentPathSelector({
  selectedPath,
  onSelectPath,
  disabled,
  compact = false,
}: IntentPathSelectorProps) {
  if (compact) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-6 max-w-3xl">
        {paths.map(path => {
          const isSelected = selectedPath === path.id;
          return (
            <button
              key={path.id}
              type="button"
              onClick={() => !disabled && onSelectPath(path.id)}
              disabled={disabled}
              className={`group relative flex items-center gap-3.5 rounded-xl border px-4 py-3.5 text-left transition-all ${
                disabled ? 'cursor-default' : 'cursor-pointer'
              } ${
                isSelected
                  ? 'border-foreground bg-secondary/55 ring-1 ring-foreground/15 shadow-xs'
                  : 'border-border/80 bg-card hover:border-foreground/30 hover:bg-secondary/30'
              }`}
            >
              <span
                className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg transition-colors ${
                  isSelected
                    ? 'bg-foreground text-background'
                    : 'bg-secondary text-muted-foreground group-hover:text-foreground'
                }`}
              >
                <path.Icon className="w-4 h-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-ui-md font-semibold text-foreground leading-snug">
                  {path.title}
                </div>
                <p className="text-ui-xs text-muted-foreground mt-0.5 line-clamp-1">
                  {path.subtitle}
                </p>
              </div>
              <span
                className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full transition-all ${
                  isSelected
                    ? 'bg-emerald-600 text-white'
                    : 'border border-border bg-background/60'
                }`}
                aria-hidden="true"
              >
                {isSelected && <Check className="w-3 h-3 stroke-[2.5]" />}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
      {paths.map((path, idx) => {
        const isSelected = selectedPath === path.id;
        const siblingSelected = selectedPath !== null && !isSelected;

        return (
          <button
            key={path.id}
            onClick={() => !disabled && onSelectPath(isSelected ? null : path.id)}
            disabled={disabled}
            className={`group relative text-left p-6 rounded-xl border-2 transition-all duration-300 min-h-[160px] flex flex-col animate-slide-up-fade ${
              disabled
                ? 'cursor-default'
                : 'cursor-pointer'
            } ${
              isSelected
                ? `${path.selectedBorder} ${path.selectedBg} ring-1 ${path.selectedRing} shadow-md`
                : siblingSelected
                  ? 'border-border/30 bg-card/50 opacity-50 scale-[0.98]'
                  : 'border-border/50 bg-card hover:border-primary/30 hover:shadow-lg hover:-translate-y-0.5'
            }`}
            style={{ animationDelay: `${idx * 100}ms` }}
          >
            {isSelected && (
              <div className="absolute top-3 right-3 animate-scale-in">
                <CheckCircle2 className={`w-5 h-5 ${path.checkColor}`} />
              </div>
            )}

            <div className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${path.gradient} flex items-center justify-center mb-4`}>
              <path.Icon className={`w-6 h-6 ${isSelected ? path.checkColor : 'text-muted-foreground'} transition-colors`} />
            </div>

            <h3 className="text-ui-lg font-semibold text-foreground mb-1.5">{path.title}</h3>
            <p className="text-ui-sm text-muted-foreground leading-relaxed flex-1">{path.subtitle}</p>

            {!siblingSelected && !disabled && (
              <div className="flex items-center gap-1 mt-3 text-ui-xs text-muted-foreground/60">
                <span>{isSelected ? 'Selected' : 'Click to select'}</span>
                <ArrowRight className={`w-3 h-3 transition-transform duration-200 ${
                  isSelected ? 'translate-x-0' : 'group-hover:translate-x-1'
                }`} />
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}
