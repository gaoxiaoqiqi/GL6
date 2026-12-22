import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';

const { code } = await transform(await readFile('src/render/occupancy.ts', 'utf8'), { loader: 'ts' });
const { Occupancy } = await import('data:text/javascript,' + encodeURIComponent(code));

test('label areas are granted exactly when they touch no earlier one', () => {
  let seed = 5;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const taken = new Occupancy();
  let granted = 0,
    refused = 0;
  for (let round = 0; round < 60; round++) {
    // Whole numbers make shared borders and shared cell edges frequent.
    const snap = round % 2 ? (v) => v : Math.round;
    const [width, height] = [100 + random() * 900, 100 + random() * 700];
    const limit = [10, 60, 2000][round % 3];
    taken.reset(width, height, random() * 80, random() * 40);
    const kept = [];
    for (let i = 0; i < 300; i++) {
      const x = snap(random() * width * 1.4 - width * 0.2),
        y = snap(random() * height * 1.4 - height * 0.2);
      const rect = [x, y, x + snap(random() * limit), y + snap(random() * limit * 0.4)];
      const force = random() < 0.05;
      const free = !kept.some(
        (k) => k[0] <= rect[2] && k[1] <= rect[3] && k[2] >= rect[0] && k[3] >= rect[1],
      );
      assert.equal(taken.claim(...rect, force), force || free);
      if (force || free) kept.push(rect);
      free ? granted++ : refused++;
    }
  }
  assert.ok(granted > 500 && refused > 500);
});
