import { Info, Loader2, Sparkles } from 'lucide-react';
import { MAX_GENIE_QUESTIONS, RECOMMENDED_GENIE_QUESTIONS, type IdeaFlow } from '../engine/useIdeaFlow';
import type { QuestionKind } from '../engine/types';
import { QuestionListEditor } from '../ui/QuestionListEditor';
import { GhostButton } from '../ui/primitives';

const DECISION_STAGES: { kind: QuestionKind; label: string }[] = [
  { kind: 'look_back', label: 'Look back' },
  { kind: 'track_live', label: 'Track live' },
  { kind: 'look_ahead', label: 'Look ahead' },
  { kind: 'what_to_do', label: 'What to do' },
];

export function QuestionsStep({ flow }: { flow: IdeaFlow }) {
  const idea = flow.idea!;
  const questions = idea.genieQuestions ?? [];
  const fromUseCase = questions.filter(q => idea.genieQuestionSources?.[q] === 'use_case').length;
  const suggested = questions.filter(q => idea.genieQuestionSources?.[q] === 'ai').length;
  const suggestionRoom = RECOMMENDED_GENIE_QUESTIONS - questions.length;
  const coveredKinds = new Set(questions.flatMap(q => idea.questionDetails?.[q]?.kind ? [idea.questionDetails[q]!.kind!] : []));

  return (
    <div className="grid grid-cols-1 items-start gap-4 @5xl/step:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] @5xl/step:gap-5">
      <aside className="@container/guidance @5xl/step:order-last min-w-0 space-y-2 rounded-2xl border border-border bg-secondary/30 p-4 animate-fade-in">
        <p className="text-ui-lg font-semibold text-foreground leading-snug">Which business questions should your product answer on day one?</p>
        <p className="flex items-start gap-1.5 text-ui-xs text-muted-foreground">
          <Info className="w-3 h-3 mt-0.5 shrink-0" /> These questions guide the data search and give you a way to check the answers.
        </p>
        <p className="max-w-prose text-ui-base text-muted-foreground">
          {fromUseCase > 0
            ? `${fromUseCase} came from your use case${suggested ? ` and ${suggested} are recommended` : ''}. Keep the ones that matter or add your own.`
            : suggested > 0
              ? `${suggested} recommended to start. Remove any that miss or add your own.`
              : 'Use the words people would use to ask a colleague.'}
        </p>
        {flow.ideaStudioVersion === 'v2' && (
          <div className="border-t border-border pt-3">
            <p className="text-ui-2xs uppercase tracking-wider font-semibold text-primary">Decision progression</p>
            <div className="grid grid-cols-2 gap-2 mt-2 @xl/guidance:grid-cols-4">
              {DECISION_STAGES.map((stage, index) => {
                const covered = coveredKinds.has(stage.kind);
                return (
                  <div key={stage.kind} className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-ui-xs ${covered ? 'border-primary/30 bg-primary/10 text-foreground' : 'border-border bg-card/50 text-muted-foreground'}`}>
                    <span className={`flex size-5 shrink-0 items-center justify-center rounded-full text-ui-2xs font-semibold ${covered ? 'bg-primary text-primary-foreground' : 'bg-secondary'}`}>{index + 1}</span>
                    {stage.label}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </aside>
      <div className="min-w-0 space-y-3">
        <QuestionListEditor
          questions={questions}
          onChange={flow.setGenieQuestions}
          max={MAX_GENIE_QUESTIONS}
          sources={idea.genieQuestionSources}
          details={flow.ideaStudioVersion === 'v2' ? idea.questionDetails : undefined}
          priorityTest={idea.priorityTest}
          onPriorityChange={flow.readOnly ? undefined : flow.setPriorityTest}
          suggestedResult={idea.priorityTest && idea.questionDetails?.[idea.priorityTest.question]?.expectedResult}
          validating={flow.validatingQuestions}
          onUseClearer={flow.replaceGenieQuestion}
          onKindChange={flow.setQuestionKind}
          suggestions={idea.genieAlternates}
          suggestionsLabel="More you could ask"
        />
        {suggestionRoom > 0 && (
          <GhostButton onClick={() => flow.run('questions')} disabled={!!flow.loading} className="text-primary hover:!text-primary">
            {flow.loading === 'questions' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Suggest {questions.length ? 'more' : 'some'} for me
          </GhostButton>
        )}
      </div>
    </div>
  );
}
