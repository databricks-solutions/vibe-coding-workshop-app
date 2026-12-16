import { useState } from 'react';
import { Check, Loader2, Pencil } from 'lucide-react';
import type { IdeaFlow } from '../engine/useIdeaFlow';
import { QuestionCard } from '../ui/QuestionCard';
import { AnswerTrail } from '../ui/AnswerTrail';
import { WorkflowPlayback } from '../ui/WorkflowPlayback';
import { NOT_SURE } from '../engine/types';

export function ClarifyStep({ flow }: { flow: IdeaFlow }) {
  const idea = flow.idea!;
  const questions = idea.questions ?? [];
  const problem = idea.spark?.statement || idea.seed;
  const firstOpen = questions.findIndex(q => !idea.answers[q.id]);
  const [editing, setEditing] = useState<number | null>(null);

  const active = flow.readOnly ? null : editing ?? (firstOpen === -1 ? null : firstOpen);
  const q = active !== null ? questions[active] : null;
  const answeredCount = questions.filter(x => idea.answers[x.id]).length;
  const lastOpen = questions.filter(x => !idea.answers[x.id]).length <= 1;
  const trail = questions
    .map((x, index) => ({ key: x.id, index, question: x.question, answer: idea.answers[x.id], soft: idea.answers[x.id] === NOT_SURE }))
    .filter(x => x.answer);

  const pick = (value: string) => {
    if (!q || !value.trim()) return;
    flow.answer(q.id, value.trim());
    setEditing(null);
  };

  return (
    <div className={`grid grid-cols-1 items-start gap-4 ${q && trail.length ? '@5xl/step:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] @5xl/step:gap-x-5' : ''}`}>
      <div className="col-span-full flex items-center gap-1.5">
        {questions.map((x, i) => (
          <button
            key={x.id}
            aria-label={`Question ${i + 1}: ${x.question}`}
            aria-current={i === active ? 'step' : undefined}
            disabled={flow.readOnly}
            onClick={() => idea.answers[x.id] && setEditing(i)}
            className={`h-1.5 rounded-full transition-all duration-300 ${
              i === active ? 'w-8 bg-primary' : idea.answers[x.id] ? 'w-4 bg-emerald-500' : 'w-4 bg-secondary'
            }`}
          />
        ))}
        <span className="ml-2 shrink-0 text-ui-xs text-muted-foreground">{answeredCount} of {questions.length}</span>
      </div>

      {q && (
        <QuestionCard
          key={q.id}
          question={q.question}
          options={q.options}
          selected={idea.answers[q.id]}
          why={q.why}
          recommended={q.recommended}
          multi={q.multi}
          maxPicks={q.maxPicks}
          eyebrow={q.isFollowup
            ? <p className="text-ui-2xs uppercase tracking-wider font-semibold text-amber-400 mb-1">One quick follow-up</p>
            : flow.ideaStudioVersion === 'v2' && q.dimension === 'trigger'
              ? <p className="text-ui-2xs uppercase tracking-wider font-semibold text-primary mb-1">Decision trigger & lead time</p>
              : undefined}
          hint={flow.ideaStudioVersion === 'v2' && q.dimension === 'business'
            ? 'Align this KPI with your executive sponsor. A shared priority makes the idea easier to approve.'
            : undefined}
          confirmLabel={editing !== null || lastOpen ? 'Done' : 'Next'}
          onPick={pick}
          onNotSure={() => pick(NOT_SURE)}
        />
      )}

      {q && <AnswerTrail items={trail} activeIndex={editing} onEdit={setEditing} />}

      {!q && flow.loading === 'followup' && (
        <p className="flex items-center gap-2 text-ui-sm text-muted-foreground animate-fade-in">
          <Loader2 className="w-4 h-4 animate-spin" /> Checking your answers for anything unclear…
        </p>
      )}

      {!q && flow.loading !== 'followup' && (
        <div className="min-w-0 space-y-4">
          {idea.workflow && idea.workflow.length >= 2 ? (
            <WorkflowPlayback
              workflow={idea.workflow}
              currentWorkflow={idea.currentWorkflow}
              problem={problem}
              readOnly={flow.readOnly}
              headline={idea.id === 'sample-retail' ? 'Spot the shortage before the shopper does' : undefined}
              onChange={flow.updateWorkflow}
              onCurrentChange={flow.updateCurrentWorkflow}
            />
          ) : problem && (
            <p className="text-ui-sm text-muted-foreground [overflow-wrap:anywhere]">
              <span className="font-semibold text-foreground">The problem you described: </span>{problem}
            </p>
          )}
          <div className="space-y-2">
            <p className="text-ui-2xs uppercase tracking-wider font-semibold text-emerald-400">All set. Here's what you told me</p>
            <div className="grid gap-2 @2xl/step:grid-cols-2 @6xl/step:grid-cols-3">
              {questions.map((x, i) => (
                <button
                  key={x.id}
                  disabled={flow.readOnly}
                  onClick={() => setEditing(i)}
                  className="group w-full flex items-start gap-3 text-left rounded-xl border border-border bg-card/60 px-4 py-3 hover:border-primary/40 animate-cascade-in"
                  style={{ animationDelay: `${i * 50}ms` }}
                >
                  <Check className="w-4 h-4 mt-0.5 text-emerald-400 shrink-0" />
                  <span className="flex-1 min-w-0">
                    <span className="block text-ui-xs text-muted-foreground">{x.question}</span>
                    <span className={`block text-ui-base ${idea.answers[x.id] === NOT_SURE ? 'text-amber-400' : 'text-foreground'}`}>{idea.answers[x.id]}</span>
                  </span>
                  {!flow.readOnly && <Pencil className="w-3.5 h-3.5 mt-1 text-muted-foreground opacity-0 group-hover:opacity-100 shrink-0" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
