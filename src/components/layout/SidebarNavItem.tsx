import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

interface SidebarNavItemProps {
  /** Internal route; renders a react-router Link. */
  to?: string;
  /** External URL; opens in a new tab. */
  href?: string;
  onClick?: () => void;
  icon: ReactNode;
  label: string;
  active?: boolean;
  collapsed?: boolean;
  /** Inline chip after the label (e.g. Beta). Hidden when collapsed. */
  badge?: ReactNode;
  /** Right-aligned control rendered outside the link (e.g. an expand chevron). Hidden when collapsed. */
  trailing?: ReactNode;
  /** 'sm' is the quieter style for destinations outside the Studios. */
  size?: 'md' | 'sm';
}

/** A fixed label escapes the rail's scroll clipping. Its flex parent centers it vertically. */
export function RailLabel({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none fixed left-18 z-40 hidden max-w-64 truncate rounded-md border border-border bg-popover px-2.5 py-1.5 text-ui-sm font-medium text-popover-foreground shadow-md group-hover/rail:block group-focus-visible/rail:block group-has-focus-visible/rail:block"
    >
      {children}
    </span>
  );
}

export function SidebarNavItem({
  to,
  href,
  onClick,
  icon,
  label,
  active = false,
  collapsed = false,
  badge,
  trailing,
  size = 'md',
}: SidebarNavItemProps) {
  const sizing = size === 'sm' ? 'h-9 text-ui-sm' : 'h-11 text-ui-base font-semibold';
  const layout = collapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5';
  const tone = active
    ? 'bg-primary/10 text-sidebar-foreground [&_svg]:text-primary'
    : `${size === 'sm' ? 'text-muted-foreground' : 'text-sidebar-foreground'} hover:bg-sidebar-accent hover:text-sidebar-foreground`;
  const iconBox = size === 'sm'
    ? 'shrink-0 [&_svg]:size-4'
    : 'shrink-0 [&_svg]:size-5';

  const content = (
    <>
      {active && <span className="absolute left-0 inset-y-2 w-1 rounded-full bg-primary" aria-hidden="true" />}
      <span className={`${iconBox} flex items-center justify-center`} aria-hidden="true">{icon}</span>
      {collapsed ? <RailLabel>{label}</RailLabel> : (
        <span className="flex items-center gap-1.5 min-w-0">
          <span className="truncate">{label}</span>
          {badge}
        </span>
      )}
    </>
  );

  const linkClass = `group/rail relative flex flex-1 min-w-0 items-center ${layout} ${sizing} rounded-md focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary`;
  const name = collapsed ? { 'aria-label': label } : { title: label };

  let element: ReactNode;
  if (href) {
    element = (
      <a href={href} target="_blank" rel="noopener noreferrer" {...name} onClick={onClick} className={linkClass}>
        {content}
      </a>
    );
  } else if (to) {
    element = (
      <Link to={to} {...name} onClick={onClick} aria-current={active ? 'page' : undefined} className={linkClass}>
        {content}
      </Link>
    );
  } else {
    element = (
      <button type="button" {...name} onClick={onClick} className={`${linkClass} text-left`}>
        {content}
      </button>
    );
  }

  return (
    <div className={`flex items-center rounded-md transition-colors ${tone}`}>
      {element}
      {trailing && !collapsed && <div className="pr-1.5 flex-shrink-0">{trailing}</div>}
    </div>
  );
}

export function SidebarSectionLabel({ label, collapsed }: { label: string; collapsed?: boolean }) {
  if (collapsed) {
    return <div className="mx-2 my-2 border-t border-sidebar-border" aria-hidden="true" />;
  }
  return (
    <p className="px-2.5 pt-3 pb-1.5 text-ui-2xs font-semibold uppercase tracking-wider text-muted-foreground">
      {label}
    </p>
  );
}

export function BetaChip() {
  return (
    <span className="text-ui-2xs font-semibold uppercase tracking-wide text-amber-400 bg-amber-500/15 rounded px-1 py-0.5 leading-none">
      Beta
    </span>
  );
}
