import type { LessonGuide } from './types';

export const appLessons: Record<string, LessonGuide> = {
  skills: {
    title: 'Agent skills in Genie Code',
    outcome: 'Turn a recurring task into a skill that Genie Code can find, follow and verify.',
    level: 'Beginner',
    audience: 'Workshop participants and teams sharing repeatable coding tasks',
    prerequisites: 'Bring one task you can describe and one example of a correct result.',
    related: [],
    aliases: ['Agent Skills Pattern', 'SKILL.md', 'AGENTS.md', 'skill navigator', 'create a skill', 'skill discovery'],
    sections: [
      {
        title: 'Give the skill a specific job',
        body: `<p>Use a standing instruction for a rule that applies to every conversation. Use a skill for a procedure that matters only sometimes, such as checking whether a bookings table really has one row per booking.</p>
          <p>Give the skill its own folder and a <code>SKILL.md</code> file. Start with YAML between two <code>---</code> lines. The required <code>name</code> identifies the skill; the <code>description</code> tells Genie Code when to use it. In the Markdown below, list the inputs, steps, evidence to return and reasons to stop. Link longer examples by relative path.</p>`,
      },
      {
        title: 'Find the right instructions',
        body: `<p>Genie Code matches your request against skill descriptions. You can also mention a skill with <code>@</code>. In Customizations → Skills, check that the intended personal or workspace skill is available. After editing a skill, start a new chat to pick up the changes.</p>
          <p>Personal skills normally live under <code>/Users/{username}/.assistant/skills/</code>. You can also register a parent folder containing skill subfolders, including one in a Git folder. Select the parent, not the folder containing <code>SKILL.md</code> itself. Follow the workshop setup if it prepares a separate copy for you.</p>`,
      },
      {
        title: 'Follow the workshop handoff',
        body: `<p>In the workshop, <code>AGENTS.md</code> gives project guidance, a navigator routes the request, an orchestrator puts tasks in order and a worker handles one task. For example, the AppKit navigator can choose the scaffold worker for a new app or the wiring worker for an existing one. These roles organize the workshop; a standalone skill needs no router.</p>
          <p>Ask for the smallest check that would prove the worker succeeded. For a grain check, request the duplicate keys and counts. If the business key is unknown, the worker should ask for it before writing a query.</p>`,
      },
    ],
    example: {
      task: 'Create a read-only check in check-booking-grain/SKILL.md for a table expected to have one row per booking.',
      code: `---
name: check-booking-grain
description: Check for repeated booking IDs before reporting booking counts.
---
Ask for the fully qualified table name if missing.
Group rows by booking_id and report counts above one.
Report null IDs separately. Do not change the table.`,
      result: 'For IDs 101, 101, 102 and NULL, the report flags 101 twice and one missing ID. It does not delete either row.',
    },
    sources: [
      { label: 'Extend Genie Code with agent skills', url: 'https://docs.databricks.com/aws/en/genie-code/skills' },
    ],
    reviewed: '2026-12-13',
    quiz: [
      {
        q: 'A skill works when mentioned by name but rarely activates for “check duplicate bookings.” What should you revise first?',
        opts: ['The example output format', 'The description of when to use the skill', 'The order of the reference files'],
        answer: 1,
        why: 'Genie Code uses the description to match a request before it needs the detailed procedure.',
        section: 0,
      },
      {
        q: 'You edited a skill in a registered folder. The open conversation still follows the old steps. What should you try first?',
        opts: ['Start a new chat and mention the skill', 'Upload a second copy under a new name', 'Promote it to a workspace skill'],
        answer: 0,
        why: 'An active chat does not pick up edits to an existing skill.',
        section: 1,
      },
    ],
  },
  apps: {
    title: 'Databricks Apps',
    outcome: 'Configure a web app that uses the right identity for each request and keeps user data across restarts.',
    level: 'Beginner',
    audience: 'Developers turning a notebook or prototype into a shared web app',
    prerequisites: 'Know who will open the app and which data each person should see.',
    related: [],
    aliases: ['Databricks Apps 101', 'host a web app', 'app.yaml', 'service principal', 'user authorization', 'OBO'],
    sections: [
      {
        title: 'Decide what must survive a restart',
        body: `<p>Databricks Apps runs Python and Node.js applications on managed serverless infrastructure. A dashboard can show which bookings need attention. An app can also let a clerk open one of them, add a note and save a decision.</p>
          <p>With horizontal scaling, requests to one app URL can reach different instances. Memory and local files are temporary and not shared. Keep editable records in a durable database such as Lakebase and uploaded documents in a Unity Catalog volume. Test by reopening a saved record after the app restarts.</p>`,
      },
      {
        title: 'Separate app access from data access',
        body: `<p>Grant <code>CAN_USE</code> to people who should open the app. Then decide whose permissions each backend operation should use. Each app gets its own service principal. Give it narrowly scoped access for shared tasks such as writing operational logs. A warehouse query also needs access to the underlying data.</p>
          <p>When a report must respect the viewer’s Unity Catalog permissions, configure user authorization with the required OAuth scopes and query on behalf of that user. Signing in to the app alone does not make every query run as the viewer. If authorization is missing, explain the access problem instead of retrying with a more privileged identity.</p>`,
      },
      {
        title: 'Connect the runtime to a resource',
        body: `<p>In a bundle, declare the app’s resource dependencies in <code>databricks.yml</code>. Bind a resource key such as <code>sql-warehouse</code> to the appropriate warehouse for the environment. In <code>app.yaml</code>, use <code>env</code> and <code>valueFrom</code> to pass its ID to the process. A resource reference supplies configuration; it does not grant access to every table.</p>
          <p>Use the runtime port <code>DATABRICKS_APP_PORT</code> for a custom server. If starting the process and being ready to serve traffic are different events, configure an HTTP health check. Return a 2xx response only when the app is ready, then test a real request as an intended viewer.</p>`,
      },
    ],
    example: {
      task: 'An existing app serves /health and has a warehouse resource keyed sql-warehouse. Configure app.yaml so the backend gets its ID and deployment checks readiness.',
      code: `env:
  - name: DATABRICKS_WAREHOUSE_ID
    valueFrom: sql-warehouse
health_check:
  path: /health
  timeout_seconds: 60`,
      result: 'The backend reads the bound warehouse ID from its environment. Deployment waits up to 60 seconds for /health to return 2xx. A separate viewer test checks table access.',
    },
    sources: [
      { label: 'Key concepts in Databricks Apps', url: 'https://docs.databricks.com/aws/en/dev-tools/databricks-apps/key-concepts' },
      { label: 'Configure app and user authorization', url: 'https://docs.databricks.com/aws/en/dev-tools/databricks-apps/auth' },
      { label: 'Configure execution with app.yaml', url: 'https://docs.databricks.com/aws/en/dev-tools/databricks-apps/app-runtime' },
      { label: 'Horizontal scaling for Databricks Apps', url: 'https://docs.databricks.com/aws/en/dev-tools/databricks-apps/horizontal-scaling' },
    ],
    reviewed: '2026-12-18',
    quiz: [
      {
        q: 'Clerks lose their saved notes after a redeployment. Where should the app store editable notes?',
        opts: ['In an in-memory map keyed by user', 'In a file next to the server code', 'In a Lakebase table keyed by booking'],
        answer: 2,
        why: 'A durable database keeps the records independently of the app process and its local files.',
        section: 0,
      },
      {
        q: 'Managers can open the app, but each must see only the regions allowed by their Unity Catalog policies. How should the report query run?',
        opts: ['With user authorization for the signed-in manager', 'As the same app service principal for everyone', 'With CAN_MANAGE granted to each manager'],
        answer: 0,
        why: 'User authorization applies the manager’s data permissions. App management rights do not select the identity for a query.',
        section: 1,
      },
      {
        q: 'The process starts before the API can answer requests. What should gate deployment success?',
        opts: ['A fixed delay in the browser', 'An HTTP health check that reports readiness', 'The presence of the warehouse ID'],
        answer: 1,
        why: 'A configured health check waits for a successful response from the app, not just a running process.',
        section: 2,
      },
    ],
  },
  appkit: {
    title: 'Databricks AppKit',
    outcome: 'Connect a React component to a named SQL query and choose when to add a transactional backend.',
    level: 'Intermediate',
    audience: 'TypeScript developers building the workshop app',
    prerequisites: 'Know the basics of React hooks, SQL and Databricks Apps authorization.',
    related: ['apps'],
    aliases: ['AppKit Deep Dive', 'scaffold a TypeScript app', 'React hooks', 'useAnalyticsQuery', 'typegen', 'wire Lakebase'],
    sections: [
      {
        title: 'Choose plugins for the screen',
        body: `<p>Databricks Apps hosts the application. AppKit is a TypeScript SDK you can use to build it. The interactive <code>databricks apps init</code> flow can scaffold a project. In the workshop layout, <code>server/server.ts</code> sets up the backend and <code>client/src/</code> holds the React interface.</p>
          <p>For a report, register the server and analytics plugins and bind a SQL warehouse. For a form that saves a booking, add <code>lakebase()</code> and a backend route that validates the edit and writes to Postgres. A read-only report does not need a database for app state.</p>
          <pre>import { createApp, server, analytics } from "@databricks/appkit";

await createApp({ plugins: [server(), analytics({})] });</pre>`,
      },
      {
        title: 'Trace a query from SQL to React',
        body: `<p>Save a shared report as <code>config/queries/top_bookings.sql</code>. The analytics plugin uses <code>top_bookings</code> as its query key. Call <code>useAnalyticsQuery</code> from <code>@databricks/appkit-ui/react</code> inside a component. Bind filters with named SQL parameters such as <code>:region</code>.</p>
          <p>The filename also selects the execution identity. A standard <code>.sql</code> file uses the app service principal and a shared cache. A <code>.obo.sql</code> file runs on behalf of the user with a per-user cache. Configure user authorization for that path; changing a label in the component cannot change the query identity.</p>`,
      },
      {
        title: 'Check the contract before replacing mock data',
        body: `<p>AppKit can generate TypeScript declarations for query keys, parameters and result columns. The Vite plugin can watch SQL files. For a manual refresh with the warehouse configured, use <code>npx @databricks/appkit generate-types</code>. A script named <code>npm run typegen</code> depends on the project’s <code>package.json</code>.</p>
          <p>The workshop may start with mock bookings. When moving to live data, test loading, a successful query with zero rows, a failed query and a known result. Show an error on failure: substituting mock rows can make a broken connection look like a valid report.</p>`,
      },
    ],
    example: {
      task: 'Replace a mock ranking with a shared report. Assume one row per booking and a warehouse connected to the app.',
      code: `-- config/queries/top_bookings.sql
SELECT destination, COUNT(*) AS bookings
FROM travel.gold.fact_bookings
GROUP BY destination
ORDER BY bookings DESC, destination
LIMIT 10;`,
      result: 'Inside the React component, useAnalyticsQuery("top_bookings") returns data, loading and error. For two Paris bookings and one Rome booking, the first row is Paris with bookings = 2.',
    },
    sources: [
      { label: 'Get started with AppKit', url: 'https://developers.databricks.com/docs/appkit/v0' },
      { label: 'Analytics plugin and React hooks', url: 'https://developers.databricks.com/docs/appkit/v0/plugins/analytics' },
      { label: 'Generate TypeScript types', url: 'https://developers.databricks.com/docs/appkit/v0/development/type-generation' },
      { label: 'Lakebase plugin', url: 'https://developers.databricks.com/docs/appkit/v0/plugins/lakebase' },
    ],
    reviewed: '2026-12-13',
    quiz: [
      {
        q: 'Your ranking works. A new form needs to persist a clerk’s correction to a single booking. What should you add?',
        opts: ['A validated backend route using the Lakebase plugin', 'A second ranking query with a shorter cache lifetime', 'A generated TypeScript interface for edits'],
        answer: 0,
        why: 'The form needs a durable write path. Query results and generated types do not persist the correction.',
        section: 0,
      },
      {
        q: 'User authorization is configured. Which query file should use the signed-in viewer’s permissions?',
        opts: ['regions.sql', 'regions.user.sql', 'regions.obo.sql'],
        answer: 2,
        why: 'The analytics plugin recognizes the .obo.sql suffix for user execution and per-user caching.',
        section: 1,
      },
      {
        q: 'The component still expects total after the SQL alias changed to bookings. What should you do?',
        opts: ['Rename the query key to bookings', 'Regenerate the query types and update the component', 'Return the old mock response on errors'],
        answer: 1,
        why: 'The result shape changed, not the query key. Refreshing declarations makes stale field references visible.',
        section: 2,
      },
    ],
  },
  lakebase: {
    title: 'Lakebase',
    outcome: 'Design a durable booking update and test it on an isolated Lakebase branch.',
    level: 'Intermediate',
    audience: 'App developers working with transactional data',
    prerequisites: 'Be comfortable reading a simple SQL table definition and an UPDATE statement.',
    related: [],
    aliases: ['Lakebase Postgres', 'Lakebase Autoscaling', 'PostgreSQL', 'CRUD', 'save app state', 'database branches', 'synced tables'],
    sections: [
      {
        title: 'Choose where the record belongs',
        body: `<p>Lakebase is managed Postgres on Databricks. Use it for short transactions such as changing one booking, saving a preference or recording chat history. For a report that aggregates years of bookings in the lakehouse, a SQL warehouse is a better starting point.</p>
          <p>In the workshop, a synced table can bring selected Unity Catalog data into Lakebase for quick lookups. Keep app-owned edits in a separate writable table keyed by the booking ID. A sync into Postgres is not a write-back path to the source table. Capturing Postgres changes in Delta is a separate workflow.</p>`,
      },
      {
        title: 'Connect to the intended branch',
        body: `<p>A Lakebase project has branches. A child branch lets you test a schema change without changing its parent. Connect to the compute endpoint for the intended branch and select the database. When switching branches in AppKit, check that <code>PGHOST</code> and <code>LAKEBASE_ENDPOINT</code> refer to the same endpoint.</p>
          <p>Project management rights and Postgres table privileges are separate. Grant the app’s database role only the operations it needs. Lakebase supports short-lived OAuth tokens and native Postgres passwords. AppKit’s <code>lakebase()</code> plugin can pool connections and refresh OAuth tokens; a custom client must handle renewal for new connections.</p>`,
      },
      {
        title: 'Make the database enforce the decision',
        body: `<p>For an app-owned table, use a primary key to identify a booking and a constraint to limit valid states. An exact <code>numeric</code> column stores currency amounts without floating-point rounding. Use <code>timestamptz</code> for an event that represents an instant.</p>
          <pre>CREATE TABLE bookings (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  total_price numeric(10,2) NOT NULL CHECK (total_price &gt;= 0),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'cancelled')),
  updated_at timestamptz NOT NULL DEFAULT now()
);</pre>
          <p>Two clerks might open the same pending booking. Put the expected status in the write itself and inspect <code>RETURNING</code>. An empty result means no row matched; refresh the record before showing a success message.</p>`,
      },
    ],
    example: {
      task: 'On a test branch, confirm pending booking 42 twice using the same statement.',
      code: `UPDATE bookings
SET status = 'confirmed', updated_at = now()
WHERE id = 42 AND status = 'pending'
RETURNING id, status;`,
      result: 'The first update returns 42 and confirmed. The second returns no row because the booking is no longer pending. The app should show the current status rather than record another confirmation.',
    },
    sources: [
      { label: 'Lakebase Postgres', url: 'https://docs.databricks.com/aws/en/oltp/projects/' },
      { label: 'Lakebase branches', url: 'https://docs.databricks.com/aws/en/oltp/projects/branches' },
      { label: 'Database authentication', url: 'https://docs.databricks.com/aws/en/oltp/projects/authentication' },
      { label: 'AppKit Lakebase connections', url: 'https://developers.databricks.com/docs/appkit/v0/plugins/lakebase' },
    ],
    reviewed: '2026-12-13',
    quiz: [
      {
        q: 'The app looks up synced Gold bookings. Where should it keep clerk notes that must survive source refreshes?',
        opts: ['In a local file on the app server', 'In an app-owned table keyed by booking ID', 'In a new column added to each incoming sync'],
        answer: 1,
        why: 'Separate storage lets the source refresh independently of notes the app owns.',
        section: 0,
      },
      {
        q: 'You created a test branch but the app still points to the parent host. What comes before testing the migration?',
        opts: ['Change the database role name', 'Increase the connection pool size', 'Check the host, endpoint and database against the test branch'],
        answer: 2,
        why: 'Creating a branch does not redirect an existing application connection.',
        section: 1,
      },
      {
        q: 'A conditional confirmation returns no rows. What should the clerk see?',
        opts: ['A refreshed record or a message that it is unavailable', 'A confirmation because the SQL ran', 'A retry without the status condition'],
        answer: 0,
        why: 'No matching row was updated. Removing the condition could overwrite someone else’s decision.',
        section: 2,
      },
    ],
  },
  'asset-bundles': {
    title: 'Declarative Automation Bundles',
    outcome: 'Define a notebook job once and preview, deploy and run it against the intended target.',
    level: 'Intermediate',
    audience: 'Developers promoting Databricks projects between environments',
    prerequisites: 'Know basic YAML and how to select a workspace in the Databricks CLI.',
    related: [],
    aliases: ['Databricks Asset Bundles', 'Asset Bundles', 'DAB', 'DABs', 'databricks.yml', 'deploy a job', 'CI/CD'],
    sections: [
      {
        title: 'Keep the definition beside the code',
        body: `<p>Declarative Automation Bundles, formerly Databricks Asset Bundles, put resource definitions under version control alongside the code they run. Start with one <code>databricks.yml</code> at the project root. Its <code>include</code> list can load separate definitions for jobs, pipelines and dashboards.</p>
          <p>In <code>resources.jobs</code>, choose a stable key such as <code>refresh_bookings</code>. Use this key with the CLI even if the job’s display name changes. A notebook task is one option. The workshop’s task layout and compute choices are examples, not requirements for every bundle.</p>`,
      },
      {
        title: 'Separate deployment settings from run inputs',
        body: `<p>Define targets such as <code>dev</code> and <code>prod</code>. A target can set a different workspace and override a variable such as <code>catalog</code>. The bundle resolves <code>\${var.catalog}</code> at deployment. Confirm the selected workspace and catalog before applying changes.</p>
          <p>A notebook task can pass a value through <code>base_parameters</code>; Python reads it with <code>dbutils.widgets.get("catalog")</code>. For a date that changes with each backfill, define a job parameter and supply it at run time. Changing a bundle variable during a run does not rewrite an already deployed job.</p>`,
      },
      {
        title: 'Read the plan before applying it',
        body: `<p>Validate the configuration, then inspect the plan for unexpected creations, updates or removals. A previously managed job omitted from the new configuration can be deleted on deployment. Stop if the plan touches a resource you did not intend to change.</p>
          <pre>databricks bundle validate -t dev
databricks bundle plan -t dev
databricks bundle deploy -t dev
databricks bundle run -t dev refresh_bookings</pre>
          <p>Deploy applies the definition. Run starts the deployed job by key. Check the run output and the destination table before promoting the same source to another target.</p>`,
      },
    ],
    example: {
      task: 'Use one job for two catalogs. In this root databricks.yml example, assume src/refresh.py is a Databricks notebook and the workspace supports serverless notebook tasks.',
      code: `bundle:
  name: booking_reports
variables:
  catalog:
    description: Destination catalog
targets:
  dev:
    variables: { catalog: travel_dev }
  prod:
    variables: { catalog: travel_prod }
resources:
  jobs:
    refresh_bookings:
      name: "Refresh bookings (\${bundle.target})"
      tasks:
        - task_key: refresh
          notebook_task:
            notebook_path: ./src/refresh.py
            base_parameters:
              catalog: \${var.catalog}`,
      result: 'After deploying and running the dev target, dbutils.widgets.get("catalog") returns travel_dev. The prod target resolves to travel_prod without a notebook edit.',
    },
    sources: [
      { label: 'Declarative Automation Bundles', url: 'https://docs.databricks.com/aws/en/dev-tools/bundles/' },
      { label: 'Bundle variables and substitutions', url: 'https://docs.databricks.com/aws/en/dev-tools/bundles/variables' },
      { label: 'Job task types and parameters', url: 'https://docs.databricks.com/aws/en/dev-tools/bundles/job-task-types' },
      { label: 'Bundle CLI commands', url: 'https://docs.databricks.com/aws/en/dev-tools/cli/bundle-commands' },
    ],
    reviewed: '2026-12-13',
    quiz: [
      {
        q: 'The deployed job needs a different backfill date each morning. How should the operator supply it?',
        opts: ['Edit the prod target each morning', 'Rename the job to include the date', 'Pass a declared job parameter at run time'],
        answer: 2,
        why: 'Job parameters can vary per run. Bundle variables configure what gets deployed.',
        section: 1,
      },
      {
        q: 'The dev plan proposes deleting a job you meant to keep. What should you do?',
        opts: ['Run the job once before deploying', 'Stop and inspect the target and included resource definitions', 'Deploy and restore the display name afterward'],
        answer: 1,
        why: 'Deployment can remove a previously managed resource. Check the configuration and rerun the plan before applying it.',
        section: 2,
      },
      {
        q: 'The new job definition deployed successfully. How do you test its actual notebook output?',
        opts: ['Run the deployed job by resource key and inspect the result', 'Validate the YAML a second time', 'Change the target’s display name'],
        answer: 0,
        why: 'Applying the job definition is separate from executing its tasks and verifying the output.',
        section: 2,
      },
    ],
  },
  aibi: {
    title: 'AI/BI dashboards',
    outcome: 'Build a dashboard from a shared metric view, reconcile a chart with Genie and publish it for the right audience.',
    level: 'Intermediate',
    audience: 'Analysts and Genie builders sharing business metrics',
    prerequisites: 'Choose a Unity Catalog metric view you can query and a question with a known answer.',
    related: ['metric-views'],
    aliases: ['AI/BI Dashboard', 'Lakeview', 'gaccel-dash', 'build a dashboard', 'publish a dashboard', 'compare Genie results'],
    sections: [
      {
        title: 'Start with the question and the dataset',
        body: `<p>For “Which regions earned the most booking revenue last month?”, name the measure, the grouping and the time window before choosing a chart. In the workshop, <code>gaccel-dash</code> asks Genie Code to build on the same Unity Catalog metric view that Genie uses.</p>
          <p>Add that metric view directly as a dashboard dataset to expose its dimensions and measures. For a fixed date window or a different result shape, write a SQL dataset that references the view. Call <code>MEASURE(total_revenue)</code> to reuse its definition instead of rebuilding the revenue formula from raw amounts.</p>`,
      },
      {
        title: 'Prove one number before adding more charts',
        body: `<p>Use a sorted bar chart to compare regions and a counter for the overall total. Label the currency and dates. If viewers can change the period, check that the filter reaches both widgets. A filter applied only to the chart leaves the counter answering a different question.</p>
          <p>Pick one region and compare its bar with a reference query and the Genie answer. Check the measure, date boundaries, grouping, filters, data freshness and effective permissions. A shared definition prevents formula drift, but two queries can still include different rows.</p>`,
      },
      {
        title: 'Publish with the intended data permissions',
        body: `<p>Decide who can open the dashboard and whose permissions should govern its queries. With individual data permissions, each viewer needs access to the underlying data. With shared data permissions, queries use the publisher’s selected credentials, so the report can expose data viewers cannot query directly.</p>
          <p>Review the audience before sharing. A draft uses the viewer’s own data permissions, so test the published version as an intended viewer. If the report must stay current, choose a refresh schedule that follows the source data update.</p>`,
      },
    ],
    example: {
      task: 'Rank regions for November 2026. Assume the bookings metric view exposes booking_date, region and total_revenue in USD.',
      code: `SELECT region, MEASURE(total_revenue) AS revenue_usd
FROM travel.gold.mv_bookings
WHERE booking_date >= DATE '2026-11-01'
  AND booking_date < DATE '2026-12-01'
GROUP BY region
ORDER BY revenue_usd DESC;`,
      result: 'The dataset has one row per region. If the reference row for West is $12,400, the West bar and Genie’s November answer should both show $12,400 under the same permissions and filters.',
    },
    sources: [
      { label: 'AI/BI dashboards', url: 'https://docs.databricks.com/aws/en/dashboards/' },
      { label: 'Create datasets from metric views', url: 'https://docs.databricks.com/aws/en/dashboards/manage/data-modeling/datasets' },
      { label: 'Publish and share dashboards', url: 'https://docs.databricks.com/aws/en/dashboards/share/share' },
    ],
    reviewed: '2026-12-13',
    quiz: [
      {
        q: 'Your dataset must always return November revenue using the official measure. Which approach fits?',
        opts: ['Sum raw charges in a new chart formula', 'Query the metric view with MEASURE and a November date range', 'Rename the all-time chart “November”'],
        answer: 1,
        why: 'A SQL dataset can restrict the time window while keeping the governed measure definition.',
        section: 0,
      },
      {
        q: 'Changing the month updates the region bars but not the total. What should you check first?',
        opts: ['Whether the month filter targets both widgets', 'Whether the bars are sorted', 'Whether the dashboard is published'],
        answer: 0,
        why: 'Widgets using the same measure can still receive different filters.',
        section: 1,
      },
      {
        q: 'Each regional lead must see only rows allowed by their own data permissions. Which publishing choice fits?',
        opts: ['Shared permissions from a global analyst', 'Shared permissions with an initial region filter', 'Individual data permissions with viewer access verified'],
        answer: 2,
        why: 'Individual permissions run queries as the viewer. A dashboard filter does not replace data access controls.',
        section: 2,
      },
    ],
  },
};
