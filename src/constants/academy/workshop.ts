import { GENIE_STAGES as upstreamGenieStages, SKILLS as upstreamSkills, TOURS as upstreamTours, type NavSkill, type TourStep } from '../skillsNavigatorData';
import { aiLessons } from './ai';
import { dataLessons } from './data';

export { AGENT_STAGES, NAV_META, PHASES, STAGES } from '../skillsNavigatorData';
export type { NavSkill, NavStage, TourId, TourStep } from '../skillsNavigatorData';

// Only translate display copy. Keep the template's IDs, file paths and API fields intact.
function currentLabels(text: string) {
  return text.replace(/Genie [Ss]pace(s?)\b/g, 'Genie Agent$1')
    .replaceAll('Genie agent', 'Genie Agent')
    .replaceAll('Genie Ontology', 'Unity Ontology');
}

export const GENIE_STAGES = upstreamGenieStages.map(stage => ({ ...stage, label: currentLabels(stage.label) }));

// Keep the template's stable IDs and file paths. Fill missing lesson links and correct
// the bundle handoff, which the source links to the medallion architecture lesson.
const lessonBySkill: Record<string, string> = {
  'silver-00': 'sdp', 'silver-01': 'dq-expectations', 'silver-02': 'dq-expectations',
  'semantic-01': 'metric-views', 'monitor-01': 'lakehouse-monitoring', 'monitor-02': 'aibi',
  'monitor-04': 'lakehouse-monitoring', 'ml-00': 'ml-pipelines', 'genai-00': 'genai-agents',
  'genai-02': 'mlflow-eval', 'genai-07': 'agent-monitoring', 'common-bundles': 'asset-bundles',
  'gaccel-dab': 'asset-bundles', 'af-scaffold': 'skills', 'appkit-00': 'appkit',
  'common-props': 'sdp', 'semantic-00': 'metric-views', 'semantic-02': 'genie',
  'ag-evaldeploy': 'genai-agents', 'genai-03': 'agent-memory',
  'semantic-04': 'genie', 'genie-opt-00': 'genie', 'genie-opt-01': 'genie', 'genie-opt-02': 'genie',
  'genie-opt-03': 'genie', 'genie-opt-04': 'genie', 'gaccel-sem': 'metric-views', 'gaccel-measures': 'metric-views',
};

// Current Python API: https://docs.databricks.com/aws/en/ldp/developer/python-dev
const silverExample = `from pyspark import pipelines as dp

rules = {"valid_amount": "booking_amount > 0"}

@dp.table
@dp.expect_all_or_drop(rules)
def silver_bookings():
    return spark.readStream.table("bronze_bookings")`;

