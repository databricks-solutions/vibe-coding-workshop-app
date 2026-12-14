import type { ReactNode } from 'react';
import { ChevronDown, Menu } from 'lucide-react';

interface PageHeaderProps {
  title: string;
  onOpenMobileNav?: () => void;
  actions?: ReactNode;
  children?: ReactNode;
}

/** Keep local navigation above the scrollable work area on every page. */
export function PageHeader({ title, onOpenMobileNav, actions, children }: PageHeaderProps) {
  return (
    <header className="shrink-0 border-b border-border bg-card px-4 md:px-6">
      <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 py-2">
        {onOpenMobileNav && (
          <button
            type="button"
            aria-label="Open navigation"
            onClick={onOpenMobileNav}
            className="-ml-2 rounded-lg p-2 text-muted-foreground hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring md:hidden"
          >
            <Menu className="size-5" />
          </button>
        )}
        <h1 className="text-ui-xl font-semibold tracking-tight text-foreground">{title}</h1>
        {actions && <div className="ml-auto flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </header>
  );
}

export function Disclosure({ title, summary, children }: {
  title: string;
  summary?: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className="group/disclosure min-w-0 border-t border-border">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 rounded-sm py-4 text-ui-md font-semibold text-foreground hover:text-primary focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <ChevronDown aria-hidden className="size-4 -rotate-90 text-muted-foreground motion-safe:transition-transform group-open/disclosure:rotate-0" />
        {title}
        {summary && <span className="text-ui-sm font-normal text-muted-foreground">{summary}</span>}
      </summary>
      <div className="min-w-0 pb-5">{children}</div>
    </details>
  );
}
