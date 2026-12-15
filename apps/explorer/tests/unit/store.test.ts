import { describe, expect, it } from 'vitest';
import { ExplorerStore, guessCaption } from '../../src/store/store';
import type { GNode, GRel } from '../../src/neo4j/convert';

const node = (k: string, labels = ['Person'], props: GNode['props'] = { name: k }): GNode => ({
  id: 'n:' + k,
  eid: k,
  labels,
  props,
});
const rel = (k: string, a: string, b: string, type = 'KNOWS'): GRel => ({
  id: 'r:' + k,
  eid: k,
  type,
  source: 'n:' + a,
  target: 'n:' + b,
  props: {},
});

describe('ExplorerStore', () => {
  it('adds relationships only when both ends are on canvas', () => {
    const s = new ExplorerStore();
    s.add({ nodes: [node('a')], rels: [rel('1', 'a', 'b')] });
    expect(s.rels.size).toBe(0);
    s.add({ nodes: [node('b')], rels: [rel('1', 'a', 'b')] });
    expect(s.rels.size).toBe(1);
  });

  it('makes each change one undo step', () => {
    const s = new ExplorerStore();
    s.add({ nodes: [node('a'), node('b')], rels: [rel('1', 'a', 'b')] });
    s.remove(['n:a']);
    expect(s.nodes.size).toBe(1);
    expect(s.rels.size).toBe(0);
    s.undo();
    expect(s.nodes.size).toBe(2);
    expect(s.rels.size).toBe(1);
    s.undo();
    expect(s.nodes.size).toBe(0);
    s.redo();
    s.redo();
    expect(s.nodes.size).toBe(1);
    expect(s.canRedo()).toBe(false);
  });

  it('collapse removes only what the expand brought in and nothing else links to', () => {
    const s = new ExplorerStore();
    s.add({ nodes: [node('hub'), node('other')], rels: [] });
    s.add(
      {
        nodes: [node('x'), node('y'), node('z')],
        rels: [rel('1', 'hub', 'x'), rel('2', 'hub', 'y'), rel('3', 'hub', 'z')],
      },
      { anchor: 'n:hub' },
    );
    // y is also linked to a node that was already on canvas, so it must stay.
    s.add({ nodes: [], rels: [rel('4', 'other', 'y')] });
    s.togglePin(['n:z']);
    expect(s.collapsible('n:hub').sort()).toEqual(['n:x']);
    s.collapse('n:hub');
    expect([...s.nodes.keys()].sort()).toEqual(['n:hub', 'n:other', 'n:y', 'n:z']);
    s.undo();
    expect(s.nodes.has('n:x')).toBe(true);
    expect(s.collapsible('n:hub')).toEqual(['n:x']);
  });

  it('collapse keeps chains that only link inside the collapsing set', () => {
    const s = new ExplorerStore();
    s.add({ nodes: [node('a')], rels: [] });
    s.add(
      { nodes: [node('b'), node('c')], rels: [rel('1', 'a', 'b'), rel('2', 'b', 'c')] },
      { anchor: 'n:a' },
    );
    expect(s.collapsible('n:a').sort()).toEqual(['n:b', 'n:c']);
  });

  it('counts hidden neighbors from the database degree', () => {
    const s = new ExplorerStore();
    s.add({ nodes: [node('a'), node('b')], rels: [rel('1', 'a', 'b')] });
    s.setDegrees(new Map([['n:a', 5]]));
    expect(s.hiddenNeighbors('n:a')).toBe(4);
    expect(s.hiddenNeighbors('n:b')).toBe(0);
  });

  it('hides elements by label and type', () => {
    const s = new ExplorerStore();
    s.add({
      nodes: [node('a'), node('m', ['Movie'], { title: 'M' })],
      rels: [rel('1', 'a', 'm', 'ACTED_IN')],
    });
    s.toggleLabel('Movie');
    expect(s.isVisible('n:m')).toBe(false);
    expect(s.isVisible('r:1')).toBe(false);
    s.toggleLabel('Movie');
    s.toggleType('ACTED_IN');
    expect(s.isVisible('r:1')).toBe(false);
    expect(s.snapshot().rels.length).toBe(0);
  });

  it('guesses a caption property', () => {
    expect(guessCaption({ born: 1, name: 'x' })).toBe('name');
    expect(guessCaption({ released: 1, title: 'x' })).toBe('title');
    expect(guessCaption({ n: 1, foo: 'bar' })).toBe('foo');
    expect(guessCaption({}, ['code'])).toBe('code');
  });
});