// Share the explanations between the searchable skills and the tour player.
const semantics = 'Metric views define reusable measures and dimensions. Table-valued functions accept parameters, and Gold tables expose detail. Genie does not promise a fixed order for choosing among them. Curate the sources and check representative questions against reference results.';
const metricViews = 'A metric view stores a definition, not a precomputed total. Query a measure with <code>MEASURE()</code> at the desired grouping. Materialization is a separate performance choice.';
const reconciliation = 'Sharing a metric view gives Genie and the dashboard the same formula. Compare a known result with matching filters, dates, grouping, freshness and permissions before publishing.';
const synonyms = 'Use <code>synonyms</code> on fields and measures in metric view YAML. For example, “revenue per available room” helps Genie recognize <code>revpar</code>. Test the wording against a question where total revenue would give a different answer.';
const benchmarks = 'Each benchmark starts a new conversation. Supply reviewed SQL, an evaluation note or both. The judge rates the whole response, not an exact SQL match. Inspect the measure, filters and result before changing the agent and rerunning the tests.';
const ontology = 'Unity Ontology combines modeled knowledge, such as metric views, Pages and curated Genie Agents, with snippets learned from assets and usage. Genie One and Genie Code use this context automatically. Other agents can retrieve it or save draft Pages through MCP tools with the caller’s permissions.';
const pages = 'Review draft Pages before publishing. A Page manager with <code>MANAGE PAGES</code> in the domain or a curator can publish. Pages also have a REST API. In Ontology Manager, review suggestions and compare retrievals with citations in the 30-day health metrics.';
const routing = 'Link a question such as “Which hotel leads on revenue per available room?” to <code>travel.gold.hotel_metrics</code> and <code>MEASURE(revpar)</code>. Explain when to use total revenue instead. This routing Page guides Genie One; check the selected measure and result.';
const featureLookup = 'Logging feature lookups with the model lets batch scoring reuse the training lookup definitions. That reduces one source of skew. Check the lookup keys, event timestamps, missing values and any transformations outside the model.';
const appkit = 'Start with a sample booking and its expected fields. Define the live query in <code>config/queries/bookings.sql</code>. AppKit can watch SQL files or generate types with <code>npx @databricks/appkit generate-types</code>. Use <code>npm run typegen</code> only if the project defines that script.';
const documents = 'This workshop uses Knowledge Assistant, a legacy offering, for cited answers from documents. Verify each citation against the source. For new projects, evaluate Genie Agents for low-code experiences or the Agent Bricks CLI for custom agents.';
const runtime = 'Track A uses an older AgentServer template. Check the server’s request contract: the workshop checks <code>/invocations</code>, legacy MLflow AgentServer documents <code>/responses</code>, and the Agent Runtime quickstart uses <code>/api/invocations</code>. Choose the route and message format for the deployed server.';
const memory = 'An actor ID identifies the subject of a memory; it does not authorize access. Derive the actor from the verified caller and check session ownership before reading or writing conversation state. Separately confirm that each user-specific tool runs with the intended user permissions.';
const promptAlias = 'A prompt alias points to a version. Consumers see a change when they resolve the alias again. Check for cached or pinned versions and verify the prompt version on a fresh trace.';
const modelAlias = 'Assign <code>@champion</code> to an approved model version. Only consumers that resolve the alias again pick up the change. To undo an app code change, restore the previous app release and check a fresh trace.';
const monitoring = 'Choose a scorer that can work with live traces, register it on the production experiment and start the returned scorer with a sampling rate. Confirm how many traces were scored before interpreting a failure rate. Save representative failures as regression cases.';

