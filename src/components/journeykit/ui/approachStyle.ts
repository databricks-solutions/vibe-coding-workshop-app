import { BellRing, FilePenLine, GitBranch } from 'lucide-react';
import type { ShapeKind } from '../engine/types';

/** Match the choice, moving object and preview label without relying on color alone. */
export function approachStyle(kind: ShapeKind) {
  if (kind === 'automation') return {
    Icon: GitBranch,
    accent: 'bg-violet-500',
    tint: 'bg-violet-500/10 text-violet-800 dark:text-violet-300',
    selected: 'border-violet-500/70 bg-violet-500/[0.055]',
  };
  if (kind === 'copilot') return {
    Icon: FilePenLine,
    accent: 'bg-sky-500',
    tint: 'bg-sky-500/10 text-sky-800 dark:text-sky-300',
    selected: 'border-sky-500/70 bg-sky-500/[0.055]',
  };
  return {
    Icon: BellRing,
    accent: 'bg-emerald-500',
    tint: 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300',
    selected: 'border-emerald-500/70 bg-emerald-500/[0.055]',
  };
}
