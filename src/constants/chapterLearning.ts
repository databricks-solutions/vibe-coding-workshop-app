/**
 * Chapter Learning Content
 *
 * Defines what the user built & learned in each chapter, displayed in the
 * chapter completion popup (CelebrationOverlay).
 *
 * Every chapter key in `CHAPTERS` (`src/constants/scoring.ts`) must have a
 * matching entry here so chapter completion always renders a rich summary,
 * bullets, and clickable Databricks services + official docs links.
 */

import type { ServiceKey } from '../components/ServicePopover';

export interface ChapterLearning {
  congratsTitle: string;
  summary: string;
  bullets: string[];
  /** Databricks service keys referenced in this chapter.
   *  Rendered as clickable service popovers + docs links in the completion popup. */
  services: ServiceKey[];
}

export const CHAPTER_LEARNING: Record<string, ChapterLearning> = {
  'Foundation': {
    congratsTitle: 'Foundation Complete!',
    summary: 'You laid the groundwork for your Databricks build.',
    bullets: [
      'Selected an industry use case and configured your coding assistant',
      'Set up your workshop repository and workspace connection',
      'Generated a Product Requirements Document (PRD) to guide every build step',
    ],
    services: [],
  },
  'Chapter 1': {
    congratsTitle: 'Databricks App Complete!',
    summary: 'You built and deployed a web application on Databricks Apps.',
    bullets: [
      'Designed a clean user interface with your coding assistant',
      'Built and verified the application locally',
      'Deployed your live web app to Databricks Apps',
    ],
    services: ['databricksApp'],
  },
  'Chapter 2': {
    congratsTitle: 'Lakebase Complete!',
    summary: 'You added operational PostgreSQL persistence to your Databricks App.',
    bullets: [
      'Provisioned a Lakebase PostgreSQL database with DDL and seed data',
      'Wired backend APIs and UI components to read and write operational state',
      'Deployed and verified your full-stack app on Databricks Apps',
    ],
    services: ['lakebase', 'databricksApp'],
  },
  'Chapter 3': {
    congratsTitle: 'Lakehouse Complete!',
    summary: 'You built an end-to-end Medallion data pipeline in Unity Catalog.',
    bullets: [
      'Registered Lakebase as a read-only Unity Catalog database catalog',
      'Ingested source tables into the Bronze layer with Change Data Feed (CDF)',
      'Built Silver layer transformations with Lakeflow Spark Declarative Pipelines (SDP)',
      'Designed Gold layer analytical models and deployed via Databricks Asset Bundles',
    ],
    services: ['dataIngestion', 'bronze', 'silver', 'gold', 'sdp'],
  },
  'Chapter 4': {
    congratsTitle: 'AI and Agents Complete!',
    summary: 'You turned governed Gold data into conversational analytics and dashboards.',
    bullets: [
      'Created a use-case plan for governed analytics and AI products',
      'Built Genie Agents powered by Unity Catalog Metric Views and Table-Valued Functions',
      'Created interactive AI/BI Dashboards for visual exploration',
      'Deployed and tuned assets for production self-service analytics',
    ],
    services: ['genieAgent', 'metricViews', 'tvf', 'aiBIDashboards', 'agents'],
  },
  'Semantic Layer': {
    congratsTitle: 'Semantic Layer Complete!',
    summary: 'You defined governed business metrics once in Unity Catalog for every AI and BI consumer.',
    bullets: [
      'Located and profiled your Gold analytical tables for KPI readiness',
      'Authored a Unity Catalog Metric View with certified dimensions, measures, and joins',
      'Added synonyms and semantic metadata so Genie answers business questions accurately',
      'Validated Metric View queries against your Databricks SQL Warehouse',
    ],
    services: ['metricViews', 'metricViewSynonyms', 'gold'],
  },
  'Genie Agent': {
    congratsTitle: 'Genie Agent Complete!',
    summary: 'You stood up, tuned, and benchmarked a governed Genie Agent on your semantic layer.',
    bullets: [
      'Created a Genie Agent grounded on your Unity Catalog Metric Views and tables',
      'Added curated instructions, join guidance, and SQL examples for complex questions',
      'Built and ran benchmark questions to verify accuracy and save ground-truth scores',
      'Hardened the Genie Agent for reliable business self-service',
    ],
    services: ['genieAgent', 'genieSpaces', 'metricViews', 'tvf'],
  },
  'Genie Ontology': {
    congratsTitle: 'Genie Ontology Complete!',
    summary: 'You modeled business domains and authored Genie One Pages so agents route questions with shared context.',
    bullets: [
      'Mapped your enterprise domain model and linked it to Unity Catalog assets',
      'Authored and published domain Pages with definitions, rules, and caveats',
      'Published a routing Page so Genie reliably connects questions to the right domain',
    ],
    services: ['discoverOntology', 'discoverDomains', 'discoverPages', 'discoverRouting'],
  },
  'Genie Activation': {
    congratsTitle: 'Genie Activation Complete!',
    summary: 'You activated your governed semantic layer and Genie Agent across dashboards, apps, and bundles.',
    bullets: [
      'Built an executive AI/BI Dashboard powered by your Metric Views and Genie Agent',
      'Synced curated analytics into Lakebase and packaged assets with Databricks Asset Bundles',
      'Delivered an end-to-end interactive analytics experience ready for stakeholders',
    ],
    services: ['aiBIDashboards', 'syncedTables', 'lakebase', 'databricksApp'],
  },
  'Activation': {
    congratsTitle: 'Reverse ETL Complete!',
    summary: 'You synced curated Gold analytics into Lakebase and launched an operational analytics app.',
    bullets: [
      'Planned and created Synced Tables using the Databricks REST API',
      'Pushed Gold layer data into Lakebase PostgreSQL via Databricks Synced Tables',
      'Designed and wired FastAPI routes and React views to the synced tables',
      'Deployed and validated end-to-end data freshness and query latency',
    ],
    services: ['syncedTables', 'lakebase', 'gold', 'databricksApp'],
  },
  'Refinement': {
    congratsTitle: 'Refinement Complete!',
    summary: 'You iterated on features, polished the experience, and redeployed end-to-end.',
    bullets: [
      'Enhanced application capabilities and verified edge cases',
      'Redeployed and validated the complete solution in your workspace',
    ],
    services: ['databricksApp'],
  },
  'Agent Skills': {
    congratsTitle: 'Agent Skills Complete!',
    summary: 'You authored a reusable SKILL.md governance workflow for automated data contract validation.',
    bullets: [
      'Designed a structured SKILL.md specification for Gold table data contracts',
      'Automated Unity Catalog tagging and schema compliance validation checks',
      'Packaged and verified your reusable Agent Skill for team-wide certification workflows',
    ],
    services: ['gold', 'agents'],
  },
  'Agents Accelerator': {
    congratsTitle: 'Agents Accelerator Complete!',
    summary: 'You built, evaluated, deployed, and monitored a production-ready agent app on Databricks.',
    bullets: [
      'Built a production agent with Agent Bricks & Agents on Apps (ResponsesAgent)',
      'Wired Managed, External, and Custom MCP tools (UC Functions, Vector Search, Genie, SQL)',
      'Forwarded user identity through on-behalf-of-user auth (X-Forwarded-Access-Token)',
      'Persisted conversation state with Lakebase Memory and versioned prompts in MLflow Prompt Registry',
      'Evaluated quality with MLflow 3 GenAI (mlflow.genai.evaluate + LLM-as-judge scorers + Review App)',
      'Monitored production traffic with Unity AI Gateway inference tables and scheduled scorers',
    ],
    services: ['agents', 'agentFramework', 'toolsMcp', 'lakebaseMemory', 'mlflowPromptRegistry', 'mlflowEval', 'mlflowMonitoring'],
  },
  'Clean Up': {
    congratsTitle: 'Clean Up Complete!',
    summary: 'You safely removed workshop resources from your Databricks workspace.',
    bullets: [
      'Identified all Databricks apps, databases, schemas, dashboards, and jobs created',
      'Safely cleaned up workshop assets without impacting shared resources',
      'Left your workspace tidy and ready for your next project',
    ],
    services: [],
  },
};
