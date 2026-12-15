import type { ExtensionName, GraphOptions, Style, Part } from '../types.js';
import { getExtension } from './registry.js';
import { isArrowType } from './arrows.js';
import { option, fail } from './util.js';

/** Names understood by the bundled implementation, including implicit transforms. */
export const builtins: Readonly<Record<ExtensionName, readonly string[]>> = Object.freeze({
  node: ['circle', 'rect', 'diamond', 'image', 'ellipse', 'hexagon', 'triangle', 'star', 'donut', 'html'],
  edge: ['line', 'polyline', 'quadratic', 'cubic', 'cubic-horizontal', 'cubic-vertical', 'cubic-radial'],
  combo: ['rect', 'circle'],
  shape: [
    'circle',
    'rect',
    'image',
    'line',
    'polyline',
    'text',
    'label',
    'badge',
    'group',
    'ellipse',
    'polygon',
    'path',
    'html',
  ],
  layout: [
    'grid',
    'circular',
    'concentric',
    'force',
    'dagre',
    'compact-box',
    'random',
    'radial',
    'antv-dagre',
    'd3-force',
    'force-atlas2',
    'combo-combined',
    'dendrogram',
    'indented',
    'mindmap',
    'fruchterman',
    'mds',
    'fishbone',
    'snake',
  ],
  behavior: [
    'drag-canvas',
    'scroll-canvas',
    'zoom-canvas',
    'drag-element',
    'focus-element',
    'click-select',
    'brush-select',
    'hover-activate',
    'collapse-expand',
    'auto-adapt-label',
    'optimize-viewport-transform',
    'create-edge',
    'drag-element-force',
    'lasso-select',
    'fix-element-size',
  ],
  plugin: [
    'tooltip',
    'contextmenu',
    'minimap',
    'legend',
    'toolbar',
    'fullscreen',
    'background',
    'grid-line',
    'history',
    'snapline',
    'hull',
    'timebar',
    'title',
    'watermark',
    'bubble-sets',
    'edge-bundling',
    'edge-filter-lens',
    'fisheye',
  ],
  transform: [
    'update-related-edges',
    'collapse-expand-node',
    'collapse-expand-combo',
    'get-edge-actual-ends',
    'arrange-draw-order',
    'map-node-size',
    'process-parallel-edges',
    'place-radial-labels',
  ],
  theme: ['light', 'dark'],
  palette: ['tableau', 'spectral', 'oranges', 'greens', 'blues'],
  animation: [
    'fade',
    'translate',
    'node-collapse',
    'node-expand',
    'combo-collapse',
    'combo-expand',
    'path-in',
    'path-out',
  ],
});
for (const list of Object.values(builtins)) Object.freeze(list);
export function hasExtension(category: ExtensionName, name: string, options?: GraphOptions) {
  return builtins[category].includes(name) || !!getExtension(category, name, options);
}
export interface Diagnostic {
  path: string;
  message: string;
  severity: 'warning' | 'error';
}
const options = new Set(
  'container width height autoResize devicePixelRatio background cursor padding zoom rotation zoomRange x y autoFit data node edge combo theme transforms behaviors plugins layout animation strict labelBudget atlasSize maxAtlasPages workerURL extensions allowHTML maxDOMNodes'.split(
    ' ',
  ),
);
const styles = new Set(
  'x y fx fy size fill stroke radius lineWidth opacity fillOpacity strokeOpacity lineDash lineDashOffset visibility zIndex pointerEvents cursor collapsed collapsedSize padding draggable halo haloStroke haloLineWidth haloStrokeOpacity label labelText labelFill labelFontSize labelLineHeight labelFontFamily labelFontWeight labelPlacement labelOffsetX labelOffsetY labelBackground labelBackgroundFill labelPadding labelWordWrap labelMaxWidth labelMaxLines labelAutoRotate labelRotation labelPriority icon iconText iconSrc iconWidth iconHeight iconFill iconFontSize iconFontWeight iconFontFamily src img badge badges port ports portR portFill portStroke portLineWidth donutAttrs innerR sourcePort targetPort startArrow endArrow startArrowType endArrowType startArrowSize endArrowSize controlPoints curveOffset curvePosition router loopPlacement loopDist increasedLineWidthForHitTesting parts clipPath center pathFraction innerHTML interactive dx dy'.split(
    ' ',
  ),
);
/** Inspect a configuration without invoking any callback or requiring a browser. */
export function diagnoseOptions(config: GraphOptions) {
  const results: Diagnostic[] = [];
  const issue = (path: string, message: string, severity: Diagnostic['severity'] = 'error') =>
    results.push({ path, message, severity });
  const check = (kind: ExtensionName, name: unknown, path: string) => {
    if (typeof name === 'string' && !hasExtension(kind, name, config))
      issue(path, 'Unknown ' + kind + ' "' + name + '". Register it or use a built-in ' + kind + '.');
  };
  for (const key of Object.keys(config))
    if (!options.has(key)) {
      issue(
        key,
        key === 'renderer' || key === 'canvas'
          ? 'GL6 owns its WebGL2 canvas. Provide a container instead.'
          : 'Unsupported graph option. Remove it or implement an extension.',
      );
    }
  for (const [key, kind] of [
    ['behaviors', 'behavior'],
    ['plugins', 'plugin'],
    ['transforms', 'transform'],
  ] as const) {
    const keys = new Set<string>();
    const items = config[key];
    if (items && !Array.isArray(items)) {
      issue(key, 'Expected an array');
      continue;
    }
    for (const [index, item] of (items || []).entries()) {
      const path = key + '[' + index + ']';
      if (!item || !option(item).type) {
        issue(path, 'Expected a type name or object with type');
        continue;
      }
      const { type, key: instanceKey = type, enable } = option(item);
      check(kind, type, path + (typeof item === 'string' ? '' : '.type'));
      if (enable === false) continue;
      if (keys.has(instanceKey))
        issue(path + '.key', 'Duplicate key "' + instanceKey + '". Provide a unique key per instance.');
      keys.add(instanceKey);
    }
  }
  if (typeof config.theme === 'string') check('theme', config.theme, 'theme');
  const list = Array.isArray(config.layout) ? config.layout : config.layout ? [config.layout] : [];
  for (const [i, layout] of list.entries()) {
    const path = (Array.isArray(config.layout) ? 'layout[' + i + ']' : 'layout') + '.type';
    if (!layout?.type) issue(path, 'Provide a layout name');
    else check('layout', layout.type, path);
  }
  const inspectParts = (parts: Part[], path: string) => {
    for (const [i, p] of parts.entries()) {
      const item = path + '[' + i + ']';
      check('shape', p.type, item + '.type');
      if (p.children) inspectParts(p.children, item + '.children');
    }
  };
  const inspectStyle = (style: Style | undefined, path: string, custom: boolean) => {
    if (!style || typeof style !== 'object') return;
    if (!custom)
      for (const key of Object.keys(style))
        if (!styles.has(key))
          issue(path + '.' + key, 'Unsupported style property. Use a custom shape or parts.');
    if (!custom)
      for (const key of ['startArrowType', 'endArrowType'] as const) {
        const type = style[key];
        if (typeof type === 'string' && !isArrowType(type))
          issue(path + '.' + key, 'Unsupported arrow type "' + type + '".');
      }
    if (Array.isArray(style.parts)) inspectParts(style.parts, path + '.parts');
    if (typeof style.innerHTML === 'string' && !config.allowHTML)
      issue(
        path + '.innerHTML',
        'String is rendered as text. Pass a DOM element for interactive content.',
        'warning',
      );
    if (style.lineDash && style.lineDash.length > 2)
      issue(path + '.lineDash', 'Only the first dash and gap are used.', 'warning');
    if (Array.isArray(style.radius) && style.radius.length > 1)
      issue(path + '.radius', 'Only the first radius is used.', 'warning');
  };
  for (const kind of ['node', 'edge', 'combo'] as const) {
    const spec = config[kind];
    const custom = !!spec?.type && (typeof spec.type === 'function' || !builtins[kind].includes(spec.type));
    check(kind, spec?.type, kind + '.type');
    inspectStyle(spec?.style as Style, kind + '.style', custom);
    for (const [state, s] of Object.entries(spec?.state || {}))
      inspectStyle(s as Style, kind + '.state.' + state, custom);
    if (typeof spec?.palette === 'string') check('palette', spec.palette, kind + '.palette');
    if (typeof spec?.palette === 'object') check('palette', spec.palette.color, kind + '.palette.color');
    if (typeof spec?.animation === 'object')
      issue(
        kind + '.animation',
        'Only animation switches are supported here. Use animateElement for named animations.',
        'warning',
      );
    const key = (kind + 's') as 'nodes' | 'edges' | 'combos';
    const data = config.data?.[key];
    if (data && !Array.isArray(data)) {
      issue('data.' + key, 'Expected an array');
      continue;
    }
    for (const [i, d] of (data || []).entries()) {
      const path = 'data.' + key + '[' + i + ']';
      check(kind, d?.type, path + '.type');
      inspectStyle(d?.style, path + '.style', custom || (!!d?.type && !builtins[kind].includes(d.type)));
    }
  }
  return results;
}
export function validateOptions(options: GraphOptions) {
  if (!options.strict) return;
  const errors = diagnoseOptions(options).filter((item) => item.severity === 'error');
  if (errors.length) fail(errors.map((item) => item.path + ' — ' + item.message).join('\n'));
}
