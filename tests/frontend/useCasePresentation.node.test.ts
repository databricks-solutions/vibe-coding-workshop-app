import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Contact, Layers, Megaphone, Package, Wrench } from 'lucide-react';
import type { SelectOption } from '../../src/api/client.ts';
import { loadComponentModule } from './loadComponent.ts';

type Presentation = typeof import('../../src/components/useCasePresentation.ts');
const { pickerIcon, useCaseSummary, useCaseOverview } =
  await loadComponentModule<Presentation>('src/components/useCasePresentation.ts');

const custom = { value: 'returns', label: 'Returns Desk' };
const retail = { value: 'commerce_media', label: 'Retail Media Network' };

test('retail cards give an outcome and previews explain the build without repeating it', () => {
  const cases = [
    [{ value: 'demand_inventory', label: 'Store & DC Replenishment' }, Package, /stocked/, /order quantities/],
    [retail, Megaphone, /ads led to sales/, /privacy-safe audiences/],
    [{ value: 'customer_data_management', label: 'Customer 360 & Identity' }, Contact, /shopper/, /loyalty records/],
  ] as const;
  cases.forEach(([option, icon, outcome, detail]) => {
    assert.equal(pickerIcon(option), icon);
    const summary = useCaseSummary(option);
    const overview = useCaseOverview(option);
    assert.match(summary, outcome);
    assert.match(overview, detail);
    assert.ok(!overview.includes(summary) && !summary.includes(option.label));
    assert.ok(summary.length < 60 && overview.length < 165);
  });
  assert.equal(useCaseSummary(retail, 'Turn the retailer’s site into a media business.'), 'Show brands which ads led to sales.');
});

test('other native collections have distinct outcomes and keep shared library icons', () => {
  const travel = { value: 'predictive_maintenance', label: 'Predictive Maintenance' };
  assert.equal(pickerIcon(travel), Wrench);
  assert.match(useCaseSummary(travel), /breakdown/);
  assert.match(useCaseOverview(travel), /sensor readings/);
  assert.match(useCaseSummary({ value: 'cpg_demand_inventory', label: 'Demand Sensing & Inventory' }), /production/);
  assert.match(useCaseSummary({ value: 'booking', label: 'Booking App' }), /guests/);
  assert.match(useCaseSummary({ value: 'close_cockpit', label: 'Financial Close Cockpit' }), /accounting/);
  assert.equal(pickerIcon(custom), Layers);
});

test('contributions win even when the slug matches a seed', () => {
  const option = {
    ...retail,
    label: 'Venue Finder',
    contribution: { summary: 'Find a **venue** near your team.' } as SelectOption['contribution'],
    description: 'Compare rooms by distance and capacity.',
  };
  assert.equal(useCaseSummary(option), 'Find a venue near your team.');
  assert.equal(useCaseOverview(option), option.description);
  assert.equal(pickerIcon(option), Layers);
  assert.equal(useCaseSummary({ ...retail, provenance: 'partner' }, 'Compare venue prices.'), 'Compare venue prices.');
  assert.equal(useCaseSummary({ ...retail, description: 'Track ad budgets.' }), 'Track ad budgets.');
  assert.equal(useCaseOverview(retail, 'Compare ad budgets across stores.'), 'Compare ad budgets across stores.');
  assert.equal(pickerIcon({ ...option, value: 'predictive_maintenance' }), Layers);
});

test('clean authored text and skip repeated titles, headings, links and duplicate sentences', () => {
  const option = Object.freeze({ ...custom, description: '**Returns Desk** — Speed up [refunds](https://example.org).' });
  const brief = [
    '# Returns Desk', '', '**Returns Desk**', '## Overview', 'Speed up refunds!',
    '### Workflow', '- Compare `orders` with _receipts_ before issuing a **refund**.',
  ].join('\r\n');
  assert.equal(useCaseSummary(option, brief), 'Speed up refunds.');
  assert.equal(useCaseOverview(option, brief), 'Compare orders with receipts before issuing a refund.');
  assert.equal(useCaseSummary(custom, brief), 'Speed up refunds!');
});

test('skip code blocks and metadata instead of presenting them as outcomes', () => {
  const brief = '```json\n{"orders": []}\n```\n**Summary:** Match items to orders.\n## Details\nReview return reasons.';
  assert.equal(useCaseSummary(custom, brief), 'Match items to orders.');
  assert.equal(useCaseOverview(custom, brief), 'Review return reasons.');
});

test('long lines end on a complete phrase or word, never a partial token', () => {
  const longWord = 'unbroken'.repeat(40);
  assert.equal(useCaseSummary(custom, `Track all items returned by mail, including ${longWord}.`), 'Track all items returned by mail.');
  const brief = `Compare the original price with ${longWord}.\nReview the exchange with ${longWord}.`;
  assert.equal(useCaseSummary(custom, brief), 'Compare the original price with…');
  assert.equal(useCaseOverview(custom, brief), 'Review the exchange with…');
  assert.ok(!useCaseSummary(custom, longWord).includes('unbroken'));
});

test('missing or sparse briefs never echo the label or repeat the card as the preview', () => {
  const fallback = useCaseSummary(custom);
  assert.ok(fallback && !fallback.includes(custom.label));
  assert.equal(useCaseSummary({ ...custom, description: null }, '\n## Overview\n**Returns Desk**\n---'), fallback);
  assert.notEqual(useCaseOverview(custom), fallback);
  const sentence = 'Collect items for exchange.';
  assert.equal(useCaseSummary(custom, sentence), sentence);
  assert.ok(!useCaseOverview(custom, sentence).includes(sentence));
});
