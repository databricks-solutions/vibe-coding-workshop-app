import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadComponentModule } from './loadComponent.ts';

test('release notes render optional announcement links as safe external links', async () => {
  const { ReleaseNotesPage } = await loadComponentModule<typeof import('../../src/components/ReleaseNotesPage.tsx')>(
    'src/components/ReleaseNotesPage.tsx',
  );
  const { RELEASES } = await loadComponentModule<typeof import('../../src/constants/releaseNotes.ts')>(
    'src/constants/releaseNotes.ts',
  );
  const gaRelease = RELEASES.find(release => release.version === '3.0.1');
  assert.ok(gaRelease?.items.some(item => item.link?.href.startsWith('https://www.databricks.com/blog/introducing-unity-ontology')));
  assert.ok(gaRelease?.items.every(item => !item.beta));
  const html = renderToStaticMarkup(createElement(ReleaseNotesPage));
  const links = RELEASES[0].items.flatMap(item => item.link ? [item.link] : []);
  const anchors = html.match(/<a [^>]+>/g) ?? [];
  assert.equal(anchors.length, links.length);
  for (const { href, label } of links) {
    assert.equal(new URL(href).protocol, 'https:');
    assert.ok(anchors.some(tag => tag.includes(`href="${href}"`) && tag.includes('rel="noopener noreferrer"')));
    assert.ok(html.includes(label));
  }
});
