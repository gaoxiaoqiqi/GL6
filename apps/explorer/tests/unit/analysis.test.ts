import { describe, expect, it } from 'vitest';
import { betweenness, closeness, degree, run } from '../../src/analysis/algorithms';

const path = {
  nodes: ['a', 'b', 'c'],
  edges: [
    { id: 'e1', source: 'a', target: 'b' },
    { id: 'e2', source: 'b', target: 'c' },
  ],
};
const star = {
  nodes: ['h', 'x', 'y', 'z'],
  edges: ['x', 'y', 'z'].map((k) => ({ id: 'e' + k, source: 'h', target: k })),
};

describe('centrality', () => {
  it('degree counts each relationship once per end', () => {
    expect(Object.fromEntries(degree(star))).toEqual({ h: 3, x: 1, y: 1, z: 1 });
  });
  it('betweenness is normalized: the middle of a path and the center of a star score 1', () => {
    expect(Object.fromEntries(betweenness(path))).toEqual({ a: 0, b: 1, c: 0 });
    expect(betweenness(star).get('h')).toBeCloseTo(1);
    expect(betweenness(star).get('x')).toBe(0);
  });
  it('parallel relationships do not double betweenness', () => {
    const multi = { nodes: path.nodes, edges: [...path.edges, { id: 'e3', source: 'a', target: 'b' }] };
    expect(betweenness(multi).get('b')).toBe(1);
  });
  it('closeness handles disconnected graphs', () => {
    const c = closeness({ nodes: ['a', 'b', 'lonely'], edges: [{ id: 'e', source: 'a', target: 'b' }] });
    expect(c.get('lonely')).toBe(0);
    expect(c.get('a')).toBeCloseTo(0.5);
  });
});

describe('gl6/analysis integration', () => {
  it('runs PageRank, communities and components through GL6', () => {
    const pr = new Map(run('pagerank', star).scores!);
    expect(pr.get('h')!).toBeGreaterThan(0);
    const two = {
      nodes: ['a', 'b', 'c', 'd'],
      edges: [
        { id: '1', source: 'a', target: 'b' },
        { id: '2', source: 'c', target: 'd' },
      ],
    };
    expect(
      run('components', two)
        .groups!.map((g) => g.sort())
        .sort(),
    ).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(run('louvain', two).groups!.length).toBe(2);
  });
});
