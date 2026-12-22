import RBush from 'rbush';
import type { Graph } from '../graph.js';
import { arrowCode } from '../core/arrows.js';
import { Model } from '../core/model.js';
import { Styles } from '../core/style.js';
import { getExtension } from '../core/registry.js';
import {
  box,
  expand,
  extents,
  fail,
  finite,
  findOption,
  option,
  padding,
  pair,
  positionOf,
} from '../core/util.js';
import type {
  Bounds,
  EdgeRecord,
  ElementDatum,
  ElementType,
  GraphOptions,
  Hit,
  HitTest,
  ID,
  Point,
  Style,
} from '../types.js';
import { Stream, EdgeStream, type Page } from './device.js';
import { color, isGradient } from './color.js';
import {
  contains,
  cornerRadius,
  hitPart,
  isSimple,
  mode,
  pathBounds,
  pointInPolygon,
  portMargin,
  portPosition,
  route,
  segmentDistance,
  simplePath,
  trimPath,
  updateBox,
  type Link,
  type Vertex,
} from './geometry.js';

export type Filter = (element: ElementDatum, kind: ElementType) => boolean;
const shapes = new Set([
  'circle',
  'rect',
  'diamond',
  'image',
  'ellipse',
  'hexagon',
  'triangle',
  'star',
  'donut',
  'html',
]);
const paths = new Set([
  'line',
  'polyline',
  'quadratic',
  'cubic',
  'cubic-horizontal',
  'cubic-vertical',
  'cubic-radial',
]);
const order = (a: Vertex | Link, b: Vertex | Link) => finite(a.style.zIndex) - finite(b.style.zIndex);
const decorated = (s: Style) =>
  isGradient(s.fill) ||
  s.labelText != null ||
  s.ports?.length ||
  s.iconSrc ||
  s.iconText ||
  s.parts?.length ||
  s.badges?.length ||
  s.src ||
  s.img ||
  s.donutAttrs;
const needsEndpointUpdate = (link: Link) =>
  !!link.path ||
  link.style.labelText !== undefined ||
  link.style.sourcePort !== undefined ||
  link.style.targetPort !== undefined;
const hidden = (s: Style) => s.visibility === 'hidden';
function arrow(s: Style, start: boolean) {
  if (!(start ? s.startArrow : s.endArrow)) return;
  const [length, height] = pair(
    start ? s.startArrowSize : s.endArrowSize,
    Math.max(7, finite(s.lineWidth, 1) * 3),
  );
  if (length <= 0 || height <= 0) return;
  return { length, height, kind: arrowCode(start ? s.startArrowType : s.endArrowType) };
}

