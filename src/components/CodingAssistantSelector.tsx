import { useState, useEffect, useMemo } from 'react';
import { ChevronDown, CheckCircle, ExternalLink, Download, Sparkles, Star, Terminal, Lock, Info } from 'lucide-react';
import { BorderBeamButton } from './BorderBeamButton';
import { AiGatewaySetupGuide } from './AiGatewaySetupGuide';
import { ConnectToGenieCodePanel, McpUrlChip } from './ConnectToGenieCodePanel';
import {
  parseCodingAssistantsConfig,
  type AssistantId,
  type CodingAssistantConfigEntry,
} from '../constants/codingAssistants';
import { apiClient } from '../api/client';

// ---------------------------------------------------------------------------
// Brand SVG icons
// ---------------------------------------------------------------------------

function CursorIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="24" height="24" rx="5" fill="currentColor" fillOpacity="0.15" />
      <path d="M6 4L18 12L12 13.5L9.5 19.5L6 4Z" fill="currentColor" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

function CopilotIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 2C6.477 2 2 6.477 2 12c0 4.42 2.865 8.166 6.839 9.49.5.09.682-.218.682-.484 0-.236-.009-.866-.013-1.7-2.782.603-3.369-1.342-3.369-1.342-.454-1.155-1.11-1.462-1.11-1.462-.908-.62.069-.608.069-.608 1.003.07 1.531 1.03 1.531 1.03.892 1.529 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.11-4.555-4.943 0-1.091.39-1.984 1.029-2.683-.103-.253-.446-1.27.098-2.647 0 0 .84-.268 2.75 1.026A9.578 9.578 0 0112 6.836c.85.004 1.705.114 2.504.336 1.909-1.294 2.747-1.026 2.747-1.026.546 1.377.202 2.394.1 2.647.64.699 1.028 1.592 1.028 2.683 0 3.842-2.339 4.687-4.566 4.935.359.309.678.919.678 1.852 0 1.336-.012 2.415-.012 2.743 0 .269.18.579.688.481C19.138 20.163 22 16.418 22 12c0-5.523-4.477-10-10-10z" />
    </svg>
  );
}

function VSCodeIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
      <path d="M17.583 2.006L9.89 8.65 5.307 5.163l-1.87.91v11.854l1.87.91 4.583-3.487L17.583 22l3.98-1.94V3.945l-3.98-1.94zM5.437 14.27V9.73l2.926 2.27-2.926 2.27zm12.146 3.558l-5.708-5.828 5.708-5.828v11.656z" />
    </svg>
  );
}

function DatabricksIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
      <path d="M3 8.573l9 5.204v4.896L3 13.47V8.573zM12 2L3 7.204l9 5.204 9-5.204L12 2zm9 6.573l-9 5.204v4.896l9-5.204V8.573zM3 14.896l9 5.204 9-5.204v1.574L12 21.673 3 16.47v-1.574z" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Assistant data with richer detail
// ---------------------------------------------------------------------------

