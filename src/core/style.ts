import type { Graph } from '../graph.js';
import type {
  ElementDatum,
  ElementOptions,
  ElementType,
  GraphOptions,
  Style,
  StyleMap,
  Theme,
} from '../types.js';
import { getExtension, register } from './registry.js';
import { fail, findOption } from './util.js';

function defaults(dark: boolean): Theme {
  const ink = dark ? '#ecf2ff' : '#1e293b',
    accent = dark ? '#5de4c7' : '#0d9488';
  const state = {
    selected: { stroke: accent, lineWidth: 2, halo: true, haloStroke: accent, haloLineWidth: 5 },
    active: { stroke: accent, lineWidth: 2 },
    highlight: { stroke: accent, lineWidth: 2 },
    inactive: { opacity: 0.2 },
    disabled: { opacity: 0.4 },
  };
  return {
    background: dark ? '#101827' : '#ffffff',
    node: {
      type: 'circle',
      style: { size: 32, fill: dark ? '#779bfd' : '#5887ea', lineWidth: 0, labelFill: ink },
      state,
    },
    combo: {
      type: 'rect',
      style: {
        fill: dark ? '#233455' : '#eef4ff',
        stroke: dark ? '#7187bc' : '#abc3e6',
        lineWidth: 1,
        radius: 8,
        padding: 22,
        collapsedSize: [84, 40],
        labelPlacement: 'top',
        labelFill: ink,
      },
      state,
    },
    edge: {
      type: 'line',
      style: { stroke: dark ? '#536682' : '#aabace', lineWidth: 1, labelFill: ink, labelPlacement: 'center' },
      state: { ...state, selected: { stroke: accent, lineWidth: 2.5 } },
    },
  };
}
const light = defaults(false),
  dark = defaults(true);
register('theme', 'light', light);
register('theme', 'dark', dark);
function themeFor(options: GraphOptions) {
  const theme = options.theme;
  if (typeof theme !== 'string') return theme ?? light;
  return getExtension('theme', theme, options) ?? fail('Unknown theme ' + theme);
}
function apply(graph: Graph, result: Style, s: StyleMap<ElementDatum> | undefined, datum: ElementDatum) {
  if (!s) return;
  if (typeof s === 'function') {
    Object.assign(result, s.call(graph, datum));
    return;
  }
  for (const k in s) {
    const value = s[k];
    if (value !== undefined) result[k] = typeof value === 'function' ? value.call(graph, datum) : value;
  }
}
export class Styles {
  private palettes = new Map<string, Map<unknown, number>>();
  readonly theme: Theme;
  readonly background: string;
  constructor(
    private graph: Graph,
    private options: GraphOptions,
  ) {
    this.theme = themeFor(options);
    this.background = options.background ?? this.theme.background ?? '#ffffff';
  }
  resolve(kind: ElementType, d: ElementDatum, states = d.states || []) {
    const theme = this.theme[kind] as ElementOptions | undefined;
    const config = this.options[kind] as ElementOptions | undefined;
    const type = config?.type ?? d.type ?? theme?.type ?? (light[kind]!.type as string);
    const shape = typeof type === 'function' ? type.call(this.graph, d) : type;
    const style: Style = {};
    if (!theme?.style || (this.theme !== light && this.theme !== dark))
      apply(this.graph, style, light[kind]?.style as StyleMap<ElementDatum>, d);
    apply(this.graph, style, theme?.style, d);
    if (shape === 'html') Object.assign(style, { size: [160, 80], label: false, fill: 'transparent' });
    const p = config?.palette ?? theme?.palette;
    if (p) {
      const name = typeof p === 'string' ? p : p.color || 'tableau';
      const colors = Array.isArray(name) ? name : getExtension('palette', name, this.options);
      if (!colors?.length) fail('Unknown or empty palette ' + name);
      const field = typeof p === 'string' ? undefined : p.field;
      const key = typeof field === 'function' ? field(d) : field ? (d.data?.[field] ?? d[field]) : d.id;
      if (!this.palettes.has(kind)) this.palettes.set(kind, new Map());
      const map = this.palettes.get(kind)!;
      if (!map.has(key)) map.set(key, map.size);
      style[kind === 'edge' ? 'stroke' : 'fill'] = colors![map.get(key)! % colors!.length];
    }
    Object.assign(style, d.style);
    apply(this.graph, style, config?.style, d);
    for (const state of states)
      apply(
        this.graph,
        style,
        theme?.state?.[state] ?? (light[kind]?.state?.[state] as StyleMap<ElementDatum>),
        d,
      );
    for (const state of states) apply(this.graph, style, config?.state?.[state], d);
    if (kind !== 'edge') {
      const custom = getExtension(kind, shape, this.options);
      if (custom) {
        const extra = custom(d, style, this.graph);
        Object.assign(style, extra.style);
        if (extra.parts) style.parts = extra.parts;
        if (extra.hitTest) style.hitTest = extra.hitTest;
        return { shape: extra.type ?? 'rect', style };
      }
    }
    return { shape, style };
  }
  get transforms() {
    return this.options.transforms;
  }
  get parallel() {
    return findOption(this.transforms, 'process-parallel-edges');
  }
}
