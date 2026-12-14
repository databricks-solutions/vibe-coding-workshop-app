import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { PageHeader } from '../layout/PageHeader';
import { SectionInputsConfig } from './SectionInputsConfig';
import { WorkshopParametersConfig } from './WorkshopParametersConfig';
import { StepVisibilityConfig } from './StepVisibilityConfig';
import { AiGatewayEndpointConfig } from './AiGatewayEndpointConfig';
import { TestScenarioConfig } from './TestScenarioConfig';
import { LeaderboardsConfig } from './LeaderboardsConfig';

// Keep the existing destinations (including /config's Section prompts default).
const destinations = [
  { group: 'Workshop', label: 'Parameters', path: 'workshop-parameters', Page: WorkshopParametersConfig },
  { group: 'Workshop', label: 'Visibility', path: 'step-visibility', Page: StepVisibilityConfig },
  { group: 'Workshop', label: 'Leaderboards', path: 'leaderboards', Page: LeaderboardsConfig },
  { group: 'Content', label: 'Section prompts', path: 'section-inputs', Page: SectionInputsConfig },
  { group: 'Tools', label: 'AI Gateway', path: 'ai-gateway', Page: AiGatewayEndpointConfig },
  { group: 'Tools', label: 'Test scenario', path: 'test-scenario', Page: TestScenarioConfig },
];

interface Toast {
  id: number;
  message: string;
  type: 'success' | 'error';
}

export function ConfigurationPage({ onOpenMobileNav }: { onOpenMobileNav?: () => void }) {
  const { tab = 'section-inputs' } = useParams();
  const active = destinations.find(item => item.path === tab)
    ?? destinations.find(item => item.path === 'section-inputs')!;
  const [expanded, setExpanded] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    if (!toasts.length) return;
    const timer = setTimeout(() => setToasts(prev => prev.slice(1)), 4000);
    return () => clearTimeout(timer);
  }, [toasts]);

  function showToast(message: string, type: Toast['type']) {
    setToasts(prev => [...prev, { id: Date.now(), message, type }]);
  }

  function collapse() {
    setExpanded(false);
    if (expanded) toggle.current?.focus();
  }

  return (
    <div className="flex h-full min-w-0 flex-col bg-background text-ui-base text-foreground">
      <PageHeader title="Configuration" onOpenMobileNav={onOpenMobileNav}>
        <nav
          aria-label="Configuration settings"
          className="@container text-ui-sm"
          onKeyDown={event => { if (event.key === 'Escape') collapse(); }}
        >
          <button
            ref={toggle}
            className="flex w-full items-center justify-between gap-2 py-2 @[48rem]:hidden"
            aria-expanded={expanded}
            aria-controls="config-destinations"
            onClick={() => setExpanded(!expanded)}
          >
            <span><span className="text-muted-foreground">{active.group} / </span>{active.label}</span>
            <ChevronDown size={16} aria-hidden className={expanded ? 'rotate-180' : ''} />
          </button>
          <div
            id="config-destinations"
            className={`${expanded ? 'flex' : 'hidden'} max-h-[42dvh] flex-wrap gap-x-6 gap-y-2 overflow-y-auto pb-2 @[48rem]:flex`}
          >
            {['Workshop', 'Content', 'Tools'].map(group => (
              <div key={group} role="group" aria-label={group}>
                <div className="mb-1 text-ui-xs font-medium text-muted-foreground">{group}</div>
                <div className="flex flex-wrap gap-1">
                  {destinations.filter(item => item.group === group).map(item => (
                    <Link
                      key={item.path}
                      to={`/config/${item.path}`}
                      aria-current={item === active ? 'page' : undefined}
                      onClick={collapse}
                      className="rounded-md px-2.5 py-2 font-medium hover:bg-secondary focus-visible:outline-offset-[-2px] aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary"
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </nav>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-hidden px-4 py-4 md:px-6">
        <active.Page onToast={showToast} />
      </div>
      <div className="fixed bottom-4 right-4 z-50 flex max-w-[calc(100%-2rem)] flex-col gap-2">
        {toasts.map(toast => (
          <div
            key={toast.id}
            role={toast.type === 'success' ? 'status' : 'alert'}
            className={`rounded-md border border-border bg-card px-4 py-3 text-ui-sm shadow-md [overflow-wrap:anywhere] ${
              toast.type === 'error' ? 'text-destructive' : 'text-foreground'
            }`}
          >
            {toast.message}
          </div>
        ))}
      </div>
    </div>
  );
}
