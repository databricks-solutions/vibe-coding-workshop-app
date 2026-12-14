import { createElement, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronRight, ExternalLink, RotateCcw, X } from 'lucide-react';
import type { Lesson } from '../../constants/academy/types';
import { Disclosure } from '../layout/PageHeader';
import {
  MODULE_GROUPS, MODULE_MAP, MODULE_ORDER, groupOfModule, moduleIcon, moduleMinutes,
  readStore, relatedSkills, writeStore,
} from './navModel';
import { BTN_GHOST, BTN_PRIMARY, BTN_SECONDARY, cx } from './uiStyles';

interface PlatformAcademyProps {
  moduleId: string | null;
  onOpenModule: (id: string | null) => void;
  onOpenSkill: (id: string) => void;
}

function LessonList({ done, onOpen }: { done: Set<string>; onOpen: (id: string) => void }) {
  const next = MODULE_ORDER.find((m) => !done.has(m.id));
  return (
    <div className="space-y-7">
      <section className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
        <div>
          <h2 className="text-ui-xl font-semibold">{done.size} of {MODULE_ORDER.length} lessons completed</h2>
          <p className="mt-1 text-ui-sm text-muted-foreground">
            {next ? 'Complete a quiz to mark its lesson as done.' : 'All lessons complete. Pick any lesson below to review it.'}
            {' '}Progress stays in this browser.
          </p>
        </div>
        {next && (
          <button type="button" className={BTN_PRIMARY} onClick={() => onOpen(next.id)}>
            {done.size ? 'Next' : 'Start'}: {next.title} <ArrowRight className="size-4 shrink-0" />
          </button>
        )}
      </section>
      {MODULE_GROUPS.map((group) => (
        <section key={group.id} aria-label={group.label}>
          <h3 className="mb-2 text-ui-lg font-semibold">{group.label}</h3>
          <div className="divide-y divide-border rounded-xl border border-border bg-card">
            {group.modules.map((m) => (
              <button key={m.id} type="button" onClick={() => onOpen(m.id)}
                className="flex w-full items-center gap-3 p-4 text-left hover:bg-secondary/60">
                {createElement(moduleIcon(m.id), { className: 'hidden size-5 shrink-0 text-muted-foreground sm:block' })}
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-2">
                  <span className="min-w-[min(100%,22rem)] flex-1">
                    <span className="block text-ui-md font-semibold">{m.title}</span>
                    <span className="mt-0.5 block text-ui-sm text-muted-foreground">{m.outcome}</span>
                  </span>
                  <span className="text-ui-sm text-muted-foreground">
                    {m.level} · ~{moduleMinutes(m)} min
                    {done.has(m.id) && <span className="ml-2 inline-flex items-center gap-1 text-primary"><Check className="size-4" />Completed</span>}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function jumpTo(id: string) {
  const target = document.getElementById(id);
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: 'start' });
}

function Quiz({ lesson, onComplete }: { lesson: Lesson; onComplete: () => void }) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const question = lesson.quiz[index];
  const answered = picked !== null;
  const last = index === lesson.quiz.length - 1;
  const advance = (next: number) => {
    if (next === lesson.quiz.length) onComplete();
    if (next === 0) setScore(0);
    setPicked(null);
    setIndex(next);
    requestAnimationFrame(() => jumpTo('lesson-quiz'));
  };

  return (
    <section id="lesson-quiz" tabIndex={-1} className="scroll-mt-6 rounded-xl border border-border bg-card p-4 md:p-5" aria-label="Quiz">
      {!question ? (
        <div role="status">
          <h3 className="text-ui-lg font-semibold">{score} of {lesson.quiz.length} correct</h3>
          <p className="mt-1 text-ui-sm text-muted-foreground">Lesson complete. You can review your answers by trying the quiz again.</p>
          <button type="button" onClick={() => advance(0)} className={cx(BTN_SECONDARY, 'mt-3')}>
            <RotateCcw className="size-4" /> Retry quiz
          </button>
        </div>
      ) : (
        <>
          <p className="text-ui-sm text-muted-foreground">Check your understanding · Question {index + 1} of {lesson.quiz.length}</p>
          <h3 className="mt-2 text-ui-md font-semibold">{question.q}</h3>
          <div className="mt-4 space-y-2">
            {question.opts.map((option, i) => {
              const right = answered && i === question.answer;
              const wrong = picked === i && !right;
              return (
                <button key={i} type="button" disabled={answered}
                  onClick={() => {
                    setPicked(i);
                    if (i === question.answer) setScore((value) => value + 1);
                  }}
                  className={cx(
                    'flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left text-ui-base',
                    right ? 'border-primary bg-primary/5' : wrong ? 'border-destructive' : 'border-border enabled:hover:bg-secondary',
                  )}>
                  {option}
                  {right && <><Check className="size-4 shrink-0 text-primary" /><span className="sr-only">Correct answer</span></>}
                  {wrong && <><X className="size-4 shrink-0 text-destructive" /><span className="sr-only">Your incorrect answer</span></>}
                </button>
              );
            })}
          </div>
          {answered && (
            <div className="mt-4 space-y-3">
              <p role="status" className="text-ui-base leading-relaxed">
                <strong>{picked === question.answer ? 'Correct.' : 'Not quite.'}</strong> {question.why}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button type="button" className="text-left text-ui-sm text-primary hover:underline" onClick={() => jumpTo(`lesson-${question.section}`)}>
                  Review: {lesson.sections[question.section].title}
                </button>
                <button type="button" className={BTN_PRIMARY} onClick={() => advance(index + 1)}>{last ? 'See result' : 'Next question'}</button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function LessonReader({ lesson, done, onOpenModule, onOpenSkill, onComplete }: Omit<PlatformAcademyProps, 'moduleId'> & {
  lesson: Lesson;
  done: boolean;
  onComplete: () => void;
}) {
  const next = MODULE_ORDER[MODULE_ORDER.indexOf(lesson) + 1];
  const skills = relatedSkills(lesson.id);
  const contents = [
    ...lesson.sections.map((s, i) => ({ id: `lesson-${i}`, title: s.title })),
    { id: 'lesson-example', title: 'Worked example' },
    { id: 'lesson-quiz', title: 'Quiz' },
  ];

  return (
    <article className="[overflow-wrap:anywhere]">
      <button type="button" className="mb-4 inline-flex items-center gap-2 text-ui-sm text-muted-foreground hover:text-foreground" onClick={() => onOpenModule(null)}>
        <ArrowLeft className="size-4" /> All lessons
      </button>
      <p className="text-ui-sm text-muted-foreground">
        {groupOfModule(lesson.id)?.label} · {lesson.level} · About {moduleMinutes(lesson)} min{done && ' · Completed'}
      </p>
      <h2 className="mt-1 text-ui-2xl font-semibold tracking-tight">{lesson.title}</h2>
      <p className="mt-1 text-ui-md">{lesson.outcome}</p>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_13rem] lg:gap-10">
        <nav aria-label="On this page" className="text-ui-sm lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1">
          <p className="mb-2 font-semibold">On this page</p>
          <div className="flex flex-wrap gap-x-4 gap-y-2 lg:flex-col">
            {contents.map(({ id, title }) => (
              <button key={id} type="button" className="text-left text-muted-foreground hover:text-primary hover:underline" onClick={() => jumpTo(id)}>{title}</button>
            ))}
          </div>
        </nav>
        <div className="min-w-0 space-y-7 lg:col-start-1 lg:row-start-1">
          <div className="space-y-2 border-l-2 border-primary pl-4 text-ui-base">
            <p><strong>For:</strong> {lesson.audience}</p>
            <p><strong>Before you start:</strong> {lesson.prerequisites}</p>
            {lesson.related.map((id) => (
              <button key={id} type="button" onClick={() => onOpenModule(id)} className="mr-4 text-ui-sm text-primary hover:underline">
                Review {MODULE_MAP[id].title}
              </button>
            ))}
          </div>
          {lesson.sections.map((section, i) => (
            <section key={i} id={`lesson-${i}`} tabIndex={-1} className="scroll-mt-6">
              <h3 className="mb-2 text-ui-lg font-semibold">{section.title}</h3>
              <div className="sn-prose" dangerouslySetInnerHTML={{ __html: section.body }} />
            </section>
          ))}
          <section id="lesson-example" tabIndex={-1} className="scroll-mt-6 space-y-2 rounded-xl bg-secondary/50 p-4 text-ui-base leading-relaxed">
            <h3 className="text-ui-lg font-semibold">Worked example</h3>
            <p>{lesson.example.task}</p>
            {lesson.example.code && <pre className="sn-code" tabIndex={0}><code>{lesson.example.code}</code></pre>}
            <p><strong>Expected result:</strong> {lesson.example.result}</p>
          </section>
          <Quiz lesson={lesson} onComplete={onComplete} />
          <div>
            <Disclosure title="Sources" summary={`Reviewed ${lesson.reviewed}`}>
              <ul className="space-y-2">
                {lesson.sources.map(({ label, url }) => (
                  <li key={url}><a className="inline-flex items-center gap-2 text-ui-base text-primary hover:underline" href={url} target="_blank" rel="noreferrer">{label}<ExternalLink className="size-4 shrink-0" /></a></li>
                ))}
              </ul>
            </Disclosure>
            {skills.length > 0 && (
              <Disclosure title="Skills that use this" summary={skills.length}>
                {skills.map((s) => <button type="button" className={BTN_GHOST} key={s.id} onClick={() => onOpenSkill(s.id)}>{s.name}</button>)}
              </Disclosure>
            )}
            {next && <button type="button" className={done ? BTN_PRIMARY : BTN_SECONDARY} onClick={() => onOpenModule(next.id)}>
              Next lesson: {next.title} <ArrowRight className="size-4 shrink-0" />
            </button>}
          </div>
        </div>
      </div>
    </article>
  );
}

export function PlatformAcademy({ moduleId, onOpenModule, onOpenSkill }: PlatformAcademyProps) {
  const [done, setDone] = useState(() => new Set(readStore<string[]>('lessonsDone', []).filter((id) => Object.hasOwn(MODULE_MAP, id))));
  const scrollRef = useRef<HTMLDivElement>(null);
  const lesson = moduleId ? MODULE_MAP[moduleId] : undefined;
  useLayoutEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [moduleId]);
  return (
    <div ref={scrollRef} className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl px-4 py-6 md:px-6">
        {lesson ? (
          <LessonReader
            key={lesson.id}
            lesson={lesson}
            done={done.has(lesson.id)}
            onOpenModule={onOpenModule}
            onOpenSkill={onOpenSkill}
            onComplete={() => {
              const updated = new Set(done).add(lesson.id);
              setDone(updated);
              writeStore('lessonsDone', [...updated]);
            }}
          />
        ) : <LessonList done={done} onOpen={onOpenModule} />}
      </div>
    </div>
  );
}
