import { describe, expect, it } from 'vitest';
import neo4j from 'neo4j-driver';
import {
  collectGraph,
  toNode,
  toPlain,
  toRel,
  formatValue,
  type GNode,
  type GRel,
} from '../../src/neo4j/convert';

const { Node, Relationship, Path, PathSegment, Point, Date: NDate, DateTime, Duration } = neo4j.types;

describe('toPlain', () => {
  it('converts integers, keeping unsafe ones as strings', () => {
    expect(toPlain(neo4j.int(42))).toBe(42);
    expect(toPlain(neo4j.int('9223372036854775807'))).toBe('9223372036854775807');
  });
  it('converts temporal, duration and spatial values', () => {
    expect(toPlain(new NDate(2024, 5, 1))).toBe('2024-05-01');
    expect(toPlain(new DateTime(2024, 5, 1, 12, 0, 0, 0, 0))).toBe('2024-05-01T12:00:00Z');
    expect(toPlain(new Duration(1, 2, 3, 0))).toBe('P1M2DT3S');
    expect(toPlain(new Point(neo4j.int(4326), 1.5, 2.5))).toEqual({ srid: 4326, x: 1.5, y: 2.5 });
  });
  it('recurses through lists and maps', () => {
    expect(toPlain({ a: [neo4j.int(1), { b: neo4j.int(2) }], c: null })).toEqual({
      a: [1, { b: 2 }],
      c: null,
    });
  });
});

describe('graph mapping', () => {
  const a = new Node(neo4j.int(1), ['Person'], { name: 'Ada', born: neo4j.int(1990) }, '4:x:1');
  const b = new Node(neo4j.int(2), ['Movie'], { title: 'T' }, '4:x:2');
  const r = new Relationship(
    neo4j.int(9),
    neo4j.int(1),
    neo4j.int(2),
    'ACTED_IN',
    { roles: ['Lead'] },
    '5:x:9',
    '4:x:1',
    '4:x:2',
  );

  it('prefixes element ids so nodes and relationships never collide', () => {
    expect(toNode(a)).toEqual({
      id: 'n:4:x:1',
      eid: '4:x:1',
      labels: ['Person'],
      props: { name: 'Ada', born: 1990 },
    });
    expect(toRel(r)).toEqual({
      id: 'r:5:x:9',
      eid: '5:x:9',
      type: 'ACTED_IN',
      source: 'n:4:x:1',
      target: 'n:4:x:2',
      props: { roles: ['Lead'] },
    });
  });

  it('collects nodes and relationships from paths and nested values', () => {
    const path = new Path(a, b, [new PathSegment(a, r, b)]);
    const nodes = new Map<string, GNode>();
    const rels = new Map<string, GRel>();
    collectGraph({ p: path, extra: [a] }, nodes, rels);
    expect([...nodes.keys()].sort()).toEqual(['n:4:x:1', 'n:4:x:2']);
    expect([...rels.keys()]).toEqual(['r:5:x:9']);
  });

  it('formats values for display', () => {
    expect(formatValue('x')).toBe('x');
    expect(formatValue(3)).toBe('3');
    expect(formatValue(['a', 1])).toBe('["a",1]');
    expect(formatValue(null)).toBe('');
  });
});