export class Scene {
  /** Keep low bits of large world coordinates when converting to float32 on the GPU. */
  origin: Point = [0, 0];
  readonly positions = new Stream(8);
  readonly nodes = new Stream(16);
  readonly edges = new EdgeStream();
  readonly combos = new Stream(16);
  pages: Page[] = [];
  vertices = new Map<ID, Vertex>();
  domVertices = new Set<Vertex>();
  links = new Map<ID, Link>();
  /** Links by the vertex they are drawn to. Collected when first needed after a build. */
  private incident?: Map<Vertex, Link[]>;
  /** Combos with their members in view, innermost first. Drawn or not. */
  private groups = new Map<ID, { combo: Vertex; members: Vertex[]; parent?: ID }>();
  private boxes = new RBush<Vertex>();
  private boxesDirty = false;
  private segments = new RBush<Link>();
  private segmentsDirty = false;
  private avoidanceLinks = new Set<Link>();
  private padding = 4;
  private styles: Styles;
  private customTransform = false;
  private options: GraphOptions;
  private invalid = true;
  fisheye?: { center: Point; radius: number; strength: number };
  private fixedZoom = 1;
  private extent?: Bounds;
  private topologyShift = false;
  private selection = new Map<ID, string[]>();
  private inactive?: string[];
  private effects = new Map<ID, Style>();
  private hoverDirty = new Set<ID>();
  fullBuilds = 0;
  partialUpdates = 0;
  revision = 0;
  /** Changes whenever icons and labels have to be collected from scratch. */
  spriteEpoch = 0;
  /** Elements whose icon or label changed since then. The first entry has the index spriteBase. */
  spriteLog: (Vertex | Link)[] = [];
  spriteBase = 0;
  edgesSuspended = false;
  background = '#fff';
  constructor(
    private graph: Graph,
    private model: Model,
    options: GraphOptions,
    private filters: Map<string, Filter>,
  ) {
    this.options = options;
    this.styles = new Styles(graph, options);
  }
  configure(options: GraphOptions) {
    this.options = options;
    this.invalid = true;
  }
  invalidate() {
    this.invalid = true;
  }
  dispose() {
    this.vertices.clear();
    this.domVertices.clear();
    this.links.clear();
    this.boxes.clear();
    this.groups.clear();
    this.incident = undefined;
    this.spriteLog = [];
    this.segments.clear();
    this.avoidanceLinks.clear();
    this.pages = [];
    this.effects.clear();
    this.hoverDirty.clear();
    this.selection.clear();
    this.options = {};
    this.styles = new Styles(this.graph, {});
    for (const stream of [this.positions, this.nodes, this.edges, this.combos]) stream.reset(0);
  }
  setEffects(effects: Map<ID, Style>) {
    for (const id of this.effects.keys()) this.hoverDirty.add(id);
    for (const id of effects.keys()) this.hoverDirty.add(id);
    this.effects = effects;
  }
  private resolve(type: ElementType, d: ElementDatum, states?: string[]) {
    const resolved = this.styles.resolve(type, d, states);
    if (this.effects.size) Object.assign(resolved.style, this.effects.get(d.id));
    return resolved;
  }
  setTransient(states: Map<ID, string[]>, inactive?: string) {
    if (this.inactive?.[0] !== inactive) {
      // Entering/leaving a dimmed scene touches every visible item exactly once.
      for (const group of [this.vertices, this.links]) for (const id of group.keys()) this.hoverDirty.add(id);
    } else {
      for (const [id, old] of this.selection) {
        const next = states.get(id);
        if (next?.length !== old.length || next.some((s, i) => s !== old[i])) this.hoverDirty.add(id);
      }
      for (const id of states.keys()) if (!this.selection.has(id)) this.hoverDirty.add(id);
    }
    this.inactive = inactive ? [inactive] : undefined;
    this.selection = states;
  }
  effective(d: ElementDatum) {
    const add = this.selection.get(d.id) ?? this.inactive;
    return add ? [...(d.states || []), ...add] : d.states;
  }
  private allowed(d: ElementDatum, kind: ElementType) {
    for (const filter of this.filters.values()) if (!filter(d, kind)) return false;
    return true;
  }
  private transformed() {
    this.customTransform = false;
    let source = this.model;
    for (const spec of this.options.transforms || []) {
      const config = option(spec);
      const fn = getExtension('transform', config.type, this.options);
      if (fn && config.enable !== false) {
        source = new Model(fn(source.snapshot(), config, this.graph));
        this.customTransform = true;
      }
    }
    return source;
  }
  get needsSync() {
    return this.invalid || this.model.structural || !!this.model.dirty.size || !!this.hoverDirty.size;
  }
  sync() {
    if (findOption(this.options.behaviors, 'fix-element-size') && this.fixedZoom !== this.graph.getZoom())
      this.invalid = true;
    const dirty = this.model.dirty;
    if (!this.invalid && !this.model.structural && !dirty.size && !this.hoverDirty.size) return;
    const full =
      this.invalid ||
      this.model.structural ||
      this.filters.size ||
      this.customTransform ||
      this.fisheye ||
      findOption(this.options.behaviors, 'fix-element-size') ||
      findOption(this.options.plugins, 'edge-bundling') ||
      !this.patch();
    if (full) this.build();
    else this.partialUpdates++;
    this.revision++;
    this.model.commit();
    this.invalid = false;
    this.hoverDirty.clear();
  }
  private build() {
    this.fullBuilds++;
    this.resetSprites();
    this.styles = new Styles(this.graph, this.options);
    this.background = this.styles.background;
    const model = this.transformed();
    this.vertices.clear();
    this.domVertices.clear();
    this.links.clear();
    this.boxes.clear();
    this.segments.clear();
    this.avoidanceLinks.clear();
    this.groups.clear();
    this.incident = undefined;
    this.extent = undefined;
    this.padding = 4;
    this.topologyShift = false;
    const fix = findOption(this.options.behaviors, 'fix-element-size');
    this.fixedZoom = this.graph.getZoom();
    const invisible = new Set<ID>();
    const resolved = new Map<ID, Vertex>();
    const sizeTransform = findOption(this.options.transforms, 'map-node-size');
    let min = Infinity,
      max = -Infinity;
    const metric = (id: ID) => {
      const d = model.nodes.get(id)!;
      if (typeof sizeTransform?.field === 'function') return finite(sizeTransform.field(d));
      if (sizeTransform?.field) return finite(d.data?.[sizeTransform.field]);
      return (model.index.incoming.get(id)?.length || 0) + (model.index.outgoing.get(id)?.length || 0);
    };
    if (sizeTransform)
      for (const id of model.nodes.keys()) {
        const value = metric(id);
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
    const make = (datum: ElementDatum, type: 'node' | 'combo') => {
      const states = this.effective(datum);
      const { shape, style } = this.resolve(type, datum, states);
      if (!shapes.has(shape))
        fail(
          'Unsupported ' + type + ' shape: ' + shape + '. Register a node factory or use a built-in shape.',
        );
      const { id } = datum;
      if (sizeTransform && type === 'node') {
        const lo = finite(sizeTransform.minSize, 12),
          hi = finite(sizeTransform.maxSize, 56);
        style.size = lo + ((hi - lo) * (metric(id) - min)) / (max - min || 1);
      }
      if (hidden(style) || !this.allowed(datum, type)) invisible.add(id);
      let [w, h] = pair(style.size);
      let [x, y] = positionOf({ id, style });
      if (fix && type === 'node' && fix.node !== false && (!fix.state || states?.includes(fix.state))) {
        if (fix.node?.shape !== 'label' && fix.node !== 'label') {
          w /= this.fixedZoom;
          h /= this.fixedZoom;
          style.size = [w, h];
        }
        style.labelFontSize = (style.labelFontSize ?? 12) / this.fixedZoom;
        if (style.labelLineHeight) style.labelLineHeight /= this.fixedZoom;
      }
      if (this.fisheye && type === 'node') {
        const {
          center: [a, b],
          radius,
          strength,
        } = this.fisheye;
        const ratio = Math.hypot(x - a, y - b) / radius;
        if (ratio < 1) {
          const k = (strength + 1) / (strength * ratio + 1);
          x = a + (x - a) * k;
          y = b + (y - b) * k;
          w *= Math.sqrt(k);
          h *= Math.sqrt(k);
        }
      }
      const item: Vertex = {
        id,
        type,
        style,
        shape,
        order: 0,
        selected: !!states?.includes('selected'),
        x,
        y,
        w: Math.max(0.01, w),
        h: Math.max(0.01, h),
        slot: -1,
        kind: mode(shape),
        minX: 0,
        minY: 0,
        maxX: 0,
        maxY: 0,
      };
      updateBox(item);
      resolved.set(id, item);
    };
    for (const n of model.nodes.values()) make(n, 'node');
    for (const c of model.combos.values()) make(c, 'combo');
    // Tree visibility and combo membership are independent. Tree descendants never proxy edges.
    const concealed = new Set<ID>();
    const pending: ID[] = [];
    for (const [id, v] of resolved) if (v.type === 'node' && v.style.collapsed) pending.push(id);
    while (pending.length) {
      for (const child of model.nodes.get(pending.pop()!)?.children || []) {
        if (concealed.has(child)) continue;
        concealed.add(child);
        invisible.add(child);
        pending.push(child);
      }
    }
    const proxies = new Map<ID, ID>();
    const comboOrder: Vertex[] = [];
    const sizes = new Map<ID, number>();
    for (const v of resolved.values()) {
      let parent = model.index.parents.combo.get(v.id),
        proxy: ID | undefined,
        depth = 0;
      while (parent) {
        const group = resolved.get(parent)!;
        if (invisible.has(parent)) invisible.add(v.id);
        if (group.style.collapsed) proxy = group.id;
        parent = model.index.parents.combo.get(parent);
        depth++;
      }
      if (proxy) proxies.set(v.id, proxy);
      if (v.type === 'combo') {
        comboOrder.push(v);
        sizes.set(v.id, depth);
      }
    }
    comboOrder.sort((a, b) => sizes.get(b.id)! - sizes.get(a.id)!);
    for (const combo of comboOrder) {
      const members = (model.index.members.get(combo.id) || [])
        .filter((id) => !invisible.has(id))
        .map((id) => resolved.get(id)!);
      this.groups.set(combo.id, { combo, members, parent: model.index.parents.combo.get(combo.id) });
      this.enclose(combo, members);
    }
    const nodes: Vertex[] = [],
      combos: Vertex[] = [];
    for (const v of resolved.values()) {
      if (invisible.has(v.id) || proxies.has(v.id)) continue;
      if (v.type === 'node') nodes.push(v);
      else combos.push(v);
      if (v.style.ports?.length) this.padding = Math.max(this.padding, portMargin(v));
    }
    nodes.sort(order);
    combos.sort((a, b) => order(a, b) || sizes.get(a.id)! - sizes.get(b.id)!);
    this.positions.reset(nodes.length + combos.length, 512);
    this.nodes.reset(nodes.length);
    this.combos.reset(combos.length);
    for (const list of [combos, nodes]) {
      for (let i = 0; i < list.length; i++) {
        const v = list[i];
        v.order = i;
        v.slot = this.vertices.size;
        this.vertices.set(v.id, v);
        this.trackDOM(v);
        this.writeVertex(v);
      }
    }
    this.boxesDirty = true;
    const links: Link[] = [];
    const parallel = this.styles.parallel;
    const groups = new Map<string, Link[]>();
    for (const edge of model.edges.values()) {
      const { id } = edge;
      const source = this.vertices.get(proxies.get(edge.source) ?? edge.source);
      const target = this.vertices.get(proxies.get(edge.target) ?? edge.target);
      if (!source || !target || invisible.has(edge.source) || invisible.has(edge.target)) continue;
      if (source === target && (source.id !== edge.source || target.id !== edge.target)) continue;
      const states = this.effective(edge);
      const { style, shape } = this.resolve('edge', edge, states);
      if (hidden(style) || !this.allowed(edge, 'edge')) continue;
      if (fix?.edge && (!fix.state || states?.includes(fix.state))) {
        style.labelFontSize = (style.labelFontSize ?? 12) / this.fixedZoom;
        if (style.labelLineHeight) style.labelLineHeight /= this.fixedZoom;
      }
      if (source.id !== edge.source) delete style.sourcePort;
      if (target.id !== edge.target) delete style.targetPort;
      if (source.id !== edge.source || target.id !== edge.target) delete style.controlPoints;
      const link: Link = {
        id,
        type: 'edge',
        shape,
        style,
        source,
        target,
        selected: !!states?.includes('selected'),
        offset: 0,
        order: 0,
        path: null,
        start: 0,
        count: 0,
        minX: 0,
        minY: 0,
        maxX: 0,
        maxY: 0,
      };
      if (parallel || source === target) {
        const key = Math.min(source.slot, target.slot) + ':' + Math.max(source.slot, target.slot);
        const bucket = groups.get(key);
        if (bucket) bucket.push(link);
        else groups.set(key, [link]);
      }
      links.push(link);
    }
    const folded = new Set<Link>();
    for (const group of groups.values()) {
      if (parallel?.mode === 'merge' && group.length > 1) {
        const first = group[0];
        const style =
          typeof parallel.style === 'function'
            ? parallel.style(group.map((e) => model.edges.get(e.id)!))
            : parallel.style;
        for (const e of group.slice(1)) {
          folded.add(e);
          const same = first.source === e.source;
          if (same ? e.style.startArrow : e.style.endArrow) first.style.startArrow = true;
          if (same ? e.style.endArrow : e.style.startArrow) first.style.endArrow = true;
          if (e.selected) first.selected = true;
        }
        if (style) Object.assign(first.style, style);
        continue;
      }
      for (let i = 0; i < group.length; i++) {
        const e = group[i];
        const delta = finite(parallel?.distance, 28);
        e.offset =
          e.source === e.target
            ? i * delta
            : (i - (group.length - 1) / 2) * delta * (e.source.slot > e.target.slot ? -1 : 1);
      }
    }
    if (folded.size) {
      let keep = 0;
      for (const link of links) if (!folded.has(link)) links[keep++] = link;
      links.length = keep;
    }
    const bundle = findOption(this.options.plugins, 'edge-bundling');
    if (bundle) {
      const cells = new Map<string, Link[]>();
      const step = Math.max(8, finite(bundle.cellSize, 160));
      const cell = (v: Vertex) => Math.floor(v.x / step) + ',' + Math.floor(v.y / step);
      for (const link of links) {
        const key = cell(link.source) + '>' + cell(link.target);
        if (link.source === link.target || cell(link.source) === cell(link.target)) continue;
        const group = cells.get(key) || [];
        group.push(link);
        cells.set(key, group);
      }
      for (const group of cells.values()) {
        if (group.length < 2) continue;
        let sx = 0,
          sy = 0,
          tx = 0,
          ty = 0;
        for (const link of group) {
          sx += link.source.x;
          sy += link.source.y;
          tx += link.target.x;
          ty += link.target.y;
        }
        const n = group.length;
        for (const link of group) {
          link.shape = 'cubic';
          link.style.controlPoints = [
            [(2 * sx + tx) / (3 * n), (2 * sy + ty) / (3 * n)],
            [(sx + 2 * tx) / (3 * n), (sy + 2 * ty) / (3 * n)],
          ];
        }
      }
    }
    this.hasRoutedEdges = false;
    links.sort(order);
    for (const link of links) {
      link.order = this.links.size;
      this.links.set(link.id, link);
      this.path(link, model.edges.get(link.id)!);
    }
    this.writeEdges();
    this.segmentsDirty = true;
  }
  /** Assign rows to all links and write them. */
  private writeEdges() {
    let count = 0;
    for (const link of this.links.values()) {
      link.start = count;
      link.count = link.path ? link.path.length - 1 : 1;
      count += link.count;
    }
    this.edges.reset(count);
    for (const link of this.links.values()) this.writeEdge(link);
  }
  /** Place a combo around its members. The style already gave an empty one its place. */
  private enclose(v: Vertex, members: Vertex[]) {
    if (members.length) {
      const b = extents(members),
        [t, r, bottom, l] = padding(v.style.padding);
      v.x = (b.minX + b.maxX + r - l) / 2;
      v.y = (b.minY + b.maxY + bottom - t) / 2;
      v.w = b.maxX - b.minX + l + r;
      v.h = b.maxY - b.minY + t + bottom;
      if (v.kind === 0) v.h = v.w = Math.hypot(v.w, v.h);
    }
    if (v.style.collapsed) [v.w, v.h] = pair(v.style.collapsedSize, 48);
    updateBox(v);
  }
  private linksOf(v: Vertex) {
    if (!this.incident) {
      this.incident = new Map();
      for (const link of this.links.values())
        for (const end of link.source === link.target ? [link.source] : [link.source, link.target]) {
          const list = this.incident.get(end);
          if (list) list.push(link);
          else this.incident.set(end, [link]);
        }
    }
    return this.incident.get(v) ?? [];
  }
  private path(e: Link, datum: EdgeRecord) {
    if (this.avoidanceLinks.size) this.avoidanceLinks.delete(e);
    const extension = getExtension('edge', e.shape, this.options);
    if (extension) {
      e.path = extension(datum, e.style, [e.source.x, e.source.y], [e.target.x, e.target.y], this.graph);
      if (!e.path || e.path.length < 2) fail('Custom edge must return at least two points');
    } else {
      if (!paths.has(e.shape)) fail('Unsupported edge type: ' + e.shape);
      const router = e.style.router;
      let obstacles: Bounds[] = [];
      if (router && typeof router === 'object' && router.type !== 'orth') {
        this.avoidanceLinks.add(e);
        const search = expand(extents([e.source, e.target]), 50);
        obstacles = this.tree
          .search(search)
          .filter((v) => v.type === 'node' && v !== e.source && v !== e.target);
      }
      e.path = route(e, obstacles);
    }
    if (e.style.pathFraction !== undefined && e.style.pathFraction < 1)
      e.path = trimPath(e.path ?? simplePath(e), e.style.pathFraction);
    pathBounds(e);
    if (needsEndpointUpdate(e)) this.hasRoutedEdges = true;
  }
  rebase(center: Point, zoom: number) {
    const [u, v] = this.origin;
    if (Math.max(Math.abs(center[0] - u), Math.abs(center[1] - v)) * zoom < 131072) return;
    this.origin = [Math.round(center[0]), Math.round(center[1])];
    for (const vertex of this.vertices.values()) this.writeVertex(vertex);
    for (const link of this.links.values()) if (link.path) this.writeEdge(link);
  }
  private trackDOM(v: Vertex) {
    if (v.shape === 'html' || v.style.parts?.some((p) => p.type === 'html' || p.type === 'group'))
      this.domVertices.add(v);
    else this.domVertices.delete(v);
  }
  private writeVertex(v: Vertex, position = true) {
    const { style: s } = v;
    const line = finite(s.lineWidth),
      alpha = finite(s.opacity, 1);
    if (position) {
      this.positions.data.set(
        [v.x - this.origin[0], v.y - this.origin[1], v.w, v.h, v.kind, cornerRadius(s), line, 0],
        v.slot * 8,
      );
      this.positions.mark(v.slot);
    }
    const target = v.type === 'node' ? this.nodes : this.combos;
    const offset = v.order * 16;
    const complex = !isSimple(v.shape);
    const fill = complex || isGradient(s.fill) || (v.shape === 'image' && !s.fill) ? 'transparent' : s.fill;
    target.data.set(
      [v.slot, complex ? 0 : line, !complex && s.halo ? Math.max(0, finite(s.haloLineWidth, 5)) : 0, 0],
      offset,
    );
    target.data.set(color(fill, alpha * finite(s.fillOpacity, 1)), offset + 4);
    target.data.set(color(s.stroke, alpha * finite(s.strokeOpacity, 1)), offset + 8);
    target.data.set(
      color(s.haloStroke || s.stroke || s.fill, alpha * finite(s.haloStrokeOpacity, 0.22)),
      offset + 12,
    );
    target.mark(v.order);
  }
  private writeEdge(e: Link) {
    const { style: s, path } = e,
      t = this.edges;
    const stroke = color(s.stroke, finite(s.opacity, 1) * finite(s.strokeOpacity, 1));
    const dash = s.lineDash || [];
    const width = finite(s.lineWidth, 1);
    const start = arrow(s, true),
      end = arrow(s, false);
    if ((dash[0] > 0 && dash[1] > 0) || start?.kind || end?.kind) t.variant = 'full';
    else if (t.variant === 'line' && (start || end)) t.variant = 'triangle';
    // Fixed paths can have very short terminal segments after tessellation.
    // Fit the markers to the length of the whole path, not a single chord.
    const total = (start?.length ?? 0) + (end?.length ?? 0);
    let scale = 1;
    if (path && total > 0) {
      let distance = 0;
      for (let i = 1; i < path.length && distance < total; i++)
        distance += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
      scale = Math.min(1, distance / total);
    }
    let offset = finite(s.lineDashOffset);
    for (let i = 0; i < e.count; i++) {
      const k = (e.start + i) * 20;
      const a = path?.[i],
        b = path?.[i + 1];
      t.data[k] = path ? -1 : e.source.slot;
      t.data[k + 1] = path ? -1 : e.target.slot;
      const from = i === 0 ? start : undefined,
        to = i === e.count - 1 ? end : undefined;
      t.data[k + 2] = from ? from.height * scale : 0;
      t.data[k + 3] = to ? to.height * scale : 0;
      if (a && b) {
        t.data[k + 4] = a[0] - this.origin[0];
        t.data[k + 5] = a[1] - this.origin[1];
        t.data[k + 6] = b[0] - this.origin[0];
        t.data[k + 7] = b[1] - this.origin[1];
      }
      t.data.set(stroke, k + 8);
      t.data[k + 12] = width;
      t.data[k + 13] = from ? from.length * scale : 0;
      t.data[k + 14] = to ? to.length * scale : 0;
      t.data[k + 15] = from?.kind ?? 0;
      t.data[k + 19] = to?.kind ?? 0;
      t.data[k + 16] = dash[0] || 0;
      t.data[k + 17] = dash[1] || 0;
      t.data[k + 18] = offset;
      if (a && b) offset += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    t.mark(e.start, e.count);
  }
  private get tree() {
    if (this.boxesDirty) {
      this.boxes.clear().load([...this.vertices.values()]);
      this.boxesDirty = false;
    }
    return this.boxes;
  }
  private resetSprites() {
    this.spriteEpoch++;
    this.spriteBase = 0;
    this.spriteLog = [];
  }
  /** Drop entries that the atlas on screen has seen. An atlas that has not starts over. */
  trimSprites() {
    if (!this.spriteLog.length) return;
    this.spriteBase += this.spriteLog.length;
    this.spriteLog = [];
  }
  private patch() {
    if (this.styles.parallel?.mode === 'merge' || findOption(this.options.transforms, 'map-node-size'))
      return false;
    const dirty = new Set([...this.model.dirty.keys(), ...this.hoverDirty]);
    const linksToUpdate = new Set<Link>(),
      stretched = new Set<ID>();
    const sprites = new Set<Vertex | Link>();
    // Rebuilding the index costs less than moving a large part of its entries one by one.
    if (dirty.size > 64 && dirty.size * 8 > this.vertices.size) this.boxesDirty = true;
    for (const id of dirty) {
      const d = this.model.index.get(id);
      if (!d) continue;
      const states = this.effective(d);
      const v = this.vertices.get(id);
      if (!v) {
        const e = this.links.get(id);
        if (!e) return false;
        const { shape, style } = this.resolve('edge', d, states);
        if (hidden(style) || shape !== e.shape || style.zIndex !== e.style.zIndex) return false;
        if (decorated(style) || decorated(e.style)) sprites.add(e);
        // An end inside a collapsed combo is drawn to the combo, without its own anchors.
        const { source, target } = d as EdgeRecord;
        if (e.source.id !== source) delete style.sourcePort;
        if (e.target.id !== target) delete style.targetPort;
        if (e.source.id !== source || e.target.id !== target) delete style.controlPoints;
        e.style = style;
        e.selected = !!states?.includes('selected');
        linksToUpdate.add(e);
        continue;
      }
      const { shape, style } = this.resolve(v.type, d, states);
      const s = v.style;
      if (hidden(style) || s.collapsed !== style.collapsed || s.zIndex !== style.zIndex || shape !== v.shape)
        return false;
      const group = v.type === 'combo' ? this.groups.get(id) : undefined;
      let [w, h] = pair(style.size).map((side) => Math.max(0.01, side)),
        x = finite(style.x),
        y = finite(style.y);
      if (group) {
        const next = { ...v, style, x, y, w, h };
        this.enclose(next, group.members);
        ({ x, y, w, h } = next);
      }
      const moved = v.x !== x || v.y !== y;
      const resize =
        v.w !== w ||
        v.h !== h ||
        s.lineWidth !== style.lineWidth ||
        s.radius !== style.radius ||
        s.ports !== style.ports;
      v.selected = !!states?.includes('selected');
      if (!['circle', 'ellipse', 'rect', 'diamond'].includes(shape)) sprites.add(v);
      else if (isGradient(s.fill) || isGradient(style.fill)) sprites.add(v);
      else if (decorated(s) || decorated(style)) {
        if (
          resize ||
          this.hoverDirty.has(id) ||
          this.model.dirty.get(id)?.states !== d.states ||
          findOption(this.options.transforms, 'place-radial-labels')
        )
          sprites.add(v);
        else {
          // A node label follows its slot. Position and simple fill changes need no atlas work.
          const affects = (key: string) =>
            key !== 'x' && key !== 'y' && key !== 'fill' && s[key] !== style[key];
          if (Object.keys(s).some(affects) || Object.keys(style).some(affects)) sprites.add(v);
        }
      }
      v.style = style;
      this.trackDOM(v);
      if (moved || resize) {
        this.move(v, x, y, w, h, linksToUpdate);
        // A non-adjacent vertex can enter or leave an obstacle-avoiding route.
        for (const link of this.avoidanceLinks) linksToUpdate.add(link);
        const parent = this.model.index.parents.combo.get(id);
        if (parent) stretched.add(parent);
      }
      this.writeVertex(v, moved || resize);
    }
    if (stretched.size)
      for (const [id, { combo, members, parent }] of this.groups) {
        if (!stretched.has(id)) continue;
        const next = { ...combo };
        this.enclose(next, members);
        const resized = next.w !== combo.w || next.h !== combo.h;
        if (!resized && next.x === combo.x && next.y === combo.y) continue;
        if (parent) stretched.add(parent);
        // Members in view imply that the combo and everything around it are drawn too.
        this.move(combo, next.x, next.y, next.w, next.h, linksToUpdate);
        this.writeVertex(combo);
        if (
          !['circle', 'ellipse', 'rect', 'diamond'].includes(combo.shape) ||
          (decorated(combo.style) && (resized || findOption(this.options.transforms, 'place-radial-labels')))
        )
          sprites.add(combo);
      }
    let shifted = false;
    for (const e of linksToUpdate) {
      this.path(e, this.model.edges.get(e.id)!);
      // Curves are divided more finely as they grow. That shifts the rows of all later edges.
      if ((e.path ? e.path.length - 1 : 1) !== e.count) shifted = true;
      if (e.style.labelText !== undefined) sprites.add(e);
      this.segmentsDirty = true;
      this.extent = undefined;
    }
    if (shifted) this.writeEdges();
    else for (const e of linksToUpdate) this.writeEdge(e);
    for (const item of sprites) this.spriteLog.push(item);
    if (this.spriteLog.length > 2 * (this.vertices.size + this.links.size)) this.resetSprites();
    return true;
  }
  private move(v: Vertex, x: number, y: number, w: number, h: number, affected: Set<Link>) {
    if (!this.boxesDirty) this.boxes.remove(v);
    v.x = x;
    v.y = y;
    v.w = w;
    v.h = h;
    updateBox(v);
    if (!this.boxesDirty) this.boxes.insert(v);
    if (v.style.ports?.length) this.padding = Math.max(this.padding, portMargin(v));
    this.extent = undefined;
    this.topologyShift = true;
    // Straight links read the new endpoints from the position texture without re-uploading segments.
    if (this.hasRoutedEdges)
      for (const link of this.linksOf(v)) if (needsEndpointUpdate(link)) affected.add(link);
  }
  private hasRoutedEdges = false;
  private refreshLinks() {
    if (this.topologyShift) {
      for (const e of this.links.values()) if (!e.path) pathBounds(e);
      this.segmentsDirty = true;
      this.topologyShift = false;
    }
  }
  bounds() {
    if (!this.extent) {
      this.refreshLinks();
      this.extent = extents([
        extents(this.vertices.values()),
        ...(this.links.size ? [extents(this.links.values())] : []),
      ]);
    }
    return this.extent;
  }
  get(id: ID) {
    const result = this.vertices.get(id) ?? this.links.get(id);
    if (result?.type === 'edge' && !result.path && this.topologyShift) pathBounds(result);
    return result;
  }
  query(bounds: Bounds, polygon?: Point[], types: ElementType[] = ['node']) {
    const inner = this.tree
      .search(bounds)
      .filter((v) => v.style.pointerEvents !== 'none' && (!polygon || pointInPolygon(polygon, v.x, v.y)));
    const ids = inner.filter((v) => types.includes(v.type)).map((v) => v.id);
    if (types.includes('edge')) {
      const enclosed = new Set(inner.map((v) => v.id));
      for (const e of this.links.values())
        if (e.style.pointerEvents !== 'none' && enclosed.has(e.source.id) && enclosed.has(e.target.id))
          ids.push(e.id);
    }
    return ids;
  }
  pick(p: Point, scale: number, includeEdges = true): Hit | undefined {
    const [x, y] = p;
    const margin = 4 / scale;
    const near = this.tree.search(expand(box(x, y, 0, 0), this.padding + margin));
    near.sort((a, b) => (a.type === b.type ? b.order - a.order : a.type === 'node' ? -1 : 1));
    let combo: Hit | undefined;
    for (const v of near) {
      if (v.style.pointerEvents === 'none') continue;
      const ports = v.style.ports;
      if (ports && v.style.port !== false) {
        for (let i = 0; i < ports.length; i++) {
          const key = ports[i].key ?? String(i);
          const loc = portPosition(v, key)!;
          if (Math.hypot(loc[0] - x, loc[1] - y) <= finite(ports[i].r, finite(v.style.portR, 4)) + margin)
            return { id: v.id, type: v.type, part: 'port', port: key };
        }
      }
      if (typeof v.style.hitTest === 'function') {
        const part = (v.style.hitTest as HitTest)([x - v.x, y - v.y], v.style);
        if (!part) continue;
        if (typeof part === 'string') return { id: v.id, type: v.type, part };
      } else if (!contains(v, x, y)) continue;
      if (v.type === 'combo') {
        combo ??= { id: v.id, type: 'combo' };
        continue;
      }
      const part = v.style.parts && hitPart(v.style.parts, x - v.x, y - v.y);
      if (part) return { id: v.id, type: v.type, part };
      return { id: v.id, type: v.type };
    }
    if (!includeEdges || this.edgesSuspended) return combo;
    this.refreshLinks();
    if (this.segmentsDirty) {
      this.segments.clear().load([...this.links.values()]);
      this.segmentsDirty = false;
    }
    let top: Link | undefined;
    for (const e of this.segments.search(expand(box(x, y, 0, 0), margin))) {
      if (e.style.pointerEvents === 'none' || (top && e.order <= top.order)) continue;
      const pts = e.path || simplePath(e);
      const threshold =
        (e.style.lineWidth ?? 1) / 2 + margin + finite(e.style.increasedLineWidthForHitTesting);
      for (let i = 1; i < pts.length; i++) {
        if (segmentDistance(p, pts[i - 1], pts[i]) <= threshold) {
          top = e;
          break;
        }
      }
    }
    return top ? { id: top.id, type: 'edge' } : combo;
  }
}
