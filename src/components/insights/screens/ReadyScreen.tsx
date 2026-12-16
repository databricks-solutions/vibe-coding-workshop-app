import { AppWindow, ArrowRight, BadgeCheck, Check, LayoutDashboard, Loader2, MessagesSquare, Pencil, ShieldCheck, Sparkles, TriangleAlert } from 'lucide-react';
import { CertifiedBadge } from '../../CertifiedBadge';
import type { ApprovedUseCase } from '../usecases/useCaseApi';
import { sourceFromChoice } from '../blueprint/links';
import { MiniConstellation } from '../blueprint/MiniConstellation';
import { SourcePill } from '../blueprint/SourcePill';
import type { BlueprintChoice } from '../blueprint/types';
import { CHAPTERS, MOMENTS, chapterMinutes, formatMinutes, momentsIn, totalMinutes, type Moment } from '../journey';
import { ADD_ON_LABEL, addOnOf, type AddOn } from '../recipes';
import type { ReactNode } from 'react';
import { MAX_NAME_LENGTH } from '../brief';
import { BusinessCaseButton, FadeIn, GhostButton, Headline, PrimaryButton, SHAPE_KINDS, type ShapeKind } from '../../journeykit';
import { PriorityMatrix } from '../priority/PriorityMatrix';
import type { PriorityAssessment } from '../priorityAssessment';
import { SupportingResourceCard } from '../../library/SupportingResourceCard';
import { BuildStep } from '../studio/BuildStep';

export interface IdeaRecap {
  headline: string;
  problem?: string;
  approach?: { label: string; kind: ShapeKind };
}

interface ReadyScreenProps {
  progress?: ReactNode;
  idea?: IdeaRecap | null;
  onEditIdea?: () => void;
  onOpenCase?: () => void;
  name: string;
  onNameChange: (v: string) => void;
  questionCount: number;
  dataLabel: string;
  blueprint?: BlueprintChoice | null;
  useCase?: ApprovedUseCase | null;
  onBack: () => void;
  onStart: () => void;
  retryData?: boolean;
  readOnly: boolean;
  /** The build's steps with the chosen add-ons. */
  moments?: Moment[];
  /** Add-ons this idea can have, and the ones chosen. */
  offeredAddOns?: AddOn[];
  /** Build capabilities promised by the chosen approach; shown as included and cannot be switched off. */
  requiredAddOns?: AddOn[];
  addOns?: AddOn[];
  onToggleAddOn?: (addOn: AddOn) => void;
  buildChecking?: boolean;
  buildBlocker?: string | null;
  priority?: PriorityAssessment | null;
  portfolio?: PriorityAssessment[];
  onImproveValue?: () => void;
  onImproveFeasibility?: () => void;
  onOpenPriorityIdea?: (ideaId: string) => void;
}

