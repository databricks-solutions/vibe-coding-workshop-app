export function ReadinessChecklist() {
  return (
    <details className="rounded-lg border border-border bg-background/40 px-3 py-2.5 text-ui-sm text-foreground">
      <summary className="cursor-pointer font-medium">Before kickoff · readiness checklist</summary>
      <ul className="mt-2 list-disc space-y-1.5 pl-5">
        <li>Each use case has a business owner and a measurable success criterion.</li>
        <li>Teams can access the workspace and use real customer data.</li>
        <li>Each team has business stakeholders and one or two engineers.</li>
        <li>The executive sponsor has agreed to a readout time.</li>
      </ul>
    </details>
  );
}
