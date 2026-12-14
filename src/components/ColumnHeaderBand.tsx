interface ColumnHeaderBandProps {
  title: string;
  count: number;
}

export function ColumnHeaderBand({ title, count }: ColumnHeaderBandProps) {
  return (
    <h3 className="flex min-w-0 items-center gap-2 text-ui-sm font-medium text-foreground/80">
      <span className="[overflow-wrap:anywhere]">{title}</span>
      <span aria-hidden="true" className="h-px flex-1 bg-border" />
      {count > 1 && (
        <span className="text-ui-xs tabular-nums text-muted-foreground">
          {count}<span className="sr-only"> use cases</span>
        </span>
      )}
    </h3>
  );
}
