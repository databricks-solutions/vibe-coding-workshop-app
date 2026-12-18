import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serviceData } from '../../src/components/ServicePopover.utils.ts';
import { loadComponentModule } from './loadComponent.ts';

const { GENIE_STAGES, SKILLS, SKILL_MAP, TOURS } = await loadComponentModule<
  typeof import('../../src/constants/academy/workshop.ts')
>('src/constants/academy/workshop.ts');
const { TRACK_MAP, TOUR_LIST, MODULE_MAP } = await loadComponentModule<
  typeof import('../../src/components/skills/navModel.ts')
>('src/components/skills/navModel.ts');

test('Academy overrides cover skills, tour trees, narration, tiers and inputs without changing navigation IDs', () => {
  assert.equal(GENIE_STAGES.find(s => s.orch === 'gaccel-ont')?.label, 'Unity Ontology');
  assert.equal(TRACK_MAP.gaccel.label, 'Genie Accelerator');
  assert.match(TRACK_MAP.gaccel.outcome, /Unity Ontology/);
  assert.match(TOURS.e.tree, /data-skill="gaccel-ont".*Unity Ontology/);
  assert.match(TOURS.e.steps.find(s => s.skillIds?.[0] === 'gaccel-ont')!.narration, /Discover → Ontology/);
  assert.match(SKILL_MAP['gaccel-routing'].rationale!, /MEASURE\(revpar\)/);
  assert.match(SKILL_MAP['gaccel-pages'].rationale!, /MANAGE PAGES/);
  assert.match(SKILL_MAP['gaccel-pages'].rationale!, /REST API/);
  for (const item of [...SKILLS, ...GENIE_STAGES, ...TOUR_LIST, ...Object.values(TOURS), TRACK_MAP.gaccel]) {
    assert.doesNotMatch(JSON.stringify(item), /Genie Ontology|Genie[ -]Spaces?\b|\bUO\b/i);
  }
  for (const id of ['gaccel-ont', 'gaccel-domain', 'gaccel-pages', 'gaccel-routing']) {
    assert.doesNotMatch(JSON.stringify(SKILL_MAP[id]), /\bBeta\b|no public API|UI-preferred|right space/i);
  }
});

test('lessons and service popups point to the current Genie, context and metric view references', () => {
  const sources = MODULE_MAP.genie.sources.map(s => s.url);
  assert.equal(serviceData.discoverOntology.docUrl, 'https://docs.databricks.com/aws/en/unity-ontology/');
  assert.ok(sources.includes(serviceData.discoverOntology.docUrl));
  assert.ok(sources.includes(serviceData.genieAgent.docUrl));
  assert.ok(sources.includes('https://docs.databricks.com/aws/en/unity-ontology/ontology-manager'));
  assert.ok(MODULE_MAP['metric-views'].sources.some(s => s.url === serviceData.metricViewSynonyms.docUrl));
  assert.match(serviceData.discoverRouting.description, /MEASURE\(revpar\)/);
  assert.match(serviceData.toolsMcp.description, /system\.ai\.genie_one_mcp/);
  assert.match(serviceData.genieAgent.description, /evaluation note/);
  for (const s of Object.values(serviceData)) {
    assert.doesNotMatch(JSON.stringify(s), /Genie Ontology|Genie Search|Genie Spaces?\b|deterministic lookup|\bUO\b/i);
  }
});

test('availability labels distinguish generally available products from specific previews', () => {
  assert.doesNotMatch(JSON.stringify(serviceData.discoverOntology), /Beta|Preview/);
  assert.match(serviceData.discoverPages.description, /generally available/);
  assert.match(serviceData.discoverDomains.description, /Domains REST API \(Public Preview\)/);
  assert.match(serviceData.metricViews.description, /relationships[^.]*Beta/);
  assert.match(serviceData.genieSpaces.description, /subagents[^.]*Beta/);
  for (const key of ['lakebaseMemory', 'mlflowPromptRegistry', 'mlflowMonitoring']) {
    assert.match(serviceData[key].badge!, /Beta/);
  }
});
