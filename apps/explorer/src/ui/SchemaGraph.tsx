import { useEffect, useRef } from 'react';
import { Graph, type EdgeData, type IPointerEvent, type NodeData } from '@gaoxiaoqiqi/gl6';
import type { Schema } from '../neo4j/source';
import { loadSample } from '../actions';
import { store } from '../store/store';

/** One node per label, one edge per relationship pattern, sized by count. */
export function SchemaGraph({ schema }: { schema: Schema }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const counts = schema.labels.map((l) => schema.labelCounts[l] ?? 0);
    const max = Math.max(1, ...counts);
    const seen = new Set<string>();
    const edges = schema.patterns
      .filter((p) => schema.labels.includes(p.source) && schema.labels.includes(p.target))
      .map((p, i) => ({
        id: 'p' + i,
        source: 'l:' + p.source,
        target: 'l:' + p.target,
        data: { type: p.type },
      }))
      .filter((e) => {
        const k = e.source + e.target + e.data.type;
        return seen.has(k) ? false : (seen.add(k), true);
      });
    const graph = new Graph({
      container: ref.current,
      autoResize: true,
      autoFit: 'view',
      padding: 60,
      background: 'transparent',
      data: {
        nodes: schema.labels.map((l) => ({
          id: 'l:' + l,
          data: { label: l, count: schema.labelCounts[l] ?? 0 },
        })),
        edges,
      },
      node: {
        style: {
          size: (d: NodeData) => 30 + 50 * Math.sqrt((d.data?.count ?? 0) / max),
          fill: (d: NodeData) => store.styles[d.data?.label]?.color ?? '#a5abb6',
          stroke: '#fff',
          lineWidth: 2,
          labelText: (d: NodeData) => `${d.data?.label}\n${(d.data?.count ?? 0).toLocaleString()}`,
          labelPlacement: 'bottom',
          labelFontSize: 12,
          cursor: 'pointer',
        },
        state: { active: { halo: true, haloStroke: '#2563eb', haloLineWidth: 10, haloStrokeOpacity: 0.3 } },
      },
      edge: {
        type: 'quadratic',
        style: {
          stroke: '#94a3b8',
          endArrow: true,
          labelText: (d: EdgeData) => d.data?.type ?? '',
          labelFontSize: 10,
          labelAutoRotate: true,
          labelBackground: true,
          labelBackgroundFill: '#f6f7f9',
        },
      },
      transforms: [{ type: 'process-parallel-edges', distance: 24 }],
      layout: {
        type: 'force',
        iterations: 300,
        linkDistance: 180,
        preventOverlap: true,
        nodeSpacing: 40,
        seed: 3,
      },
      behaviors: ['drag-canvas', 'zoom-canvas', 'drag-element', 'hover-activate'],
    });
    graph.on('node:click', (e: IPointerEvent) => loadSample(e.target.id.slice(2)));
    graph.render().catch((e) => console.error(e));
    return () => graph.destroy();
  }, [schema]);
  return <div className="schema-graph" ref={ref} data-testid="schema-graph" />;
}