const corrections: Record<string, Partial<NavSkill>> = {
  'silver-00': {
    desc: 'Build a Lakeflow pipeline that cleans Bronze records before they reach Silver. In this workshop a loader reads SQL expectations from a Delta table at pipeline start. A separate quarantine flow captures invalid records; dropping rows alone does not save them.',
    code: silverExample,
    prompt: 'Build Silver Lakeflow pipelines.\nRead @data_product_accelerator/skills/silver/00-silver-layer-setup/SKILL.md',
  },
  'silver-01': {
    name: 'Pipeline expectations',
    desc: 'Validate incoming records with SQL rules. Choose whether a violation should be recorded, drop the row, or fail the update. This example drops invalid amounts.',
    code: silverExample,
  },
  'common-bundles': {
    name: 'Declarative Automation Bundles',
    desc: 'Define jobs, pipelines and deployment targets in version-controlled YAML. The workshop uses a separate target for each environment.',
    keywords: ['Asset Bundles', 'DAB', 'deploy'],
    rationale: 'Review a change to resource definitions alongside the code it runs, then deploy the same project to another target.',
  },
  'common-props': {
    desc: 'Choose Delta table properties for the workloads that read the table. The workshop sets a common baseline, not a universal requirement.',
    rationale: 'Change data feed exposes row changes. Row tracking supports some incremental materialized view refreshes; it is not required for every refresh. A refresh may instead recompute the result.',
  },
  'semantic-00': { desc: semantics, keywords: ['semantic layer', 'metric view', 'TVF', 'Genie Agent'], rationale: reconciliation },
  'semantic-01': {
    desc: metricViews,
    code: dataLessons['metric-views'].example.code,
    rationale: reconciliation,
  },
  'semantic-02': {
    desc: 'Use a table-valued function to package a reusable query with inputs such as a start and end date. Test that the result covers the intended date boundaries.',
    rationale: 'Metric views also support query-time parameters. Use a function when you need a specific table result, such as a ranked list, instead of a measure grouped by fields.',
  },
  'semantic-03': {
    name: 'Genie Agent Patterns',
    keywords: ['Genie Agent', 'instructions', 'benchmarks'],
    desc: 'Give Genie the relevant data assets, clarify ambiguous terms and test its answers with benchmark questions.',
    rationale: semantics,
    code: 'Rank hotels by revenue per available room (RevPAR) unless the question specifies another measure. Use USD for monetary amounts. Ask for a date range if none is supplied.',
  },
  'semantic-04': {
    name: 'Genie Agent Export/Import API',
    desc: 'Export a Genie Agent definition for review. Check the source references, target warehouse and permissions before recreating it in another workspace.',
    rationale: 'Review changes to examples, instructions and data sources together. Run benchmarks again in the target workspace.',
    code: `# Export the Genie Agent configuration for review.
agent = workspace.genie.get_space(space_id=agent_id, include_serialized_space=True)
print(agent.serialized_space)`,
  },
  'genie-opt-00': { desc: 'Benchmark a Genie Agent, review misses, improve its context and test again.', rationale: benchmarks },
  'genie-opt-01': {
    desc: 'Draft self-contained questions with reference answers. This workshop uses reviewed SQL for numeric comparisons.',
    code: dataLessons.genie.example.code,
    rationale: dataLessons.genie.example.result,
  },
  'genie-opt-02': { desc: 'Review how a Genie Agent answers benchmark questions in Chat or Agent mode.', rationale: benchmarks },
  'genie-opt-03': { rationale: synonyms },
  'genie-opt-04': { desc: 'Apply the reviewed metadata or instruction change where it belongs, then rerun the same benchmarks.' },
  'monitor-01': {
    name: 'Data profiling',
    keywords: ['Lakehouse Monitoring', 'drift', 'profile metrics'],
    desc: 'Configure a data profile for a Gold table, then inspect the profile and drift metrics. The query below reads an existing profile metrics table.',
    code: dataLessons['lakehouse-monitoring'].example.code,
    rationale: 'Use profiling for changes in values and distributions. Use schema anomaly detection for issues with freshness and completeness.',
  },
  'ml-00': {
    desc: 'Train with governed features, track the experiment in MLflow and register the validated model in Unity Catalog. Use <code>score_batch</code> for batch inference.',
    rationale: featureLookup,
  },
  'appkit-02': {
    desc: appkit,
    code: `import { useAnalyticsQuery } from "@databricks/appkit-ui/react";

export function BookingCount() {
  const { data, loading, error } = useAnalyticsQuery("bookings");
  if (loading) return <p>Loading bookings…</p>;
  if (error) return <p>Could not load bookings.</p>;
  return <p>{data?.length ?? 0} booking rows</p>;
}`,
  },
  'ag-toolplan': {
    desc: 'Map each task to a tool only when it needs one. For example, ask Genie about bookings and use the workshop’s legacy Knowledge Assistant for policy documents.',
  },
  'ag-ka': {
    desc: documents,
    prompt: 'For an existing workshop Knowledge Assistant, verify document coverage and check the citations on a sample policy question. If none is available, explain the current Genie Agent alternative.',
  },
  'ag-clone': { desc: 'Use the Track A scaffold for this workshop. For a new agent, start with the Agent Bricks CLI and Agent Runtime.', rationale: runtime },
  'ag-evaldeploy': { rationale: runtime, code: undefined },
  'ag-tools': { desc: 'Give each tool a clear purpose: Genie for booking data and the existing legacy Knowledge Assistant for policy documents. Test an ambiguous question and inspect the selected tool.' },
  'ag-authmem': {
    desc: 'Keep thread history separate from durable preferences. Track A stores conversation state in Lakebase. The code example shows the managed AgentKit memory store alternative for saving a preference.',
    rationale: memory,
    code: aiLessons['agent-memory'].example.code,
  },
  'ag-prompts': { rationale: promptAlias },
  'ag-register': { desc: 'Register the evaluated model in Unity Catalog and record the version approved for release.', rationale: modelAlias },
  'ag-monitor': {
    desc: 'Sample production requests and check response quality with a registered MLflow scorer.',
    rationale: monitoring,
    code: aiLessons['agent-monitoring'].example.code,
  },
  'gaccel-sem': { rationale: reconciliation },
  'gaccel-measures': {
    desc: 'Draft five measures with a definition, grain, source and owner. Review possible conflicts before writing YAML.',
    rationale: 'Compare gross and net revenue explicitly. Ask the owner to resolve ambiguous definitions before approving the inventory.',
  },
  'gaccel-mv': { rationale: metricViews },
  'gaccel-syn': { desc: 'Review the names people use for each measure and key field. Add distinct synonyms and test them.', rationale: synonyms },
  'gaccel-agent': {
    desc: 'Configure a Genie Agent on the reviewed metric view. Add instructions and example queries, then evaluate with benchmarks.',
    rationale: benchmarks,
    prompt: 'Draft a Genie Agent configuration on my metric view and show it to me before creating the agent.',
  },
  'gaccel-describe': {
    desc: 'Describe the Genie Agent’s scope. For this workshop, attach one reviewed metric view and inspect the configuration before creating the agent.',
    keywords: ['Genie Agent', 'configuration', 'metric view'],
    rationale: reconciliation,
    prompt: 'Draft a Genie Agent for my team’s questions using the reviewed metric view as its only source.',
  },
  'gaccel-instr': {
    rationale: 'Use instructions to clarify ambiguous requests. Keep shared formulas on the metric view and test whether the agent selects the right measure.',
    prompt: 'Draft short Genie Agent instructions covering the scope, when to clarify a question and how to query measures with MEASURE().',
  },
  'gaccel-verified': {
    rationale: 'A reviewed example guides generation. In Chat mode, using the exact text of a parameterized example query can produce a verified answer.',
  },
  'gaccel-optimize': {
    desc: 'Inspect benchmark misses, propose a focused change to a synonym, instruction or example query, and rerun the set.',
    rationale: benchmarks,
    prompt: 'Run benchmarks against the Genie Agent. Show me the proposed fix for each miss before applying it and testing again.',
  },
  'gaccel-ont': {
    name: 'Unity Ontology',
    desc: 'Open Discover → Ontology to explore business context in Ontology Manager. Review the domain, its Pages, learned snippets and health metrics.',
    keywords: ['Unity Ontology', 'Ontology Manager', 'Discover', 'Genie One', 'snippets', 'Pages'],
    rationale: ontology,
    prompt: 'Review the existing domain and draft Pages linking business terms to the approved metric view measures. Show me the drafts before publishing.',
  },
  'gaccel-domain': {
    desc: 'In Discover → Ontology, reuse the workshop domain if provided. Group assets by business area and add subdomains only where they help people find the right sources.',
    rationale: 'Domains organize related assets. Adding an asset to a domain does not grant permission to query it.',
    prompt: 'Suggest a domain and subdomains for the approved measures. Identify an existing domain to reuse if possible.',
  },
  'gaccel-pages': {
    desc: 'Draft a Page for each important business concept. Include alternate names, caveats, the source metric view and the measure to use.',
    rationale: pages,
    prompt: 'Draft a Page defining the business term, synonyms, scope and exceptions. Link the metric view and name its measure for review.',
  },
  'gaccel-routing': {
    name: 'Write the Measure Routing Page',
    desc: 'Map common questions to named measures on a governed metric view. Include examples that distinguish similar measures.',
    keywords: ['routing Page', 'Genie One', 'measure', 'metric view'],
    rationale: routing,
    prompt: 'Draft a routing Page mapping each question and its common phrasings to a metric view and measure. Flag ambiguous cases for review.',
  },
  'gaccel-share': { prompt: 'Ask my Genie Agent the headline questions from the brief and check each measure, filter and result.' },
  'gaccel-dash': { rationale: reconciliation },
  'gaccel-sync': {
    desc: 'Choose Gold fact and dimension tables for the Lakebase app. Keep the dashboard on the metric view.',
    rationale: 'The app needs rows it can look up in Postgres. A measure needs a grouping and filters to produce a result. Check source support and refresh requirements before syncing.',
    prompt: 'List the Gold tables the app needs in Lakebase and explain the use of each. Keep dashboard calculations on the metric view.',
  },
  'gaccel-activate': {
    desc: 'Validate the Genie Agent and build a dashboard on its metric view. If Unity Ontology is included, review the Pages before choosing Gold tables to sync to Lakebase.',
  },
  'gaccel-dab': {
    desc: 'Prepare the metric view, Genie export, dashboard and synced table definitions for a Declarative Automation Bundle.',
    prompt: 'Package the metric view, Genie export, dashboard and synced table definitions for a Declarative Automation Bundle.',
  },
};

