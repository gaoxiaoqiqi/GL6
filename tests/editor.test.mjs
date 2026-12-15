import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Graph, GraphEditor } from '../dist/index.js';
const data = {
  nodes: [
    { id: 'a', style: { x: 30, y: 50 } },
    { id: 'b', style: { x: 120, y: 200 } },
    { id: 'c', style: { x: 280, y: 70 } },
  ],
  edges: [{ source: 'a', target: 'b' }],
};
test('editor aligns, distributes, groups, duplicates internal edges and replays', async () => {
  const g = new Graph({ data, plugins: ['history'] });
  await g.render();
  const editor = new GraphEditor(g);
  await editor.selectAll();
  await editor.align('top');
  await editor.distribute('x');
  assert.deepEqual(g.getElementPosition('b'), [155, 50]);
  const group = await editor.group();
  assert.equal(g.getChildrenData(group).length, 3);
  assert.deepEqual(editor.selected(), [group]);
  const ids = await editor.duplicate();
  assert.equal(ids.length, 1);
  assert.equal(g.getChildrenData(ids[0]).length, 3);
  assert.equal(g.getEdgeData().length, 2);
  assert.equal(g.getComboData().length, 2);
  await g.undo();
  assert.equal(g.getComboData().length, 1);
  await g.redo();
  await editor.ungroup();
  assert.equal(g.getComboData().length, 1);
  await editor.delete();
  assert.equal(g.getNodeData().length, 3);
  await g.undo();
  assert.equal(g.getNodeData().length, 6);
  g.destroy();
});
test('a failed edit batch rolls back and does not become a history entry', async () => {
  const g = new Graph({ data, plugins: ['history'] });
  await g.render();
  const before = g.getData();
  await assert.rejects(
    g.batch((graph) => {
      graph.addNodeData([{ id: 'new' }]);
      graph.addEdgeData([{ source: 'new', target: 'missing' }]);
    }),
    /endpoint/,
  );
  assert.deepEqual(before, g.getData());
  assert.equal(await g.undo(), false);
});
test('grouping siblings retains the common parent, ungrouping promotes them back', async () => {
  const g = new Graph({
    data: {
      nodes: [
        { id: 'a', combo: 'top' },
        { id: 'b', combo: 'top' },
      ],
      combos: [{ id: 'top' }],
    },
  });
  const editor = new GraphEditor(g);
  await g.render();
  const id = await editor.group(['a', 'b']);
  assert.equal(g.getParentData(id, 'combo').id, 'top');
  assert.deepEqual(
    g.getAncestorsData('a', 'combo').map((c) => c.id),
    [id, 'top'],
  );
  await editor.ungroup([id]);
  assert.equal(g.getParentData('a', 'combo').id, 'top');
});
