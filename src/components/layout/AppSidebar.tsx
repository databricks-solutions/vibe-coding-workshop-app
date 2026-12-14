/**
 * AppSidebar - left navigation shared by the desktop rail and the mobile drawer.
 *
 * The brand stays visible while destinations and utilities scroll together.
 */

import { useId, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Award,
  BarChart3,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  FolderOpen,
  GraduationCap,
  LibraryBig,
  Lightbulb,
  List,
  MessageSquare,
  Plus,
  Rocket,
  ThumbsDown,
  ThumbsUp,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { BetaChip, RailLabel, SidebarNavItem, SidebarSectionLabel } from './SidebarNavItem';
import { ThemeToggle } from '../ThemeToggle';

export interface SidebarBrand {
  company_name?: string;
  logo_url?: string;
}

interface AppSidebarProps {
  variant: 'desktop' | 'mobile';
  brand: SidebarBrand | null;
  sessionId: string | null;
  /** Desktop only. */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  /** Mobile only: close the drawer (X button and after navigating). */
  onClose?: () => void;
  showConfigHint?: boolean;
  onDismissConfigHint?: () => void;
  onOpenFeedback?: (initialRating?: 'thumbs_up' | 'thumbs_down' | null) => void;
  feedbackJustSubmitted?: boolean;
}

const WorkflowIcon = (
  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" />
  </svg>
);

const ConfigIcon = (
  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
  </svg>
);

const GithubIcon = (
  <svg fill="currentColor" viewBox="0 0 24 24">
    <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
  </svg>
);

const DocsIcon = (
  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
  </svg>
);

const IdeaIcon = (
  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
  </svg>
);

function BrandMark({ brand }: { brand: SidebarBrand | null }) {
  return (
    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary to-emerald-500 flex items-center justify-center flex-shrink-0 overflow-hidden">
      {brand?.logo_url ? (
        <img
          src={brand.logo_url}
          alt=""
          className="w-full h-full object-contain"
          onError={(e) => { e.currentTarget.style.display = 'none'; e.currentTarget.nextElementSibling?.removeAttribute('style'); }}
        />
      ) : null}
      <Zap className="w-4 h-4 text-white" style={brand?.logo_url ? { display: 'none' } : undefined} />
    </div>
  );
}

function CollapseToggle({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const label = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      aria-expanded={!collapsed}
      title={collapsed ? undefined : label}
      className="group/rail absolute -right-3 top-5 z-30 flex size-6 items-center justify-center rounded-full border border-sidebar-border bg-card text-muted-foreground shadow-sm hover:border-foreground/30 hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
    >
      <ChevronLeft
        className={`size-3.5 motion-safe:transition-transform ${collapsed ? 'rotate-180' : ''}`}
      />
      {collapsed && <RailLabel>{label}</RailLabel>}
    </button>
  );
}

function ConfigHint({ onDismiss }: { onDismiss?: () => void }) {
  return (
    <Link
      to="/config"
      className="absolute right-1 top-1/2 -translate-y-1/2 animate-bounce-horizontal flex items-center cursor-pointer z-20"
      onClick={onDismiss}
      aria-label="Configure prompts here!"
      title="Configure prompts here!"
    >
      <div className="bg-primary rounded-full p-0.5 animate-pulse-glow">
        <svg className="w-4 h-4 text-primary-foreground transform rotate-180" fill="currentColor" viewBox="0 0 24 24">
          <path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" />
        </svg>
      </div>
    </Link>
  );
}

function Resources({ collapsed, active, onNavigate }: {
  collapsed: boolean;
  active: boolean;
  onNavigate?: () => void;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const followLink = () => {
    panel.current?.hidePopover();
    onNavigate?.();
  };

  // Native popovers escape the scroll container and handle Escape and outside clicks.
  return (
    <div
      className="group/resources"
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget) && panel.current?.matches(':popover-open')) {
          panel.current.hidePopover();
        }
      }}
    >
      <button
        type="button"
        popoverTarget={id}
        aria-label="Resources"
        className={`group/rail relative flex h-9 w-full items-center rounded-md text-ui-sm hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${
          collapsed ? 'justify-center' : 'gap-2.5 px-2.5'
        } ${active ? 'bg-primary/10 text-sidebar-foreground' : 'text-muted-foreground hover:text-sidebar-foreground'}`}
      >
        {active && <span className="absolute left-0 inset-y-2 w-1 rounded-full bg-primary" aria-hidden="true" />}
        <FolderOpen className="size-4" />
        {collapsed ? <RailLabel>Resources</RailLabel> : (
          <>
            Resources
            <ChevronDown className="ml-auto size-3.5 rotate-180 motion-safe:transition-transform group-has-[:popover-open]/resources:rotate-0" />
          </>
        )}
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="group"
        aria-label="Resources"
        className={`fixed inset-auto bottom-2 left-2 m-0 w-60 max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-1rem)] overflow-y-auto overscroll-contain rounded-xl border border-sidebar-border bg-popover p-2 shadow-lg max-md:[@media(min-height:24rem)]:bottom-40 ${collapsed ? 'md:left-16' : 'md:left-62'}`}
      >
        <SidebarNavItem size="sm" href="https://github.com/databricks-solutions/vibe-coding-workshop-app" icon={GithubIcon} label="App Repo" onClick={followLink} />
        <SidebarNavItem size="sm" href="https://github.com/databricks-solutions/vibe-coding-workshop-template" icon={GithubIcon} label="Skills Repo" onClick={followLink} />
        <SidebarNavItem size="sm" href="https://docs.databricks.com" icon={DocsIcon} label="Databricks Docs" onClick={followLink} />
        <SidebarNavItem size="sm" href="https://github.com/databricks-solutions/vibe-coding-workshop-app/issues/new" icon={IdeaIcon} label="Submit Feature Request" onClick={followLink} />
        <SidebarNavItem size="sm" to="/release-notes" icon={<Rocket />} label="Release Notes" active={active} onClick={followLink} />
      </div>
    </div>
  );
}