export const SKILLS = upstreamSkills.map((skill) => ({
  ...skill,
  desc: skill.desc && currentLabels(skill.desc),
  rationale: skill.rationale && currentLabels(skill.rationale),
  platform: lessonBySkill[skill.id] ?? skill.platform,
  ...corrections[skill.id],
}));
export const SKILL_MAP: Record<string, NavSkill> = Object.fromEntries(SKILLS.map((s) => [s.id, s]));

// Match the primary skill, not the position: adding a step must not move its correction.
const tourNotes: Record<string, Partial<TourStep>> = {
  'silver-00': {
    narration: 'Stage 3: Silver — validate Bronze records with Lakeflow pipeline expectations.',
    designRationale: '<p>The workshop loads rules from a Delta table at the start of each run. For example, <code>booking_amount &gt; 0</code> rejects invalid bookings before they affect sales totals.</p><p>Use <code>@dp.expect_all_or_drop(rules)</code> to exclude those rows and a separate flow to quarantine them. A warning instead records the violation and keeps the row.</p>',
  },
  'silver-01': {
    narration: 'Choose between pipeline expectations and DQX checks.',
    designRationale: 'Use expectations for row-level SQL rules such as a positive amount. Use DQX when you need checks across records, such as duplicate booking IDs, or more detailed diagnostics. The workshop’s severity policy is a design choice, not a platform default.',
  },
  'semantic-00': { designRationale: semantics },
  'semantic-01': {
    designRationale: metricViews,
    inputOutput: { inputs: ['Gold tables', 'agent instructions'], outputs: ['CREATE VIEW … WITH METRICS', 'CREATE FUNCTION', 'Genie Agent configuration'] },
  },
  'ml-00': { designRationale: featureLookup },
  'appkit-02': { narration: 'Translate the product requirements into a React interface with sample data.', designRationale: appkit },
  'ag-toolplan': { designRationale: corrections['ag-toolplan'].desc },
  'ag-tracing': { narration: 'Enable MLflow tracing and inspect a document lookup in the workshop’s legacy Knowledge Assistant.', designRationale: documents },
  'ag-clone': { designRationale: runtime },
  'ag-tools': { narration: 'Connect the workshop tools, then verify user permissions and conversation ownership.', designRationale: memory },
  'ag-prompts': { designRationale: promptAlias },
  'ag-signoff': { designRationale: modelAlias },
  'ag-monitor': { narration: 'Start a sampled scorer and confirm that it evaluates live requests.', designRationale: monitoring },
  'gaccel-measures': { narration: 'Review five candidate measures with Genie Code. Resolve differences in definitions and grain before writing YAML.', designRationale: corrections['gaccel-measures'].rationale },
  'gaccel-mv': { narration: 'Build the metric view from approved definitions and test the synonyms people use.', designRationale: synonyms },
  'gaccel-agent': { narration: '<span class="hl">Act 2: Genie Agent</span> — attach the metric view, add instructions and examples, then run benchmarks.', designRationale: benchmarks },
  'gaccel-describe': {
    narration: 'Describe what the Genie Agent answers. Add short instructions and reviewed queries that use <code>MEASURE()</code>.',
    designRationale: reconciliation,
    inputOutput: { inputs: ['metric view', 'brief'], outputs: ['configured Genie Agent', 'instructions', 'reviewed SQL examples'] },
  },
  'gaccel-bench': {
    narration: 'Run the benchmark questions. Review misses, refine the agent’s context and test again.',
    designRationale: benchmarks,
    inputOutput: { inputs: ['metric view', 'Genie Agent'], outputs: ['benchmark set', 'reviewed changes', 'pass rate'] },
  },
  'gaccel-activate': {
    narration: '<span class="hl">Act 3: Activate</span> — compare the Genie Agent and AI/BI dashboard on the same metric view and plan the Lakebase app.',
    designRationale: corrections['gaccel-activate'].desc,
    inputOutput: { inputs: ['Genie Agent', 'metric view', 'Gold tables'], outputs: ['dashboard', 'Lakebase app plan'] },
  },
  'gaccel-dash': {
    narration: 'Check a dashboard result against Genie. Identify the Gold tables the app will need for individual record lookups.',
    designRationale: reconciliation,
    inputOutput: { inputs: ['metric view', 'Gold tables'], outputs: ['AI/BI dashboard', 'candidate app tables'] },
  },
  'gaccel-ont': {
    narration: '<span class="hl">Act 4: Unity Ontology</span> — open Discover → Ontology to explore domains, Pages and learned snippets in Ontology Manager.',
    designRationale: ontology,
    inputOutput: { inputs: ['metric view', 'Genie Agent', 'brief'], outputs: ['domain and subdomains', 'Pages', 'measure routing Page'] },
  },
  'gaccel-domain': {
    narration: 'Review the domain and draft Pages that connect common questions to the right metric view and measure.',
    designRationale: `<p>${routing}</p><p>${pages}</p>`,
    inputOutput: { inputs: ['business terms', 'approved measures'], outputs: ['Discover domain', 'reviewed Pages'] },
  },
};

