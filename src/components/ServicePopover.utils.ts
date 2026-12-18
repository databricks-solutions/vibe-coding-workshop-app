// Databricks service definitions shared by ServicePopover, TypingText and
// CelebrationOverlay. Kept out of ServicePopover.tsx so that file only exports
// components (react-refresh/only-export-components).

export interface ServiceQuickQuestion {
  label: string;
  question: string;
}

/** One benefit or watch-out: a short plain-English headline plus one sentence on why it matters. */
export interface ServicePoint {
  title: string;
  detail: string;
}

/**
 * Popover copy is written for people new to Databricks: `badge`, `summary`,
 * `useWhen`, `benefits` and `limitations` use plain words with no code, YAML
 * keys or unexplained acronyms. `description` keeps the technical detail for the
 * chat modal header and the LLM system prompt.
 */
export interface ServiceInfo {
  name: string;
  /** One or two plain words shown in the popover header (e.g. 'Semantic layer'). */
  badge?: string;
  /** "What it is": one sentence, max ~25 words. */
  summary: string;
  /** "Use it when": one sentence tied to a real situation. */
  useWhen: string;
  description: string;
  benefits: ServicePoint[];
  limitations: ServicePoint[];
  docUrl: string;
  docLabel: string;
  /** Optional service-specific quick questions shown in the embedded AI chat. */
  quickQuestions?: ServiceQuickQuestion[];
}

// =============================================================================
// SERVICE DATA - All Databricks services & sub-chips (Verified Dec 2026 Docs)
// =============================================================================

