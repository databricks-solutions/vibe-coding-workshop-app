import { Suspense, lazy, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Code2, Route, Sparkles } from 'lucide-react';
import type { WorkflowViewMode } from '../../hooks/useWorkflowViewMode';
import { BetaChip } from '../layout/SidebarNavItem';

import { COMPARE_PATHS_EVENT } from './pathEvents';

const PathChooserModal = lazy(() => import('./PathChooserModal'));

const OPTIONS: { id: WorkflowViewMode; label: string; icon: typeof Code2; hint: string; beta?: boolean }[] = [
  { id: 'technical', label: 'Technical', icon: Code2, hint: 'The full workshop: apps, pipelines, agents and every option' },
  { id: 'insights', label: 'Idea-to-Build', icon: Sparkles, hint: 'Shape an idea step by step, pick your data, and build a Genie and dashboard', beta: true },
];

export function ViewModeToggle({ mode, onChange }: { mode: WorkflowViewMode; onChange: (m: WorkflowViewMode) => void }) {
  const [comparing, setComparing] = useState(false);
  useEffect(() => {
    const open = () => setComparing(true);
    window.addEventListener(COMPARE_PATHS_EVENT, open);
    return () => window.removeEventListener(COMPARE_PATHS_EVENT, open);
  }, []);

  return (
    <div className="flex items-center gap-1">
      <div role="radiogroup" aria-label="Workflow view" className="relative flex items-center p-0.5 rounded-lg bg-secondary/50 border border-border/50">
        {OPTIONS.map(opt => {
          const active = mode === opt.id;
          const Icon = opt.icon;
          const name = opt.beta ? `${opt.label} (Beta)` : opt.label;
          return (
            <button
              key={opt.id}
              role="radio"
              aria-checked={active}
              aria-label={`${name} view`}
              title={`${name}: ${opt.hint}`}
              onClick={() => onChange(opt.id)}
              className={`relative z-10 flex items-center gap-1.5 h-8 px-2 @min-[70rem]/studio:px-3 rounded-md text-ui-sm font-medium whitespace-nowrap transition-colors ${
                active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="view-mode-thumb"
                  transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                  className="absolute inset-0 -z-10 rounded-md bg-card shadow-sm border border-border/70"
                />
              )}
              <Icon className={`w-3.5 h-3.5 ${active && opt.id === 'insights' ? 'text-primary' : ''}`} />
              <span className="hidden @min-[60rem]/studio:inline-flex items-center gap-1.5">
                {opt.label}
                {opt.beta && <BetaChip />}
              </span>
            </button>
          );
        })}
      </div>
      <button
        onClick={() => setComparing(true)}
        title="Compare paths: see every stage of Idea-to-Build and Technical"
        aria-label="Compare paths"
        className="flex items-center justify-center h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors"
      >
        <Route className="w-4 h-4" />
      </button>
      {comparing && (
        <Suspense fallback={null}>
          <PathChooserModal mode={mode} onChoose={onChange} onClose={() => setComparing(false)} />
        </Suspense>
      )}
    </div>
  );
}
