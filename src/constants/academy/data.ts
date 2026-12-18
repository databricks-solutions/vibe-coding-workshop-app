import type { LessonGuide } from './types';

export const dataLessons: Record<string, LessonGuide> = {
  medallion: {
    title: 'Medallion Architecture',
    outcome: 'Design Bronze, Silver and Gold datasets that preserve source history and count each business event once.',
    level: 'Beginner',
    audience: 'Builders turning raw files or events into a data product',
    prerequisites: 'Know what a table row represents and how to read a simple SQL query.',
    related: [],
    aliases: ['Bronze Silver Gold', 'multi-hop architecture', 'design Gold first', 'deduplicate bookings', 'fact table grain'],
    sections: [
      {
        title: 'Start with the question and the grain',
        body: `<p>“How much room revenue did each hotel earn each night?” calls for a different dataset than “How many bookings did we receive today?” A three-night stay is one booking but contributes to three stay dates. State the grain (what one row represents), date, units and inclusion rules before choosing a table.</p>
<p>The workshop designs Gold first so you can check that the source contains nightly charges, not just a booking total. Data still moves from Bronze through Silver to Gold. These layers are a design pattern, not a requirement to create three schemas or use particular table prefixes.</p>`,
      },
      {
        title: 'Keep the evidence and clean the detail',
        body: `<p>Bronze keeps the source payload with minimal validation. Retain enough history and provenance, such as the file name and ingestion time, to investigate a bad load or replay a corrected transformation.</p>
<p>In Silver, parse dates and amounts, check keys, and separate invalid records for review. Deduplicate retries by a stable event ID. A later correction with a different event ID is not a retry: use the source’s version or sequence to resolve it. Keep validated detail so a new report can use a different grain.</p>`,
      },
      {
        title: 'Check the Gold result before publishing',
        body: `<p>Gold serves a business question with facts, dimensions or aggregates. For hotel performance, sum eligible room charges by hotel and stay date, then join to one inventory row per hotel and date. Starting with inventory also lets you represent hotels with rooms available but no stays.</p>
<p>Joining the daily room count to each booking before summing would repeat the denominator. Check that each hotel-date occurs once and reconcile the revenue total back to Silver. A unique key alone cannot catch an inflated total.</p>`,
      },
    ],
    example: {
      task: 'Hotel H1 has two posted room charges for the same night: $120 and $80. The $120 event arrived twice. Calculate revenue after Silver removes the retry.',
      code: `SELECT hotel_id, stay_date, SUM(amount_usd) AS room_revenue_usd
FROM travel.silver.room_charges
WHERE status = 'posted'
GROUP BY hotel_id, stay_date;`,
      result: 'Bronze retains three arrivals. Silver has two distinct charge events. Gold reports one H1 row for the night with $200, not $320.',
    },
    sources: [
      { label: 'Medallion lakehouse architecture', url: 'https://docs.databricks.com/aws/en/lakehouse/medallion' },
    ],
    reviewed: '2026-12-13',
    quiz: [
      {
        q: 'A partner changes its date format. Where should you look to reprocess last week’s original values?',
        opts: ['The nightly revenue aggregate', 'The retained Bronze payloads', 'The cleaned dates in Silver'],
        answer: 1,
        why: 'Bronze preserves the original input, including values the old parser may have converted to null.',
        section: 1,
      },
      {
        q: 'A hotel has 20 available rooms and five charges on a date. A join now reports 100 available rooms. What should change?',
        opts: ['Divide availability by five every day', 'Remove charges with identical amounts', 'Aggregate charges to hotel-date before joining daily inventory'],
        answer: 2,
        why: 'The join repeated the inventory row once per charge. Matching both sides at hotel-date avoids multiplying room counts.',
        section: 2,
      },
    ],
  },
  sdp: {
    title: 'Spark Declarative Pipelines on Lakeflow',
    outcome: 'Choose a streaming table or materialized view and plan how to refresh it safely.',
    level: 'Intermediate',
    audience: 'Data engineers building batch and streaming transformations',
    prerequisites: 'Understand the data layers and how to select and group rows in PySpark or SQL.',
    related: ['medallion'],
    aliases: ['SDP', 'Spark Declarative Pipelines (SDP)', 'Lakeflow Spark Declarative Pipelines', 'Delta Live Tables', 'DLT', 'build an ETL pipeline', 'streaming table', 'materialized view', 'full refresh'],
    sections: [
      {
        title: 'Declare outputs and let Lakeflow order the work',
        body: `<p>A flow is a processing step that writes to a target. In SQL or Python, define the datasets and how each reads its inputs. Lakeflow builds a dependency graph from those references and can run independent flows in parallel.</p>
<p>For new Python code use <code>from pyspark import pipelines as dp</code>. Older Delta Live Tables examples use <code>dlt</code>. Return a DataFrame from each dataset function. Do not call the functions in sequence or write to the target yourself. Lakeflow extends Apache Spark Declarative Pipelines with features such as expectations.</p>`,
      },
      {
        title: 'Decide what the next update should change',
        body: `<p>For an append-only feed, pair <code>@dp.table()</code> with <code>spark.readStream.table(...)</code>. A normal update processes new records. Changing a parsing rule does not automatically rewrite records already processed.</p>
<p>For a result that must match a query over the current source, pair <code>@dp.materialized_view()</code> with <code>spark.read.table(...)</code>. At refresh, Lakeflow can update eligible results incrementally or recompute them. Some incremental operations require row tracking on Delta sources; that is not a prerequisite for every refresh.</p>`,
      },
      {
        title: 'Separate the schedule from the refresh strategy',
        body: `<p>A triggered pipeline processes available data and stops. Schedule updates for an hourly report, even if it reads a streaming table. Continuous mode keeps processing new arrivals when the business needs shorter delays.</p>
<p>Before a full refresh of a streaming table, check source retention. A full refresh clears the target data and flow checkpoints, then replays available inputs. If files have expired, the rebuilt table can lose history. Restore the inputs or plan a targeted repair first.</p>`,
      },
    ],
    example: {
      task: 'Count check-ins by hotel from an append-only feed with one row per check-in. H1 has two events before the first scheduled run and one new event before the second.',
      code: `from pyspark import pipelines as dp

@dp.table()
def check_ins():
    return spark.readStream.table("travel.bronze.check_in_events")

@dp.materialized_view()
def hotel_totals():
    return spark.read.table("check_ins").groupBy("hotel_id").count()`,
      result: 'H1 shows 2 after the first update and 3 after the second. The streaming table adds one event; the materialized view reflects all three.',
    },
    sources: [
      { label: 'Lakeflow pipeline concepts', url: 'https://docs.databricks.com/aws/en/ldp/concepts/' },
      { label: 'Python pipeline definitions', url: 'https://docs.databricks.com/aws/en/ldp/developer/python-dev' },
      { label: 'Pipeline modes and editions', url: 'https://docs.databricks.com/aws/en/ldp/configure-pipeline' },
      { label: 'Pipeline update and replay behavior', url: 'https://docs.databricks.com/aws/en/ldp/updates' },
      { label: 'Incremental refresh of materialized views', url: 'https://docs.databricks.com/aws/en/ldp/incremental-refresh' },
    ],
    reviewed: '2026-12-13',
    quiz: [
      {
        q: 'Finance edits historical charges in a source table. Which output should match the revised totals at the next refresh?',
        opts: ['A materialized view grouping the current charges', 'An append-only copy of new charge events', 'A streaming table with a shorter schedule'],
        answer: 0,
        why: 'The view reflects the current query result. Reading only new appends does not apply edits to earlier rows.',
        section: 1,
      },
      {
        q: 'A streaming table holds a year of events, but its source retains only 30 days. How should you approach a parser change that must apply to all history?',
        opts: ['Run a normal update to rewrite the year', 'Immediately run a full refresh', 'Recover the historical inputs before planning a replay'],
        answer: 2,
        why: 'A normal update processes new events. A full refresh clears the target and can only rebuild from inputs still available.',
        section: 2,
      },
    ],
  },
  'dq-expectations': {
    title: 'Data Quality with Pipeline Expectations',
    outcome: 'Choose whether to retain a bad record, exclude it or fail the affected update.',
    level: 'Intermediate',
    audience: 'Pipeline authors translating business rules into data checks',
    prerequisites: 'Understand Lakeflow flows, streaming tables and SQL conditions.',
    related: ['sdp'],
    aliases: ['Data Quality with SDP Expectations', 'SDP expectations', 'DLT expectations', 'data quality rules', 'dq_rules', 'expect_or_fail', 'drop bad rows', 'quarantine records'],
    sections: [
      {
        title: 'Give each rule a name and a consequence',
        body: `<p>An expectation evaluates a SQL Boolean expression for each output record. Use a name unique within the dataset and test missing values explicitly. For instance, <code>amount IS NOT NULL AND amount &gt;= 0</code> rejects both missing and negative amounts. Decide first whether refunds belong in that feed.</p>
<p>Use <code>@dp.expect</code> to keep the row and measure violations. Use <code>@dp.expect_or_drop</code> to exclude it from the target and record a drop count. Review those metrics in the pipeline UI or event log. For pipelines with a choice of product editions, select Advanced for expectations.</p>`,
      },
      {
        title: 'Know which update fails',
        body: `<p>Use <code>@dp.expect_or_fail</code>, or <code>ON VIOLATION FAIL UPDATE</code> in SQL, when publishing even a partial result would mislead consumers. A violation fails the affected flow and rolls back the failing table transaction. Inspect the error for the rule and offending data; a failed expectation does not produce the usual pass and fail counts.</p>
<p>In a triggered pipeline, an independent parallel flow can still succeed. The pipeline update can fail without undoing every other table’s work. In continuous mode, an expectation failure stops the affected flow and its dependents. Fix the input or rule before reprocessing.</p>`,
      },
      {
        title: 'Make quarantine an explicit output',
        body: `<p>Dropping a row does not copy it anywhere. If support needs to investigate, flag the invalid rows before filtering. Route valid rows to Silver and keep the others with the source ID, failed rule and arrival time in a separate quarantine dataset.</p>
<p>The workshop loads a dictionary of named conditions from a Delta rules table. You can also define it in Python. <code>@dp.expect_all_or_drop(rules)</code> excludes a row if any rule fails. Review a rule change against sample records before applying it, just as you would review code.</p>`,
      },
    ],
    example: {
      task: 'A triggered pipeline loads orders and customers in independent parallel flows. Block an orders update if even one order has no ID.',
      code: `from pyspark import pipelines as dp

@dp.table()
@dp.expect_or_fail("has_order_id", "order_id IS NOT NULL")
def orders():
    return spark.readStream.table("travel.bronze.orders")

@dp.table()
def customers():
    return spark.readStream.table("travel.bronze.customers")`,
      result: 'A null order ID fails the orders flow and rolls back that table transaction. The customers flow has no dependency on orders and can still commit.',
    },
    sources: [
      { label: 'Expectation actions and failure behavior', url: 'https://docs.databricks.com/aws/en/ldp/expectations' },
      { label: 'Reusable rules and quarantine patterns', url: 'https://docs.databricks.com/aws/en/ldp/expectation-patterns' },
      { label: 'Choose a pipeline edition', url: 'https://docs.databricks.com/aws/en/ldp/configure-pipeline' },
    ],
    reviewed: '2026-12-13',
    quiz: [
      {
        q: 'Two independent flows load orders and customers in parallel in a triggered pipeline. An order violates expect_or_fail. Which updates can still succeed?',
        opts: ['Both, because the bad order is dropped', 'Customers can succeed; the orders update fails', 'Neither, because both tables roll back together'],
        answer: 1,
        why: 'The failing orders transaction rolls back. In a triggered pipeline that failure does not force an independent parallel customers flow to fail.',
        section: 1,
      },
      {
        q: 'Support must inspect every rejected booking, but analysts should see only valid rows. What should you implement?',
        opts: ['Split flagged records into clean and quarantine outputs', 'Read the rejected rows from the drop count', 'Apply a warning to the analysts’ table'],
        answer: 0,
        why: 'A drop count measures the problem without storing the rows. Branch before filtering so support can inspect the evidence.',
        section: 2,
      },
      {
        q: 'A guest phone number is optional. How can you track missing numbers without reducing booking totals?',
        opts: ['Fail the flow on missing numbers', 'Drop bookings without a phone number', 'Use a warning expectation and review its metrics'],
        answer: 2,
        why: 'A warning records the failed check and keeps the booking in the target.',
        section: 0,
      },
    ],
  },
  'lakehouse-monitoring': {
    title: 'Data Quality Monitoring',
    outcome: 'Choose anomaly detection or data profiling and use the results to investigate a change.',
    level: 'Intermediate',
    audience: 'Data owners and analysts responsible for reliable reporting',
    prerequisites: 'Know how to identify a Unity Catalog table and read a filtered SQL query.',
    related: ['uc'],
    aliases: ['Lakehouse Monitoring', 'data profiling', 'detect drift', 'stale tables', 'freshness and completeness', 'monitor nulls', 'anomaly detection'],
    sections: [
      {
        title: 'Check whether the expected data arrived',
        body: `<p>Enable anomaly detection on a Unity Catalog schema to look for unusual delivery patterns. Freshness compares table commits with their expected timing. Completeness checks whether the number of rows written in the last 24 hours falls below the expected range. An on-time commit can still contain too few rows.</p>
<p>Check Catalog Explorer or <code>system.data_quality_monitoring.table_results</code> for the affected table and scan. Scanning prioritizes important tables and can skip others. A recent commit alone cannot tell you whether the business events inside it are recent.</p>`,
      },
      {
        title: 'Profile the contents of a particular table',
        body: `<p>Data profiling, formerly Lakehouse Monitoring, measures how values change. Choose a time series profile for windows based on a timestamp, a snapshot for the entire table at each refresh, or an inference profile for model request logs with inputs and predictions.</p>
<p>For a daily check on booking amounts, choose the event timestamp and daily windows. Add a slice by booking channel if a shift in one channel might disappear in the total. Monitoring observes published data; it does not remove invalid rows.</p>`,
      },
      {
        title: 'Distinguish a statistic from a comparison',
        body: `<p>In the selected output schema, <code>_profile_metrics</code> tables contain statistics such as the non-null count and null count. Filter to the input, the column and the same slice and window size before comparing periods. A null slice key represents the whole population.</p>
<p>The <code>_drift_metrics</code> table compares consecutive windows or compares a window with an optional baseline table. Choose a representative baseline with matching columns. A holiday promotion can shift the booking mix just as a broken feed can, so check the source before changing the pipeline.</p>`,
      },
    ],
    example: {
      task: 'A daily time series profile for bookings shows more missing amounts. Compute the overall missing fraction for each day, excluding channel slices and baseline rows.',
      code: `SELECT window.start AS day_start,
       num_nulls / NULLIF(count + num_nulls, 0) AS missing_fraction
FROM travel.monitoring.bookings_profile_metrics
WHERE log_type = 'INPUT' AND slice_key IS NULL
  AND column_name = 'amount'
ORDER BY day_start DESC;`,
      result: 'With 95 non-null amounts and 5 nulls, the fraction is 0.05. Compare complete daily windows first, then inspect channel slices to narrow down the change.',
    },
    sources: [
      { label: 'Data quality monitoring overview', url: 'https://docs.databricks.com/aws/en/data-governance/unity-catalog/data-quality-monitoring/' },
      { label: 'Schema anomaly detection', url: 'https://docs.databricks.com/aws/en/data-governance/unity-catalog/data-quality-monitoring/anomaly-detection/' },
      { label: 'Data profiling and baselines', url: 'https://docs.databricks.com/aws/en/data-governance/unity-catalog/data-quality-monitoring/data-profiling/' },
      { label: 'Profile and drift metric tables', url: 'https://docs.databricks.com/aws/en/data-governance/unity-catalog/data-quality-monitoring/data-profiling/monitor-output' },
    ],
    reviewed: '2026-12-13',
    quiz: [
      {
        q: 'The nightly load committed on schedule, but it wrote far fewer rows than usual. Which signal should you inspect first?',
        opts: ['Commit freshness', 'Prediction accuracy', 'Row-count completeness'],
        answer: 2,
        why: 'The timing looks normal. Completeness compares the volume written in the last 24 hours with the expected range.',
        section: 0,
      },
      {
        q: 'You need to compare each day’s booking amounts with a known-good month, not just with yesterday. What should you configure?',
        opts: ['A time series profile with a representative baseline table', 'A freshness check on the bookings schema', 'A snapshot of today’s table without a baseline'],
        answer: 0,
        why: 'Daily windows give you the periods to compare. A baseline supplies the reference distribution instead of a changing previous window.',
        section: 2,
      },
    ],
  },
  'metric-views': {
    title: 'Unity Catalog Metric Views',
    outcome: 'Define a reusable measure and verify that it gives the right answer at different levels of detail.',
    level: 'Intermediate',
    audience: 'Analytics engineers building shared metrics for dashboards and Genie',
    prerequisites: 'Know Unity Catalog object names, SQL aggregation and what one source row represents.',
    related: ['uc', 'medallion'],
    aliases: ['UC Metric Views', 'semantic layer', 'define a KPI', 'MEASURE()', 'metric view YAML', 'RevPAR', 'business metrics', 'synonyms', 'window measures', 'metric view parameters'],
    sections: [
      {
        title: 'Agree on the calculation before writing YAML',
        body: `<p>For revenue per available room (RevPAR), agree on room revenue in USD, the stay date and the count of available room nights. A hotel with no bookings still contributes available rooms. Dividing by rooms sold would answer a different question.</p>
<p>Start with one source row per hotel and stay date. Verify that revenue and availability appear exactly once. The workshop uses a pre-joined source for simplicity. Metric views also support declared joins, including nested joins. Check the relationship between keys before adding one.</p>`,
      },
      {
        title: 'Separate grouping fields from measures',
        body: `<p>A metric view stores business definitions in Unity Catalog. Fields (dimensions) let consumers group or filter results. Measures describe aggregations. In this example, the final measure refers to two earlier measures, and a zero denominator returns null.</p>
<pre>CREATE VIEW travel.gold.hotel_metrics
WITH METRICS LANGUAGE YAML
AS $$
version: 1.1
source: travel.gold.hotel_day
fields:
  - name: hotel_id
    expr: hotel_id
  - name: stay_date
    expr: stay_date
measures:
  - name: revenue_usd
    expr: SUM(room_revenue_usd)
  - name: room_nights
    expr: SUM(available_rooms)
  - name: revpar
    expr: MEASURE(revenue_usd) / NULLIF(MEASURE(room_nights), 0)
    synonyms: ['revenue per available room']
$$;</pre>`,
      },
      {
        title: 'Recalculate the ratio for each grouping',
        body: `<p>Use <code>MEASURE(revpar)</code> in SQL. Group by hotel and date for daily values, by hotel for the full period, or omit both for the overall value. Dividing the sums at each grouping weights days by their available room nights. Averaging daily ratios gives every day equal weight.</p>
<p>Check a small sample against source totals before sharing the definition. Synonyms help Genie Agents recognize the measure. In Unity Ontology, a Page can explain which measure to use and when. Keep the formula in the metric view.</p>
<p>For a rolling average, use a window measure. For a value that varies by query, such as a discount rate, use a parameter. Both are generally available. Query-time joins and declared relationships between metric views are separate Beta features. Materialization can accelerate eligible queries without changing the measure.</p>`,
      },
    ],
    example: {
      task: 'H1 earns $200 with 2 rooms available on day one and $300 with 8 on day two. Query the metric view for both days together.',
      code: `SELECT hotel_id, MEASURE(revpar) AS revpar_usd
FROM travel.gold.hotel_metrics
WHERE stay_date BETWEEN DATE '2026-12-01' AND DATE '2026-12-02'
GROUP BY hotel_id;`,
      result: 'H1 returns $50: $500 divided by 10 available room nights. Averaging the two daily rates ($100 and $37.50) would incorrectly give $68.75.',
    },
    sources: [
      { label: 'Unity Catalog metric views', url: 'https://docs.databricks.com/aws/en/uc-semantics/metric-views/' },
      { label: 'Metric view YAML syntax', url: 'https://docs.databricks.com/aws/en/uc-semantics/metric-views/yaml-reference' },
      { label: 'Agent metadata and synonyms', url: 'https://docs.databricks.com/aws/en/uc-semantics/agent-metadata' },
      { label: 'Query measures', url: 'https://docs.databricks.com/aws/en/uc-semantics/metric-views/query' },
      { label: 'Publish metric views to Power BI', url: 'https://docs.databricks.com/aws/en/partners/bi/power-bi/publish-metric-views' },
    ],
    reviewed: '2026-12-18',
    quiz: [
      {
        q: 'A regional report averages hotel RevPAR values even though the hotels have different capacities. How should it calculate regional RevPAR?',
        opts: ['Sum the hotel ratios', 'Divide total room revenue by total available room nights', 'Divide total room revenue by rooms sold'],
        answer: 1,
        why: 'The ratio of sums gives each available room night the same weight. Rooms sold would change the metric.',
        section: 2,
      },
      {
        q: 'The view already exposes hotel_id, stay_date and revpar. How can a dashboard switch from daily results to a single result per hotel for a date range?',
        opts: ['Create a second metric view for every date range', 'Remove the date field from the view definition', 'Filter by stay_date and group MEASURE(revpar) by hotel_id only'],
        answer: 2,
        why: 'The filter chooses the period. The grouping chooses the level at which the measure is evaluated.',
        section: 2,
      },
    ],
  },
  uc: {
    title: 'Unity Catalog & Governance',
    outcome: 'Identify the governed object, scope read access to it and trace which reports depend on it.',
    level: 'Beginner',
    audience: 'Builders sharing tables, views and files with colleagues or apps',
    prerequisites: 'Know the difference between a table and a file.',
    related: [],
    aliases: ['UC', 'Unity Catalog permissions', 'grant read access', 'USE SCHEMA', 'SELECT denied', 'volumes', 'column lineage'],
    sections: [
      {
        title: 'Name the resource you actually need',
        body: `<p>Unity Catalog organizes data objects under a catalog and a schema. In <code>travel.gold.hotel_day</code>, the catalog is <code>travel</code>, the schema is <code>gold</code> and the object is the <code>hotel_day</code> table. Use the full name in shared SQL to avoid depending on someone’s current schema.</p>
<p>A volume governs files. In <code>/Volumes/travel/raw/uploads/rooms.csv</code>, the volume is <code>travel.raw.uploads</code> and the file is <code>rooms.csv</code>. Reading that file and querying a table built from it are separate operations.</p>`,
      },
      {
        title: 'Check the identity and the full privilege path',
        body: `<p>Identify who runs the query: a person, a group member or an app’s service principal. For a table read, check <code>USE CATALOG</code> on the parent catalog, <code>USE SCHEMA</code> on its schema and <code>SELECT</code> on the table. For listing or reading files, check the volume’s parent usage privileges and <code>READ VOLUME</code> instead of table access.</p>
<p>Grant the narrowest scope that fits. A schema-level <code>SELECT</code> grant also covers future tables in that schema. Review inherited and group grants before concluding that a user has access to only one table.</p>`,
      },
      {
        title: 'Follow lineage before changing a column',
        body: `<p>In Catalog Explorer, open the table’s lineage. Trace an unexpected value upstream to the queries and datasets that produced it. Before renaming a column, follow downstream dependencies to find reports and jobs that may need edits.</p>
<p>Unity Catalog can capture column-level lineage for supported workloads. What you can see depends on permissions and what was captured. Confirm important dependencies with their owners before treating an empty graph as proof that nothing uses the column.</p>`,
      },
    ],
    example: {
      task: 'A reporting group needs to query one Gold table, not the whole schema. Ask an authorized owner or administrator to review these grants for the group.',
      code: `GRANT USE CATALOG ON CATALOG travel TO hotel_analysts;
GRANT USE SCHEMA ON SCHEMA travel.gold TO hotel_analysts;
GRANT SELECT ON TABLE travel.gold.hotel_day TO hotel_analysts;`,
      result: 'The group has the Unity Catalog privileges to read hotel_day. These grants do not add SELECT on other Gold tables or grant access to the raw uploads volume.',
    },
    sources: [
      { label: 'Unity Catalog permissions and inheritance', url: 'https://docs.databricks.com/aws/en/data-governance/unity-catalog/access-control/permissions-concepts' },
      { label: 'Manage privileges with SQL', url: 'https://docs.databricks.com/aws/en/data-governance/unity-catalog/manage-privileges/' },
      { label: 'Volume privileges', url: 'https://docs.databricks.com/aws/en/volumes/privileges' },
      { label: 'Explore data lineage', url: 'https://docs.databricks.com/aws/en/data-governance/unity-catalog/data-lineage' },
    ],
    reviewed: '2026-12-13',
    quiz: [
      {
        q: 'A group has SELECT on travel.gold.hotel_day and USE CATALOG on travel, but no access to the parent schema. Which grant completes the read path?',
        opts: ['USE SCHEMA on travel.gold', 'SELECT on the entire catalog', 'READ VOLUME on travel.raw.uploads'],
        answer: 0,
        why: 'Table access requires both parent usage privileges. A wider SELECT grant would still leave the missing schema privilege unresolved.',
        section: 1,
      },
      {
        q: 'You plan to rename room_revenue_usd. Where should you look for dashboards that may break?',
        opts: ['The list of files in the uploads volume', 'Downstream lineage for the table and column', 'The upstream source file names'],
        answer: 1,
        why: 'Downstream lineage identifies consumers. Upstream lineage helps explain where a value originated.',
        section: 2,
      },
    ],
  },
  genie: {
    title: 'Genie Agents',
    outcome: 'Configure a Genie Agent for a business question and verify its answer against reviewed SQL.',
    level: 'Intermediate',
    audience: 'Analysts and app builders enabling natural-language analytics',
    prerequisites: 'Know how to query a governed metric view and check the result in SQL.',
    related: ['metric-views'],
    aliases: ['Genie Spaces', 'Genie Space', 'AI/BI Genie', 'ask questions in plain English', 'natural language to SQL', 'verified queries', 'test Genie answers', 'benchmarks', 'Unity Ontology', 'Ontology Manager', 'Discover domains', 'Pages', 'routing Page', 'Unity Search'],
    sections: [
      {
        title: 'Choose the question, sources and audience',
        body: `<p>A Genie Agent answers questions about a focused set of data. People can ask it questions through Genie One. Builders use Genie Code to help configure and test it. Connecting other Genie Agents as subagents is in Beta.</p>
<p>Start with a question such as “Which hotel earned the most per available room?” Attach the relevant Unity Catalog sources and choose a pro or serverless SQL warehouse. The workshop starts with a single reviewed metric view to reduce ambiguity. Other questions may need different sources. Sharing the agent does not grant each user access to the underlying data.</p>`,
      },
      {
        title: 'Show how business language maps to SQL',
        body: `<p>Describe what a row represents, document currency and dates, and add synonyms such as “revenue per available room” for <code>revpar</code>. Keep the formula in the metric view. Supply a reviewed question and example SQL to demonstrate the intended filters, grouping and ranking.</p>
<p>Use short instructions for decisions the data cannot make. For example: “If someone asks for the top hotel without naming a metric, ask whether they mean room revenue or RevPAR.” Reviewing an example yourself differs from Genie marking an answer verified. In Chat mode, Genie can mark an answer verified when it uses an exact parameterized example query.</p>`,
      },
      {
        title: 'Separate examples from evaluation',
        body: `<p>Example SQL guides generation. Benchmarks test it. Write self-contained benchmark questions because each starts a fresh conversation. Add a reviewed SQL answer, an evaluation note describing acceptable behavior, or both. Include alternate wording and cases where two plausible formulas disagree.</p>
<p>In Chat or Agent mode, a judge rates the whole response, not whether SQL strings match. Check dates, filters, grouping and the chosen measure. If the agent ranks by revenue instead of RevPAR, correct the relevant context, then rerun the benchmark set.</p>`,
      },
      {
        title: 'Connect business terms to measures in Unity Ontology',
        body: `<p>Unity Ontology combines modeled knowledge, such as metric views, Pages and curated Genie Agents, with snippets learned from assets and usage. Genie One and Genie Code use this context automatically. Unity Search can also bring indexed external content into Genie One, but Genie Code does not use that content.</p>
<p>Open <strong>Discover → Ontology</strong> to explore a domain in Ontology Manager. For a routing Page, link “revenue per available room” to <code>travel.gold.hotel_metrics</code> and name <code>MEASURE(revpar)</code>. Explain when to use total revenue instead. This guides interpretation; verify the selected measure in the answer.</p>
<p>Other agents can retrieve context and save draft Pages through Model Context Protocol (MCP) tools with the caller’s permissions. Review drafts before publishing. A Page manager with <code>MANAGE PAGES</code> on the domain or a curator can publish, including through the Pages REST API. Check the Review queue for suggestions and compare domain retrievals with citations in the 30-day health metrics. Citations show use, not accuracy.</p>`,
      },
    ],
    example: {
      task: 'Benchmark “Which hotel led on RevPAR on December 1, 2026?” H1 earned $200 with 2 rooms available. H2 earned $150 with 1 available. Use this reference SQL.',
      code: `SELECT hotel_id, MEASURE(revpar) AS revpar_usd
FROM travel.gold.hotel_metrics
WHERE stay_date = DATE '2026-12-01'
GROUP BY hotel_id
ORDER BY revpar_usd DESC, hotel_id
LIMIT 1;`,
      result: 'H2 leads at $150 per available room. H1 earned more total revenue but only $100 per available room. An answer naming H1 calls for a review of the ranking measure.',
    },
    sources: [
      { label: 'Genie One, Genie Agents and Genie Code', url: 'https://docs.databricks.com/aws/en/genie/' },
      { label: 'Configure and share a Genie Agent', url: 'https://docs.databricks.com/aws/en/genie-agents/set-up' },
      { label: 'Curate data, examples and instructions', url: 'https://docs.databricks.com/aws/en/genie-agents/tune-quality' },
      { label: 'Test and monitor a Genie Agent', url: 'https://docs.databricks.com/aws/en/genie-agents/monitor' },
      { label: 'Unity Ontology', url: 'https://docs.databricks.com/aws/en/unity-ontology/' },
      { label: 'Ontology Manager and domain health', url: 'https://docs.databricks.com/aws/en/unity-ontology/ontology-manager' },
      { label: 'Pages and publishing permissions', url: 'https://docs.databricks.com/aws/en/uc-semantics/pages' },
      { label: 'Unity Ontology MCP tools', url: 'https://docs.databricks.com/aws/en/agents/mcp-tools/unity-ontology' },
    ],
    reviewed: '2026-12-18',
    quiz: [
      {
        q: 'The agent ranks hotels by total revenue when users explicitly ask for RevPAR. Which change best demonstrates the intended calculation?',
        opts: ['Attach more raw booking tables', 'Add the same question to benchmarks only', 'Document the measure and add reviewed example SQL ranking by RevPAR'],
        answer: 2,
        why: 'Metadata and example SQL guide how Genie interprets the request. A benchmark tests the result but does not teach the query.',
        section: 1,
      },
      {
        q: 'A benchmark asks “What about the previous month?” after a separate question about December revenue. How should you improve it?',
        opts: ['Run the two benchmarks in a fixed order', 'Name the metric, month and year in the question and supply a reference answer', 'Rerun the same question until the answer matches'],
        answer: 1,
        why: 'Each benchmark starts a new conversation. The question must supply the information that a follow-up would otherwise inherit.',
        section: 2,
      },
      {
        q: 'A colleague can open the agent but cannot query the same metric view you can. What should you check first?',
        opts: ['The colleague’s Unity Catalog privileges on the source and its parents', 'Whether the agent has enough example questions', 'Whether RevPAR has a display name'],
        answer: 0,
        why: 'Agent sharing and data access are separate. Genie evaluates source access using the end user’s Unity Catalog permissions.',
        section: 0,
      },
    ],
  },
};
