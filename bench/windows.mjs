import { join } from 'node:path';
import { comparisonGroups, describe, json } from './aggregate.mjs';

const csv = (row) =>
  row
    .map((field) => {
      if (field == null) return '';
      if (typeof field === 'number') return String(+field.toFixed(4));
      const value = String(field);
      return /[,"\n\r]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value;
    })
    .join(',');

// Keep a page's first-render data on its first row only. Repeated windows do not
// provide additional initialization measurements.
export async function windowTable(input, missing = []) {
  const rows = [
    [
      'group',
      'engine',
      'case',
      'nodes',
      'edges',
      'input_labels',
      'browser',
      'dpr',
      'adaptive',
      'page',
      'window',
      'warmup_ms',
      'target_ms',
      'constructor_ms',
      'render_ms',
      'initial_two_raf_ms',
      'first_hit_ms',
      'operations',
      'raf_gap_p50_ms',
      'raf_gap_p95_ms',
      'raf_gap_max_ms',
      'api_p50_ms',
      'api_p95_ms',
      'next_raf_p50_ms',
      'next_raf_p95_ms',
      'next_raf_max_ms',
      'js_heap_mib',
      'last_frame_edges',
      'last_frame_segments',
      'last_frame_labels',
      'last_frame_dropped_sprites',
      'last_frame_draws',
      'last_frame_upload_bytes',
      'last_frame_buffer_bytes',
      'last_frame_texture_bytes',
      'raw_json',
    ],
  ];
  for (const group of comparisonGroups) {
    if (missing.includes(group)) continue;
    const r = await json(join(input, group, 'results.json'));
    for (const item of r.results) {
      if (!item.valid) continue;
      const meta = describe(item.case);
      for (const [index, sample] of [item, ...(item.additionalWindows || [])].entries()) {
        const first = index === 0 ? item.initial : null;
        const stats = sample.stats;
        const motion = meta.id.startsWith('D') ? null : sample.frame;
        rows.push([
          group,
          item.engine,
          item.case,
          meta.nodes,
          meta.edges,
          meta.labels,
          r.browser,
          r.dpr,
          Number(r.adaptive),
          item.run + 1,
          index + 1,
          r.warmupMs,
          r.ms,
          first?.constructorMs,
          first?.renderMs,
          first?.paintMs,
          first ? item.hostMsToProbe : null,
          sample.frame.samples,
          motion?.median,
          motion?.p95,
          motion?.max,
          sample.api.median,
          sample.api.p95,
          sample.toNextRAF.median,
          sample.toNextRAF.p95,
          sample.toNextRAF.max,
          sample.heapMiB || null,
          stats?.renderedEdges,
          stats?.renderedSegments,
          stats?.labels,
          stats?.droppedSprites,
          stats?.drawCalls,
          stats?.uploadedBytes,
          stats?.bufferBytes,
          stats?.textureBytes,
          'raw/' + group + '/results.json',
        ]);
      }
    }
  }
  return rows.map(csv).join('\r\n') + '\r\n';
}