interface AssistantOption {
  id: AssistantId;
  name: string;
  /** Compact name used on the assistant card; falls back to `name` when omitted. */
  shortName?: string;
  tagline: string;
  detail: string;
  features: string[];
  url: string;
  downloadLabel: string;
  comingSoon: boolean;
  beta?: boolean;
  betaNote?: string;
  /** Soft caveat shown ONLY in the expanded detail panel after selection. */
  caveat?: string;
  iconColor: string;
  iconBg: string;
  selectedBorder: string;
  selectedRing: string;
  selectedBg: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ASSISTANTS: AssistantOption[] = [
  {
    id: 'cursor',
    name: 'Cursor',
    tagline: 'AI-first code editor',
    detail: 'A powerful AI-first code editor built on VS Code. Cursor understands your entire codebase and can generate, edit, and debug code with natural language.',
    features: ['Built-in AI chat & code generation', 'Full VS Code extension support', 'Codebase-aware completions'],
    url: 'https://cursor.com',
    downloadLabel: 'Download Cursor',
    comingSoon: false,
    iconColor: 'text-blue-400',
    iconBg: 'bg-blue-500/15',
    selectedBorder: 'border-blue-500/60',
    selectedRing: 'ring-blue-500/30',
    selectedBg: 'bg-blue-500/5',
    icon: CursorIcon,
  },
  {
    id: 'omnigent',
    name: 'Omnigent',
    tagline: 'Agent meta-harness, managed on Databricks',
    detail:
      'Omnigent is a common layer over Claude Code, Codex, Cursor, Pi, and the agents you write yourself — swap or combine harnesses without rewriting, keep them in check with policies and sandboxing, and collaborate in real time on the same live session from any device. Databricks runs a fully managed version: a Databricks-operated server tied to your workspace identity, model access through the Foundation Model APIs and Unity AI Gateway, and Databricks Sandboxes for secure, collaborative agent coding.',
    features: [
      'One layer over Claude Code, Codex, Cursor & Pi',
      'Governed model access via Foundation Model APIs + Unity AI Gateway',
      'Secure Databricks Sandboxes + real-time collaborative sessions',
    ],
    url: 'https://docs.databricks.com/aws/en/omnigent/',
    downloadLabel: 'Open Docs',
    comingSoon: false,
    beta: true,
    betaNote: 'Beta on Databricks — requires the Omnigent workspace preview and a Unity AI Gateway region.',
    iconColor: 'text-rose-400',
    iconBg: 'bg-rose-500/15',
    selectedBorder: 'border-rose-500/60',
    selectedRing: 'ring-rose-500/30',
    selectedBg: 'bg-rose-500/5',
    icon: DatabricksIcon,
  },
  {
    id: 'copilot',
    name: 'GitHub Copilot',
    tagline: 'AI pair programmer',
    detail: 'GitHub Copilot is an AI pair programmer that integrates into VS Code and other editors. It suggests whole lines and entire functions in real time.',
    features: ['Real-time code suggestions', 'Multi-language support', 'Works inside VS Code & JetBrains'],
    url: 'https://github.com/features/copilot',
    downloadLabel: 'Get GitHub Copilot',
    comingSoon: false,
    iconColor: 'text-purple-400',
    iconBg: 'bg-purple-500/15',
    selectedBorder: 'border-purple-500/60',
    selectedRing: 'ring-purple-500/30',
    selectedBg: 'bg-purple-500/5',
    icon: CopilotIcon,
  },
  {
    id: 'vscode',
    name: 'VS Code',
    tagline: 'Lightweight code editor',
    detail: 'Visual Studio Code is a free, open-source code editor by Microsoft. Pair it with extensions like GitHub Copilot for AI-assisted coding.',
    features: ['Rich extension marketplace', 'Integrated terminal & debugger', 'Git integration built-in'],
    url: 'https://code.visualstudio.com',
    downloadLabel: 'Download VS Code',
    comingSoon: false,
    iconColor: 'text-sky-400',
    iconBg: 'bg-sky-500/15',
    selectedBorder: 'border-sky-500/60',
    selectedRing: 'ring-sky-500/30',
    selectedBg: 'bg-sky-500/5',
    icon: VSCodeIcon,
  },
  {
    id: 'ai-gateway',
    name: 'VS Code + Unity AI Gateway',
    shortName: 'VS Code + Unity AI Gateway',
    tagline: 'Claude Code routed through Unity AI Gateway',
    detail: 'Use VS Code with the Claude Code CLI, routed through a Unity AI Gateway endpoint. Unity AI Gateway (formerly Mosaic AI Gateway) is the runtime governance layer for your AI estate — governed model access, LLM guardrails, cost controls, and full request tracing in Unity Catalog, with no direct Anthropic account required.',
    features: [
      'Governed model access via Unity AI Gateway',
      'LLM guardrails + per-user cost controls',
      'Request tracing logged to Unity Catalog',
    ],
    url: 'https://docs.databricks.com/aws/en/mlflow3/genai/tracing/integrations/claude-code',
    downloadLabel: 'Open Docs',
    comingSoon: false,
    iconColor: 'text-emerald-400',
    iconBg: 'bg-emerald-500/15',
    selectedBorder: 'border-emerald-500/60',
    selectedRing: 'ring-emerald-500/30',
    selectedBg: 'bg-emerald-500/5',
    icon: VSCodeIcon,
  },
  {
    id: 'coda',
    name: 'CoDA',
    tagline: 'Coding agents in your browser on Databricks Apps',
    detail:
      'CoDA (Coding agents on Databricks Apps) runs Claude Code, Codex, Gemini CLI, and OpenCode directly in your browser — no local install required. Deploy once to your Databricks workspace and every agent comes wired to the AI Gateway with governed model access, MLflow session tracing, and Unity Catalog-scoped permissions out of the box.',
    features: [
      'Claude Code, Codex, Gemini CLI & OpenCode in one browser terminal',
      'Unity AI Gateway with auto-rotating PAT (10-min cycle)',
      '39 pre-installed skills + automatic MLflow tracing per session',
    ],
    url: 'https://github.com/databrickslabs/coding-agents-databricks-apps/blob/main/docs/deployment.md',
    downloadLabel: 'Deploy to Databricks Apps',
    comingSoon: false,
    iconColor: 'text-orange-400',
    iconBg: 'bg-orange-500/15',
    selectedBorder: 'border-orange-500/60',
    selectedRing: 'ring-orange-500/30',
    selectedBg: 'bg-orange-500/5',
    icon: Terminal,
  },
  {
    id: 'genie-code',
    name: 'Genie Code',
    tagline: 'AI partner for data work',
    detail: 'Genie Code is an autonomous AI partner purpose-built for data work in Databricks, deeply integrated with Unity Catalog for contextual awareness.',
    features: ['Unity Catalog integration', 'Agentic data workflows', 'Built into Databricks platform'],
    url: 'https://docs.databricks.com/aws/en/genie-code/',
    downloadLabel: 'Learn More',
    comingSoon: false,
    caveat: 'Heads up: Genie Code is brand new. The Apps and Lakebase chapters may not give the best experience yet — for the smoothest run, use the Lakehouse + AI/Agents flow.',
    iconColor: 'text-cyan-400',
    iconBg: 'bg-cyan-500/15',
    selectedBorder: 'border-cyan-500/60',
    selectedRing: 'ring-cyan-500/30',
    selectedBg: 'bg-cyan-500/5',
    icon: Sparkles,
  },
];

function getDisplayName(assistantId: string): string {
  return ASSISTANTS.find(a => a.id === assistantId)?.name ?? assistantId;
}

function getAssistant(id: string): AssistantOption | undefined {
  return ASSISTANTS.find(a => a.id === id);
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

interface CodingAssistantSelectorProps {
  selectedAssistant: string | null;
  onSelect: (assistantId: string) => void;
  onConfirm: () => void;
  forceExpanded?: boolean;
  forceCollapsed?: boolean;
  hideConfirm?: boolean;
  highlightConfirm?: boolean;
  /** When true, the selection is locked for this session -- cards are disabled and Continue is hidden */
  isLocked?: boolean;
  /** When false, a set `selectedAssistant` is treated as a silent default: the
   *  card still highlights, but the "Completed" green treatment is suppressed
   *  until the user makes an explicit choice. Defaults to true (existing callers
   *  unchanged). */
  selectionExplicit?: boolean;
  /** The session's track and id, for the Genie Code start line (session linking). */
  workshopLevel?: string;
  sessionId?: string | null;
  /** When true (Focus mode), renders as a clean non-collapsible sheet with no Collapse chrome. */
  embedded?: boolean;
}

export function CodingAssistantSelector({
  selectedAssistant,
  onSelect,
  onConfirm,
  forceExpanded = false,
  forceCollapsed = false,
  hideConfirm = false,
  highlightConfirm = false,
  isLocked = false,
  selectionExplicit = true,
  workshopLevel,
  sessionId,
  embedded = false,
}: CodingAssistantSelectorProps) {
  const [userOverride, setUserOverride] = useState<boolean | null>(null);
  const [prevForceCollapsed, setPrevForceCollapsed] = useState(forceCollapsed);

  if (forceCollapsed !== prevForceCollapsed) {
    setPrevForceCollapsed(forceCollapsed);
    if (forceCollapsed) setUserOverride(null);
  }

  // ------------------------------------------------------------------------
  // Admin-configured visibility / order / recommended state.
  // `null` means "not yet loaded" — we render the full hardcoded catalog with
  // no badges in that case (matches today's UX; no flicker).
  // ------------------------------------------------------------------------
  const [config, setConfig] = useState<CodingAssistantConfigEntry[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiClient
      .getWorkshopParametersDict()
      .then(dict => {
        if (cancelled) return;
        const parsed = parseCodingAssistantsConfig(dict?.coding_assistants_config);
        // Any parse failure / missing key -> empty array, which triggers the
        // "fallback to full catalog" branch below.
        setConfig(parsed ?? []);
      })
      .catch(() => {
        if (cancelled) return;
        setConfig([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const orderedAssistants = useMemo(() => {
    type OrderedEntry = { assistant: AssistantOption; recommended: boolean };
    const byId = new Map(ASSISTANTS.map(a => [a.id, a] as const));
    // Fallback: nothing configured yet OR empty/invalid config -> Genie Code first & recommended.
    if (!config || config.length === 0) {
      const genie = byId.get('genie-code');
      const rest = ASSISTANTS.filter(a => a.id !== 'genie-code');
      return [
        ...(genie ? [{ assistant: genie, recommended: true }] : []),
        ...rest.map<OrderedEntry>(a => ({ assistant: a, recommended: false })),
      ];
    }
    const ordered: OrderedEntry[] = [];
    for (const entry of config) {
      const assistant = byId.get(entry.id as AssistantId);
      if (!assistant) continue;
      ordered.push({ assistant, recommended: !!entry.recommended });
    }
    // Safety net for legacy/all-checked configs (e.g. all 7 starred): focus the
    // Recommended badge on Genie Code (or the first entry) so it actually stands out.
    const recCount = ordered.filter(o => o.recommended).length;
    if (recCount >= ordered.length && ordered.length > 1) {
      const hasGenie = ordered.some(o => o.assistant.id === 'genie-code');
      for (let i = 0; i < ordered.length; i++) {
        ordered[i].recommended = hasGenie ? ordered[i].assistant.id === 'genie-code' : i === 0;
      }
    }
    // Safety net: if the user has an assistant selected that the admin has
    // since hidden, append it so saved / shared sessions don't show a broken
    // "nothing selected" state. No badge — it's a grandfathered card.
    if (selectedAssistant && !ordered.some(o => o.assistant.id === selectedAssistant)) {
      const extra = byId.get(selectedAssistant as AssistantId);
      if (extra) {
        ordered.push({ assistant: extra, recommended: false });
      }
    }
    return ordered;
  }, [config, selectedAssistant]);

  const isExpanded = forceExpanded ? true : (userOverride ?? false);
  // A silently-defaulted assistant (selectionExplicit === false) still
  // highlights its card via `isSelected`, but should not show the "Completed"
  // treatment until the user makes an explicit choice.
  const isComplete = !!selectedAssistant && selectionExplicit;
  const selected = selectedAssistant ? getAssistant(selectedAssistant) : null;
  // Bug fix: when 'ai-gateway' is selected, the inline AiGatewaySetupGuide
  // pushes the collapsible body past the default 800px cap, clipping the
  // Continue button. Only this one option gets the looser cap so the collapse
  // animation on the other assistants stays snappy (see #ai-gateway-continue).
  const expandedMaxH =
    selected?.id === 'ai-gateway' ? 'max-h-[1200px]' : selected?.id === 'genie-code' ? 'max-h-[1400px]' : 'max-h-[800px]';

  const handleConfirm = () => {
    setUserOverride(false);
    onConfirm();
  };

  return (
    <div
      id="coding-assistant-section"
      className={
        embedded
          ? 'rounded-2xl border border-border/80 bg-card studio-sheet overflow-hidden'
          : `bg-card rounded-lg border overflow-hidden ${
              isComplete
                ? 'border-emerald-600/40'
                : highlightConfirm
                  ? 'border-amber-500/50 shadow-[0_0_15px_rgba(245,158,11,0.15)]'
                  : 'border-border'
            }`
      }
    >
      {/* Header */}
      {embedded ? (
        <div className="px-6 sm:px-8 pt-6 sm:pt-7 pb-5 flex flex-wrap items-start justify-between gap-3 border-b border-border/60">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <h2 className="text-ui-2xl font-semibold tracking-tight text-foreground">
                Coding assistant
              </h2>
              {selectedAssistant && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-ui-xs font-medium text-emerald-700 dark:text-emerald-300">
                  ✓ {getDisplayName(selectedAssistant)}
                </span>
              )}
            </div>
            <p className="text-ui-base text-muted-foreground max-w-[62ch] leading-relaxed">
              Pick the AI coding tool you&apos;ll pair with during this workshop.
            </p>
          </div>
          {selected?.id === 'genie-code' && <McpUrlChip />}
        </div>
      ) : (
        <div className="p-4 flex items-center gap-3">
          <button
            onClick={() => setUserOverride(!isExpanded)}
            className="flex items-center gap-3 flex-1 hover:bg-secondary/30 transition-colors cursor-pointer rounded-md -m-2 p-2"
          >
            <div className={`p-2 rounded-md ${isComplete ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' : 'bg-secondary text-foreground'}`}>
              {isComplete && selected ? (
                <selected.icon className="w-5 h-5" />
              ) : (
                <DatabricksIcon className="w-5 h-5" />
              )}
            </div>
            <div className="flex-1 text-left">
              <div className="flex items-center gap-2">
                <h2 className={`text-ui-md2 font-semibold text-foreground ${isComplete ? 'opacity-75' : ''}`}>
                  Choose Your Coding Assistant
                </h2>
                {isComplete && (
                  <span className="text-emerald-700 dark:text-emerald-300 text-ui-xs font-medium bg-emerald-500/12 px-2 py-0.5 rounded-full">
                    ✓ {getDisplayName(selectedAssistant!)}
                  </span>
                )}
              </div>
              <p className={`text-muted-foreground text-ui-base ${isComplete ? 'opacity-75' : ''}`}>
                Select the AI coding tool you&apos;ll use during this workshop
              </p>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-muted-foreground transition-transform duration-200 ${
                isExpanded ? 'rotate-180' : ''
              }`}
            />
          </button>

          {/* Genie Code learners reconnect from here once the section is collapsed. */}
          {selected?.id === 'genie-code' && !isExpanded && <McpUrlChip />}

          {!hideConfirm && isComplete && !isExpanded && (
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-ui-sm font-medium animate-fade-in">
              <CheckCircle className="w-3.5 h-3.5" /> Completed
            </div>
          )}
        </div>
      )}

      {/* Collapsible Content */}
      <div
        className={`transition-all duration-300 ease-in-out ${
          embedded || isExpanded ? `${expandedMaxH} opacity-100` : 'max-h-0 opacity-0 overflow-hidden'
        }`}
      >
        <div className={embedded ? 'px-6 sm:px-8 py-6 space-y-4' : 'px-4 pb-4 space-y-3'}>
          {/* Option cards: recommended row (top) + other row (bottom) */}
          {(() => {
            const recommendedRow = orderedAssistants.filter(o => o.recommended);
            const otherRow = orderedAssistants.filter(o => !o.recommended);

            const renderCard = ({ assistant, recommended }: { assistant: AssistantOption; recommended: boolean }) => {
              const isSelected = selectedAssistant === assistant.id;
              const isDisabled = assistant.comingSoon || isLocked;
              const Icon = assistant.icon;

              return (
                <button
                  key={assistant.id}
                  onClick={() => { if (!isDisabled) onSelect(assistant.id); }}
                  disabled={isDisabled}
                  className={`relative flex items-center gap-2.5 rounded-lg border px-3 py-2.5 min-w-0 transition-all ${
                    isSelected && isLocked
                      ? `${assistant.selectedBorder} ring-1 ${assistant.selectedRing} ${assistant.selectedBg} cursor-default`
                      : isDisabled
                        ? 'border-border/40 opacity-40 cursor-not-allowed'
                        : isSelected
                          ? `${assistant.selectedBorder} ring-1 ${assistant.selectedRing} ${assistant.selectedBg}`
                          : 'border-border hover:border-muted-foreground/50 hover:bg-secondary/20 cursor-pointer'
                  }`}
                >
                  <div className={`p-1.5 rounded-md flex-shrink-0 ${isSelected ? assistant.iconBg : 'bg-secondary/60'}`}>
                    <Icon className={`w-4 h-4 ${isSelected ? assistant.iconColor : 'text-muted-foreground'}`} />
                  </div>
                  <div className="text-left min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`text-ui-base font-medium leading-tight ${isSelected ? 'text-foreground' : 'text-foreground/80'}`}>
                        {assistant.name}
                      </span>
                      {isSelected && <CheckCircle className={`w-3.5 h-3.5 flex-shrink-0 ${assistant.iconColor}`} />}
                      {recommended && (
                        <span
                          className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-ui-3xs font-semibold leading-none text-amber-700 dark:text-amber-300 whitespace-nowrap"
                          aria-label="Recommended"
                        >
                          <Star className="w-2.5 h-2.5 fill-current flex-shrink-0" aria-hidden="true" />
                          <span>Recommended</span>
                        </span>
                      )}
                      {assistant.beta && !assistant.comingSoon && (
                        <span
                          className="inline-flex items-center gap-1 text-ui-3xs font-semibold uppercase tracking-[0.08em] px-1.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30 whitespace-nowrap"
                          title={assistant.betaNote}
                        >
                          Beta<span aria-hidden="true">*</span>
                        </span>
                      )}
                    </div>
                    <span className="block text-ui-2xs text-muted-foreground truncate">{assistant.tagline}</span>
                    {assistant.beta && assistant.betaNote && (
                      <span className="block text-ui-3xs italic text-cyan-700/80 dark:text-cyan-300/70 mt-0.5 truncate" title={assistant.betaNote}>
                        * {assistant.betaNote}
                      </span>
                    )}
                  </div>
                  {assistant.comingSoon && (
                    <span className="ml-auto text-ui-3xs font-bold uppercase tracking-widest px-1.5 py-0.5 rounded bg-amber-900/50 text-amber-300/80 border border-amber-700/30 whitespace-nowrap flex-shrink-0">
                      Soon
                    </span>
                  )}
                </button>
              );
            };

            // Static class names so Tailwind JIT picks them up at build time.
            const colsClass = (count: number): string => {
              switch (Math.min(Math.max(count, 1), 4)) {
                case 1: return 'lg:grid-cols-1';
                case 2: return 'lg:grid-cols-2';
                case 3: return 'lg:grid-cols-3';
                default: return 'lg:grid-cols-4';
              }
            };

            // When only 1 assistant is recommended, render all assistants in a single
            // balanced grid with recommended first (avoids an awkward 100%-wide lone row).
            if (recommendedRow.length <= 1) {
              const sorted = [...recommendedRow, ...otherRow];
              return (
                <div className={`grid gap-2.5 grid-cols-1 sm:grid-cols-2 ${colsClass(sorted.length)}`}>
                  {sorted.map(entry => renderCard(entry))}
                </div>
              );
            }

            return (
              <>
                {recommendedRow.length > 0 && (
                  <div className={`grid gap-2.5 grid-cols-1 sm:grid-cols-2 ${colsClass(recommendedRow.length)}`}>
                    {recommendedRow.map(entry => renderCard(entry))}
                  </div>
                )}
                {otherRow.length > 0 && (
                  <div className={`grid gap-2.5 grid-cols-1 sm:grid-cols-2 ${colsClass(otherRow.length)}`}>
                    {otherRow.map(entry => renderCard(entry))}
                  </div>
                )}
              </>
            );
          })()}

          {/* Detail panel for selected assistant */}
          {selected && (
            <div className={`rounded-lg border ${selected.selectedBorder} ${selected.selectedBg} overflow-hidden transition-all duration-200`}>
              <div className="p-4">
                <div className="flex items-start gap-4">
                  {/* Icon + name */}
                  <div className={`p-3 rounded-xl ${selected.iconBg} flex-shrink-0`}>
                    <selected.icon className={`w-7 h-7 ${selected.iconColor}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="text-ui-md font-semibold text-foreground">{selected.name}</h3>
                    <p className="text-ui-sm text-muted-foreground mt-1 leading-relaxed">{selected.detail}</p>

                    {/* Features */}
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
                      {selected.features.map((feature, i) => (
                        <div key={i} className="flex items-center gap-1.5">
                          <div className={`w-1 h-1 rounded-full ${selected.iconColor.replace('text-', 'bg-')}`} />
                          <span className="text-ui-xs text-muted-foreground">{feature}</span>
                        </div>
                      ))}
                    </div>

                    {/* Beta callout */}
                    {selected.beta && (
                      <div className="mt-3 flex items-start gap-2 rounded-md border border-cyan-500/30 bg-cyan-500/5 px-3 py-2 text-ui-xs text-cyan-800 dark:text-cyan-200/90">
                        <Sparkles className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                        <span>
                          {selected.betaNote ?? 'Active beta — expect rough edges. Some workshop steps may not work yet.'}
                        </span>
                      </div>
                    )}

                    {/* Soft caveat — only shown in the expanded detail panel */}
                    {selected.caveat && (
                      <div className="mt-3 flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-ui-xs text-amber-800 dark:text-amber-200/90">
                        <Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                        <span>{selected.caveat}</span>
                      </div>
                    )}

                    {/* Download CTA */}
                    <div className="mt-4 flex items-center gap-3">
                      <a
                        href={selected.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md text-ui-sm font-medium transition-colors ${selected.iconBg} ${selected.iconColor} hover:opacity-80 border ${selected.selectedBorder}`}
                      >
                        <Download className="w-3.5 h-3.5" />
                        {selected.downloadLabel}
                      </a>
                      <a
                        href={selected.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-ui-xs text-muted-foreground hover:text-foreground transition-colors"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Visit website
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Inline setup guide — only for the AI Gateway assistant */}
          {selected?.id === 'ai-gateway' && <AiGatewaySetupGuide />}

          {/* Genie Code on-ramp (D4 §1.1): connect, then continue this session there. */}
          {selected?.id === 'genie-code' && (
            <ConnectToGenieCodePanel workshopLevel={workshopLevel} sessionId={sessionId} />
          )}

          {/* Prompt to select if nothing chosen yet */}
          {!selected && (
            <div className="flex items-center justify-center py-3 text-ui-sm text-muted-foreground/60">
              Select a coding assistant above to see details and download links
            </div>
          )}

          {/* Locked notice */}
          {isLocked && isExpanded && selected && (
            <div className="flex items-center gap-2 py-2 px-3 rounded-lg bg-slate-800/50 border border-slate-700/40 text-ui-xs text-muted-foreground">
              <Lock className="w-3 h-3 flex-shrink-0" />
              <span>Locked for this session. Start a new session to change your coding assistant.</span>
            </div>
          )}

          {/* Bottom continue bar */}
          {!hideConfirm && !isLocked && isExpanded && selectedAssistant && (
            <div className="pt-3 border-t border-border flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-400">
                <CheckCircle className="w-3.5 h-3.5" />
                <span className="text-ui-sm">
                  Ready with <strong>{getDisplayName(selectedAssistant)}</strong> — continue to prerequisites.
                </span>
              </div>
              <BorderBeamButton
                active={highlightConfirm}
                onClick={handleConfirm}
                className="text-ui-sm font-medium px-5 py-2"
              >
                Continue
              </BorderBeamButton>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
