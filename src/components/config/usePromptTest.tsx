import { useEffect, useRef, useState } from 'react';
import { apiClient } from '../../api/client';
import { ExpandableErrorBanner } from '../ExpandableErrorBanner';
import { MarkdownWithCopy } from '../MarkdownWithCopy';
import { TruncationWarningBanner } from '../TruncationWarningBanner';
import type { PromptFields } from './promptDrafts';

interface TestResult {
  output: string;
  running: boolean;
  model?: string;
  retry?: string;
  error?: string;
  warning?: string;
}

export function usePromptTest(
  tag: string,
  assistant: string,
  values: PromptFields,
  onToast: (message: string, type: 'success' | 'error') => void,
) {
  const controller = useRef<AbortController | null>(null);
  const [result, setResult] = useState<TestResult | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => () => controller.current?.abort(), []);

  function clear() {
    controller.current?.abort();
    setResult(null);
  }

  function run() {
    controller.current?.abort();
    setResult({ running: true, output: '' });
    setOpen(true);
    const request = apiClient.testPromptStream(
      tag, values.system_prompt, values.input_template, values.bypass_llm,
      content => {
        if (!request.signal.aborted) setResult(prev => prev && { ...prev, output: prev.output + content, retry: undefined });
      },
      model => {
        if (!request.signal.aborted) setResult(prev => prev && { ...prev, running: false, model });
      },
      error => {
        if (!request.signal.aborted) setResult(prev => prev && { ...prev, running: false, error });
      },
      undefined, undefined,
      (attempt, max, reason) => {
        if (!request.signal.aborted) setResult(prev => prev && { ...prev, retry: `Retrying (${attempt} of ${max}): ${reason}` });
      },
      assistant,
      (code, warning) => {
        if (!request.signal.aborted && code === 'max_tokens') setResult(prev => prev && { ...prev, warning });
      },
    );
    controller.current = request;
  }

  function stop() {
    controller.current?.abort();
    setResult(prev => prev && { ...prev, running: false });
  }

  async function copy() {
    if (!result?.output) return;
    try {
      await navigator.clipboard.writeText(result.output);
      onToast('Test output copied', 'success');
    } catch {
      onToast('Could not copy test output', 'error');
    }
  }

  const disabled = result?.running || (!values.system_prompt && !values.input_template);
  const panel = result && (
    <section aria-label="Test output" className="mb-4 border-b border-border pb-3">
      <div className="flex flex-wrap items-center gap-3 text-ui-sm">
        <button className="mr-auto py-2 font-medium underline" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Hide test output' : 'Show test output'}
        </button>
        {result.model && <span>{result.model === 'bypass_llm' ? 'Bypass LLM' : result.model}</span>}
        {result.running ? (
          <button className="py-2" onClick={stop}>Stop</button>
        ) : (
          <>
            {result.output && <button className="py-2" onClick={copy}>Copy output</button>}
            <button className="py-2" onClick={clear}>Clear</button>
            <button className="py-2" onClick={run} disabled={disabled}>Re-run</button>
          </>
        )}
      </div>
      {open && (
        <div className="max-h-80 overflow-auto [overflow-wrap:anywhere]">
          {result.running && <p role="status">{result.retry || 'Generating test output…'}</p>}
          {result.warning && <TruncationWarningBanner message={result.warning} />}
          {result.error && <ExpandableErrorBanner error={result.error} summary="Test failed. Select Test to try again." />}
          {result.output && <MarkdownWithCopy content={result.output} />}
          {!result.running && !result.error && !result.output && <p>No output returned.</p>}
        </div>
      )}
    </section>
  );

  return { run, disabled, running: result?.running, panel, clear };
}
