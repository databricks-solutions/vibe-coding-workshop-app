// Node render test for TruncationWarningBanner: the amber "stopped at the token
// limit" strip, with and without the optional Regenerate action. Server-rendered,
// so it checks the markup, not the click.
//
// Run: node --experimental-strip-types --test tests/frontend/TruncationWarningBanner.node.test.ts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { loadComponentModule } from './loadComponent.ts';

type BannerModule = typeof import('../../src/components/TruncationWarningBanner.tsx');
const { TruncationWarningBanner } = await loadComponentModule<BannerModule>('src/components/TruncationWarningBanner.tsx');

const MESSAGE = 'Generation stopped at the token limit.';

test('without onRetry: the message only, no button (existing call sites unchanged)', () => {
  const html = renderToStaticMarkup(createElement(TruncationWarningBanner, { message: MESSAGE, className: 'mb-3' }));
  assert.ok(html.includes(`<p>${MESSAGE}</p>`), html);
  assert.doesNotMatch(html, /<button/);
  assert.doesNotMatch(html, /Regenerate/);
  assert.match(html, /amber/);
  assert.match(html, /mb-3/);
});

test('with onRetry: the message plus a Regenerate button', () => {
  const html = renderToStaticMarkup(
    createElement(TruncationWarningBanner, { message: MESSAGE, onRetry: () => {} }),
  );
  assert.ok(html.includes(MESSAGE), html);
  assert.equal(html.match(/<button/g)?.length, 1, html);
  assert.match(html, /<button type="button"[^>]*>.*Regenerate<\/button>/);
});
