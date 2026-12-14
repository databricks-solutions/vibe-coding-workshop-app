import { useEffect, useState } from 'react';
import type { SectionInput } from '../../api/client';

export type PromptFields = ReturnType<typeof promptFields>;
export type PromptTab = 'system_prompt' | 'input_template' | 'how_to_apply' | 'expected_output';

export function promptFields(prompt: SectionInput, shared: SectionInput) {
  return {
    system_prompt: prompt.system_prompt || '',
    input_template: prompt.input_template || '',
    bypass_llm: !!prompt.bypass_llm,
    section_title: shared.section_title || '',
    section_description: shared.section_description || '',
    how_to_apply: shared.how_to_apply || '',
    expected_output: shared.expected_output || '',
  };
}

export interface PromptDraft {
  values: PromptFields;
  tab: PromptTab;
  version: number;
}

// BrowserRouter doesn't block POP or programmatic navigation. Keep drafts separate
// from saved rows and from one another. Never write prompt content to localStorage.
type Drafts = Record<string, PromptDraft>;
const memory = new Map<string, Drafts>();

export function draftKey(tag: string, assistant: string) {
  return JSON.stringify([tag, assistant]);
}

function readDrafts(user: string): Drafts {
  const cached = memory.get(user);
  if (cached) return cached;
  try {
    const raw = user && sessionStorage.getItem(`config.prompts.v1:${user}`);
    if (raw) return JSON.parse(raw) ?? {};
  } catch {
    // Session storage may be unavailable in a private browsing context.
  }
  return {};
}

export function usePromptDrafts(user: string) {
  const [drafts, setDrafts] = useState(() => readDrafts(user));

  function updateDraft(key: string, draft: PromptDraft | null) {
    const next = { ...readDrafts(user) };
    if (draft) next[key] = draft;
    else delete next[key];
    memory.set(user, next);
    setDrafts(next);
    if (!user) return;
    try {
      const storageKey = `config.prompts.v1:${user}`;
      if (Object.keys(next).length) sessionStorage.setItem(storageKey, JSON.stringify(next));
      else sessionStorage.removeItem(storageKey);
    } catch {
      // Keep in-memory recovery for in-app navigation even when over quota.
    }
  }

  return { drafts, updateDraft };
}

export function confirmLeavePrompt() {
  return window.confirm('Leave this prompt with unsaved changes? Return to this section and assistant in this tab to resume editing.');
}

export function usePromptGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    // Includes the shell's sidebar and configuration links. Leave modified clicks
    // and links that open in a different browsing context alone.
    function onLink(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
      if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
      if (link.origin === location.origin && link.href !== location.href && !confirmLeavePrompt()) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', onLink, true);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('click', onLink, true);
    };
  }, [dirty]);
}