export function AppSidebar({
  variant,
  brand,
  sessionId,
  collapsed: collapsedProp = false,
  onToggleCollapsed,
  onClose,
  showConfigHint = false,
  onDismissConfigHint,
  onOpenFeedback,
  feedbackJustSubmitted = false,
}: AppSidebarProps) {
  const location = useLocation();
  const path = location.pathname;
  const isMobile = variant === 'mobile';
  const collapsed = !isMobile && collapsedProp;
  const onNavigate = isMobile ? onClose : undefined;

  const isHackathons = path.startsWith('/hackathons');
  // Open by default on hackathon routes until the user toggles it.
  const [hackathonsToggled, setHackathonsToggled] = useState<boolean | null>(null);
  const hackathonsExpanded = hackathonsToggled ?? isHackathons;

  const item = (props: {
    to: string;
    icon: ReactNode;
    label: string;
    active: boolean;
    trailing?: ReactNode;
  }) => <SidebarNavItem {...props} size="sm" collapsed={collapsed} onClick={onNavigate} />;

  const showHackathonLinks = !collapsed && hackathonsExpanded;
  const creatingHackathon = new URLSearchParams(location.search).get('create') === '1';

  const brandName = brand?.company_name || 'V2V: Vibe-to-Value';
  const version = `v${__APP_VERSION__}`;
  const feedback = (rating: 'thumbs_up' | 'thumbs_down' | null) => {
    onNavigate?.();
    onOpenFeedback?.(rating);
  };

  return (
    <aside
      className={`flex-col border-r border-sidebar-border bg-sidebar motion-reduce:animate-none! motion-reduce:transition-none! motion-reduce:[&_*]:animate-none! motion-reduce:[&_*]:transition-none! ${
        isMobile
          ? 'relative flex h-full w-60 max-w-full animate-slide-in-left'
          : `hidden md:flex sticky top-0 h-dvh ${collapsed ? 'w-14' : 'w-60'} shrink-0 transition-[width] duration-200 ease-in-out z-20`
      }`}
    >
      {!isMobile && onToggleCollapsed && (
        <CollapseToggle collapsed={collapsed} onToggle={onToggleCollapsed} />
      )}

      {/* Brand */}
      <div
        className={`${collapsed ? 'px-2 justify-center' : 'px-4'} h-16 flex items-center gap-2 border-b border-sidebar-border flex-shrink-0 overflow-hidden`}
      >
        <Link
          to="/"
          onClick={onNavigate}
          title={collapsed ? undefined : `${brandName} · ${version}`}
          aria-label={`${brandName}, Vibe Coding Workshop, version ${__APP_VERSION__}`}
          className={`group/rail flex items-center min-w-0 rounded-lg focus-visible:ring-2 focus-visible:ring-primary ${collapsed ? 'flex-col justify-center gap-1' : 'gap-2.5 flex-1'}`}
        >
          <BrandMark brand={brand} />
          {collapsed ? (
            <>
              <span className="max-w-full truncate text-[10px] font-medium leading-tight tabular-nums text-sidebar-foreground">{version}</span>
              <RailLabel>{brandName} · {version}</RailLabel>
            </>
          ) : (
            <div className="min-w-0">
              <p className="font-semibold text-sidebar-foreground text-ui-md tracking-tight truncate leading-tight">{brandName}</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] leading-tight text-muted-foreground">
                <span className="truncate">{isMobile ? 'Workshop' : 'Vibe Coding Workshop'}</span>
                <span className="shrink-0 rounded bg-sidebar-accent px-1 py-0.5 font-medium tabular-nums text-sidebar-foreground">{version}</span>
              </p>
            </div>
          )}
        </Link>
        {isMobile && (
          <button
            type="button"
            onClick={onClose}
            className="p-2.5 rounded-md text-muted-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-foreground transition-colors flex-shrink-0"
            aria-label="Close navigation"
            title="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className={`flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden overscroll-contain ${collapsed ? 'px-1.5' : 'px-2.5'}`}>
        <nav className="shrink-0 pb-4" aria-label="Main navigation">
          <div className={collapsed ? 'pt-2 space-y-1' : 'space-y-1'}>
            {!collapsed && <SidebarSectionLabel label="Studios" />}
            <SidebarNavItem
              to={sessionId ? `/?sessionId=${sessionId}` : '/'}
              icon={WorkflowIcon}
              label="Build Studio"
              active={path === '/'}
              collapsed={collapsed}
              onClick={onNavigate}
            />
            <SidebarNavItem
              to="/ideate"
              icon={<Lightbulb />}
              label="Idea Studio"
              badge={<BetaChip />}
              active={path === '/ideate' || path.startsWith('/ideate/')}
              collapsed={collapsed}
              onClick={onNavigate}
            />
          </div>

          <SidebarSectionLabel label="Workshop" collapsed={collapsed} />
          <div className="space-y-0.5">
            {item({
              to: '/hackathons',
              icon: <Award />,
              label: 'Hackathons',
              active: isHackathons && !(showHackathonLinks && (path === '/hackathons' || path === '/hackathons/playbook')),
              trailing: (
                <button
                  type="button"
                  onClick={() => setHackathonsToggled(!hackathonsExpanded)}
                  className="p-2 rounded hover:bg-sidebar-accent/60"
                  aria-label={hackathonsExpanded ? 'Collapse Hackathons' : 'Expand Hackathons'}
                  aria-expanded={hackathonsExpanded}
                >
                  <ChevronDown className={`size-4 motion-safe:transition-transform ${hackathonsExpanded ? 'rotate-180' : ''}`} />
                </button>
              ),
            })}
            {showHackathonLinks && (
              <div className="ml-4 pl-2 border-l border-sidebar-border space-y-0.5">
                {item({ to: '/hackathons', icon: <List />, label: 'All Hackathons', active: path === '/hackathons' && !creatingHackathon })}
                {item({ to: '/hackathons?create=1', icon: <Plus />, label: 'Create Hackathon', active: path === '/hackathons' && creatingHackathon })}
                {item({ to: '/hackathons/playbook', icon: <BookOpen />, label: 'Playbook', active: path === '/hackathons/playbook' })}
              </div>
            )}
            {item({ to: '/leaderboard', icon: <Trophy />, label: 'Leaderboard', active: path === '/leaderboard' })}
            {item({ to: '/skills', icon: <GraduationCap />, label: 'Learning Academy', active: path === '/skills' })}
          </div>

          <SidebarSectionLabel label="Admin" collapsed={collapsed} />
          <div className="space-y-0.5">
            {item({ to: '/library', icon: <LibraryBig />, label: 'Use Case Library', active: path.startsWith('/library') })}
            {item({ to: '/analytics', icon: <BarChart3 />, label: 'Analytics', active: path === '/analytics' })}
            <div className="relative">
              {item({ to: '/config', icon: ConfigIcon, label: 'Configuration', active: path.startsWith('/config') })}
              {showConfigHint && !collapsed && !isMobile && <ConfigHint onDismiss={onDismissConfigHint} />}
            </div>
          </div>
        </nav>

        <footer className="mt-auto shrink-0 space-y-1 border-t border-sidebar-border py-2">
          <Resources collapsed={collapsed} active={path === '/release-notes'} onNavigate={onNavigate} />
          {onOpenFeedback && (
            feedbackJustSubmitted ? (
              <div role="status" className={`flex h-9 items-center gap-2 text-ui-xs text-emerald-600 dark:text-emerald-400 ${collapsed ? 'justify-center' : 'px-2.5'}`}>
                <Check className="size-4 shrink-0" />
                <span className={collapsed ? 'sr-only' : undefined}>Thanks — feedback saved</span>
              </div>
            ) : (
              <SidebarNavItem
                size="sm"
                icon={<MessageSquare />}
                label="Feedback"
                collapsed={collapsed}
                onClick={() => feedback(null)}
                trailing={(
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => feedback('thumbs_up')}
                      aria-label="Great"
                      title="Great"
                      className="p-2 rounded-md hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-400"
                    >
                      <ThumbsUp className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => feedback('thumbs_down')}
                      aria-label="Needs work"
                      title="Needs work"
                      className="p-2 rounded-md hover:bg-amber-500/10 hover:text-amber-600 dark:hover:text-amber-400"
                    >
                      <ThumbsDown className="size-4" />
                    </button>
                  </div>
                )}
              />
            )
          )}
          <div className={collapsed ? 'group/rail flex items-center' : undefined}>
            <ThemeToggle collapsed={collapsed} />
            {collapsed && <RailLabel>Theme</RailLabel>}
          </div>
          {!collapsed && (
            <div className="flex items-center gap-1.5 px-2.5 pt-1 text-ui-2xs text-muted-foreground">
              <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              Connected
              <span className="ml-auto tabular-nums">{version}</span>
            </div>
          )}
        </footer>
      </div>
    </aside>
  );
}
