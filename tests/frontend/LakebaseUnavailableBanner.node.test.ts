// Node render test for LakebaseUnavailableBanner: the "progress can't be saved"
// strip. Server-rendered, so it checks the markup, not the click.
//
// Run: node --experimental-strip-types --test tests/frontend/LakebaseUnavailableBanner.node.test.ts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { loadComponentModule } from './loadComponent.ts';

type BannerModule = typeof import('../../src/components/LakebaseUnavailableBanner.tsx');
const { LakebaseUnavailableBanner } = await loadComponentModule<BannerModule>('src/components/LakebaseUnavailableBanner.tsx');

const render = (open: boolean) =>
  renderToStaticMarkup(createElement(LakebaseUnavailableBanner, { open, onDismiss: () => {} }));

test('renders nothing while closed', () => {
  assert.equal(render(false), '');
});

test('open: a status region with the exact copy and a dismiss button', () => {
  const html = render(true);
  assert.match(html, /role="status"/);
  assert.match(html, /data-testid="lakebase-unavailable-banner"/);
  assert.ok(
    html.includes("Progress can&#x27;t be saved right now. Your work in this browser tab is kept, but it won&#x27;t be saved to your session. Retry, or tell your facilitator."),
    html,
  );
  assert.match(html, /aria-label="Dismiss"/);
});

test('open: an in-flow strip, never a fixed overlay that could cover controls', () => {
  const html = render(true);
  assert.doesNotMatch(html, /\bfixed\b|\babsolute\b|\bsticky\b/);
  assert.match(html, /amber/);
});
