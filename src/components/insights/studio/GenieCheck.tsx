import { ArrowUpRight, Copy } from 'lucide-react';
import { useState } from 'react';
import { useCopyToClipboard } from '../../../hooks/useCopyToClipboard';

export interface GenieCheckProps {
  questions: string[];
  priorityTest?: { question: string; expectedResult?: string };
  genieLink?: string;
  sampleData?: boolean;
  canTry?: boolean;
  activeStep?: number;
}

function CopyQuestion({ question, number }: { question: string; number?: number }) {
  const { copied, handleCopy } = useCopyToClipboard();
  const [failed, setFailed] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => setFailed(!await handleCopy(question))}
      className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-2 text-ui-sm font-medium text-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-primary"
    >
      <Copy aria-hidden className="size-4" />
      <span aria-live="polite" className={number && !failed && !copied ? 'sr-only' : undefined}>
        {failed ? 'Copy failed' : copied ? 'Copied' : number ? `Copy question ${number}` : 'Copy question'}
      </span>
    </button>
  );
}

/** The builder compares the result in Genie. Step progress never supplies a verdict. */
export function GenieCheck({ questions, priorityTest, genieLink, sampleData, canTry = true, activeStep }: GenieCheckProps) {
  const pinned = priorityTest?.question.trim() ? priorityTest : undefined;
  const question = pinned?.question ?? questions.find(q => q.trim());
  const benchmark = activeStep === 65 || activeStep === 66;

  return (
    <div className="space-y-3 text-ui-sm text-foreground wrap-anywhere">
      {canTry ? (
        <>
          <div className="space-y-1.5">
            <h2 className="font-semibold text-primary">{sampleData ? 'Try with sample data' : 'Try in Genie'}</h2>
            <p className="text-ui-md font-medium whitespace-pre-wrap">{question || 'Choose a question about a case you know.'}</p>
            {pinned?.expectedResult?.trim() && (
              <p className="whitespace-pre-wrap"><span className="font-semibold">Expected result: </span>{pinned.expectedResult}</p>
            )}
            <p className="text-muted-foreground">
              Choose your Genie space and ask the question. Compare the answer with {pinned?.expectedResult?.trim() ? 'the expected result' : 'a result you know'} using the same dates, filters and units.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {question && <CopyQuestion key={question} question={question} />}
            {genieLink && (
              <a href={genieLink} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-1 rounded-lg font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">
                Open Genie <ArrowUpRight aria-hidden className="size-4" />
              </a>
            )}
          </div>
        </>
      ) : (
        <p className="text-muted-foreground">After you create your Genie space, try a question here and check the result yourself.</p>
      )}
      {questions.length > 0 && (benchmark || !canTry || questions.length > 1 || questions[0] !== question) && (
        <details key={activeStep} open={benchmark} className="border-t border-border">
          <summary className="cursor-pointer rounded-md py-3 font-semibold focus-visible:outline-2 focus-visible:outline-primary">
            Original questions ({questions.length})
          </summary>
          {benchmark && (
            <p className="mb-2 text-muted-foreground">
              Compare every original question with the benchmark set.
              {activeStep === 65
                ? ' Add any missing questions and check each expected result against a known example.'
                : ' After tuning, ask each one again. Compare each answer with its benchmark, even if the overall score improved.'}
            </p>
          )}
          <ol className="list-decimal space-y-1 pl-5 marker:text-muted-foreground">
            {questions.map((q, i) => (
              <li key={`${i}:${q}`}>
                <div className="flex items-center justify-between gap-2 py-1">
                  <span className="min-w-0 whitespace-pre-wrap">{q}</span>
                  {canTry && <CopyQuestion question={q} number={i + 1} />}
                </div>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
