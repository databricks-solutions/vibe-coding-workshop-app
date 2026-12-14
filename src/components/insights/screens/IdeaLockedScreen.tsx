import { useState, type ReactNode } from 'react';
import { ArrowRight, Database, FileCode2, History, Pencil, ShieldAlert, Target } from 'lucide-react';
import {
  ART, BusinessCaseButton, ClimbRoute, DlcAssetsModal, FadeIn, GhostButton, PersonaChip, PrimaryButton, SecondaryButton, SHAPE_KINDS, SurfaceChips, UseCaseBadge,
  answerFor, chosenShape, collectConstraints, ideaLockedClimbSteps, placedLeaf, shapeBuild, type Idea, type StepKey,
} from '../../journeykit';

interface IdeaLockedScreenProps {
  idea: Idea;
  readOnly: boolean;
  onEdit: (step?: StepKey) => void;
  onOpenCase?: () => void;
  onNext: () => void;
  /** Set when this idea already has a build: the screen offers to update it instead of starting over. */
  build?: { changed: boolean; onUpdate: () => void; onOpen: () => void };
}

/** The beat between shaping and building: what is locked in, and what comes next. */
export function IdeaLockedScreen({ idea, readOnly, onEdit, onOpenCase, onNext, build }: IdeaLockedScreenProps) {
  const [assetsOpen, setAssetsOpen] = useState(false);
  const shape = chosenShape(idea);
  const kind = shape ? SHAPE_KINDS[shape.kind] : null;
  const personas = placedLeaf(idea)?.personas ?? idea.useCaseContext?.personas.map(p => p.name) ?? [];
  const metric = answerFor(idea, 'business');
  const questions = idea.genieQuestions ?? [];
  const constraints = collectConstraints(idea);

  return (
    <>
      <FadeIn className="@container flex items-start gap-4 wrap-anywhere">
        <img src={ART.celebrate} alt="" width={96} height={96} className="hidden @lg:block size-20 @3xl:size-24 rounded-3xl object-cover ring-1 ring-border/60 shrink-0" />
        <div className="space-y-2 min-w-0">
          <p className={`text-ui-sm font-semibold uppercase tracking-[0.14em] ${build?.changed ? 'text-sky-500' : 'text-emerald-500'}`}>
            {build?.changed ? 'Changes ready to apply' : 'Base camp reached'}
          </p>
          <h1 className="text-3xl @2xl:text-4xl font-semibold tracking-tight text-foreground leading-[1.1]">{idea.title}</h1>
          <p className="max-w-prose text-ui-lg text-muted-foreground leading-relaxed">
            {!build
              ? 'Your brief is locked in at base camp. Ahead is the build climb: analyze your data, build your solution, and deploy it.'
              : build.changed
                ? 'Your answers changed since the build was set up. Update the build to carry them into every chapter; the current build keeps working until you do.'
                : 'Nothing has changed since the build was set up.'}
          </p>
        </div>
      </FadeIn>

      <FadeIn delay={0.04}>
        <ClimbRoute
          steps={ideaLockedClimbSteps(idea)}
          briefMarker="summit"
          campKey="brief"
          initialSelectedKey={idea.buildStage === 'studio' ? 'build_solution' : 'build_data'}
          animateIn
          onSelectStep={!readOnly ? k => onEdit(k as StepKey) : undefined}
        />
      </FadeIn>

      <FadeIn delay={0.06} className="@container wrap-anywhere rounded-2xl border border-border bg-card divide-y divide-border/60">
        {idea.spark?.statement && (
          <Row label="The problem">
            <p className="text-ui-md text-foreground leading-relaxed">{idea.spark.statement}</p>
          </Row>
        )}
        {personas.length > 0 && (
          <Row label="Who it helps">
            <div className="flex flex-wrap gap-1.5">
              {personas.slice(0, 4).map(p => <PersonaChip key={p} name={p} />)}
            </div>
          </Row>
        )}
        {metric && (
          <Row label="Success looks like">
            <p className="flex items-center gap-2 text-ui-md text-foreground"><Target className="w-4 h-4 text-emerald-500 shrink-0" /> {metric}</p>
          </Row>
        )}
        {shape && kind && (
          <Row label="Approach">
            <p className="flex items-center gap-2.5 text-ui-md text-foreground">
              <span className={`flex items-center justify-center w-7 h-7 rounded-lg shrink-0 ${kind.tint}`}><kind.icon className="w-4 h-4" /></span>
              <span><span className="font-semibold">{shape.title}</span><span className="text-muted-foreground"> · {kind.label}</span></span>
            </p>
          </Row>
        )}
        {shape && (
          <Row label="What you'll build">
            <SurfaceChips surfaces={shapeBuild(shape).visible} />
          </Row>
        )}
        {questions.length > 0 && (
          <Row label={`${questions.length} question${questions.length === 1 ? '' : 's'} for Genie`}>
            <ol className="space-y-1">
              {questions.slice(0, 3).map((q, i) => (
                <li key={q} className="flex gap-2 text-ui-md text-foreground"><span className="text-muted-foreground tabular-nums">{i + 1}.</span>{q}</li>
              ))}
              {questions.length > 3 && <li className="text-ui-sm text-muted-foreground pl-5">and {questions.length - 3} more</li>}
            </ol>
          </Row>
        )}
        {idea.sourceUseCase && (
          <Row label="Started from">
            <UseCaseBadge uc={idea.sourceUseCase} />
          </Row>
        )}
        {constraints.length > 0 && (
          <Row label="Constraints">
            <div className="flex flex-wrap gap-1.5">
              {constraints.map(c => (
                <span key={c} className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/[0.06] px-2.5 py-0.5 text-ui-xs text-foreground">
                  <ShieldAlert className="w-3 h-3 text-amber-500 shrink-0" /> {c}
                </span>
              ))}
            </div>
          </Row>
        )}
      </FadeIn>

      <FadeIn delay={0.12} className="@container flex flex-wrap-reverse items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {!readOnly && <GhostButton onClick={() => onEdit()}><Pencil className="w-3.5 h-3.5" /> Edit idea</GhostButton>}
          {onOpenCase && <BusinessCaseButton idea={idea} onClick={onOpenCase} />}
          <GhostButton onClick={() => setAssetsOpen(true)}><FileCode2 className="w-3.5 h-3.5" /> AI-DLC pack (.zip)</GhostButton>
        </div>
        {build && !readOnly ? (
          <div className="ml-auto flex flex-wrap items-center gap-2 @xl:justify-end">
            <GhostButton onClick={onNext}><Database className="w-3.5 h-3.5" /> Change the data</GhostButton>
            {build.changed && <SecondaryButton onClick={build.onOpen}>Keep the current build</SecondaryButton>}
            {build.changed ? (
              <PrimaryButton size="lg" onClick={build.onUpdate}>
                <History className="w-4 h-4" /> Update build
              </PrimaryButton>
            ) : (
              <PrimaryButton size="lg" onClick={build.onOpen}>
                Back to the build <ArrowRight className="w-4 h-4" />
              </PrimaryButton>
            )}
          </div>
        ) : (
          <PrimaryButton size="lg" onClick={onNext} className="w-full @xl:w-auto @xl:ml-auto">
            Next: where your data lives <ArrowRight className="w-4 h-4" />
          </PrimaryButton>
        )}
      </FadeIn>
      <DlcAssetsModal idea={idea} open={assetsOpen} readOnly onClose={() => setAssetsOpen(false)} />
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 @xl:grid-cols-[10rem_minmax(0,1fr)] gap-1.5 @xl:gap-4 p-4 @xl:px-5">
      <p className="text-ui-xs font-medium uppercase tracking-wider text-muted-foreground @xl:pt-0.5">{label}</p>
      <div className="min-w-0 max-w-[80ch]">{children}</div>
    </div>
  );
}
