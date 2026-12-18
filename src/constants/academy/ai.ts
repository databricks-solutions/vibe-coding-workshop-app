import type { LessonGuide } from './types';

export const aiLessons: Record<string, LessonGuide> = {
  'genai-agents': {
    title: 'Build and test a tool-calling agent',
    outcome: 'Trace a booking question from the AppKit chat window to the right tool and verify the evidence behind the answer.',
    level: 'Intermediate',
    audience: 'App developers and data teams building their first agent',
    prerequisites: 'Know how a Databricks App runs and how AppKit connects a chat interface to a backend.',
    related: ['apps', 'appkit'],
    aliases: ['GenAI Agent Course', 'Track A', 'Agent Bricks', 'ResponsesAgent', '2-Apps', '06d', 'connect agent to chat', 'tool selection'],
    sections: [
      {
        title: 'Specify what a good answer needs',
        body: `<p>Start the agent course at <code>genai-agents/00-course-orchestrator</code>. In <code>docs/agent_spec.yaml</code>, describe who is asking, what decision they need to make and what would count as evidence. In <code>docs/agent_tool_plan.yaml</code>, choose only the tools that can supply it.</p>
<p>“How many bookings did we cancel?” needs a count from governed data. “When is a cancellation refundable?” needs the applicable policy. Give each tool a description that distinguishes these cases. For a question that needs both, require both sources or say which part remains unanswered.</p>`,
      },
      {
        title: 'Match the chat integration to the deployment',
        body: `<p>Track A builds a Python Agent App separately from the AppKit frontend. Test the agent first. Then use <code>06d-appkit-agent-app-proxy</code>: the UI calls <code>/api/chat</code> on its own backend, which calls the Agent App and streams the answer back. A Model Serving endpoint uses the workshop’s <code>06</code> branch instead.</p>
<p>Check the deployed server’s route and message format. Track A’s deployment check targets <code>/invocations</code>, while the legacy MLflow AgentServer documentation describes <code>/responses</code>. For new agents, Databricks recommends the Agent Bricks CLI and Agent Runtime. Its quickstart uses <code>/api/invocations</code> with a request ID, session ID and input messages. These contracts are not interchangeable.</p>`,
      },
      {
        title: 'Prove that a tool ran',
        body: `<p>A greeting tests the connection but can succeed with every tool disconnected. Ask a question with a known result. In the MLflow trace, find the tool call, check its arguments and compare its output with the final answer. Repeat through AppKit to catch integration errors.</p>
<p>AppKit skills <code>07</code> and <code>08</code> connect chat history and feedback. Keep the trace ID with the assistant message so a reviewer can inspect the exact turn behind a thumbs-down. Use reviewed failures as test cases before approving a release.</p>`,
      },
    ],
    example: {
      task: 'Test “How many West bookings were cancelled in May, and what is the refund deadline?” using sample data with 12 cancellations and a 48-hour rule.',
      code: `Expected tool results:
Genie → West, May, cancelled → 12 bookings
Policy lookup → Flexible rates, §2 → 48 hours before check-in`,
      result: 'The answer reports 12 cancellations and cites the deadline for flexible rates. It does not claim all 12 qualified: the count provides no cancellation times or rate types.',
    },
    sources: [
      { label: 'Agent Bricks quickstart', url: 'https://docs.databricks.com/aws/en/agents/quickstart' },
      { label: 'Legacy agent server and Agent Runtime compared', url: 'https://docs.databricks.com/aws/en/agents/custom-agents/author-agent' },
      { label: 'Agent observability and quality', url: 'https://docs.databricks.com/aws/en/mlflow3/genai/agent-observability-and-quality' },
    ],
    reviewed: '2026-12-13',
    quiz: [
      {
        q: 'A manager asks for the number of refunds issued yesterday. Which evidence should the agent use?',
        opts: ['The refund policy', 'A query over completed refunds for that date', 'The number of cancelled bookings'],
        answer: 1,
        why: 'A policy defines eligibility and a cancellation might not lead to a refund. The count must measure the event the manager asked about.',
        section: 0,
      },
      {
        q: 'Your workshop output is a separate Python Agent App, not a serving endpoint. Which AppKit branch connects it?',
        opts: ['06d, the Agent App proxy', '06, the serving endpoint integration', '07, chat history'],
        answer: 0,
        why: 'The deployment determines the client contract. The proxy connects the two apps; history depends on a working chat stream.',
        section: 1,
      },
      {
        q: 'The app answers “Hello.” What is the strongest next check?',
        opts: ['Repeat the greeting in a new chat', 'Confirm the app status is running', 'Compare a known answer with its tool call and result in the trace'],
        answer: 2,
        why: 'A trace for a data question shows whether the agent used the intended tool, queried the right period and reported the result accurately.',
        section: 2,
      },
    ],
  },
  'ml-pipelines': {
    title: 'Train and batch-score models in Unity Catalog',
    outcome: 'Build a churn training set without future information and reuse its feature lookups for batch predictions.',
    level: 'Advanced',
    audience: 'Data scientists and ML engineers working with time-dependent features',
    prerequisites: 'Understand Gold tables, Unity Catalog names and how to fit a model from a labeled DataFrame.',
    related: ['medallion', 'uc'],
    aliases: ['ML Pipelines on Unity Catalog', 'ML Pipeline Setup', 'Feature Store', 'Feature Engineering', 'point-in-time joins', 'score_batch', 'batch inference', 'training serving skew'],
    sections: [
      {
        title: 'Define the prediction time before joining features',
        body: `<p>Stage 8 starts from Gold data. For each customer, predict whether they will churn in the next 30 days. Keep the prediction cutoff in <code>as_of</code> and the later outcome in <code>churn</code>. Joining today’s customer record to historical labels could reveal the cancellation you are trying to predict.</p>
<p>Build a time series feature table keyed by customer and the time the features became available. Mark the time key as <code>TIMESERIES</code>. With <code>timestamp_lookup_key</code>, the join selects the latest matching row no later than the cutoff. Check for missing matches and stale values before fitting.</p>`,
      },
      {
        title: 'Package the lookup with the model',
        body: `<p>Assume <code>labels</code> contains just the customer ID, cutoff and label. Keep the keys for joining, then exclude them from the model inputs. The feature table below already contains a 30-day booking count for each snapshot.</p>
<pre>from databricks.feature_engineering import FeatureEngineeringClient, FeatureLookup

fe = FeatureEngineeringClient()
lookup = FeatureLookup(
    table_name="main.ml.customer_features",
    feature_names=["bookings_30d"],
    lookup_key="customer_id",
    timestamp_lookup_key="as_of",
)
training = fe.create_training_set(
    df=labels, label="churn", feature_lookups=[lookup],
    exclude_columns=["customer_id", "as_of"],
)
train_df = training.load_df()</pre>
<p>Fit on earlier cutoffs and validate on later ones. Log the parameters, cutoff range and held-out metrics in MLflow. Use <code>fe.log_model</code> with <code>training_set=training</code> to save the lookup metadata alongside the fitted model. Include any fitted preprocessing in the model pipeline; notebook-only transformations will not replay at scoring time.</p>`,
      },
      {
        title: 'Score a known version with fresh inputs',
        body: `<p>Register the model with a signature in Unity Catalog. After validation, assign an alias such as <code>champion</code> to the approved version. The name is your convention. Record the resolved version with each prediction batch so you can explain past results after the alias moves.</p>
<p>Pass <code>fe.score_batch</code> a DataFrame with the lookup keys, including the same timestamp name and type used in training. A supplied column named like a feature overrides its lookup. Check the input schema and freshness even when scoring succeeds. The workshop separates feature refresh, training and inference into jobs so scoring need not retrain the model.</p>`,
      },
    ],
    example: {
      task: 'Score customer 42 as of May 10 using registered model version 7. The May 8 snapshot shows three bookings; the May 12 snapshot shows four.',
      code: `# batch contains customer_id and as_of with their training types
predictions = fe.score_batch(
    model_uri="models:/main.ml.churn/7",
    df=batch.select("customer_id", "as_of"),
)
predictions.select("customer_id", "bookings_30d", "prediction").show()`,
      result: 'The feature value is 3, not 4. The May 12 snapshot was unavailable at the cutoff. The prediction depends on version 7 of the fitted model.',
    },
    sources: [
      { label: 'Point-in-time feature joins', url: 'https://docs.databricks.com/aws/en/machine-learning/feature-store/time-series' },
      { label: 'Train models with feature tables', url: 'https://docs.databricks.com/aws/en/machine-learning/feature-store/train-models-with-feature-store' },
      { label: 'Manage model versions and aliases in Unity Catalog', url: 'https://docs.databricks.com/aws/en/machine-learning/manage-model-lifecycle/' },
    ],
    reviewed: '2026-12-13',
    quiz: [
      {
        q: 'For a May 10 cutoff, a customer has snapshots from May 8 and May 12. Which training input is valid?',
        opts: ['The May 12 snapshot', 'An average of both snapshots', 'The May 8 snapshot'],
        answer: 2,
        why: 'Only May 8 was available at prediction time. Averaging both snapshots still leaks future information.',
        section: 0,
      },
      {
        q: 'The training notebook standardizes features after the lookup. How can inference apply the same fitted scaling?',
        opts: ['Fit a new scaler on each batch', 'Package the fitted scaler with the estimator and log the training set metadata', 'Save the scaler settings only in a run note'],
        answer: 1,
        why: 'The lookup retrieves feature values. The fitted pipeline must carry the transformation that turns those values into model inputs.',
        section: 1,
      },
      {
        q: 'A batch includes an old bookings_30d column. How do you ensure the packaged lookup supplies that value?',
        opts: ['Drop the stale feature and keep the lookup keys', 'Rename the model alias', 'Set the stale column to zero'],
        answer: 0,
        why: 'An input column with the feature name overrides the automatic lookup, even when its value is zero.',
        section: 2,
      },
    ],
  },
  'agent-memory': {
    title: 'Separate conversation state from agent memory',
    outcome: 'Choose which context to resume in a thread and which facts to recall across conversations.',
    level: 'Intermediate',
    audience: 'Agent developers adding follow-ups and personalization',
    prerequisites: 'Understand agent tool calls, verified user identity and the role of Lakebase in the workshop.',
    related: ['genai-agents', 'agent-auth', 'lakebase'],
    aliases: ['Agent Memory', 'managed memory', 'Lakebase checkpointing', 'thread_id', 'session_id', 'actor_id', 'remember preferences', 'resume chat'],
    sections: [
      {
        title: 'Resume the right conversation',
        body: `<p>After “Show May bookings for West,” the follow-up “What about June?” needs the metric and region from this conversation. Track A uses Lakebase with <code>AsyncDatabricksSession</code> and a stable <code>thread_id</code> to load recent turns. A new chat should start a different thread.</p>
<p>Distinguish the transcript shown by the UI from the state the agent actually reads. If a chat reopens but follow-ups fail, check that the backend resumes the same authorized thread and supplies its context to the agent. A saved message in the sidebar alone cannot do that.</p>`,
      },
      {
        title: 'Keep durable preferences separate',
        body: `<p>“Always show amounts in euros” may be worth retaining across chats. “Only show West for this report” belongs to the current session. Store a concise preference, recall relevant entries before answering and let the user correct or remove them. Query current booking totals again instead of remembering yesterday’s answer as fact.</p>
<p>The workshop manages its own Lakebase state. Databricks also offers managed agent sessions and memory in Beta, both backed by Lakebase. An app or memory pipeline can extract facts into the independent memory store. Deleting a session does not erase those facts. For managed stores created after December 8, 2026, memory history can trace new entries back to a session, request or pipeline run.</p>`,
      },
      {
        title: 'Choose the owner in trusted code',
        body: `<p>For managed stores, <code>actor_id</code> identifies the subject and <code>session_id</code> identifies a conversation. Derive the actor from the verified caller and check that the requested session belongs to that actor. Reject a personal-memory request without a verified identity.</p>
<p>Store permissions control access. An actor ID organizes entries but does not restrict what an authorized store client can read. Use separate stores when you need a strict isolation boundary. For a preference that should span sessions, omit the session ID on the memory entry.</p>`,
      },
    ],
    example: {
      task: 'Save a verified user’s currency preference in an existing AgentKit memory store, then recall it in a new conversation.',
      code: `# verified_user_id comes from the app, not the chat message.
memory_store.put(
    actor_id=verified_user_id,
    path="/preferences/currency.md",
    content="Display monetary amounts in EUR.",
    description="Preferred display currency",
)
matches = memory_store.search(
    actor_id=verified_user_id, query="display currency", limit=1
)`,
      result: 'The new chat can recall EUR without inheriting the earlier West filter. Any currency conversion still needs an appropriate exchange rate and date.',
    },
    sources: [
      { label: 'Agent memory and sessions', url: 'https://docs.databricks.com/aws/en/agents/custom-agents/stateful-agents' },
      { label: 'Managed agent sessions', url: 'https://docs.databricks.com/aws/en/agents/agent-memory/managed-sessions' },
      { label: 'Agent memory and actor isolation', url: 'https://docs.databricks.com/aws/en/agents/agent-memory/managed-memory' },
      { label: 'Memory history', url: 'https://docs.databricks.com/aws/en/agents/agent-memory/memory-history' },
    ],
    reviewed: '2026-12-18',
    quiz: [
      {
        q: 'A user says “For this report only, filter to West.” Where should that instruction go?',
        opts: ['In the current thread', 'In their permanent profile', 'In shared team memory'],
        answer: 0,
        why: 'The filter explains follow-ups in this report. Saving it as a preference would silently narrow unrelated future reports.',
        section: 0,
      },
      {
        q: 'A user deletes a conversation and asks to forget a preference extracted from it. What remains to do?',
        opts: ['Start a new session', 'Clear the visible chat list', 'Remove the preference from the separate memory store'],
        answer: 2,
        why: 'A durable memory has its own lifecycle. Removing the source conversation leaves the extracted entry in place.',
        section: 1,
      },
      {
        q: 'A single application serves many users from a shared memory store. Where should it obtain the actor ID?',
        opts: ['From a name in the message', 'From the verified identity in the application', 'From whichever thread was last active'],
        answer: 1,
        why: 'The application must enforce ownership. Store access is broader than the actor filter used during retrieval.',
        section: 2,
      },
    ],
  },
  'agent-auth': {
    title: 'Choose whose permissions an agent uses',
    outcome: 'Choose app or user authorization for each tool and verify that a user-specific query respects the caller’s grants.',
    level: 'Intermediate',
    audience: 'App developers and administrators connecting agents to governed data',
    prerequisites: 'Know what a Databricks App service principal is and how Unity Catalog grants control data access.',
    related: ['apps', 'uc'],
    aliases: ['Agent Authentication', 'app authorization', 'user authorization', 'on-behalf-of-user', 'OBO', 'OAuth scopes', 'user_api_scopes', 'Genie permissions'],
    sections: [
      {
        title: 'Choose an identity for each operation',
        body: `<p>Databricks gives each app a dedicated service principal. App authorization uses that identity’s grants, which suits background work and shared configuration. A person signing in to the UI does not automatically make downstream calls run as that person.</p>
<p>Use user authorization, also called on-behalf-of-user (OBO), when the answer depends on the caller’s access. For example, region managers querying bookings through Genie should see the rows their individual Unity Catalog policies allow. The same app can still write operational metrics as itself.</p>`,
      },
      {
        title: 'Separate API scopes from data grants',
        body: `<p>With user authorization enabled, Databricks restricts the user’s access token to approved scopes and supplies it to the app in <code>x-forwarded-access-token</code>. Use the request’s user context for user-specific tools. Keep credentials out of prompts, chat history and traces.</p>
<p>In a bundle, declare <code>user_api_scopes</code> on the app resource in <code>databricks.yml</code>. This example requests the Genie and SQL APIs. Request only what the app uses. Default identity scopes do not authorize data access, and adding an API scope cannot grant missing table or warehouse permissions.</p>
<pre>resources:
  apps:
    booking_agent:
      name: booking-agent
      source_code_path: ./
      user_api_scopes: [genie, sql]</pre>`,
      },
      {
        title: 'Verify both apps and the final query',
        body: `<p>In the workshop’s <code>06d</code> path, permission for the AppKit service principal to call the Agent App is separate from permission to query user data. Adding an app resource with <code>CAN USE</code> lets one app invoke the other. It does not prove that the final tool ran as the viewer.</p>
<p>Test the full route with two approved test users whose allowed regions differ. Compare each result with that user’s direct query. If a user-specific tool has no verified user context, stop that operation and explain the access requirement. Do not silently retry with the app’s broader grants.</p>`,
      },
    ],
    example: {
      task: 'A West manager can open chat and consented to the SQL scope, but a booking query is denied. The app’s scheduled summary succeeds.',
      result: 'The scheduled summary proves only the app identity has access. Confirm the interactive query runs as the manager, then check that user’s warehouse access and Unity Catalog grants. Retest with the manager and confirm East rows remain excluded.',
    },
    sources: [
      { label: 'Configure authorization in a Databricks app', url: 'https://docs.databricks.com/aws/en/dev-tools/databricks-apps/auth' },
      { label: 'Authentication for agents', url: 'https://docs.databricks.com/aws/en/agents/custom-agents/agent-authentication' },
      { label: 'Add another Databricks app as a resource', url: 'https://docs.databricks.com/aws/en/dev-tools/databricks-apps/apps-resource' },
    ],
    reviewed: '2026-12-13',
    quiz: [
      {
        q: 'A nightly job refreshes shared reference data without an interactive user. Which identity fits?',
        opts: ['The last person who viewed the app', 'The app service principal with the required grants', 'A region manager selected in the prompt'],
        answer: 1,
        why: 'The refresh is app-owned work. It needs explicit resource grants and should not depend on a viewer’s session.',
        section: 0,
      },
      {
        q: 'A user has consented to the SQL scope. Does this let them query a table for which they lack SELECT?',
        opts: ['Yes, if the service principal has SELECT', 'Yes, after restarting the app', 'No, user authorization still checks the user’s grants'],
        answer: 2,
        why: 'An OAuth scope limits which APIs the app can call. It does not add Unity Catalog privileges to the user.',
        section: 1,
      },
      {
        q: 'The proxy can reach the Agent App, but the personal report tool has no user context. What should it do?',
        opts: ['Stop and report the missing authorization', 'Return the shared service principal’s result', 'Ask the model to infer the viewer’s region'],
        answer: 0,
        why: 'The app-to-app permission establishes connectivity, not the identity needed to apply the viewer’s data policies.',
        section: 2,
      },
    ],
  },
  'knowledge-assistant': {
    title: 'Answer document questions with citations',
    outcome: 'Route a policy question to the workshop’s Knowledge Assistant and check whether its citation supports the answer.',
    level: 'Beginner',
    audience: 'Domain experts and builders reviewing answers from business documents',
    prerequisites: 'Understand the difference between files in a Unity Catalog volume and rows in a table.',
    related: ['uc'],
    aliases: ['Knowledge Assistant', 'Agent Bricks Knowledge Assistant', 'KA', 'managed RAG', 'document Q&A', 'sync documents', 'check citations'],
    sections: [
      {
        title: 'Decide whether a document can answer the question',
        body: `<p>The workshop can use Knowledge Assistant as an optional document tool. It retrieves relevant passages and generates an answer with citations, a pattern called retrieval-augmented generation (RAG). Use it for “What does the flexible rate cover?” Use the analytics tool, such as a Genie Agent, for “How many flexible rates did we sell?”</p>
<p>Databricks now lists Knowledge Assistant as a legacy offering. If your workshop provides one, these steps explain how to use and assess it. For new projects, Databricks recommends Genie Agents for low-code experiences over documents and data or the Agent Bricks CLI for a custom agent.</p>`,
      },
      {
        title: 'Check the source before changing the prompt',
        body: `<p>For a workshop volume, select the folder containing approved policy files. Describe its audience, region, rate types and effective dates. Remove conflicting drafts from the source. After updating a file, run <code>Sync</code> on the knowledge source and wait for it to finish before retesting.</p>
<p>Verify the files were eligible for ingestion. For example, the legacy assistant skips files over 100 MB and filenames beginning with a period or underscore. Check who may query the endpoint as well as who manages its sources. Give readers query access rather than permission to change the assistant.</p>`,
      },
      {
        title: 'Read the cited passage',
        body: `<p>Test one answerable question, one exception and one case outside the documents. Open each citation. Does the passage state the claimed deadline, apply to this rate and cover the booking date? A link to the right document can still point to the wrong rule.</p>
<p>If the source is missing, check ingestion and synchronization. If the passage is present but misread, add a reviewed example and clarify the instructions. When evidence is missing or contradictory, ask for the missing detail or refer the question to a policy owner.</p>`,
      },
    ],
    example: {
      task: 'A guest asks whether a prepaid booking can be refunded 72 hours before arrival. The only passage retrieved says flexible bookings are refundable up to 48 hours before arrival.',
      result: 'The passage covers flexible rates only. Cite it with that limitation, explain that prepaid eligibility is unconfirmed and request the prepaid terms. Do not infer eligibility from the 72-hour notice.',
    },
    sources: [
      { label: 'Knowledge Assistant: sources, sync and limitations', url: 'https://docs.databricks.com/aws/en/agents/agent-bricks/knowledge-assistant' },
      { label: 'Genie Agents', url: 'https://docs.databricks.com/aws/en/genie-agents/' },
      { label: 'Agent Bricks quickstart for custom agents', url: 'https://docs.databricks.com/aws/en/agents/quickstart' },
    ],
    reviewed: '2026-12-13',
    quiz: [
      {
        q: 'Which question belongs with the workshop’s document tool?',
        opts: ['How many rooms are available tonight?', 'What was May revenue?', 'Which cancellation exceptions does the policy list?'],
        answer: 2,
        why: 'A policy passage can establish the exceptions. Availability and revenue require current or historical operational data.',
        section: 0,
      },
      {
        q: 'An updated policy is in the source folder, but the assistant cites the previous deadline. What should you check first?',
        opts: ['Whether the updated document was eligible and the source synced', 'Whether a longer answer would help', 'Whether the analytics query used the right month'],
        answer: 0,
        why: 'Replacing a file in the volume does not by itself refresh the legacy assistant’s knowledge source.',
        section: 1,
      },
      {
        q: 'The citation mentions the right hotel but a different rate type. How should you grade the answer?',
        opts: ['Pass because a citation exists', 'Mark the claim unsupported for this rate', 'Pass if the answer sounds confident'],
        answer: 1,
        why: 'The evidence must support the particular claim and its conditions, not merely identify a related document.',
        section: 2,
      },
    ],
  },
  'mlflow-eval': {
    title: 'Evaluate agent changes with MLflow',
    outcome: 'Compare two agent versions on the same questions and use failed traces to decide what to fix before release.',
    level: 'Intermediate',
    audience: 'Agent developers and domain reviewers deciding whether a change is ready',
    prerequisites: 'Know how to inspect a tool call in an MLflow trace and identify the evidence a good answer needs.',
    related: ['genai-agents'],
    aliases: ['MLflow GenAI Evaluation', 'mlflow.genai.evaluate', 'evaluation dataset', 'LLM as judge', 'scorers', 'Prompt Registry', 'compare prompts', 'quality gate'],
    sections: [
      {
        title: 'Turn a user journey into test cases',
        body: `<p>Start with a real decision: “Can I refund this booking?” Include flexible and prepaid rates, an unknown rate and dates on either side of the deadline. Write down the expected facts or the clarification the agent should request. Have a domain expert check the cases before treating them as ground truth.</p>
<p>The workshop requires at least 20 benchmark rows, covering every category in the spec, user journey and tool smoke test. This is a course gate, not an MLflow minimum or a guarantee of accuracy. Hold the dataset and scorer versions fixed when comparing candidates.</p>`,
      },
      {
        title: 'Match each scorer to the evidence it needs',
        body: `<p>Use a code scorer for a strict requirement such as valid JSON or an exact booking ID. Use a Guidelines judge for a written rule such as “Ask for the rate type when missing.” Compare judgment calls with human reviews to catch an ambiguous rubric.</p>
<p><code>RelevanceToQuery</code> checks whether an answer addresses the question. <code>Correctness</code> compares it with supplied expectations. <code>RetrievalGroundedness</code> asks whether the retrieved evidence supports it. An answer can faithfully repeat an obsolete policy and still be wrong about today’s deadline.</p>`,
      },
      {
        title: 'Compare the same cases, then inspect the trace',
        body: `<p>For direct evaluation, <code>mlflow.genai.evaluate</code> passes each row’s <code>inputs</code> as named arguments to <code>predict_fn</code>. Use a traced function matching those names. Inspect the failed rows as well as the averages. If the trace shows a wrong tool, revise its description. If retrieval returned an obsolete policy, fix the source before rewriting the prompt.</p>
<p>Record the candidate code, model and prompt versions. In MLflow Prompt Registry (Beta), versions are immutable and aliases such as <code>@staging</code> and <code>@production</code> are movable references. After review, verify which version the app actually loads. A process that loaded a prompt at startup must reload it to see a change.</p>`,
      },
    ],
    example: {
      task: 'Check a candidate against a sample flexible-rate policy. Assume a traced answer(question) function and an active MLflow experiment.',
      code: `import mlflow
from mlflow.genai.scorers import Correctness, RelevanceToQuery

cases = [{
    "inputs": {"question": "When can I cancel a flexible rate?"},
    "expectations": {
        "expected_facts": ["Cancel at least 48 hours before check-in."]
    },
}]
results = mlflow.genai.evaluate(
    data=cases, predict_fn=answer,
    scorers=[RelevanceToQuery(), Correctness()],
)`,
      result: 'A reply of “24 hours before check-in” addresses the question but contradicts the expected fact. Review the trace for the source of the discrepancy, then rerun the full benchmark after the fix.',
    },
    sources: [
      { label: 'Evaluate your agent with MLflow', url: 'https://docs.databricks.com/aws/en/mlflow3/genai/eval-monitor/concepts/eval-harness' },
      { label: 'Scorers and LLM judges', url: 'https://docs.databricks.com/aws/en/mlflow3/genai/eval-monitor/concepts/scorers' },
      { label: 'Built-in judges and required inputs', url: 'https://docs.databricks.com/aws/en/mlflow3/genai/eval-monitor/concepts/judges/' },
      { label: 'MLflow Prompt Registry', url: 'https://docs.databricks.com/aws/en/mlflow3/genai/prompt-version-mgmt/prompt-registry/' },
    ],
    reviewed: '2026-12-13',
    quiz: [
      {
        q: 'A benchmark has 25 variations of a common question but no example of a required tool. Does it meet the workshop gate?',
        opts: ['No, add cases covering the missing tool and journey', 'Yes, because it exceeds 20 rows', 'Yes, if all the existing cases pass'],
        answer: 0,
        why: 'The row count and coverage checks are separate. Repetition cannot establish that an untested tool works.',
        section: 0,
      },
      {
        q: 'Every response must be parseable JSON with a booking_id field. Which scorer should enforce this?',
        opts: ['A relevance judge', 'A code scorer that parses and checks the schema', 'A judge comparing the tone to an example'],
        answer: 1,
        why: 'Parsing and field validation give a repeatable decision for a precise structural requirement.',
        section: 1,
      },
      {
        q: 'A candidate cites the wrong deadline. Its trace shows retrieval returned only an expired policy. What should change first?',
        opts: ['The passing threshold', 'The wording of the expected fact', 'The available policy source and its retrieval'],
        answer: 2,
        why: 'The trace locates the failure before answer generation. Restore the current evidence and rerun the same cases.',
        section: 2,
      },
    ],
  },
  'agent-monitoring': {
    title: 'Monitor agent quality in production',
    outcome: 'Configure a sampled MLflow scorer and turn a production failure into a repeatable regression test.',
    level: 'Advanced',
    audience: 'Teams operating deployed agents and responding to quality regressions',
    prerequisites: 'Understand MLflow traces and offline scorers, and identify the experiment receiving production traces.',
    related: ['mlflow-eval'],
    aliases: ['Production Monitoring & AI Gateway', 'Unity Gateway', 'continuous evaluation', 'online monitoring', 'ScorerSamplingConfig', 'SQL alerts', 'guardrails', 'inference tables', 'rollback'],
    sections: [
      {
        title: 'Check what a live trace contains',
        body: `<p>Find a recent deployed request in the intended MLflow experiment. Check the input, response, tool calls and version information before scheduling a scorer. Choose a check that works with those fields. Relevance can use live inputs and outputs; a correctness judge that needs a reference answer cannot assume one is present.</p>
<p>MLflow production monitoring is in Beta. Check the experiment’s serverless budget policy. For traces stored in Unity Catalog, configure the monitoring SQL warehouse on the experiment with <code>set_databricks_monitoring_sql_warehouse_id</code>. A warehouse setting in the app process alone does not configure the monitoring job.</p>`,
      },
      {
        title: 'Register, start and inspect a sample',
        body: `<p>Register the tested scorer against the production experiment, then start the object returned by registration. Choose a sampling rate based on cost, traffic and the risk of missing an issue. A 10% rate is an example for a relevance judge, not a platform default or an exact quota.</p>
<p>Allow time for background processing, then inspect scorer feedback on evaluated traces. Track the number scored alongside the failure rate. A quiet dashboard could mean low volume, a filter that matches nothing or a stalled job. It does not establish that every answer passed.</p>`,
      },
      {
        title: 'Separate live controls from quality monitoring',
        body: `<p>The workshop calls its optional gateway step AI Gateway. Current documentation describes Unity Gateway: configured service policies can apply guardrails during a request, and rate limits control traffic. Request and response logging to Delta is a separate configuration choice. Decide what is appropriate to retain and who may read it.</p>
<p>A background score arrives after the response. It cannot block that response or replace a trace of the agent’s tool calls. The workshop adds SQL alerts and automated triage as separate steps. Define the time window, minimum sample and responsible owner for each alert.</p>`,
      },
      {
        title: 'Follow a failure back to a release',
        body: `<p>Compare failures by tool, version and question type. Review a representative trace with the domain owner and turn a sanitized example into an offline test. Rerun that case alongside existing tests so a fix for one route does not break another.</p>
<p>Roll back the component that changed. Moving a model alias such as <code>@champion</code> affects consumers that resolve it again. It does not replace deployed app code or a pinned version. Restore the known-good app release for a code regression, then verify the running version and fresh traces.</p>`,
      },
    ],
    example: {
      task: 'With the production experiment active and monitoring prerequisites in place, start a new relevance monitor on a sample of traffic.',
      code: `from mlflow.genai.scorers import RelevanceToQuery, ScorerSamplingConfig

judge = RelevanceToQuery().register(name="booking_relevance")
judge = judge.start(
    sampling_config=ScorerSamplingConfig(sample_rate=0.1)
)`,
      result: 'If 8 of 100 scored traces fail, the observed failure rate is 8% of the sample. Inspect those eight traces for a shared cause. Unscored requests are neither passes nor failures.',
    },
    sources: [
      { label: 'Set up MLflow production monitoring', url: 'https://docs.databricks.com/aws/en/mlflow3/genai/eval-monitor/production-monitoring' },
      { label: 'Built-in judge requirements', url: 'https://docs.databricks.com/aws/en/mlflow3/genai/eval-monitor/concepts/judges/' },
      { label: 'AI governance with Unity Gateway', url: 'https://docs.databricks.com/aws/en/ai-gateway/' },
      { label: 'Model aliases and deployment', url: 'https://docs.databricks.com/aws/en/machine-learning/manage-model-lifecycle/' },
    ],
    reviewed: '2026-12-13',
    quiz: [
      {
        q: 'Live traces have questions and answers but no reference facts. Which check can run without adding labels?',
        opts: ['Correctness against expected facts', 'Exact match against a reference answer', 'Relevance to the question'],
        answer: 2,
        why: 'Relevance uses the request and response. The other two checks require a reference that these traces lack.',
        section: 0,
      },
      {
        q: 'A team needs a policy check before a model response reaches the caller. Which control fits?',
        opts: ['A supported inline gateway guardrail', 'A background scorer with 100% sampling', 'An hourly SQL alert'],
        answer: 0,
        why: 'Sampling every trace increases coverage but still runs after the call. An inline policy can act during the request.',
        section: 2,
      },
      {
        q: 'A new app release formats tool arguments incorrectly. The model version did not change. What should you roll back?',
        opts: ['The monitoring sample rate', 'The app release that changed the tool call', 'The model alias'],
        answer: 1,
        why: 'The defect is in the deployed code. Restoring the app and checking a fresh trace verifies the correct tool arguments are in use.',
        section: 3,
      },
    ],
  },
};