export function ReadyScreen({
  progress, idea, onEditIdea, onOpenCase, name, onNameChange, questionCount, dataLabel, blueprint, useCase,
  onBack, onStart, readOnly, moments = MOMENTS, offeredAddOns = [], requiredAddOns = [], addOns = [],
  onToggleAddOn, buildChecking = false, buildBlocker = null, retryData = false,
  priority = null, portfolio = [], onImproveValue, onImproveFeasibility,
  onOpenPriorityIdea,
}: ReadyScreenProps) {
  const genie = { icon: MessagesSquare, title: 'A Genie your team can chat with', body: 'Ask in plain English, get an answer in seconds.' };
  const trusted = { icon: ShieldCheck, title: `Test your ${questionCount} question${questionCount === 1 ? '' : 's'}`, body: 'Compare the answers with known examples and tune what’s wrong.' };
  const dashboard = { icon: LayoutDashboard, title: 'A dashboard to share', body: 'Compare its numbers with Genie using the same metrics.' };
  const app = addOns.includes('copilot')
    ? { icon: AppWindow, title: 'An app your team can work in', body: 'Save decisions, act on recommendations, and ask Genie in the same place.' }
    : addOns.includes('app_view')
      ? { icon: AppWindow, title: 'A read-only app for the wider team', body: 'Share trusted data, charts, and Genie in one focused experience.' }
      : null;
  const coreOutcomes = idea?.approach?.kind === 'monitor' ? [dashboard, genie, trusted] : [genie, trusted, dashboard];
  const outcomes = app ? [...coreOutcomes, app] : coreOutcomes;
  const kind = idea?.approach ? SHAPE_KINDS[idea.approach.kind] : null;

  return (
    <BuildStep progress={progress} onBack={onBack}>
      <FadeIn delay={0.05} className="grid grid-cols-1 items-center gap-4 @5xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] @5xl:gap-6">
        <Headline title="Here's your plan" subtitle={`Using ${dataLabel}. Each step hands you instructions to paste into Genie Code, the AI assistant built into Databricks.${blueprint ? '' : ' Nothing to install.'}`} />
        <label className="group flex min-w-0 items-center gap-3 rounded-2xl border border-border bg-card px-5 py-4 focus-within:border-primary/50 focus-within:ring-4 focus-within:ring-primary/10 transition-all">
          <Sparkles className="w-5 h-5 text-primary shrink-0" />
          <span className="flex-1 min-w-0">
            <span className="block text-ui-xs font-medium uppercase tracking-wider text-muted-foreground">Your Genie</span>
            <input
              value={name}
              onChange={e => onNameChange(e.target.value)}
              placeholder="Name your Genie"
              maxLength={MAX_NAME_LENGTH}
              className="w-full bg-transparent outline-none text-ui-xl font-semibold text-foreground placeholder:text-muted-foreground/50"
            />
          </span>
          <Pencil className="w-4 h-4 text-muted-foreground/60 group-focus-within:text-primary" />
        </label>
      </FadeIn>

      {idea && (
        <FadeIn delay={0.105} className="grid grid-cols-[auto_minmax(0,1fr)] @2xl:grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-4 gap-y-2 rounded-2xl border border-border bg-card p-4 @lg:px-5">
          <span className={`flex items-center justify-center w-11 h-11 rounded-xl shrink-0 ${kind ? kind.tint : 'bg-primary/10 text-primary'}`}>
            {kind ? <kind.icon className="w-5 h-5" /> : <Sparkles className="w-5 h-5" />}
          </span>
          <div className="min-w-0 max-w-prose">
            <p className="text-ui-xs font-medium uppercase tracking-wider text-muted-foreground">Your idea</p>
            <p className="text-ui-md font-semibold text-foreground">{idea.headline}</p>
            {idea.problem && <p className="text-ui-sm text-muted-foreground line-clamp-2">{idea.problem}</p>}
            {idea.approach && <p className="text-ui-sm text-muted-foreground mt-0.5">Approach: <span className="text-foreground/85">{idea.approach.label}</span></p>}
          </div>
          <div className="col-span-full @2xl:col-span-1 flex flex-wrap items-center justify-end gap-1">
            {onOpenCase && <BusinessCaseButton onClick={onOpenCase} variant="quiet" />}
            {onEditIdea && !readOnly && <GhostButton onClick={onEditIdea}><Pencil className="w-3.5 h-3.5" /> Edit</GhostButton>}
          </div>
        </FadeIn>
      )}

      {useCase && (
        <FadeIn delay={0.11} className="space-y-3 rounded-2xl border border-border bg-card px-5 py-4">
          <div className="flex items-center gap-4">
          <span className="flex items-center justify-center w-11 h-11 rounded-xl bg-primary/10 shrink-0">
            {useCase.certified ? <CertifiedBadge size="md" /> : <BadgeCheck className="w-6 h-6 text-primary" />}
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-ui-xs font-medium uppercase tracking-wider text-muted-foreground">Based on an approved use case</p>
            <p className="text-ui-md font-semibold text-foreground">
              {useCase.label}<span className="font-normal text-muted-foreground"> · {useCase.industryLabel}{useCase.certified ? ' · Certified' : ''}</span>
            </p>
            <p className="text-ui-sm text-muted-foreground">The Technical view opens this same use case, so you can switch any time.</p>
          </div>
          </div>
          {useCase.resourceUrl && (
            <SupportingResourceCard resource={{ url: useCase.resourceUrl, label: useCase.resourceLabel }} compact />
          )}
        </FadeIn>
      )}

      {blueprint && (
        <FadeIn delay={0.12} className="flex flex-col @xl:flex-row @xl:items-center gap-4 rounded-2xl border border-primary/25 bg-primary/[0.04] p-4 @lg:px-5">
          <span className="flex items-center justify-center w-11 h-11 rounded-xl bg-primary shrink-0">
            <MiniConstellation nodes={8} size={30} active />
          </span>
          <div className="flex-1 min-w-0 space-y-1.5">
            <p className="text-ui-md font-semibold text-foreground">
              {blueprint.label} industry data model
              <span className="font-normal text-muted-foreground"> · {blueprint.areas.length} area{blueprint.areas.length === 1 ? '' : 's'} · {blueprint.kpis.length} KPI{blueprint.kpis.length === 1 ? '' : 's'}</span>
            </p>
            <p className="text-ui-sm text-muted-foreground">
              Set up for you as <span className="font-mono text-foreground/85">{blueprint.catalog}</span> in your first chapter, shared with everyone in the workspace.
            </p>
            <SourcePill source={sourceFromChoice(blueprint)} label={blueprint.label} compact />
          </div>
        </FadeIn>
      )}

      <FadeIn delay={0.15} className={`grid grid-cols-1 ${outcomes.length > 3 ? '@xl:grid-cols-2 @5xl:grid-cols-4' : '@3xl:grid-cols-3'} gap-4`}>
        {outcomes.map(o => (
          <div key={o.title} className="rounded-2xl border border-border bg-card p-5">
            <o.icon className="w-5 h-5 text-primary" />
            <p className="text-ui-md font-semibold text-foreground mt-3 leading-snug">{o.title}</p>
            <p className="text-ui-sm text-muted-foreground mt-1">{o.body}</p>
          </div>
        ))}
      </FadeIn>

      {priority && (
        <FadeIn delay={0.17}>
          <PriorityMatrix
            current={priority}
            portfolio={portfolio}
            portfolioLimit={0}
            onImproveValue={onImproveValue}
            onImproveFeasibility={onImproveFeasibility}
            onSelectIdea={onOpenPriorityIdea}
            onOpenIdea={onOpenPriorityIdea}
          />
        </FadeIn>
      )}

      <div className="grid grid-cols-1 gap-4 @5xl:grid-cols-[repeat(auto-fit,minmax(30rem,1fr))] @5xl:gap-6">
        {offeredAddOns.length > 0 && onToggleAddOn && (
          <FadeIn delay={0.18} className="rounded-2xl border border-border bg-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-border">
              <p className="text-ui-md font-semibold text-foreground">
                {requiredAddOns.length ? 'Included in your build' : 'Also build'}
              </p>
              <p className="text-ui-sm text-muted-foreground">
                {requiredAddOns.length
                  ? 'Your chosen approach includes the app automatically. Optional extras can still be switched on or off.'
                  : 'Optional extras go inside the same four chapters.'}
              </p>
            </div>
            <ul>
              {offeredAddOns.map(a => {
                const on = addOns.includes(a);
                const required = requiredAddOns.includes(a);
                return (
                  <li key={a} className="border-b border-border/60 last:border-b-0">
                    <label className={`flex items-center gap-4 px-5 py-3.5 transition-colors ${required ? 'bg-primary/[0.03]' : 'cursor-pointer hover:bg-secondary/30'}`}>
                      <span className="flex-1 min-w-0">
                        <span className="flex flex-wrap items-center gap-2 text-ui-md font-medium text-foreground">
                          {ADD_ON_LABEL[a].title}
                          {required && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-ui-xs font-semibold text-primary">
                              <Check className="w-3 h-3" strokeWidth={3} /> Included from your approach
                            </span>
                          )}
                        </span>
                        <span className="block text-ui-sm text-muted-foreground">
                          {required ? `Your chosen approach includes this. ${ADD_ON_LABEL[a].body}` : ADD_ON_LABEL[a].body}
                        </span>
                      </span>
                      {!required && (
                        <>
                          <input
                            type="checkbox"
                            role="switch"
                            checked={on}
                            disabled={readOnly}
                            onChange={() => onToggleAddOn(a)}
                            className="peer sr-only"
                          />
                          <span aria-hidden className={`relative w-10 h-6 rounded-full transition-colors peer-focus-visible:ring-4 peer-focus-visible:ring-primary/20 ${on ? 'bg-primary' : 'bg-secondary'}`}>
                            <span className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-4' : ''}`} />
                          </span>
                        </>
                      )}
                    </label>
                  </li>
                );
              })}
            </ul>
          </FadeIn>
        )}

        <FadeIn delay={0.2} className="rounded-2xl border border-border bg-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-5 py-3.5 border-b border-border">
            <p className="text-ui-md font-semibold text-foreground">Four short chapters</p>
            <p className="text-ui-sm text-muted-foreground">About {formatMinutes(Math.round(totalMinutes(moments) / 15) * 15)} total, pause anytime</p>
          </div>
          <ol>
            {CHAPTERS.map((c, i) => {
              const added = momentsIn(c.id, moments).filter(m => !!addOnOf(m));
              const hasApp = added.some(m => ['copilot', 'app_view'].includes(addOnOf(m) ?? ''));
              const promise = c.id === 'show' && hasApp ? 'A dashboard and working app your team can use' : c.promise;
              return (
                <li key={c.id} className="flex items-start gap-2 @lg:gap-4 px-4 @lg:px-5 py-3.5 border-b border-border/60 last:border-b-0">
                  <span className="flex items-center justify-center w-7 h-7 rounded-full bg-secondary text-ui-sm font-semibold text-foreground shrink-0">{i + 1}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-ui-md font-medium text-foreground">{c.title}</span>
                    <span className="block text-ui-sm text-muted-foreground">{promise}</span>
                    {added.length > 0 && (
                      <span className="mt-2 flex flex-wrap gap-1.5">
                        {added.map(m => {
                          const addOn = addOnOf(m)!;
                          const required = requiredAddOns.includes(addOn);
                          return (
                            <span key={`${addOn}-${m.step}`} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-ui-xs ${required ? 'border-primary/25 bg-primary/[0.06] text-foreground/85' : 'border-border bg-secondary/40 text-muted-foreground'}`}>
                              <m.icon className="w-3 h-3 text-primary" /> {m.title}
                            </span>
                          );
                        })}
                      </span>
                    )}
                  </span>
                  <span className="text-ui-sm text-muted-foreground tabular-nums whitespace-nowrap">{formatMinutes(chapterMinutes(c.id, moments))}</span>
                </li>
              );
            })}
          </ol>
        </FadeIn>
      </div>

      {buildChecking && (
        <FadeIn className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-ui-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 shrink-0 animate-spin text-primary" />
          Checking the required app build steps…
        </FadeIn>
      )}

      {buildBlocker && (
        <FadeIn className="flex items-start gap-3 rounded-2xl border border-red-500/30 bg-red-500/[0.06] px-4 py-3">
          <TriangleAlert className="w-4 h-4 mt-0.5 shrink-0 text-red-500" />
          <div>
            <p className="text-ui-sm font-semibold text-foreground">The required app build is not available yet</p>
            <p className="text-ui-xs text-muted-foreground mt-0.5">{buildBlocker}</p>
          </div>
        </FadeIn>
      )}

      <FadeIn delay={0.25} className="flex flex-col @xl:flex-row @xl:items-center justify-between gap-3">
        <p className="text-ui-sm text-muted-foreground">{retryData
          ? 'Applying this source clears saved build instructions, not progress. Recheck your data and generate fresh instructions.'
          : 'Your progress saves automatically.'}</p>
        <PrimaryButton size="lg" disabled={!name.trim() || readOnly || buildChecking || !!buildBlocker} onClick={onStart}>
          {retryData ? 'Apply and recheck data' : 'Start building'} <ArrowRight className="w-4 h-4" />
        </PrimaryButton>
      </FadeIn>
    </BuildStep>
  );
}