function reviewStep(step: TourStep): TourStep {
  const primary = step.skillIds?.[0];
  if (step.summary && step.narration.includes('Genie Accelerator')) {
    return { ...step, narration: '<strong>Genie Accelerator complete!</strong> You saw how a Genie Agent and dashboard can share a metric view, how Unity Ontology connects questions to measures, and which data a Lakebase app needs.' };
  }
  if (step.activate?.includes('tge-n-root')) {
    return {
      ...step,
      narration: 'Follow a measure from a metric view to a Genie Agent, an AI/BI dashboard and a Page in Unity Ontology.',
      designRationale: 'The Genie Accelerator starts with agreed definitions. Use Genie Code to help draft the metric view, check answers against reviewed SQL and document which measure to use.',
      inputOutput: { inputs: ['source schema or uploaded files', 'design_prd.md'], outputs: ['Genie Agent', 'dashboard', 'Pages', 'Lakebase app plan'] },
    };
  }
  const reviewed = { ...step, ...(primary && tourNotes[primary]) };
  reviewed.narration = currentLabels(reviewed.narration);
  if (reviewed.designRationale) {
    reviewed.designRationale = reviewed.designRationale.includes('pre-computed business metrics')
      ? `Gold tables supply the data for reporting and Genie. ${metricViews}`
      : currentLabels(reviewed.designRationale);
  }
  if (reviewed.tier) reviewed.tier = [reviewed.tier[0], currentLabels(reviewed.tier[1])];
  if (reviewed.inputOutput) {
    reviewed.inputOutput = {
      inputs: reviewed.inputOutput.inputs.map(currentLabels),
      outputs: reviewed.inputOutput.outputs.map(currentLabels),
    };
  }
  return reviewed;
}

export const TOURS = { ...upstreamTours };
for (const id of Object.keys(TOURS) as (keyof typeof TOURS)[]) {
  const tour = upstreamTours[id];
  TOURS[id] = {
    ...tour,
    tree: currentLabels(tour.tree)
      .replace('03-genie-space-patterns', 'Genie Agent Patterns')
      .replace('write the routing page', 'write the measure routing Page'),
    steps: tour.steps.map(reviewStep),
  };
}
