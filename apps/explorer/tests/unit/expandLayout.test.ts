import { describe, expect, it } from 'vitest';
import { expandLayout, type Pos } from '../../src/canvas/expandLayout';

describe('expandLayout', () => {
  it('places new nodes around the anchor without moving or overlapping fixed nodes', () => {
    const fixed = new Map<string, Pos>([
      ['anchor', [0, 0]],
      ['left', [-120, 0]],
    ]);
    const newIds = Array.from({ length: 30 }, (_, i) => 'n' + i);
    const out = expandLayout({
      anchor: [0, 0],
      fixed,
      newIds,
      links: newIds.map((id) => ['anchor', id] as [string, string]),
    });
    expect(out.size).toBe(30);
    expect(fixed.get('left')).toEqual([-120, 0]);
    const all = [...out.values(), ...fixed.values()];
    let minGap = Infinity;
    for (let i = 0; i < all.length; i++)
      for (let j = i + 1; j < all.length; j++)
        minGap = Math.min(minGap, Math.hypot(all[i][0] - all[j][0], all[i][1] - all[j][1]));
    expect(minGap).toBeGreaterThan(36);
  });

  it('opens a small fan away from the existing neighborhood', () => {
    const fixed = new Map<string, Pos>([
      ['anchor', [0, 0]],
      ['left', [-120, 0]],
    ]);
    const newIds = ['a', 'b', 'c', 'd'];
    const out = expandLayout({
      anchor: [0, 0],
      fixed,
      newIds,
      links: newIds.map((id) => ['anchor', id] as [string, string]),
    });
    for (const p of out.values()) expect(p[0]).toBeGreaterThan(0);
  });

  it('handles large batches without relaxing them', () => {
    const newIds = Array.from({ length: 5000 }, (_, i) => 'n' + i);
    const t0 = performance.now();
    const out = expandLayout({ anchor: [0, 0], fixed: new Map(), newIds, links: [] });
    expect(out.size).toBe(5000);
    expect(performance.now() - t0).toBeLessThan(2000);
  });
});
