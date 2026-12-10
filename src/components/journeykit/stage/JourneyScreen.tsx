import type { ReactNode } from 'react';

interface JourneyScreenProps {
  /** Optional row above the progress, e.g. a back link and title. */
  header?: ReactNode;
  /** Left of the top row, usually JourneyProgress. */
  progress?: ReactNode;
  /** Full-width primary navigation below the context/tools row. */
  navigation?: ReactNode;
  /** Right of the top row: compact tools such as Compare paths or the clarity ring. */
  tools?: ReactNode;
  /** Pin the top rows while scrolling (used where the screen owns its scroll area). */
  sticky?: boolean;
  /** `wide` gives explorers like the industry model room; `studio` matches Build Studio's full-width canvas. */
  width?: 'default' | 'wide' | 'studio';
  children: ReactNode;
}

const WIDTH = { default: 'max-w-4xl', wide: 'max-w-5xl', studio: 'w-full max-w-[1440px]' };

/** The frame every guided screen shares: progress row, then the screen's header, body and ActionBar. */
export function JourneyScreen({ header, progress, navigation, tools, sticky = false, width = 'default', children }: JourneyScreenProps) {
  const column = `${WIDTH[width]} mx-auto`;
  const studioPad = width === 'studio' ? 'px-5 sm:px-6 lg:px-8' : 'px-5';
  const rows = (header || progress || navigation || tools) && (
    <div className={`${column} ${sticky ? (width === 'studio' ? 'py-3.5 space-y-3' : 'py-3 space-y-2.5') : 'px-1 pt-6 sm:pt-10 pb-2 space-y-4'}`}>
      {header}
      {(progress || tools) && (
        <div className="flex items-center gap-4">
          <div className="flex-1 min-w-0">{progress}</div>
          {tools && <div className="flex items-center gap-2 shrink-0">{tools}</div>}
        </div>
      )}
      {navigation && <div className="w-full">{navigation}</div>}
    </div>
  );
  return (
    <div>
      {rows && (sticky
        ? <div className={`sticky top-0 z-10 bg-background/90 backdrop-blur border-b border-border/60 ${studioPad}`}>{rows}</div>
        : rows)}
      <div className={`${column} ${sticky ? `${studioPad} ${width === 'studio' ? 'py-6' : 'py-8'}` : 'px-1 py-6'} space-y-8`}>{children}</div>
    </div>
  );
}
