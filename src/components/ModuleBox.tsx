/**
 * Shared workshop "module" and stage primitives.
 *
 *   ModuleBox       = interactive Persona column card (header + clickable level button + optional toggle chip row).
 *   ModuleChip      = interactive on/off pill for Medallion layers and AI sub-modules.
 *   StageCard       = single-layer Apple-clean blueprint stage card (numbered header + uniform horizontal service rows).
 *   StageServiceRow = elevated clickable service row inside StageCard, paired with subtle ServicePopover.
 */

import { motion, type Transition } from 'framer-motion';
import { Info } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ChipTone } from '../constants/chapterBlocks';

const CHIP_BASE =
  'group h-full flex items-center justify-center rounded-lg border transition-all duration-150';
const CHIP_OFF =
  'bg-card/60 border-border/70 text-muted-foreground hover:bg-secondary/70 hover:border-foreground/25 hover:text-foreground';

type ChipLayout = 'vertical' | 'horizontal';

function chipClass(on: boolean, tone: ChipTone, layout: ChipLayout, extra?: string): string {
  const layoutClass = layout === 'horizontal'
    ? 'flex-row gap-2 px-3 py-2'
    : 'flex-col gap-1 px-2 py-2';
  return `${CHIP_BASE} ${layoutClass} ${on ? `${tone.box} text-foreground shadow-2xs` : CHIP_OFF}${extra ? ` ${extra}` : ''}`;
}

interface ModuleChipProps {
  label: string;
  icon: LucideIcon;
  tone: ChipTone;
  /** Active (coloured) vs muted. Display chips are always on (default true). */
  on?: boolean;
  /** When provided, the chip becomes an interactive on/off toggle button. */
  onClick?: () => void;
  title?: string;
  disabled?: boolean;
  /** Drives the horizontal shake used when a toggle is blocked. */
  shaking?: boolean;
  /** Compact horizontal rows or vertical icon-on-top tiles. */
  layout?: ChipLayout;
  /** Extra classes appended to the pill. */
  className?: string;
}

export function ModuleChip({
  label,
  icon: Icon,
  tone,
  on = true,
  onClick,
  title,
  disabled,
  shaking,
  layout = 'vertical',
  className,
}: ModuleChipProps) {
  const inner = (
    <>
      <Icon className={`w-3.5 h-3.5 flex-shrink-0 ${on ? tone.icon : ''}`} />
      <span className="text-ui-2xs font-medium leading-tight text-center">{label}</span>
    </>
  );

  if (onClick) {
    return (
      <motion.button
        type="button"
        layout
        onClick={onClick}
        disabled={disabled}
        whileTap={{ scale: 0.96 }}
        animate={shaking ? { x: [0, -2, 2, -2, 2, 0] } : { x: 0 }}
        transition={{ duration: 0.32 }}
        title={title}
        className={chipClass(on, tone, layout, className)}
      >
        {inner}
      </motion.button>
    );
  }

  return (
    <div className={chipClass(on, tone, layout, className)} title={title}>
      {inner}
    </div>
  );
}

interface ModuleBoxProps {
  /** framer layout identity, kept stable across reorders (reverse direction). */
  layoutId?: string;
  /** Outer card chrome. */
  cardClassName: string;
  transition?: Transition;
  /** Header node above the level button. */
  header: ReactNode;
  /** Optional tinted inner container classes wrapping button + toggle chips. */
  accentContainer?: string;
  /** The full-width interactive level button. */
  button?: ReactNode;
  /** Optional chip selector row beneath the button. */
  children?: ReactNode;
}

export function ModuleBox({
  layoutId,
  cardClassName,
  transition,
  header,
  accentContainer,
  button,
  children,
}: ModuleBoxProps) {
  const body = accentContainer ? (
    <div className={`rounded-xl border ${accentContainer} p-2 space-y-2`}>
      {button}
      {children}
    </div>
  ) : (
    <div className="space-y-2">
      {button}
      {children}
    </div>
  );

  return (
    <motion.div
      layout
      layoutId={layoutId}
      className={cardClassName}
      transition={transition ?? { type: 'spring', stiffness: 280, damping: 26, mass: 0.85 }}
    >
      {header}
      {body}
    </motion.div>
  );
}

interface StageCardProps {
  layoutId?: string;
  stepNumber: number;
  title: string;
  dotClass: string;
  transition?: Transition;
  children: ReactNode;
}

/**
 * Single-layer Apple-clean blueprint stage card.
 * Uses a soft inset surface (`bg-secondary/35`) with hairline border,
 * numbered circular index + quiet semantic dot + sentence-case title,
 * and uniform stacked horizontal service rows underneath.
 */
export function StageCard({
  layoutId,
  stepNumber,
  title,
  dotClass,
  transition,
  children,
}: StageCardProps) {
  return (
    <motion.div
      layout
      layoutId={layoutId}
      transition={transition ?? { type: 'spring', stiffness: 300, damping: 28, mass: 0.8 }}
      className="flex-1 min-w-0 rounded-xl border border-border/75 bg-secondary/35 p-3 flex flex-col gap-2.5"
    >
      <div className="flex items-center gap-2 min-w-0 px-0.5">
        <span className="inline-flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-card border border-border/80 text-ui-3xs font-semibold text-foreground tabular-nums shadow-2xs">
          {stepNumber}
        </span>
        <span className="text-ui-xs font-semibold tracking-tight text-foreground truncate flex-1">
          {title}
        </span>
        <span className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${dotClass}`} aria-hidden="true" />
      </div>
      <div className="flex flex-col gap-1.5">{children}</div>
    </motion.div>
  );
}

interface StageServiceRowProps {
  label: string;
  icon: LucideIcon;
  iconToneClass: string;
}

/**
 * Uniform elevated service row inside StageCard.
 * Paired with `<ServicePopover block subtle>` so clicking opens service info + AI chat
 * without pulsing water-ripple overlays or icon collisions.
 */
export function StageServiceRow({
  label,
  icon: Icon,
  iconToneClass,
}: StageServiceRowProps) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-border/75 bg-card px-2.5 py-2 text-left transition-all duration-150 group-hover/sp:border-foreground/30 group-hover/sp:shadow-xs group-[.is-open]/sp:border-foreground/45 group-[.is-open]/sp:ring-1 group-[.is-open]/sp:ring-foreground/15">
      <Icon className={`w-3.5 h-3.5 flex-shrink-0 ${iconToneClass}`} />
      <span className="text-ui-xs font-medium text-foreground truncate flex-1 leading-tight">
        {label}
      </span>
      <span
        className="service-info-pill inline-flex h-[18px] w-[18px] flex-shrink-0 items-center justify-center rounded-full"
        aria-hidden="true"
      >
        <Info className="w-2.5 h-2.5" strokeWidth={2.5} />
      </span>
    </div>
  );
}