export const serviceData: Record<string, ServiceInfo> = {
  databricksApp: {
    name: 'Databricks Apps',
    badge: 'App hosting',
    summary:
      'A serverless way to build, host, and embed custom data and AI web apps directly inside Databricks with no separate infrastructure.',
    useWhen:
      'You want to give business users a custom tool, dashboard, or AI screen on top of your Databricks data and models.',
    description:
      'Host Python or Node.js applications on serverless Databricks compute. Configure app or user authorization for data access, collect telemetry in Unity Catalog, and deploy with Declarative Automation Bundles. Horizontal scaling supports multiple instances behind one URL. Code security scanning (Beta) reports findings on eligible deployments without blocking them.',
    benefits: [
      { title: 'No servers to manage', detail: 'Databricks hosts and runs your Python or Node.js app on serverless compute with no outside infrastructure.' },
      { title: 'Workspace sign-in', detail: 'Users sign in with their workspace account. Configure user authorization separately for queries that should use their data permissions.' },
      { title: 'Direct access to data and AI', detail: 'Connect directly to Lakebase Postgres, Unity Catalog, Genie Agents, and AI models in your workspace.' },
      { title: 'Built-in monitoring and embedding', detail: 'Collect app traces, logs, and metrics in Unity Catalog and embed apps inside external sites.' },
    ],
    limitations: [
      { title: 'Supported runtimes and quotas', detail: 'Apps run on supported Python and Node.js runtimes within per-workspace app and compute limits.' },
      { title: "Local files don't last", detail: 'Requests can reach different instances. Store shared state in Lakebase or Unity Catalog, not on local disks.' },
      { title: 'Review scan findings', detail: 'Code security scanning (Beta) is available in eligible workspaces. A finding does not block deployment.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/dev-tools/databricks-apps/',
    docLabel: 'Databricks Apps Documentation',
    quickQuestions: [
      {
        label: '🔐 How do users sign in to an app?',
        question: 'How do Databricks Apps authenticate users with OAuth on-behalf-of-user authorization and connect to Lakebase Postgres and Unity Catalog?',
      },
      {
        label: '🚀 How do I deploy and monitor my app?',
        question: 'How do I deploy a React + FastAPI Databricks App with Declarative Automation Bundles and enable app telemetry and code security scanning?',
      },
    ],
  },

  lakebase: {
    name: 'Lakebase (PostgreSQL)',
    badge: 'App database',
    summary:
      'A fully managed, autoscaling Postgres database built into Databricks for fast everyday app reads and writes alongside lakehouse data.',
    useWhen:
      'Your app or AI agent needs instant record reads, writes, or state storage rather than bulk analytical queries.',
    description:
      'Fully managed, autoscaling PostgreSQL integrated into the Databricks platform. Separates stateless compute from durable storage with scale-to-zero, instant database branching, point-in-time restore, read replicas, high availability, cross-region disaster recovery, Data API access, Unity Catalog Synced Tables, and storing Postgres changes as Delta tables (Public Preview).',
    benefits: [
      { title: 'Instant responses for apps', detail: 'Designed for low-latency transactional reads and writes with full Postgres compatibility and Data API access.' },
      { title: 'Autoscales and scales to zero', detail: 'Compute grows with demand and suspends automatically when idle to minimize cost.' },
      { title: 'Instant branches and restore', detail: 'Spin up isolated database branches for testing or restore to any point in time within your history window.' },
      { title: 'Connected to your lakehouse', detail: 'Sync curated Unity Catalog tables in for app serving, or store Postgres changes as Delta tables.' },
    ],
    limitations: [
      { title: 'Not built for heavy analytics', detail: 'Use Lakebase for fast operational lookups; run large scans and aggregations in the lakehouse.' },
      { title: 'One catalog per database', detail: 'Each Unity Catalog catalog you register maps to a single Lakebase database, not branched copies.' },
      { title: 'Synced copies are read-only', detail: "Tables synced from Unity Catalog can't be edited in Lakebase; update them at the lakehouse source." },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/oltp/projects/',
    docLabel: 'Lakebase Postgres Documentation',
    quickQuestions: [
      {
        label: '⚡ How does Lakebase connect to the lakehouse?',
        question: 'How do Unity Catalog registration, Synced Tables, and storing Postgres changes as Delta work in Lakebase Postgres?',
      },
      {
        label: '🌿 How do branches, scale-to-zero, and HA work?',
        question: 'How do Lakebase autoscaling, scale-to-zero, instant branches, read replicas, and high availability work in production?',
      },
    ],
  },

  dataIngestion: {
    name: 'Data Ingestion Pipeline',
    badge: 'Data ingestion',
    summary:
      'Connects your Lakebase app database (or external sources) to the lakehouse so operational data can be governed, cleaned, and analyzed.',
    useWhen:
      'Live operational data sits in an app database and you want to govern it in Unity Catalog or feed downstream analytics and AI.',
    description:
      'Register Lakebase Postgres in Unity Catalog for read-only queries alongside lakehouse tables. Registration alone does not copy data. To feed downstream pipelines or keep an audit history, store row-level changes in Delta tables (Public Preview).',
    benefits: [
      { title: 'Unified Unity Catalog governance', detail: 'Register your Lakebase database in Unity Catalog for centralized permissions, lineage, and audit logs.' },
      { title: 'Join live and historical data', detail: 'Query Lakebase tables and lakehouse Delta tables together in a single SQL statement.' },
      { title: 'Keep a change history', detail: 'Store row-level changes as Delta tables (Public Preview) for downstream processing.' },
      { title: 'Automatable as code', detail: 'Provision catalog registration through Catalog Explorer, Python SDK, CLI, Terraform, or Declarative Automation Bundles.' },
    ],
    limitations: [
      { title: 'Registered catalog is read-only', detail: 'You can browse and query registered Lakebase tables from Unity Catalog, not modify them.' },
      { title: 'Needs serverless compute', detail: 'Querying requires a serverless SQL warehouse, serverless compute, or a Lakehouse//RT warehouse (Beta).' },
      { title: 'Branched databases cannot re-register', detail: 'A branch of an already-registered database inherits parent metadata and cannot be registered separately.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/oltp/projects/ltap',
    docLabel: 'Lakebase and Lakehouse Integrations',
    quickQuestions: [
      {
        label: '🔗 How do I bring app data into the lakehouse?',
        question: 'How do I register a Lakebase Postgres database in Unity Catalog and ingest its tables into the Bronze layer?',
      },
      {
        label: '⚠️ What compute and rules apply?',
        question: 'What serverless compute requirements, Lakehouse//RT options, and read-only rules apply to a registered Lakebase catalog?',
      },
    ],
  },

  bronze: {
    name: 'Bronze Layer',
    badge: 'Raw data',
    summary:
      'The first layer of your lakehouse, where source data lands exactly as it arrived before any cleanup or business rules.',
    useWhen:
      'You need a safe, complete historical record of source data that downstream layers can always replay or rebuild from.',
    description:
      'The raw landing zone of the Medallion Lakehouse architecture. Bronze Delta tables capture operational snapshots and append-only streams from cloud storage, message buses, or Lakebase with Change Data Feed (CDF) enabled for downstream incremental processing in Lakeflow.',
    benefits: [
      { title: 'Complete, auditable history', detail: 'Every raw record is preserved in Delta Lake, letting you inspect or replay earlier versions anytime.' },
      { title: 'Tracks every change incrementally', detail: 'Change tracking records inserts, updates, and deletes so Silver pipelines process only new changes.' },
      { title: 'Protects operational systems', detail: 'Analytics and pipelines read from Bronze instead of adding query load to live production apps.' },
      { title: 'Easy recovery from pipeline bugs', detail: 'If downstream business logic changes, you can reprocess Silver and Gold cleanly from Bronze.' },
    ],
    limitations: [
      { title: 'Raw data is messy', detail: 'Expect duplicates, missing values, and source-specific formats; standardize them in Silver.' },
      { title: 'Not for business users or AI', detail: 'Never point Genie Agents or dashboards at Bronze tables; expose curated Gold tables or Metric Views.' },
      { title: 'Storage keeps growing', detail: 'Configure retention and vacuum policies so historical raw files stay within budget.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/lakehouse/medallion',
    docLabel: 'Medallion Architecture Docs',
    quickQuestions: [
      {
        label: '🔄 Why track changes in Bronze?',
        question: 'Why is Change Data Feed (CDF) important on Bronze tables and how do downstream Lakeflow pipelines consume it?',
      },
      {
        label: '⚠️ What should I avoid in Bronze?',
        question: 'What transformations or query patterns should be avoided in the Bronze layer of a medallion architecture?',
      },
    ],
  },

  silver: {
    name: 'Silver Layer',
    badge: 'Cleaned data',
    summary:
      'The second layer of your lakehouse, where raw data is validated, deduplicated, and conformed into clean, trustworthy records.',
    useWhen:
      'You need one reliable record per customer, order, or product before building business metrics and reports.',
    description:
      'Validated, deduplicated, and conformed enterprise data built with Spark Declarative Pipelines on Lakeflow. Silver tables enforce data quality expectations, standardize types and keys, and apply SCD Type 1/2 merges via AUTO CDC.',
    benefits: [
      { title: 'Built-in data quality checks', detail: 'Attach expectations right to each table to warn, drop bad rows, or halt runs on critical violations.' },
      { title: 'Handles duplicates and late data', detail: 'Records arriving twice or out of order are merged automatically into one accurate current view.' },
      { title: 'Flexible history tracking', detail: 'Choose whether to keep only the latest state or preserve a full timeline of how each record changed.' },
      { title: 'Reusable across teams', detail: 'Multiple Gold models, ML features, and pipelines can build on the same trusted Silver entities.' },
    ],
    limitations: [
      { title: 'Not shaped for executive reporting', detail: 'Silver is organized by operational entities, not business KPIs; shape reporting models in Gold.' },
      { title: 'Strict checks can halt pipelines', detail: 'Fail-on-violation expectations will stop updates if an upstream source changes unexpectedly.' },
      { title: 'History tables need filtering', detail: 'Tables that keep change history must be filtered to active rows when querying current state.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/lakehouse/medallion',
    docLabel: 'Medallion Architecture Docs',
    quickQuestions: [
      {
        label: '🛡️ How do quality checks work in Silver?',
        question: 'How do data quality expectations and AUTO CDC flows work when building Silver tables in Spark Declarative Pipelines on Lakeflow?',
      },
      {
        label: '⚠️ What should happen to bad records?',
        question: 'When should I use WARN vs DROP ROW vs FAIL UPDATE for data quality expectations in the Silver layer?',
      },
    ],
  },

  gold: {
    name: 'Gold Layer',
    badge: 'Business-ready',
    summary:
      'The final layer of your lakehouse: clean, business-friendly fact and dimension tables organized around how your company measures itself.',
    useWhen:
      "You're ready to power Metric Views, dashboards, Genie Agents, AI agents, or apps with trusted data.",
    description:
      'Business-ready dimensional models (star and snowflake schemas of fact and dimension tables) and curated aggregates in Unity Catalog. Rich table/column comments, governed tags, certification status, and PK/FK constraints make Gold the foundation for Metric Views, Genie Agents, AI/BI Dashboards, and Lakebase Synced Tables.',
    benefits: [
      { title: 'Organized for business questions', detail: 'Separates measurable events (like sales) from the dimensions that describe them (customers, products, time).' },
      { title: 'Help Genie interpret the data', detail: 'Comments, keys and certification help Genie Agents identify relevant sources. Check the generated SQL and results.' },
      { title: 'Powers every downstream experience', detail: 'Metric Views, AI/BI Dashboards, Genie Agents, and Lakebase Synced Tables all build on Gold.' },
      { title: 'Governed in Unity Catalog', detail: 'Permissions, lineage, tags, and certification apply consistently across every consumer.' },
    ],
    limitations: [
      { title: 'Vague descriptions hurt AI quality', detail: 'Missing or ambiguous column comments cause Genie Agents and analysts to misinterpret fields.' },
      { title: 'Pre-aggregated tables hide detail', detail: 'Keep granular fact tables alongside summaries when users need row-level drilldowns.' },
      { title: 'Schema changes ripple downstream', detail: 'Renaming or dropping Gold columns can break Metric Views, dashboards, and synced app tables.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/lakehouse/medallion',
    docLabel: 'Medallion Architecture Docs',
    quickQuestions: [
      {
        label: '⭐ How should I design Gold tables for metrics?',
        question: 'How should I design Gold fact and dimension tables, PK/FK constraints, and comments to power Unity Catalog Metric Views and Genie Agents?',
      },
      {
        label: '🔄 How do Gold tables reach my app?',
        question: 'What makes a Gold table a good candidate for reverse-ETL into Lakebase via Synced Tables?',
      },
    ],
  },

  sdp: {
    name: 'Spark Declarative Pipelines (SDP)',
    badge: 'Data pipelines',
    summary:
      'A declarative framework on Lakeflow where you describe the tables you want in SQL or Python and Databricks handles ordering and execution.',
    useWhen:
      'You need reliable batch or streaming pipelines across Bronze, Silver, and Gold with built-in quality checks.',
    description:
      'Lakeflow pipelines are built on and interoperable with Apache Spark Declarative Pipelines (`from pyspark import pipelines as dp` or SQL). They extend open-source SDP with AUTO CDC flows, data quality expectations, standalone streaming tables/materialized views, and performance-optimized Databricks Runtime execution across cloud storage and message buses.',
    benefits: [
      { title: 'Describe the result, not the plumbing', detail: 'Define each table in clean SQL or Python; dependencies, retries, and execution order are managed for you.' },
      { title: 'Unified batch and streaming', detail: 'Ingest from cloud storage or message buses and process incrementally with the same declarative syntax.' },
      { title: 'Built-in quality and change capture', detail: 'Attach data quality expectations and automatic change-data merges directly to pipeline flows.' },
      { title: 'Open-source Spark compatible', detail: 'Built on Apache Spark Declarative Pipelines so patterns stay portable and familiar.' },
    ],
    limitations: [
      { title: 'Declarative mindset required', detail: 'You declare target tables and flows rather than writing imperative step-by-step Spark scripts.' },
      { title: 'Lakeflow extensions go beyond OSS', detail: 'Capabilities like AUTO CDC and expectations are Databricks Lakeflow extensions over base OSS Spark.' },
      { title: 'Pick the right table type', detail: 'Streaming tables and materialized views refresh differently; choose based on how source data arrives.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/ldp/',
    docLabel: 'Spark Declarative Pipelines on Lakeflow',
    quickQuestions: [
      {
        label: '🐍 What does a pipeline look like in Python?',
        question: 'How do I write streaming tables, materialized views, expectations, and AUTO CDC flows using `from pyspark import pipelines as dp`?',
      },
      {
        label: '⚖️ Streaming table or materialized view?',
        question: 'When should I use a Streaming Table vs a Materialized View in Spark Declarative Pipelines on Lakeflow?',
      },
    ],
  },

  tvf: {
    name: 'Table-Valued Functions (TVFs)',
    badge: 'Reusable queries',
    summary:
      'Saved SQL queries that accept inputs (like a date range or region) and return a table, governed and reusable in Unity Catalog.',
    useWhen:
      'A caller needs a specific set of rows, such as the top five hotels for a date range, instead of a measure grouped by fields.',
    description:
      'Parameterized SQL functions registered in Unity Catalog (`CREATE FUNCTION ... RETURNS TABLE`) package reusable query logic. Metric views also accept query-time parameters. Choose a table-valued function when the result should be a specific table, such as a ranked list.',
    benefits: [
      { title: 'Complex SQL made simple to call', detail: 'Package multi-step joins or ranking logic behind a clean function name and typed inputs.' },
      { title: 'Governed in Unity Catalog', detail: 'Grant permission to run the function to the users who need it.' },
      { title: 'Reusable in Genie Agents', detail: 'Add an appropriate SQL function as a trusted asset for common questions.' },
      { title: 'Consistent parameterized results', detail: 'Guarantees every caller runs the exact same query logic for the inputs they supply.' },
    ],
    limitations: [
      { title: 'Reach for Metric Views first', detail: 'Use Metric Views for flexible KPIs and slicing; reserve TVFs for logic Metric Views cannot model.' },
      { title: 'Fixed output columns', detail: 'A TVF always returns the same columns, making it less flexible for ad-hoc grouping than a Metric View.' },
      { title: 'Descriptions guide AI usage', detail: 'Clear comments on the function and every parameter are essential so agents pass valid arguments.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/sql/language-manual/sql-ref-syntax-qry-select-tvf',
    docLabel: 'SQL Table-Valued Functions Docs',
    quickQuestions: [
      {
        label: '🤔 When should I use a TVF instead of a Metric View?',
        question: 'When should I create a SQL Table-Valued Function (TVF) instead of using a Unity Catalog Metric View?',
      },
      {
        label: '🛠️ How does Genie use SQL functions?',
        question: 'How do I add a Unity Catalog SQL function as a trusted asset in a Genie Agent and test the results?',
      },
    ],
  },

  metricViews: {
    name: 'Metric Views',
    badge: 'Semantic layer',
    summary:
      'A metric view defines reusable measures and grouping fields in Unity Catalog for SQL, dashboards, Genie Agents and supported business intelligence tools.',
    useWhen:
      'Different teams, BI tools, or AI assistants report conflicting numbers for the same KPI and you want one governed truth.',
    description:
      'Metric views provide modeled knowledge in Unity Ontology. Define fields and measures with `CREATE VIEW ... WITH METRICS LANGUAGE YAML` and query them with `MEASURE()`. Window measures, query-time parameters and publishing to Power BI are generally available. Query-time joins and declared relationships between metric views remain in Beta.',
    benefits: [
      { title: 'Reuse a definition', detail: 'Query the same measure from a dashboard and a Genie Agent. Compare results using the same filters and permissions.' },
      { title: 'Vary the question', detail: 'Use window measures for running totals and parameters for values you choose at query time, such as a discount rate.' },
      { title: 'Speed up common queries', detail: 'Optional materialization precomputes results that the engine can reuse for eligible queries.' },
      { title: 'Publish to Power BI', detail: 'Publish a semantic model that queries the metric view directly. Check which measures can be translated.' },
    ],
    limitations: [
      { title: 'Queried with the MEASURE() function', detail: 'Measures are evaluated through a dedicated SQL function rather than standard column references.' },
      { title: 'Model ratios cleanly', detail: 'Non-additive metrics like profit margin must be defined as composable measure expressions so rollups stay accurate.' },
      { title: 'Some joins are in Beta', detail: 'Query-time joins and declared relationships between metric views are in Beta. Query-time joins bypass materializations.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/uc-semantics/metric-views/',
    docLabel: 'Unity Catalog Metric Views Docs',
    quickQuestions: [
      {
        label: '📐 How do I create, materialize, and query a Metric View?',
        question: 'Show me how to create a Unity Catalog Metric View with YAML, enable materialization, and query it using `MEASURE()`.',
      },
      {
        label: '🔗 How do joins, parameters, and external BI work?',
        question: 'How do star/snowflake joins, metric view parameters, cross-metric-view relationships (Beta), and Power BI/Tableau connections work?',
      },
    ],
  },

  metricViewSynonyms: {
    name: 'Metric View Synonyms',
    badge: 'Agent metadata',
    summary:
      'Business terms, acronyms, and friendly display names attached directly to metrics and fields so Genie and BI tools understand how people talk.',
    useWhen:
      'People ask for the same KPI in multiple ways — like "AOV", "average order value", or "spend per order".',
    description:
      'Define agent metadata (`synonyms`, `display_name`, `format`) on `measures` and `fields` in metric view YAML. Genie Agents import synonyms to help match questions to measures. Display names and formatting are separate settings for supported visualizations.',
    benefits: [
      { title: 'Define terms once', detail: 'Keep shared business terms alongside their measure or field in Unity Catalog.' },
      { title: 'Captures real business phrasing', detail: 'Map acronyms, casual phrases, and legacy report names straight to the right official measure.' },
      { title: 'Test real questions', detail: 'Try different wordings in Genie and check that each one selects the intended measure.' },
      { title: 'Explain exceptions', detail: 'Use a Page in Unity Ontology to explain when two similar terms refer to different measures.' },
    ],
    limitations: [
      { title: 'Choose specific terms', detail: 'Each field or measure supports up to 10 synonyms, each no longer than 255 characters.' },
      { title: 'Define fields explicitly', detail: 'Fields need individual definitions in the YAML to attach per-field synonyms and formatting.' },
      { title: 'Avoid overlapping terms', detail: 'Assigning the same synonym to two different measures creates ambiguity for Genie.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/uc-semantics/agent-metadata',
    docLabel: 'Agent Metadata in Metric Views',
    quickQuestions: [
      {
        label: '🏷️ How do I choose effective synonyms and formatting?',
        question: 'What are best practices for authoring `synonyms`, `display_name`, and formatting rules in Metric View YAML for Genie accuracy?',
      },
      {
        label: '🔍 Why store synonyms on the Metric View?',
        question: 'Why is defining agent metadata in Unity Catalog Metric View YAML better than only adding instructions inside a single Genie Agent?',
      },
    ],
  },

  genieSpaces: {
    name: 'Genie Agents',
    badge: 'Ask in plain English',
    summary:
      'Domain-specific natural-language chat agents where business users ask questions of Unity Catalog data and get SQL, tables, and charts.',
    useWhen:
      'Business teams need self-service answers from governed data, files, or external tools without writing SQL.',
    description:
      'Genie Agents answer questions about curated data, files and tools. Authors configure sources, examples and instructions, then test with benchmarks. Users can ask questions through Genie One. Builders can use Genie Code to help configure the agent. Connecting other Genie Agents as subagents is in Beta.',
    benefits: [
      { title: 'Respect data permissions', detail: 'Sharing a Genie Agent does not grant users access to the underlying Unity Catalog data.' },
      { title: 'Combines structured data and files', detail: 'Query Unity Catalog Metric Views and tables alongside unstructured files in Volumes or local CSV/Excel uploads.' },
      { title: 'Connect specialist tools', detail: 'Extend an agent with external tools or add other Genie Agents as subagents (Beta).' },
      { title: 'Improves measurably with tuning', detail: 'Use verified answers, instructions, and automated benchmarks to monitor and raise response accuracy.' },
    ],
    limitations: [
      { title: 'Scope each agent to a domain', detail: 'Focused datasets outperform sprawling ones; use Genie One or subagents (Beta) to span multiple domains.' },
      { title: 'Accuracy depends on curation', detail: 'Clear Metric Views, column descriptions, and concise instructions drive reliable SQL generation.' },
      { title: 'Embed and API usage needs planning', detail: 'Embedding in external apps or calling the Conversation API requires proper auth and quota planning.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/genie-agents/',
    docLabel: 'Genie Agents Documentation',
    quickQuestions: [
      {
        label: '🎯 How do Genie Agents, Genie One, and Genie Code differ?',
        question: 'What is the difference between Genie Agents, Genie One, and Genie Code, and when should I use subagents or MCP tools?',
      },
      {
        label: '📊 How do I tune and benchmark a Genie Agent?',
        question: 'What are the best practices for curating a Genie Agent with Metric Views, instructions, verified queries, and benchmarks?',
      },
    ],
  },

  genieAgent: {
    name: 'Genie Agent',
    badge: 'Curated agent',
    summary:
      'A focused Genie Agent that uses a reviewed metric view to answer business questions in plain language.',
    useWhen:
      'You need a production-grade conversational analytics agent people can trust for real business decisions.',
    description:
      'This workshop starts with one Unity Catalog metric view, concise instructions and reviewed `MEASURE()` examples. A Genie Agent can also use other sources. In Chat or Agent mode, a judge evaluates each benchmark response as a whole against the question and any reference SQL or evaluation note.',
    benefits: [
      { title: 'Reuse a shared measure', detail: 'Give the agent and dashboard the same definition, then check the grouping, filters and result.' },
      { title: 'Show how to answer', detail: 'In Chat mode, using an exact parameterized example query can produce a verified answer.' },
      { title: 'Test common questions', detail: 'Compare responses with a reviewed query, an evaluation note or both.' },
      { title: 'Ready for dashboards and apps', detail: 'Publish alongside AI/BI Dashboards or embed inside external apps using the Conversation API.' },
    ],
    limitations: [
      { title: 'Each benchmark starts fresh', detail: 'State the period and measure in the question. Review the result as well as the judge’s rating.' },
      { title: 'Keep instructions concise', detail: 'Bloated or contradictory instructions lower accuracy; keep general rules short and push definitions to Unity Catalog.' },
      { title: 'Tune iteratively as questions evolve', detail: 'Review real user questions and feedback regularly to close terminology gaps.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/genie-agents/monitor',
    docLabel: 'Test and Monitor a Genie Agent',
    quickQuestions: [
      {
        label: '🔁 How do I benchmark and optimize a Genie Agent?',
        question: 'How do I create SQL benchmarks with `MEASURE()` queries and iteratively tune a Genie Agent to high accuracy?',
      },
      {
        label: '📏 What belongs in instructions vs Unity Catalog?',
        question: 'What guidance belongs in Genie Agent instructions versus on Unity Catalog Metric Views and Discover Pages?',
      },
    ],
  },

  discoverOntology: {
    name: 'Unity Ontology',
    badge: 'Business context',
    summary:
      'Shared business context for AI agents, combining governed definitions with snippets learned from data assets and usage.',
    useWhen:
      'Teams use “revenue” differently and you want agents to find the right definition, measure and source.',
    description:
      'Unity Ontology is generally available. Modeled knowledge includes metric views, domains, Pages, certification and curated Genie Agents. Learned snippets come from assets and usage, including dashboards and SQL queries. Genie One and Genie Code use this context automatically. Other agents can retrieve context and save draft Pages through Unity Ontology MCP tools using the caller’s permissions.',
    benefits: [
      { title: 'Explain important measures', detail: 'Define calculations in metric views and explain business terms on Pages. Curated definitions generally outrank learned snippets.' },
      { title: 'Share context across agents', detail: 'Genie One and Genie Code use Unity Ontology automatically. Other agents can connect through the Model Context Protocol (MCP).' },
      { title: 'Explore by domain', detail: 'Open Discover → Ontology to see Pages, metric views, Genie Agents and learned snippets in Ontology Manager.' },
      { title: 'Review domain health', detail: 'Compare how often Genie One retrieves and cites a domain over 30 days. Check the Review queue for suggested improvements.' },
    ],
    limitations: [
      { title: 'Check the source', detail: 'You cannot edit learned snippets directly. Correct the source or publish a governed definition, then check the answer.' },
      { title: 'Review drafts', detail: 'Agents can propose draft Pages through MCP. A Page manager or curator reviews and publishes them.' },
      { title: 'External content differs', detail: 'Unity Search can add indexed documents to Genie One. Genie Code does not use Unity Search content.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/unity-ontology/',
    docLabel: 'Unity Ontology Documentation',
    quickQuestions: [
      {
        label: '🧭 How do Domains, Pages, and Metric Views fit together?',
        question: 'How does Unity Ontology combine governed metric views, domains, Pages and curated Genie Agents with learned snippets?',
      },
      {
        label: '🩺 How can I check domain health?',
        question: 'How do I use Discover → Ontology to review suggestions, compare retrievals and citations, and improve a definition in Ontology Manager?',
      },
    ],
  },

  discoverDomains: {
    name: 'Discover Domains',
    badge: 'Business areas',
    summary:
      'Business-aligned areas and nested subdomains (up to 5 levels deep) that organize tables, Metric Views, dashboards, Genie Agents, and Pages.',
    useWhen:
      "People struggle to find data because it's organized by technical schemas instead of business areas like Finance or Sales.",
    description:
      'Discover and domains are generally available. Domains organize assets by business area using governed tags. Use Discover → Browse to find assets or Discover → Ontology to explore the knowledge in a domain. Manage structure using the Domains REST API (Public Preview) or Terraform (`databricks_domain`).',
    benefits: [
      { title: 'Nest up to five levels deep', detail: 'Model rich business taxonomies like Sales > Europe > France with one top-level domain and up to four subdomain levels.' },
      { title: 'Built on governed tags', detail: 'Tagging a catalog or schema automatically brings its tables into the domain, and one asset can belong to multiple domains.' },
      { title: 'Custom curated landing pages', detail: 'Curators can organize custom manual or query-driven sections and pin priority assets at the top.' },
      { title: 'Automate domain setup', detail: 'Teams can manage domain structure with Terraform or the Domains REST API (Public Preview).' },
    ],
    limitations: [
      { title: 'Requires curator permissions', detail: 'Creating or publishing domains requires `MANAGE DISCOVER` at the account level or `MANAGE DOMAIN` on a parent.' },
      { title: 'API/Terraform cover structure, not layout', detail: 'Custom Discover page sections and domain display names must be edited in the UI, not via REST API or Terraform.' },
      { title: 'CSP workspaces need Discover enabled', detail: 'On Compliance Security Profile workspaces, a workspace admin must enable the Discover Page first.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/uc-semantics/domains',
    docLabel: 'Discover Domains & Subdomains Docs',
    quickQuestions: [
      {
        label: '🗂️ How do 5-level subdomains and governed tags work?',
        question: 'How do governed tags (`{parentDomainTag}/{subdomainName}`), 5-level subdomain nesting, and catalog tag inheritance work in Discover Domains?',
      },
      {
        label: '⚙️ Can I automate domains with API or Terraform?',
        question: 'How do I manage domains with the Domains REST API (Public Preview) or Terraform `databricks_domain`, and when is `MANAGE DISCOVER` required?',
      },
    ],
  },

  discoverPages: {
    name: 'Discover Pages',
    badge: 'Official definitions',
    summary:
      'Governed definitions of business terms, organized by domain in Discover, that Genie One can use and cite in answers.',
    useWhen:
      'You want everyone — and Genie One — to use the exact same official definition for terms like "net revenue" or "active customer".',
    description:
      'Pages are generally available. Define business concepts in a Discover domain with synonyms, sources, and links to related assets. Draft manually or with Genie Code, or save a draft through Unity Ontology MCP tools. Page managers with `MANAGE PAGES` on the domain and curators can publish. The Pages REST API supports programmatic management.',
    benefits: [
      { title: 'Trace an answer', detail: 'Genie One prioritizes published definitions over inferred context. Check the cited Page to verify which definition it used.' },
      { title: 'Author manually or bulk-import with AI', detail: 'Use Genie Code to draft individual Pages or bulk-import definitions from docs, links, and MCP connections.' },
      { title: 'Built-in collaboration and certification', detail: 'Consumers can comment and suggest edits, while curators publish, certify, or deprecate Pages.' },
      { title: 'Manage Pages in bulk', detail: 'Teams can create and update definitions programmatically with the Pages REST API.' },
    ],
    limitations: [
      { title: 'Review before publishing', detail: 'Only the Page owner can use a draft in Genie One conversations. Check who can publish with Manage Pages in the domain.' },
      { title: 'No customer-managed encryption keys', detail: 'Pages use Databricks-managed keys and replicate globally; do not include PII or regulated data.' },
      { title: 'Choose the right scope', detail: 'Use a Page for a business concept. For documentation about one table, consider a Unity Catalog wiki (Beta).' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/uc-semantics/pages',
    docLabel: 'Discover Pages Documentation',
    quickQuestions: [
      {
        label: '📥 How does Genie Code bulk import for Pages work?',
        question: 'How do I use Genie Code to bulk import Discover Pages from existing docs, links, or MCP connections and publish them cleanly?',
      },
      {
        label: '🤖 How does Genie One use and cite Pages?',
        question: 'How does Genie One prioritize published vs draft Discover Pages over learned knowledge, and how do Pages REST API permissions work?',
      },
    ],
  },

  discoverRouting: {
    name: 'Measure Routing Page',
    badge: 'Question routing',
    summary:
      'A workshop pattern for linking common questions to specific measures in a governed metric view.',
    useWhen:
      'Genie picks the wrong table or metric because teams use different acronyms, informal terms, or legacy report names.',
    description:
      'A routing Page in Unity Ontology is a workshop convention, not a routing rule. Link the source metric view, name the measure, and explain when to use it. For example, “revenue per available room” points to `MEASURE(revpar)` on `travel.gold.hotel_metrics`, not total room revenue.',
    benefits: [
      { title: 'Name the measure', detail: 'Pair “revenue per available room” with the RevPAR measure and link its source metric view.' },
      { title: 'Clarify similar terms', detail: 'Explain when to rank hotels by revenue per room instead of total revenue.' },
      { title: 'Capture familiar wording', detail: 'Include common abbreviations and old report names that people still use.' },
      { title: 'Keep the formula in one place', detail: 'The Page explains when to use the measure. The metric view defines the calculation.' },
    ],
    limitations: [
      { title: 'Needs upkeep as metrics grow', detail: 'Update the routing Page whenever new Metric Views or KPIs are published.' },
      { title: 'Guidance, not a guarantee', detail: 'Review the draft, publish for the intended audience and check the selected measure and results in Genie One.' },
      { title: 'Complements Metric View synonyms', detail: 'Keep synonyms on your Metric Views as well — routing Pages and synonyms reinforce each other.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/uc-semantics/pages',
    docLabel: 'Discover Pages & Routing Docs',
    quickQuestions: [
      {
        label: '🗺️ What does a routing Page look like?',
        question: 'Show me a sample routing Page with question phrasings, a linked metric view, named measures and an example of when to ask for clarification.',
      },
      {
        label: '💡 Why pair routing Pages with Metric View synonyms?',
        question: 'How do routing Pages and metric view synonyms help Genie One select a measure, and how do I check the result?',
      },
    ],
  },

  syncedTables: {
    name: 'Synced Tables',
    badge: 'Data to apps',
    summary:
      'Managed pipelines that copy curated lakehouse data into Lakebase Postgres for fast application lookups.',
    useWhen:
      'Your operational app needs to display curated lakehouse analytics (like customer scores or KPIs) alongside live app records.',
    description:
      'Managed Lakeflow pipelines copy supported Unity Catalog sources into Lakebase Postgres in Snapshot, Triggered or Continuous mode. Supported sources include Delta and Iceberg tables, views and materialized views. This workshop syncs Gold tables for app lookups and queries metric views for analytics.',
    benefits: [
      { title: 'Three flexible sync modes', detail: 'Run one-time Snapshots, scheduled Triggered updates, or near-real-time Continuous syncs.' },
      { title: 'Zero custom ETL scripts', detail: 'Databricks manages the sync pipeline, scheduling, and schema alignment automatically.' },
      { title: 'Join live and analytical data fast', detail: 'Apps query synced analytics alongside their own transactional Postgres tables in one low-latency query.' },
      { title: 'Governed end to end', detail: 'Source tables stay governed in Unity Catalog with full lineage into the Lakebase target.' },
    ],
    limitations: [
      { title: 'Choose rows for the app', detail: 'This workshop syncs the Gold tables behind the metric view so the app can look up individual records.' },
      { title: 'Check incremental sync requirements', detail: 'Triggered and Continuous modes need a change feed. Eligible sources can use automatic change data feed.' },
      { title: 'Read-only in Lakebase', detail: "Synced tables cannot be modified in Postgres; update them in the lakehouse. Max 20 synced tables per source table." },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/oltp/projects/sync-tables',
    docLabel: 'Lakebase Synced Tables Documentation',
    quickQuestions: [
      {
        label: '🔄 Which sync mode should I choose?',
        question: 'How do I choose between Snapshot, Triggered, and Continuous sync modes for Lakebase Synced Tables, and when is CDF required?',
      },
      {
        label: '⚠️ Which sources should the app sync?',
        question: 'Why does this workshop sync Gold tables to Lakebase and keep measure calculations in the metric view?',
      },
    ],
  },

  aiBIDashboards: {
    name: 'AI/BI Dashboards',
    badge: 'Dashboards',
    summary:
      'Interactive dashboards built into Databricks that you can share with authorized viewers across your account.',
    useWhen:
      'You want to share live visual KPIs, scheduled reports, and Genie follow-ups across your organization without extra BI licenses.',
    description:
      'Native serverless dashboards (`.lvdash.json`) featuring AI-assisted authoring, custom calculations & level-of-detail expressions, cross-filtering and drill-through, account-level sharing (even for users without workspace access), email/Slack subscriptions, iframe embedding, bundled Genie Agents, Git version control, and Declarative Automation Bundles deployment.',
    benefits: [
      { title: 'Share across your whole account', detail: 'Publish to anyone registered in your Databricks account — even without workspace access — with no per-viewer fees.' },
      { title: 'Reuse metric view measures', detail: 'Charts can query the same measures as Genie Agents. Compare dates, filters, grouping and permissions when totals differ.' },
      { title: 'AI authoring, custom math, and Genie', detail: 'Build charts with AI help, add custom level-of-detail calculations, and publish a Genie Agent alongside the dashboard.' },
      { title: 'Schedules, subscriptions, and embedding', detail: 'Automate email/Slack digests, embed dashboards via iframes, and deploy via Declarative Automation Bundles.' },
    ],
    limitations: [
      { title: 'Pair Metric Views with detail tables', detail: 'Use Metric Views for headline KPIs and Gold tables when widgets need row-level detail lists.' },
      { title: 'Distinguish dashboard types', detail: 'A dashboard created as an artifact in Genie One (Beta) is different from the AI/BI dashboard in this workshop.' },
      { title: 'Plan refresh and caching', detail: 'Configure scheduled refreshes and dataset caching thoughtfully for large dashboards.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/dashboards/',
    docLabel: 'AI/BI Dashboards Documentation',
    quickQuestions: [
      {
        label: '📊 How do dashboards work with Metric Views and Genie?',
        question: 'How should I combine Metric Views (`MEASURE()`), Gold detail datasets, custom calculations, and embedded Genie Agents in an AI/BI Dashboard?',
      },
      {
        label: '📦 How do I deploy and share dashboards?',
        question: 'How do I deploy an AI/BI Dashboard with Declarative Automation Bundles, share at the account level, or set up email/Slack subscriptions?',
      },
    ],
  },

  agents: {
    name: 'Agent Bricks (Databricks Agents)',
    badge: 'AI agents',
    summary:
      'Databricks’ end-to-end developer platform for building, running, evaluating, and governing production AI agents on your company data.',
    useWhen:
      'You want a reliable AI agent that reasons over your data, runs code safely, calls tools, and scales in production.',
    description:
      'Agent Bricks is the Databricks agent developer platform. Build with any framework or harness, host stateful/stateless agents on Agent Runtime with durable crash-recovery execution (`DurableAgentServer` / AgentKit), run agent-written code safely in Databricks Sandbox, connect models via Unity Gateway, enrich context with Lakebase memory, MCP servers, Genie One MCP, and AI Search, and observe quality with MLflow Tracing & Evaluation.',
    benefits: [
      { title: 'Durable production runtime', detail: 'Host any agent framework on Agent Runtime with durable execution so long runs survive restarts and crashes.' },
      { title: 'Safe code execution and governed tools', detail: 'Agents run code inside isolated Databricks Sandboxes and connect to Unity Catalog data, Genie One MCP, and AI Search.' },
      { title: 'Optional memory and sessions', detail: 'Lakebase-backed managed memory and sessions (Beta) can retain preferences and resume a conversation.' },
      { title: 'Unified governance and tracing', detail: 'Unity Gateway enforces model/MCP guardrails and rate limits while MLflow Tracing records every step in Unity Catalog.' },
    ],
    limitations: [
      { title: 'Tool clarity drives accuracy', detail: 'Agents choose tools from their schemas and descriptions; vague tool definitions lead to misrouted calls.' },
      { title: 'Multi-step loops add latency and cost', detail: 'Each reasoning turn and tool call increases response time and model token spend.' },
      { title: 'Configure user-scoped access explicitly', detail: 'Ensure on-behalf-of-user permissions and Unity Gateway policies are set before production rollout.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/agents/',
    docLabel: 'Agent Bricks & Agent Development Docs',
    quickQuestions: [
      {
        label: '🧱 What are the core pieces of Agent Bricks?',
        question: 'How do Agent Runtime, DurableAgentServer, Databricks Sandbox, Unity Gateway, and Lakebase agent memory fit together in Agent Bricks?',
      },
      {
        label: '🛡️ How do I govern and query deployed agents?',
        question: 'How do I govern models and MCP servers with Unity Gateway and call deployed agents via the Responses API or SQL?',
      },
    ],
  },

  agentFramework: {
    name: 'Agent Runtime & Framework',
    badge: 'Build agents',
    summary:
      'The coding and hosting stack for authoring agents in any Python framework, scaffolding with Agent Bricks CLI, and serving durable runs.',
    useWhen:
      "You're ready to write custom agent code locally (or with a coding agent) and deploy it to managed Databricks compute.",
    description:
      'Develop agents locally with the Agent Bricks CLI using any framework or harness (LangGraph, OpenAI Agents SDK, custom Python, `ResponsesAgent`). Serve synchronous, streaming, and background runs with crash recovery via `DurableAgentServer` on Agent Runtime, connect frontier or open models through Unity Gateway with one API, and trace every step in MLflow.',
    benefits: [
      { title: 'Choose your framework', detail: 'Use LangGraph, OpenAI Agents SDK or custom Python. The Agent Bricks CLI (Beta) can scaffold a project.' },
      { title: 'Crash-resilient durable serving', detail: 'Run synchronous, streaming, or long-running background agent jobs that recover cleanly from restarts.' },
      { title: 'Swap models without changing code', detail: 'Call frontier and open models through Unity Gateway using one unified API.' },
      { title: 'Query via API, Responses API, or SQL', detail: 'Invoke deployed agents from apps, services, or directly from SQL queries.' },
    ],
    limitations: [
      { title: 'Requires Python engineering comfort', detail: 'Custom agent architectures and streaming servers require solid Python development skills.' },
      { title: 'Reasoning depends on model selection', detail: 'Tool-calling reliability and latency vary significantly across frontier and open models.' },
      { title: 'Stateful memory must be wired in', detail: 'Enable Lakebase-backed agent memory and sessions if your agent needs continuity across turns.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/agents/quickstart',
    docLabel: 'Develop & Deploy Agents on Databricks',
    quickQuestions: [
      {
        label: '🧱 How do Agent Bricks CLI and DurableAgentServer work?',
        question: 'How do I scaffold a local agent with Agent Bricks CLI, serve it with `DurableAgentServer`, and deploy it to Agent Runtime?',
      },
      {
        label: '🔌 How do I switch models with Unity Gateway?',
        question: 'How does Unity Gateway let my agent call frontier and open models with one API and enforce rate limits and guardrails?',
      },
    ],
  },

  toolsMcp: {
    name: 'Tools & MCP',
    badge: 'Agent tools',
    summary:
      'The open Model Context Protocol (MCP) standard for plugging governed data, Genie One, search, and external apps into AI agents.',
    useWhen:
      'Your agent needs to query governed data, search documents, call business tools, or connect to external SaaS apps.',
    description:
      'Connect agents through Model Context Protocol (MCP) services in Unity Gateway. The Genie One MCP server (`system.ai.genie_one_mcp`) includes Unity Ontology tools to search snippets, read Pages and, where permitted, save a draft Page for human review. Calls run with the caller’s permissions. External services and custom servers hosted on Databricks Apps are also supported.',
    benefits: [
      { title: 'One open standard across frameworks', detail: 'Discover and invoke tools consistently whether your agent runs in Agent Bricks, Genie, or an IDE.' },
      { title: 'Reuse governed business context', detail: 'Through the Genie One MCP server, agents can retrieve Unity Ontology context and suggest draft Pages for review.' },
      { title: 'Governed by Unity Gateway', detail: 'Apply centralized permissions, rate limits, usage tracking, and guardrails across MCP servers and skills.' },
      { title: 'Respects each user’s permissions', detail: 'On-behalf-of-user OAuth ensures tools only access data the signed-in user is allowed to see.' },
    ],
    limitations: [
      { title: 'External services need OAuth setup', detail: 'Third-party MCP connections require configuring secure credentials and workspace network access.' },
      { title: 'Custom MCP servers are apps to maintain', detail: 'Hosting custom business logic as an MCP server means deploying and maintaining a Databricks App.' },
      { title: 'Too many tools hurt selection', detail: 'Expose only the focused tools each agent needs so prompts stay lean and tool choice stays sharp.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/agents/mcp-tools/',
    docLabel: 'MCP Servers & Agent Tools Docs',
    quickQuestions: [
      {
        label: '🔌 Which MCP server type should I choose?',
        question: 'When should I use Databricks-managed MCP (including Genie One MCP), External MCP, or a Custom MCP server on Databricks Apps?',
      },
      {
        label: '🔐 How does Unity Gateway govern MCP tools?',
        question: 'How do Unity Gateway and on-behalf-of-user OAuth govern MCP server access, permissions, and usage tracking?',
      },
    ],
  },

  lakebaseMemory: {
    name: 'Lakebase Memory & Sessions',
    badge: 'Agent memory · Beta',
    summary:
      'Managed short-term session state and long-term memory backed by Lakebase so agents remember conversations and user context.',
    useWhen:
      'Your agent needs to keep multi-turn conversation state or recall learned facts across sessions to personalize answers.',
    description:
      'Managed agent memory and sessions (Beta) use Lakebase. A session stores conversation state; independent memory entries can persist across sessions. For managed memory stores created after December 8, 2026, memory history can trace new entries to a session, API request or memory pipeline run.',
    benefits: [
      { title: 'Multi-turn conversation continuity', detail: 'Saves session state cleanly so users can pick up complex conversations right where they left off.' },
      { title: 'Learns and recalls across sessions', detail: 'Stores user preferences and key facts so agents personalize future answers without re-asking.' },
      { title: 'Reduces token costs', detail: 'Recalling compact learned memories avoids re-stuffing long historical transcripts into every prompt.' },
      { title: 'Trace a changed preference', detail: 'On eligible stores, memory history shows how an entry changed and where the update came from.' },
    ],
    limitations: [
      { title: 'Enable the preview first', detail: 'A workspace admin must turn on Agent Memory Sessions. The workshop’s own Lakebase state is separate.' },
      { title: 'Set retention policies', detail: 'Define cleanup rules for old sessions and memories so stored state stays tidy and compliant.' },
      { title: 'Size connections for concurrency', detail: 'Use proper connection pooling and autoscaling settings when many users chat simultaneously.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/agents/custom-agents/stateful-agents',
    docLabel: 'Agent Memory and Sessions',
    quickQuestions: [
      {
        label: '🧠 Short-term sessions vs long-term memory?',
        question: 'How do `session_id` and `actor_id` relate to managed sessions and long-term memory stores backed by Lakebase?',
      },
      {
        label: '⚡ How do I scale memory for many concurrent users?',
        question: 'What are best practices for connection pooling, retention policies, and Lakebase autoscaling for production agent memory?',
      },
    ],
  },

  mlflowPromptRegistry: {
    name: 'Prompt Registry',
    badge: 'Prompt versions · Beta',
    summary:
      'Git-style version control for AI prompts in Unity Catalog so you can test, compare, and roll back prompt changes without redeploying code.',
    useWhen:
      "You're iterating on agent instructions and want to benchmark prompt versions before promoting them to production.",
    description:
      'MLflow 3 Prompt Registry (Beta) provides versioned prompt templates governed in Unity Catalog (`mlflow.genai.register_prompt` / `load_prompt`) with mutable aliases (`@staging`, `@production`). Pair prompt versions directly with Unity Catalog evaluation datasets and `mlflow.genai.evaluate()` to compare pass rates before switching live traffic.',
    benefits: [
      { title: 'Full version history with commit notes', detail: 'Every prompt edit is tracked in Unity Catalog so you can audit changes and compare versions side by side.' },
      { title: 'Update prompts without redeploying', detail: 'Move an alias to an approved version. Consumers see the change when they next resolve that alias.' },
      { title: 'Side-by-side evaluation comparisons', detail: 'Run the exact same evaluation dataset and judges across prompt versions to pick the winner objectively.' },
      { title: 'Governed in Unity Catalog', detail: 'Prompts inherit catalog and schema privileges alongside the datasets and models they power.' },
    ],
    limitations: [
      { title: 'Beta feature requiring MLflow 3.1+', detail: 'Requires MLflow 3.1.0+ and `CREATE FUNCTION`, `EXECUTE`, and `MANAGE` privileges on the target schema.' },
      { title: 'Check which version is live', detail: 'A cached or pinned version may stay in use. Verify the loaded version on a fresh trace.' },
      { title: 'Keep template variables compatible', detail: 'Placeholder names in updated prompt templates must keep matching the arguments your agent passes.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/mlflow3/genai/prompt-version-mgmt/prompt-registry/',
    docLabel: 'MLflow 3 Prompt Registry Docs',
    quickQuestions: [
      {
        label: '🏷️ How do I register and promote a prompt?',
        question: 'How do I register a prompt in MLflow 3 Prompt Registry, test versions with `mlflow.genai.evaluate()`, and promote with aliases?',
      },
      {
        label: '🔄 How do I compare two prompt versions?',
        question: 'How do I build a Unity Catalog evaluation dataset and boolean `make_judge` scorer to compare two Prompt Registry versions?',
      },
    ],
  },

  mlflowEval: {
    name: 'MLflow Evaluation & Tracing',
    badge: 'Quality testing',
    summary:
      'Automated quality tests and step-by-step traces for AI agents using built-in AI judges, custom pass/fail scorers, and expert review.',
    useWhen:
      'You want objective proof an agent is accurate, grounded, and safe before shipping a model, tool, or prompt change.',
    description:
      'Comprehensive GenAI observability and evaluation in MLflow 3. Record every agent step with MLflow Tracing (storable and governable at scale in Unity Catalog), curate repeatable evaluation datasets, and run `mlflow.genai.evaluate()` with built-in judges (`Correctness`, `Safety`, `RetrievalGroundedness`), custom pass/fail judges (`make_judge` with `feedback_value_type=bool`), code scorers, and SME feedback.',
    benefits: [
      { title: 'Repeatable evaluation datasets', detail: 'Save test cases and expected facts in Unity Catalog so every agent version is judged fairly.' },
      { title: 'Built-in and custom pass/fail judges', detail: 'Combine built-in correctness and safety judges with custom boolean rules tailored to your business.' },
      { title: 'Step-by-step trace debugging', detail: 'MLflow Tracing captures every prompt, retrieval, and tool call so you see the exact root cause of failures.' },
      { title: 'Human expert feedback loop', detail: 'Collect domain expert sign-off on real traces alongside automated scores before promoting to production.' },
    ],
    limitations: [
      { title: 'LLM judges consume model calls', detail: 'Automated AI judging adds token cost and runtime to every evaluation sweep.' },
      { title: 'Datasets need continuous curation', detail: 'Add newly discovered production edge cases over time so tests stay representative.' },
      { title: 'Ambiguous criteria yield noisy scores', detail: 'Write crisp boolean pass/fail judge instructions for reliable version-to-version comparisons.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/mlflow3/genai/eval-monitor/concepts/judges',
    docLabel: 'MLflow 3 Evaluation & Judges Docs',
    quickQuestions: [
      {
        label: '⚖️ Built-in judges vs make_judge vs code scorers?',
        question: 'When should I use built-in MLflow 3 judges (`Correctness`, `Safety`), custom boolean `make_judge`, or Python `@scorer` functions?',
      },
      {
        label: '🔍 How do Unity Catalog traces help debugging?',
        question: 'How do MLflow Tracing in Unity Catalog and SME feedback help diagnose agent tool-calling or grounding failures?',
      },
    ],
  },

  mlflowMonitoring: {
    name: 'Production Monitoring',
    badge: 'Live quality · Beta',
    summary:
      'Continuously monitors live agent traces in the background using your MLflow scorers and multi-turn judges at a configurable sample rate.',
    useWhen:
      'Your agent is serving real users and you want to catch quality, safety, or conversation drift before users complain.',
    description:
      'MLflow 3 Production Monitoring (Beta) runs scheduled scorers (built-in judges, custom `@scorer` functions, and multi-turn conversation judges) against incoming agent traces using `scorer.register()` and `.start(sampling_config=ScorerSamplingConfig(sample_rate=..., filter_string=...))`. Supports Unity Catalog trace tables via `set_databricks_monitoring_sql_warehouse_id()` and feeds monitoring dashboards.',
    benefits: [
      { title: 'Reuse dev scorers in production', detail: 'Run the exact same built-in judges, custom scorers, and multi-turn conversation judges on live traffic.' },
      { title: 'Flexible sampling and trace filtering', detail: 'Set `sample_rate` (e.g. 100% for safety, 5–20% for heavy judges) and filter traces by status or time.' },
      { title: 'Evaluates full multi-turn conversations', detail: 'Multi-turn judges assess entire user sessions and attach feedback directly to session traces.' },
      { title: 'Built-in quality trend dashboards', detail: 'Track live pass rates and inspect individual flagged traces in your MLflow experiment.' },
    ],
    limitations: [
      { title: 'Up to 20 scorers per experiment', detail: 'Each MLflow experiment supports at most 20 active scheduled scorers at one time.' },
      { title: 'UC traces need a SQL warehouse tag', detail: 'When storing traces in Unity Catalog, configure a SQL warehouse ID on the experiment before starting scorers.' },
      { title: 'Background lag and serialization rules', detail: 'Allow 15–20 minutes for initial results; custom `@scorer` functions must inline imports and register from a notebook.' },
    ],
    docUrl: 'https://docs.databricks.com/aws/en/mlflow3/genai/eval-monitor/production-monitoring',
    docLabel: 'MLflow 3 Production Monitoring Docs',
    quickQuestions: [
      {
        label: '📈 How do I schedule scorers on live traces?',
        question: 'How do I configure `set_databricks_monitoring_sql_warehouse_id()` and register/start MLflow 3 production scorers with `ScorerSamplingConfig`?',
      },
      {
        label: '⚠️ What serialization and sampling rules apply?',
        question: 'What are the best practices for `sample_rate`, `filter_string`, multi-turn judges, and custom `@scorer` serialization in production monitoring?',
      },
    ],
  },
};

export type ServiceKey = keyof typeof serviceData;
