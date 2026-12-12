/**
 * Shared catalog of coding assistant IDs and display names.
 *
 * Single source of truth used by:
 * - CodingAssistantSelector (runtime UI on the workflow page)
 * - CodingAssistantsConfigEditor (admin editor on the Workshop Parameters page)
 *
 * The rich per-assistant metadata (icons, colors, taglines, etc.) still lives
 * in CodingAssistantSelector. This module exposes only what the admin editor
 * needs so the two surfaces can never drift on ids or names.
 */

export type AssistantId =
  | 'cursor'
  | 'copilot'
  | 'vscode'
  | 'ai-gateway'
  | 'coda'
  | 'genie-code'
  | 'omnigent';

export interface AssistantCatalogEntry {
  id: AssistantId;
  name: string;
}

export const ASSISTANT_CATALOG: AssistantCatalogEntry[] = [
  { id: 'cursor', name: 'Cursor' },
  { id: 'copilot', name: 'GitHub Copilot' },
  { id: 'vscode', name: 'VS Code' },
  { id: 'ai-gateway', name: 'VS Code + Unity AI Gateway' },
  { id: 'coda', name: 'CoDA' },
  { id: 'genie-code', name: 'Genie Code' },
  { id: 'omnigent', name: 'Omnigent' },
];

export const ASSISTANT_IDS: AssistantId[] = ASSISTANT_CATALOG.map(a => a.id);

export function isKnownAssistantId(id: string): id is AssistantId {
  return (ASSISTANT_IDS as string[]).includes(id);
}

/** Config entry as stored inside the coding_assistants_config JSON parameter. */
export interface CodingAssistantConfigEntry {
  id: AssistantId;
  recommended: boolean;
  /** Optional per-assistant default workshop path (e.g., 'genie-accelerator' for Genie Code, 'end-to-end' for others). */
  defaultTrack?: string;
}

/**
 * Parse the workshop parameter JSON string into a clean, deduped,
 * catalog-filtered array. Returns `null` when the input is missing/malformed
 * so callers can apply their fallback.
 */
export function parseCodingAssistantsConfig(
  raw: string | null | undefined,
): CodingAssistantConfigEntry[] | null {
  if (!raw || typeof raw !== 'string') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  const seen = new Set<string>();
  const clean: CodingAssistantConfigEntry[] = [];
  for (const entry of parsed) {
    if (!entry || typeof entry !== 'object') continue;
    const id = (entry as { id?: unknown }).id;
    const recommended = (entry as { recommended?: unknown }).recommended;
    const defaultTrack = (entry as { defaultTrack?: unknown }).defaultTrack;
    if (typeof id !== 'string') continue;
    if (!isKnownAssistantId(id)) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    clean.push({
      id,
      recommended: !!recommended,
      ...(typeof defaultTrack === 'string' && defaultTrack.trim()
        ? { defaultTrack: defaultTrack.trim() }
        : {}),
    });
  }
  return clean;
}

/**
 * Default config used as a seed fallback.
 * Genie Code is first and marked recommended by default; all other assistants
 * follow cleanly without competing recommendation badges. Workshop track
 * selection is unified across all assistants (`genie-accelerator` by default).
 */
export const DEFAULT_CODING_ASSISTANTS_CONFIG: CodingAssistantConfigEntry[] = [
  { id: 'genie-code', recommended: true },
  { id: 'cursor', recommended: false },
  { id: 'ai-gateway', recommended: false },
  { id: 'coda', recommended: false },
  { id: 'copilot', recommended: false },
  { id: 'vscode', recommended: false },
  { id: 'omnigent', recommended: false },
];

/**
 * Per-assistant cold-start workshop level fallback (used only when a legacy
 * resumed session has no valid persisted `workshop_level`).
 */
export const DEFAULT_LEVEL_BY_ASSISTANT: Partial<Record<AssistantId, string>> = {
  'genie-code': 'genie-accelerator',
};

/**
 * Resolve the default workshop track consistently across all coding assistants.
 *
 * Track selection is independent of which coding assistant the learner picks:
 * every assistant starts on the same unified workshop default
 * (`defaults.defaultTrack`, defaulting to `'genie-accelerator'`).
 */
export function resolveDefaultTrackForAssistant(
  assistantId: string | null | undefined,
  defaults?: { defaultTrack?: string; genieCodeDefaultTrack?: string } | null,
  assistantsConfig?: CodingAssistantConfigEntry[] | null,
): string {
  void assistantId;
  void assistantsConfig;
  return defaults?.defaultTrack || 'genie-accelerator';
}
