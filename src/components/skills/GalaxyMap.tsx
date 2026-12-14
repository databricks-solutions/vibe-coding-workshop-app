import { useState } from 'react';
import { ChevronDown, Route, X } from 'lucide-react';
import { NAV_META, PHASES, SKILLS, SKILL_MAP, type TourId } from '../../constants/academy/workshop';
import {
  MODULE_ORDER, TOUR_LIST, TRACKS, isNewSkill, readStore, skillsInTrack,
  stageLabel, summaryOf, tint, tourMinutes, writeStore, type Track, type TrackId,
} from './navModel';
import { Disclosure, NewBadge } from './ui';
import { BTN_GHOST, BTN_PRIMARY, cx } from './uiStyles';

interface GalaxyMapProps {
  openTrack: TrackId | null;
  onToggleTrack: (id: TrackId | null) => void;
  onOpenSkill: (skillId: string) => void;
  onStartTour: (tour: TourId) => void;
  onOpenModule: (id: string | null) => void;
}

const intro = TOUR_LIST.find((tour) => tour.id === 'c')!;
const shared = SKILLS.filter((s) => s.type === 'common');

function TrackRow({ track, openTrack, onToggleTrack, onStartTour, onOpenSkill }:
  Omit<GalaxyMapProps, 'onOpenModule'> & { track: Track }) {
  const open = openTrack === track.id;
  const skills = skillsInTrack(track.id);
  const Icon = track.icon;
  const tour = track.tour;
  const unit = track.id === 'appkit' ? 'phase' : track.stages ? 'stage' : 'prompt';
  const panelId = `sn-track-${track.id}`;

  // Use the same reading order on small screens as on desktop, without a nested horizontal scroll.
  const steps: { id: string; num: string | number; label: string; detail: string; members?: string[] }[] = track.stages
    ? track.stages.map((stage) => {
        const count = SKILL_MAP[stage.orch].workers?.length;
        return {
          id: stage.orch, num: stage.num, label: stageLabel(stage),
          detail: count ? `${count} ${count === 1 ? 'step' : 'steps'}` : SKILL_MAP[stage.orch].name,
        };
      })
    : track.id === 'appkit'
      ? PHASES.map((phase) => ({
          id: phase.skills[0], num: phase.num, label: phase.label, members: phase.skills,
          detail: `${phase.skills.length} ${phase.skills.length === 1 ? 'skill' : 'skills'}`,
        }))
      : skills.map((skill, i) => ({
          id: skill.id, num: i + 1, label: skill.name, detail: summaryOf(skill),
        }));

  return (
    <section style={tint(track.color)}>
      <button
        type="button"
        onClick={() => onToggleTrack(open ? null : track.id)}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex w-full items-start gap-3 p-4 text-left hover:bg-secondary/50 md:p-5"
      >
        <span className="sn-tint grid size-9 shrink-0 place-items-center rounded-lg"><Icon className="size-5" /></span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-3">
            <span className="text-ui-md font-semibold">{track.label}</span>
            <span className="text-ui-xs text-muted-foreground">
              {unit !== 'prompt' && `${steps.length} ${unit}s · `}{skills.length} skills
            </span>
          </span>
          <span className="mt-1 block text-ui-sm text-muted-foreground">{track.outcome}</span>
        </span>
        <ChevronDown className={cx('mt-2 size-4 shrink-0 text-muted-foreground motion-safe:transition-transform', open && 'rotate-180')} />
      </button>
      <div id={panelId} hidden={!open}>
        {open && (
          <div className="px-4 pb-5 md:px-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-ui-sm text-muted-foreground">
              Select a {unit} to see what it does.
              {tour && (
                <button type="button" onClick={() => onStartTour(tour)} className={cx(BTN_GHOST, 'text-primary')}>
                  <Route className="size-4" /> Take the tour
                </button>
              )}
            </div>
            <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {steps.map((step) => (
                <li key={step.num}>
                  {step.members && step.members.length > 1 ? (
                    <details className="rounded-lg border border-border p-3 text-ui-sm">
                      <summary className="cursor-pointer font-semibold">
                        {step.num}. {step.label}
                        <span className="mt-1 block text-ui-xs font-normal text-muted-foreground">{step.detail}</span>
                      </summary>
                      {step.members.map((id) => (
                        <button key={id} type="button" className={cx(BTN_GHOST, 'mt-1 w-full justify-start text-left')} onClick={() => onOpenSkill(id)}>
                          {SKILL_MAP[id].name}
                        </button>
                      ))}
                    </details>
                  ) : <button
                    type="button"
                    onClick={() => onOpenSkill(step.id)}
                    className="flex h-full w-full items-start gap-3 rounded-lg border border-border p-3 text-left hover:border-primary"
                  >
                    <span className="sn-tint rounded px-2 py-1 text-ui-sm font-semibold">{step.num}</span>
                    <span>
                      <span className="text-ui-sm font-semibold">{step.label}</span>
                      {isNewSkill(step.id) && <NewBadge />}
                      <span className="line-clamp-2 text-ui-xs text-muted-foreground">{step.detail}</span>
                    </span>
                  </button>}
                </li>
              ))}
            </ol>
            {track.id === 'dpa' && shared.length > 0 && (
              <Disclosure title={`${shared.length} shared skills`}>
                {shared.map((s) => (
                  <button key={s.id} type="button" className={BTN_GHOST} onClick={() => onOpenSkill(s.id)}>{s.name}</button>
                ))}
              </Disclosure>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export function GalaxyMap({ onOpenModule, ...props }: GalaxyMapProps) {
  const [dismissed, setDismissed] = useState(() => readStore('startDismissed', false));
  const lessons = new Set(readStore<string[]>('lessonsDone', []));
  const tours = new Set(readStore<string[]>('toursDone', []));
  const completed = MODULE_ORDER.filter((m) => lessons.has(m.id)).length;
  const completedTours = TOUR_LIST.filter((t) => tours.has(t.id)).length;
  const recent = readStore<string[]>('recent', []).map((id) => SKILL_MAP[id]).filter(Boolean).slice(0, 3);
  const dismiss = () => {
    writeStore('startDismissed', true);
    setDismissed(true);
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 md:px-6">
        {!props.openTrack && !dismissed && !completed && !completedTours && (
          <section className="relative flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-5 pr-12" aria-label="Start here">
            <div className="min-w-[min(100%,16rem)] flex-1">
              <p className="text-ui-sm font-medium text-primary">Introductory tour · About {tourMinutes(intro.id)} min</p>
              <h2 className="mt-1 text-ui-2xl font-semibold tracking-tight">{intro.title}</h2>
              <p className="mt-1 text-ui-base text-muted-foreground">{intro.outcome}</p>
            </div>
            <button type="button" className={BTN_PRIMARY} onClick={() => { dismiss(); props.onStartTour(intro.id); }}>
              <Route className="size-4" /> Start tour
            </button>
            <button type="button" onClick={dismiss} aria-label="Dismiss recommendation" className="absolute right-2 top-2 rounded-lg p-2 text-muted-foreground hover:bg-secondary">
              <X className="size-4" />
            </button>
          </section>
        )}
        {(completed > 0 || completedTours > 0 || recent.length > 0) && (
          <section aria-label="Your activity" className="space-y-2 text-ui-sm">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <h2 className="text-ui-md font-semibold">Your activity</h2>
              <button type="button" className="text-primary hover:underline" onClick={() => onOpenModule(null)}>
                {completed} of {MODULE_ORDER.length} lessons completed
              </button>
              <span className="text-muted-foreground">{completedTours} of {TOUR_LIST.length} tours completed</span>
            </div>
            {recent.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
                Recent skills
                {recent.map((s) => <button key={s.id} type="button" className="text-foreground hover:underline" onClick={() => props.onOpenSkill(s.id)}>{s.name}</button>)}
              </div>
            )}
          </section>
        )}
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <h2 className="text-ui-lg font-semibold">Explore tracks</h2>
            <span className="mr-auto text-ui-sm text-muted-foreground">{SKILLS.length} skills</span>
          </div>
          <div className="divide-y divide-border rounded-xl border border-border bg-card">
            {TRACKS.map((track) => <TrackRow key={track.id} track={track} {...props} />)}
          </div>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-ui-sm text-muted-foreground">
          <button type="button" className="text-primary hover:underline" onClick={() => onOpenModule('aibi')}>New lesson: AI/BI dashboards</button>
          <a href={`https://github.com/${NAV_META.sourceRepo}/tree/${NAV_META.sourceCommit}`} target="_blank" rel="noreferrer" className="hover:underline">
            Workshop template · {NAV_META.sourceCommit.slice(0, 7)}
          </a>
        </div>
      </div>
    </div>
  );
}
