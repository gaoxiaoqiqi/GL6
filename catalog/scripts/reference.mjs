import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

// Optional, networked drift check. Never downloads the sample code, images, or datasets.
const expected = JSON.parse(await readFile('catalog/reference.json', 'utf8'));
for (const lang of ['zh', 'en']) {
  const url = expected.reference.replace('/zh/', '/' + lang + '/');
  const html = process.env.CATALOG_REFERENCE
    ? await readFile(join(process.env.CATALOG_REFERENCE, lang + '.html'), 'utf8')
    : execFileSync('curl', ['-fsSL', '--retry', '2', '--max-time', '30', url], {
        encoding: 'utf8',
        maxBuffer: 8 * 1024 * 1024,
      });
  const cards = [
    ...html.matchAll(/<a href="\/(?:zh|en)\/examples\/([^"]+)\/" aria-label="([^"]+)" class="group\/demo/g),
  ].map(([, id, label]) => [id, label.replaceAll('&amp;', '&')]);
  const hash = createHash('sha256').update(JSON.stringify(cards)).digest('hex');
  console.log(lang, url, cards.length, hash);
  assert.equal(
    cards.length,
    expected.items,
    'The list length or markup changed. Review catalog/manifest.json against the page.',
  );
  assert.equal(
    hash,
    expected[lang + 'SHA256'],
    'Example title, slug or order has changed. Review differences before updating the manifest.',
  );
}
