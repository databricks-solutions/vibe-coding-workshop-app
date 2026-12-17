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
  /** Embedded screens already have the Studio gutters applied by the app shell. */
  width?: 'default' | 'studio' | 'embedded';
  children: ReactNode;
}

const WIDTH = { default: 'max-w-4xl', studio: 'w-full max-w-[1440px] px-3 sm:px-6 lg:px-8', embedded: 'w-full' };

/** The frame every guided screen shares: progress row, then the screen's header, body and ActionBar. */
export function JourneyScreen({ header, progress, navigation, tools, sticky = false, width = 'default', children }: JourneyScreenProps) {
  const column = `${WIDTH[width]} mx-auto`;
  const rowSpacing = sticky ? 'py-2.5 space-y-2' : width === 'default' ? 'px-1 pt-6 sm:pt-10 pb-2 space-y-4' : 'py-2';
  const rows = (header || progress || navigation || tools) && (
    <div className={`${column} ${rowSpacing}`}>
      {header}
      {(progress || tools) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex-[1_1_12rem] min-w-0">{progress}</div>
          {tools && <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{tools}</div>}
        </div>
      )}
      {navigation && <div className="w-full">{navigation}</div>}
    </div>
  );
  return (
    <div className="has-[[data-clarify]]:flex has-[[data-clarify]]:min-h-full has-[[data-clarify]]:flex-col">
      {rows && (sticky
        ? <div className="[@media(min-height:32rem)]:sticky top-0 z-20 bg-background/95 backdrop-blur border-b border-border/60">{rows}</div>
        : rows)}
      <div className={`${column} ${width === 'default' ? 'px-1 py-6 space-y-8' : 'py-4 space-y-5'} has-[[data-clarify]]:flex has-[[data-clarify]]:flex-1 has-[[data-clarify]]:flex-col has-[[data-clarify]]:pb-0`}>{children}</div>
    </div>
  );
}
