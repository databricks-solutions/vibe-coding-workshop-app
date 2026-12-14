import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BookOpen, CornerDownLeft, Route, Search, X } from 'lucide-react';
import { SKILLS, SKILL_MAP, type TourId } from '../../constants/academy/workshop';
import { MODULE_ORDER, TOUR_LIST, plainText, readStore, summaryOf, tint, trackOf, typeInfo } from './navModel';
import { cx } from './uiStyles';

type Result =
  | { kind: 'skill'; id: string; title: string; sub: string; color: string }
  | { kind: 'tour'; id: TourId; title: string; sub: string; color: string }
  | { kind: 'module'; id: string; title: string; sub: string; color: string };

const GROUP_LABEL: Record<Result['kind'], string> = { skill: 'Skills', tour: 'Tours', module: 'Lessons' };

function Highlight({ text, q }: { text: string; q: string }): ReactNode {
  if (!q) return text;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark className="bg-primary/20 text-foreground rounded-sm">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

const skillResult = (id: string): Result => {
  const s = SKILL_MAP[id];
  return { kind: 'skill', id, title: s.name, sub: trackOf(s)?.label ?? typeInfo(s.type).label, color: typeInfo(s.type).color };
};

/** Command-style search. Mount only while open so each opening starts fresh. */
export function SearchPalette({
  onClose,
  onSkill,
  onTour,
  onModule,
}: {
  onClose: () => void;
  onSkill: (id: string) => void;
  onTour: (id: TourId) => void;
  onModule: (id: string) => void;
}) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    inputRef.current?.focus();
    return () => dialog?.close();
  }, []);

  const results = useMemo<Result[]>(() => {
    const term = q.trim().toLowerCase();
    if (!term) {
      const recent = readStore<string[]>('recent', []).filter((id) => SKILL_MAP[id]).map(skillResult);
      const tours = TOUR_LIST.slice(0, 3).map<Result>((t) => ({ kind: 'tour', id: t.id, title: `Tour ${t.id.toUpperCase()}: ${t.title}`, sub: t.outcome, color: t.color }));
      return [...recent, ...tours];
    }
    const skills = SKILLS.map((s) => {
      const name = s.name.toLowerCase();
      let score = 0;
      if (name.startsWith(term)) score = 4;
      else if (name.includes(term)) score = 3;
      else if (s.keywords?.some((k) => k.toLowerCase().includes(term))) score = 2;
      else if (plainText(s.desc).toLowerCase().includes(term)) score = 1;
      return { s, score };
    })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map(({ s }) => ({ ...skillResult(s.id), sub: summaryOf(s) }));
    const tours = TOUR_LIST.filter((t) => `${t.title} ${t.outcome}`.toLowerCase().includes(term)).map<Result>((t) => ({
      kind: 'tour',
      id: t.id,
      title: `Tour ${t.id.toUpperCase()}: ${t.title}`,
      sub: t.outcome,
      color: t.color,
    }));
    const terms = term.split(/\s+/);
    const matches = MODULE_ORDER.map((m) => {
      const names = [m.title, ...m.aliases].map((name) => name.toLowerCase());
      const text = [...names, m.outcome, m.audience, m.example.task].join(' ').toLowerCase();
      const score = names.includes(term) ? 3 : names.some((name) => name.includes(term)) ? 2
        : terms.every((word) => text.includes(word)) ? 1 : 0;
      return { m, score };
    })
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score);
    const modules = matches.slice(0, 5)
      .map<Result>(({ m }) => ({ kind: 'module', id: m.id, title: m.title, sub: m.outcome, color: 'var(--cyan)' }));
    return matches[0]?.score === 3 ? [...modules, ...skills, ...tours] : [...skills, ...tours, ...modules];
  }, [q]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (r: Result) => {
    onClose();
    if (r.kind === 'skill') onSkill(r.id);
    else if (r.kind === 'tour') onTour(r.id);
    else onModule(r.id);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.max(0, Math.min(a + 1, results.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter' && results[active]) {
      e.preventDefault();
      choose(results[active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  let lastKind: string | null = null;
  const emptyQuery = !q.trim();

  return (
    <dialog
      ref={dialogRef}
      aria-label="Search"
      className="mx-auto mt-[12dvh] w-[calc(100%-2rem)] max-w-xl rounded-xl bg-popover text-foreground shadow-xl backdrop:bg-black/50"
      onCancel={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="rounded-xl border border-border">
        <div className="flex items-center gap-3 px-4 border-b border-border">
          <Search className="w-5 h-5 text-muted-foreground shrink-0" />
          <input
            ref={inputRef}
            onKeyDown={onKeyDown}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            placeholder="Search skills, tours, and lessons"
            aria-label="Search skills, tours, and lessons"
            className="min-w-0 flex-1 bg-transparent py-4 text-ui-base text-foreground placeholder:text-muted-foreground outline-none"
            role="combobox"
            aria-expanded="true"
            aria-controls="sn-search-results"
            aria-activedescendant={results[active] ? `sn-r-${active}` : undefined}
          />
          <button type="button" aria-label="Close search" onClick={onClose} className="rounded-lg p-2 text-muted-foreground hover:bg-secondary">
            <X className="size-4" />
          </button>
        </div>
        <div ref={listRef} id="sn-search-results" role="listbox" className="max-h-[55vh] overflow-y-auto p-2">
          {results.length === 0 && (
            <p className="px-3 py-8 text-center text-ui-sm text-muted-foreground">No matches for “{q}”. Try a stage, product, or task, like “Genie” or “deploy”.</p>
          )}
          {results.map((r, i) => {
            const header =
              r.kind !== lastKind ? (emptyQuery && r.kind === 'skill' ? 'Recently opened' : emptyQuery && r.kind === 'tour' ? 'Start a tour' : GROUP_LABEL[r.kind]) : null;
            lastKind = r.kind;
            const Icon = r.kind === 'tour' ? Route : r.kind === 'module' ? BookOpen : null;
            return (
              <div key={`${r.kind}-${r.id}`}>
                {header && <p className="px-3 pt-3 pb-1 text-ui-2xs font-semibold uppercase tracking-wider text-muted-foreground">{header}</p>}
                <button
                  type="button"
                  id={`sn-r-${i}`}
                  data-index={i}
                  role="option"
                  tabIndex={-1}
                  aria-selected={i === active}
                  onMouseMove={() => setActive(i)}
                  onClick={() => choose(r)}
                  className={cx('w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left', i === active ? 'bg-secondary' : 'hover:bg-secondary/60')}
                >
                  {Icon ? (
                    <Icon className="w-4 h-4 shrink-0 text-muted-foreground" />
                  ) : (
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: r.color }} />
                  )}
                  <span className="flex-1 min-w-0">
                    <span className="block text-ui-sm font-medium text-foreground truncate">
                      <Highlight text={r.title} q={q.trim()} />
                    </span>
                    <span className="block text-ui-xs text-muted-foreground truncate" style={tint(r.color)}>
                      {r.sub}
                    </span>
                  </span>
                  {i === active && <CornerDownLeft className="w-4 h-4 text-muted-foreground shrink-0" />}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </dialog>
  );
}
