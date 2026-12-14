import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, LayoutGrid, Map as MapIcon, Route, Search } from 'lucide-react';
import { PageHeader } from '../layout/PageHeader';
import type { TourId } from '../../constants/skillsNavigatorData';
import { GalaxyMap } from './GalaxyMap';
import { GuidedTours } from './GuidedTours';
import { PlatformAcademy } from './PlatformAcademy';
import { SkillLibrary } from './SkillLibrary';
import { SkillDetailDrawer } from './SkillDetailDrawer';
import { SearchPalette } from './SearchPalette';
import { useNavigatorParams } from './useNavigatorParams';
import { pushRecent, type TrackId, type View } from './navModel';
import { cx } from './uiStyles';
import './skillsNavigator.css';

const VIEWS: { id: View; label: string; icon: typeof MapIcon }[] = [
  { id: 'map', label: 'Map', icon: MapIcon },
  { id: 'tours', label: 'Tours', icon: Route },
  { id: 'learn', label: 'Lessons', icon: BookOpen },
  { id: 'skills', label: 'Skills', icon: LayoutGrid },
];

interface SkillsNavigatorPageProps {
  /** Opens the mobile sidebar (lives in App). */
  onOpenMobileNav?: () => void;
}

export function SkillsNavigatorPage({ onOpenMobileNav }: SkillsNavigatorPageProps) {
  const nav = useNavigatorParams();
  const { update } = nav;
  const [searchOpen, setSearchOpen] = useState(false);
  const [stack, setStack] = useState<string[]>([]);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const setView = useCallback((view: View) => {
    update({ view, skill: null });
  }, [update]);

  const openSkill = useCallback((id: string) => {
    pushRecent(id);
    setStack([]);
    update({ skill: id });
  }, [update]);

  const navigateInDrawer = useCallback((id: string) => {
    pushRecent(id);
    if (nav.skill) setStack((s) => [...s, nav.skill!]);
    update({ skill: id }, { replace: true });
  }, [nav.skill, update]);

  const drawerBack = useCallback(() => {
    const prev = stack[stack.length - 1];
    setStack((s) => s.slice(0, -1));
    if (prev) update({ skill: prev }, { replace: true });
  }, [stack, update]);

  const closeDrawer = useCallback(() => {
    setStack([]);
    update({ skill: null });
  }, [update]);

  const openModule = useCallback((id: string | null) => {
    setStack([]);
    update({ view: 'learn', module: id, skill: null });
  }, [update]);

  const openTour = useCallback((tour: TourId | null, step = 0) => {
    setStack([]);
    update({ view: 'tours', tour, step: tour ? step : null, skill: null });
  }, [update]);

  const onStep = useCallback((step: number) => update({ step }, { replace: true }), [update]);
  const onToggleTrack = useCallback((track: TrackId | null) => update({ track }, { replace: true }), [update]);
  const onFilter = useCallback((filter: string | null) => update({ filter }, { replace: true }), [update]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      const el = e.target as HTMLElement;
      if (e.key === '/' && !el?.closest('input, textarea, select, [contenteditable="true"]')) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onTabKey = (e: React.KeyboardEvent, i: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    e.stopPropagation();
    const n = (i + (e.key === 'ArrowRight' ? 1 : -1) + VIEWS.length) % VIEWS.length;
    setView(VIEWS[n].id);
    tabRefs.current[n]?.focus();
  };

  return (
    <div className="skills-navigator flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-background text-foreground">
      <PageHeader
        title="Learning Academy"
        onOpenMobileNav={onOpenMobileNav}
        actions={
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-2 text-ui-sm text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors md:min-w-[200px]"
            aria-label="Search skills, tours, and lessons"
          >
            <Search className="w-4 h-4" />
            <span className="hidden md:inline flex-1 text-left">Search Academy</span>
            <kbd className="hidden md:inline rounded border border-border px-1.5 text-ui-2xs">/</kbd>
          </button>
        }
      >
        <div role="tablist" aria-label="Academy sections" className="flex gap-4 overflow-x-auto sm:gap-6">
          {VIEWS.map((v, i) => {
            const active = nav.view === v.id;
            return (
              <button
                key={v.id}
                ref={(el) => { tabRefs.current[i] = el; }}
                type="button"
                role="tab"
                id={`academy-${v.id}`}
                aria-controls="academy-panel"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onClick={() => setView(v.id)}
                onKeyDown={(e) => onTabKey(e, i)}
                className={cx(
                  'inline-flex items-center gap-2 border-b-2 py-2.5 text-ui-base font-medium whitespace-nowrap focus-visible:-outline-offset-2',
                  active ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'
                )}
              >
                <v.icon className="hidden size-4 sm:block" />
                {v.label}
              </button>
            );
          })}
        </div>
      </PageHeader>

      <div id="academy-panel" className="relative min-h-0 flex-1" role="tabpanel" aria-labelledby={`academy-${nav.view}`}>
        {nav.view === 'map' && (
          <GalaxyMap
            openTrack={nav.track}
            onToggleTrack={onToggleTrack}
            onOpenSkill={openSkill}
            onStartTour={(t) => openTour(t)}
            onOpenModule={openModule}
          />
        )}
        {nav.view === 'tours' && (
          <GuidedTours tourId={nav.tour} step={nav.step} onSelectTour={(t) => openTour(t)} onStep={onStep} onLearn={openModule} />
        )}
        {nav.view === 'skills' && <SkillLibrary filter={nav.filter} onFilter={onFilter} onOpenSkill={openSkill} />}
        {nav.view === 'learn' && <PlatformAcademy moduleId={nav.module} onOpenModule={openModule} onOpenSkill={openSkill} />}
      </div>

      <SkillDetailDrawer
        skillId={nav.skill}
        backTo={stack[stack.length - 1] ?? null}
        onBack={drawerBack}
        onClose={closeDrawer}
        onNavigate={navigateInDrawer}
        onLearn={openModule}
        onOpenTour={(t, s) => openTour(t, s)}
      />

      {searchOpen && (
        <SearchPalette
          onClose={() => setSearchOpen(false)}
          onSkill={openSkill}
          onTour={(t) => openTour(t)}
          onModule={openModule}
        />
      )}
    </div>
  );
}

export default SkillsNavigatorPage;
