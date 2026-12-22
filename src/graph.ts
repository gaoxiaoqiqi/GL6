import { copyStyle } from './core/model.js';
import { validateOptions } from './core/diagnostics.js';
import { Motion, animated, routeAt, type MovedRoute } from './core/motion.js';
import type {
  GraphSnapshot,
  ElementAnimationName,
  ElementAnimationOptions,
  ElementDatum,
  Animation,
  Behaviors,
  ComboOptions,
  EdgeOptions,
  ExportOptions,
  ExtensionOption,
  ExtensionOptions,
  FitViewOptions,
  GraphOptions,
  ID,
  LayoutOptions,
  NodeOptions,
  Overlay,
  OverlayOptions,
  OverlayPainter,
  PartialGraphData,
  Plugins,
  Point,
  Style,
  ThemeOptions,
  Transforms,
  Updater,
  Viewport,
  Visibility,
} from './types.js';
import { PluginManager } from './plugins/manager.js';
import type { History } from './plugins/history.js';
import { Input } from './core/input.js';
import { LayoutController } from './layout/controller.js';
import { Animator } from './core/animation.js';
import { Camera } from './core/camera.js';
import { DataController } from './core/data.js';
import { extKey, extents, fail, finite, findOption, option, renderBounds, resolve } from './core/util.js';
import { pathAt, simplePath } from './render/geometry.js';
import { Scene, type Filter } from './render/scene.js';
import { Surface } from './render/surface.js';
function update(items: ExtensionOption[], cfg: Partial<ExtensionOptions> & { key: string }) {
  const idx = items.findIndex((item) => extKey(item) === cfg.key);
  if (idx === -1) fail('No extension with key ' + cfg.key);
  const next = items.slice();
  next[idx] = { ...option(next[idx]), ...cfg };
  return next;
}
function containerOf(value: GraphOptions['container']) {
  if (typeof value !== 'string') return value;
  return document.getElementById(value) ?? fail('Container not found: ' + value);
}
function asMap<T>(id: ID | Record<ID, T>, value: unknown): Record<ID, T> {
  return typeof id === 'string' ? { [id]: value as T } : id;
}
export class Graph extends DataController {
  rendered = false;
  private options: GraphOptions;
  private layouts: LayoutController;
  private manager: PluginManager;
  /** @internal */ get config() {
    return this.options;
  }
  /** @internal */ readonly camera: Camera;
  /** @internal */ readonly scene: Scene;
  /** @internal */ surface?: Surface;
  private filters = new Map<string, Filter>();
  private animator = new Animator();
  private motion: Motion;
  private inputs?: Input;
  constructor(options: GraphOptions = {}) {
    validateOptions(options);
    super(options.data);
    this.options = { ...options, data: undefined };
    const host = containerOf(options.container);
    this.camera = new Camera(
      options.width ?? (host?.clientWidth || 800),
      options.height ?? (host?.clientHeight || 600),
    );
    this.initCamera(options);
    this.scene = new Scene(this, this.model, this.options, this.filters);
    this.motion = new Motion(this);
    this.layouts = new LayoutController(this);
    this.manager = new PluginManager(this);
    this.onInternal('datachange', (event) => {
      if (event.data.kind === 'set' || event.data.kind === 'remove') {
        this.scene.setTransient(new Map());
        this.inputs?.onChange(event.data.kind);
      }
    });
  }
  private initCamera(options: GraphOptions) {
    const camera = this.camera;
    if (options.zoomRange) this.setZoomRange(options.zoomRange);
    if (options.zoom !== undefined || options.rotation !== undefined)
      camera.transform(options.zoom ?? camera.zoom, options.rotation ?? camera.rotation);
    if (options.x !== undefined || options.y !== undefined)
      this.translateOrigin(camera, [options.x ?? 0, options.y ?? 0]);
  }
  private mount() {
    this.check();
    if (this.surface) return;
    const host = containerOf(this.options.container);
    if (!host) {
      this.manager.install();
      return;
    }
    this.emit('beforecanvasinit');
    this.surface = new Surface(
      host,
      this.camera,
      this.scene,
      this.options,
      (w, h) => this.resize(w, h),
      (name) => this.emit(name),
    );
    this.inputs = new Input(this, this.surface);
    this.manager.install();
    this.emit('aftercanvasinit');
  }
  private view() {
    this.mount();
    return this.surface ?? fail('This operation needs a DOM container');
  }
  getCanvas() {
    const view = this.view();
    view.exposed = true;
    return view.canvas;
  }
  getElementDOM(id: ID, part?: string) {
    return this.surface?.dom.get(id, part);
  }
  getContainer() {
    return this.view().root;
  }
  getOptions(): GraphOptions {
    return { ...this.options, data: this.getData() };
  }
  setOptions(options: GraphOptions) {
    this.check();
    validateOptions({ ...this.options, ...options });
    if (this.surface && options.container && containerOf(options.container) !== this.surface.container)
      fail('A mounted graph cannot change containers');
    if ('layout' in options) this.stopLayout();
    if (options.data) this.setData(options.data);
    if ('behaviors' in options) this.inputs?.resetHover();
    this.options = { ...this.options, ...options, data: undefined };
    this.scene.configure(this.options);
    this.initCamera(options);
    if (options.width || options.height)
      this.resize(options.width ?? this.camera.width, options.height ?? this.camera.height);
    else this.surface?.size(this.options);
    if (this.surface || this.rendered) this.manager.install();
  }
  setNode(node: NodeOptions) {
    this.setOptions({ node });
  }
  setEdge(edge: EdgeOptions) {
    this.setOptions({ edge });
  }
  setCombo(combo: ComboOptions) {
    this.setOptions({ combo });
  }
  getTheme() {
    return this.options.theme ?? 'light';
  }
  setTheme(theme: Updater<ThemeOptions>) {
    this.setOptions({ theme: resolve(theme, () => this.getTheme()) });
  }
  getLayout() {
    return this.options.layout;
  }
  async layout(options = this.options.layout) {
    this.mount();
    if (options) await this.layouts.execute(options);
    else await this.draw();
  }
  stopLayout() {
    this.layouts.stop();
  }
  pauseLayout() {
    this.layouts.pause();
  }
  resumeLayout() {
    return this.layouts.resume();
  }
  setLayout(layout: Updater<LayoutOptions, LayoutOptions | undefined>) {
    this.setOptions({ layout: resolve(layout, () => this.getLayout()) });
  }
  setBehaviors(behaviors: Updater<Behaviors>) {
    this.setOptions({ behaviors: resolve(behaviors, () => this.getBehaviors()) });
  }
  getBehaviors() {
    return this.options.behaviors?.slice() || [];
  }
  updateBehavior(cfg: Partial<ExtensionOptions> & { key: string }) {
    this.setBehaviors(update(this.getBehaviors(), cfg));
  }
  setPlugins(plugins: Updater<Plugins>) {
    this.setOptions({ plugins: resolve(plugins, () => this.getPlugins()) });
  }
  getPluginInstance(key: 'history'): History | undefined;
  getPluginInstance<T = any>(key: string): T | undefined;
  getPluginInstance(key: string) {
    return this.manager.get(key);
  }
  undo() {
    return (this.manager.getByType('history') as History | undefined)?.undo() ?? Promise.resolve(false);
  }
  redo() {
    return (this.manager.getByType('history') as History | undefined)?.redo() ?? Promise.resolve(false);
  }
  async batch(callback: (graph: this) => void | Promise<void>) {
    this.mount();
    const before = this.model.snapshot(false);
    this.emit('batchstart');
    let cancelled = false;
    try {
      await callback(this);
      await this.draw();
    } catch (error) {
      cancelled = true;
      if (!this.destroyed) {
        this.setData(before);
        this.paint();
      }
      throw error;
    } finally {
      this.emit('batchend', { data: { cancelled } });
    }
  }
  getPlugins() {
    return this.options.plugins?.slice() || [];
  }
  updatePlugin(cfg: Partial<ExtensionOptions> & { key: string }) {
    this.setPlugins(update(this.getPlugins(), cfg));
  }
  getTransforms() {
    return this.options.transforms?.slice() || [];
  }
  setTransforms(transforms: Updater<Transforms>) {
    this.setOptions({ transforms: resolve(transforms, () => this.getTransforms()) });
  }
  updateTransform(cfg: Partial<ExtensionOptions> & { key: string }) {
    this.setTransforms(update(this.getTransforms(), cfg));
  }
  getSize(): [number, number] {
    return [this.camera.width, this.camera.height];
  }
  setSize(width: number, height: number) {
    this.resize(width, height);
  }
  resize(width?: number, height?: number) {
    this.check();
    const host = this.surface?.container;
    const w = width ?? host?.clientWidth ?? this.camera.width,
      h = height ?? host?.clientHeight ?? this.camera.height;
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) fail('Graph size must be positive');
    this.emit('beforesizechange', { data: { width: w, height: h } });
    this.camera.width = this.options.width = w;
    this.camera.height = this.options.height = h;
    this.surface?.size(this.options);
    if (this.rendered) this.paint();
    this.emit('aftersizechange', { data: { width: w, height: h } });
  }
  /** @internal */ paint(moving = false) {
    if (this.destroyed) return;
    if (this.surface) this.surface.paint(moving);
    else this.scene.sync();
    this.notifyViewport();
  }
  private lastViewport?: [number, number, number, number, number, number];
  /** Every way of moving the camera ends in a paint, so this sees each step of a gesture or animation. */
  private notifyViewport() {
    const { x, y, zoom, rotation, width, height } = this.camera;
    const last = this.lastViewport;
    if (!last) {
      this.lastViewport = [x, y, zoom, rotation, width, height];
      return;
    }
    if (
      last[0] === x &&
      last[1] === y &&
      last[2] === zoom &&
      last[3] === rotation &&
      last[4] === width &&
      last[5] === height
    )
      return;
    this.lastViewport = [x, y, zoom, rotation, width, height];
    if (this.hasListener('viewportchange'))
      this.emit('viewportchange', { data: { zoom, position: this.getPosition(), rotation, width, height } });
  }
  async render() {
    this.mount();
    this.emit('beforerender');
    // A data or state change invalidates the layout being computed, not the render:
    // lay out the new data instead of leaving the canvas blank and unfitted.
    for (let attempt = 0; this.options.layout; attempt++) {
      if (await this.layouts.execute(this.options.layout)) break;
      if (this.destroyed || !this.layouts.interrupted) return;
      if (attempt === 2) break;
    }
    await this.draw();
    if (this.destroyed) return;
    const fit = this.options.autoFit;
    if (fit) {
      const config = typeof fit === 'object' ? fit : { type: fit };
      if (config.type === 'center') await this.fitCenter(config.animation ?? false);
      else await this.fitView(config.options, config.animation ?? false);
    }
    if (this.destroyed) return;
    if (!this.rendered && animated(this.options.animation)) {
      const ids = new Map<ID, boolean>();
      for (const item of [this.scene.vertices, this.scene.links])
        for (const [id, d] of item) if (this.options[d.type]?.animation !== false) ids.set(id, true);
      await this.motion.reveal(ids, this.options.animation!);
      if (this.destroyed) return;
      this.paint();
    }
    if (this.scene.edgesSuspended) this.paint();
    this.rendered = true;
    this.emit('afterrender');
  }
  async draw() {
    this.mount();
    this.emit('beforedraw');
    this.paint();
    this.emit('afterdraw');
  }
  async refresh() {
    this.scene.invalidate();
    await this.draw();
  }
  async clear() {
    this.setData({});
    await this.draw();
  }
  destroy() {
    if (this.destroyed) return;
    this.emit('beforedestroy');
    this.destroyed = true;
    this.rendered = false;
    this.stopLayout();
    this.animator.stop();
    this.motion.stop();
    this.inputs?.destroy();
    this.inputs = undefined;
    this.manager.destroy();
    this.surface?.destroy();
    this.surface = undefined;
    this.filters.clear();
    this.model.set({});
    this.options = {};
    this.scene.dispose();
    this.emit('afterdestroy');
    this.clearListeners();
  }
  /** Current renderable subgraph. Collapsed edges use visible endpoint IDs. */
  getVisibleData(): GraphSnapshot {
    this.scene.sync();
    const data: GraphSnapshot = { nodes: [], edges: [], combos: [] };
    for (const item of this.scene.vertices.values()) {
      if (item.type === 'node') {
        const node = this.getNodeData(item.id);
        if (node.children) node.children = node.children.filter((id) => this.scene.vertices.has(id));
        data.nodes.push(node);
      } else data.combos.push(this.getComboData(item.id));
    }
    for (const { id, source, target } of this.scene.links.values()) {
      const edge = this.getEdgeData(id);
      if (edge.source !== source.id || edge.target !== target.id) {
        edge.style = {
          ...edge.style,
          sourcePort: edge.source === source.id ? edge.style?.sourcePort : undefined,
          targetPort: edge.target === target.id ? edge.style?.targetPort : undefined,
          controlPoints: undefined,
        };
        edge.source = source.id;
        edge.target = target.id;
      }
      data.edges.push(edge);
    }
    return data;
  }
  getStats() {
    return this.surface?.getStats();
  }
  async whenReady() {
    await this.view().ready();
  }
  /** Paint freely below or above the graph. See OverlayOptions for the available layers. */
  addOverlay(paint: OverlayPainter, options?: OverlayOptions): Overlay {
    return this.view().addOverlay(paint, options);
  }
  async toDataURL(options: ExportOptions = {}) {
    return this.view().export(options);
  }
  /** @internal */ releaseFilter(key: string) {
    this.filters.delete(key);
    this.scene.invalidate();
  }
  async setFilter(key: string, filter?: Filter) {
    if (filter) this.filters.set(key, filter);
    else this.filters.delete(key);
    this.scene.invalidate();
    await this.draw();
  }
  pick(viewportPoint: Point) {
    this.scene.sync();
    return this.scene.pick(this.camera.world(viewportPoint), this.camera.zoom);
  }
  getCanvasCenter() {
    return this.camera.center();
  }
  getViewportCenter() {
    return this.camera.world(this.camera.center());
  }
  getCanvasByViewport(p: Point) {
    return this.camera.world(p);
  }
  getViewportByCanvas(p: Point) {
    return this.camera.screen(p);
  }
  getCanvasByClient([x, y]: Point) {
    const rect = this.view().canvas.getBoundingClientRect();
    return this.camera.world([
      ((x - rect.left) * this.camera.width) / (rect.width || 1),
      ((y - rect.top) * this.camera.height) / (rect.height || 1),
    ]);
  }
  getClientByCanvas(p: Point): Point {
    const rect = this.view().canvas.getBoundingClientRect();
    const [x, y] = this.camera.screen(p);
    return [
      rect.left + (x * rect.width) / this.camera.width,
      rect.top + (y * rect.height) / this.camera.height,
    ];
  }
  getZoom() {
    return this.camera.zoom;
  }
  getRotation() {
    return this.camera.rotation;
  }
  getViewport(): Viewport {
    return { center: this.getViewportCenter(), zoom: this.getZoom(), rotation: this.getRotation() };
  }
  /** Apply a camera pose in one pass, preserving the world center across changes in container size. */
  setViewport(view: Partial<Viewport>, animation?: Animation) {
    const {
      center = this.getViewportCenter(),
      zoom = this.camera.zoom,
      rotation = this.camera.rotation,
    } = view;
    if (
      !Array.isArray(center) ||
      !Number.isFinite(center[0]) ||
      !Number.isFinite(center[1]) ||
      !Number.isFinite(zoom) ||
      zoom <= 0 ||
      !Number.isFinite(rotation)
    )
      fail('Invalid viewport');
    const target = this.camera.clone();
    target.transform(zoom, rotation);
    target.anchor(center, target.center());
    return this.animateCamera(target, animation, [center[0], center[1]]);
  }
  getPosition(): Point {
    const [x, y] = this.camera.world([0, 0]);
    return [-x, -y];
  }
  getZoomRange(): [number, number] {
    return [...this.camera.range];
  }
  setZoomRange(zoomRange: [number, number] = [0.01, 100]) {
    if (!(zoomRange[0] > 0 && zoomRange[1] >= zoomRange[0] && Number.isFinite(zoomRange[1])))
      fail('Invalid zoom range');
    this.options.zoomRange = this.camera.range = zoomRange;
    this.camera.transform(this.camera.zoom, this.camera.rotation);
  }
  private animateCamera(target: Camera, animation: Animation = false, center?: Point) {
    this.check();
    const start = this.camera.clone();
    const from = center && animated(animation) ? start.world(start.center()) : undefined;
    this.emit('beforetransform');
    return this.animator
      .run('camera', animation, (t) => {
        for (const key of ['x', 'y', 'zoom', 'rotation'] as const)
          this.camera[key] = t === 1 ? target[key] : start[key] + (target[key] - start[key]) * t;
        if (center && from && t !== 1) {
          // Interpolate in world space. Interpolating the CSS offset alone
          // would send the focal point off center during simultaneous rotation.
          this.camera.anchor(
            [from[0] + (center[0] - from[0]) * t, from[1] + (center[1] - from[1]) * t],
            this.camera.center(),
          );
        }
        this.paint(
          t !== 1 ||
            (!animated(animation) && !!findOption(this.options.behaviors, 'optimize-viewport-transform')),
        );
      })
      .then(() => {
        this.emit('aftertransform', {
          data: { zoom: this.getZoom(), position: this.getPosition(), rotation: this.getRotation() },
        });
      });
  }
  private translateOrigin(cam: Camera, offset: Point) {
    const [cx, cy] = cam.center();
    cam.x = 0;
    cam.y = 0;
    cam.anchor([cx, cy], [cx + offset[0], cy + offset[1]]);
  }
  translateTo(position: Point, animation?: Animation) {
    const cam = this.camera.clone();
    this.translateOrigin(cam, position);
    return this.animateCamera(cam, animation);
  }
  translateBy(offset: Point, animation?: Animation) {
    const cam = this.camera.clone();
    cam.x += offset[0];
    cam.y += offset[1];
    return this.animateCamera(cam, animation);
  }
  zoomTo(zoom: number, animation?: Animation, origin?: Point) {
    const cam = this.camera.clone();
    cam.transform(zoom, cam.rotation, origin);
    return this.animateCamera(cam, animation);
  }
  zoomBy(ratio: number, animation?: Animation, origin?: Point) {
    return this.zoomTo(this.camera.zoom * ratio, animation, origin);
  }
  rotateTo(angle: number, animation?: Animation, origin?: Point) {
    const cam = this.camera.clone();
    cam.transform(cam.zoom, angle, origin);
    return this.animateCamera(cam, animation);
  }
  rotateBy(angle: number, animation?: Animation, origin?: Point) {
    return this.rotateTo(this.camera.rotation + angle, animation, origin);
  }
  private fit(opts: FitViewOptions, centerOnly: boolean, animation?: Animation) {
    this.scene.sync();
    if (!this.scene.vertices.size) return Promise.resolve();
    const cam = this.camera.clone();
    const bounds = this.surface?.atlas.overall(this.scene, this.options) ?? this.scene.bounds();
    cam.fit(bounds, this.options.padding, opts, centerOnly);
    return this.animateCamera(cam, animation);
  }
  fitView(opts: FitViewOptions = {}, animation?: Animation) {
    return this.fit(opts, false, animation);
  }
  fitCenter(animation?: Animation) {
    return this.fit({}, true, animation);
  }
  focusElement(id: ID | ID[], animation?: Animation) {
    const bounds = extents((Array.isArray(id) ? id : [id]).map((key) => this.getElementRenderBounds(key)));
    const cam = this.camera.clone();
    cam.fit(bounds, this.options.padding, {}, true);
    return this.animateCamera(cam, animation);
  }
  private visible(id: ID) {
    this.scene.sync();
    return this.scene.get(id) ?? fail('Element not visible: ' + id);
  }
  getElementPosition(id: ID): Point {
    const v = this.visible(id);
    if (v.type !== 'edge') return [v.x, v.y];
    const at = pathAt(v.path ?? simplePath(v));
    return [at.x, at.y];
  }
  getElementRenderBounds(id: ID) {
    return renderBounds(this.visible(id));
  }
  protected override statesOf(d: ElementDatum) {
    return this.scene.effective(d);
  }
  getElementRenderStyle(id: ID) {
    return copyStyle(this.visible(id).style);
  }
  getElementVisibility(id: ID): Visibility {
    this.scene.sync();
    return this.scene.get(id) ? 'visible' : 'hidden';
  }
  getElementZIndex(id: ID) {
    return finite(this.model.get(id).style?.zIndex);
  }
  getElementState(id: ID) {
    return (this.scene.effective(this.model.get(id)) || []).slice();
  }
  private writeAttributes(items: Record<ID, { style?: Style; states?: string[] }>) {
    const changes: Required<PartialGraphData> = { nodes: [], edges: [], combos: [] };
    for (const [id, patch] of Object.entries(items)) {
      const item = { id, ...patch };
      const type = this.model.type(id);
      if (type === 'node') changes.nodes.push(item);
      else if (type === 'combo') changes.combos.push(item);
      else changes.edges.push(item);
    }
    this.updateData(changes);
  }
  private async alter(items: Record<ID, { style?: Style; states?: string[] }>) {
    this.writeAttributes(items);
    await this.draw();
  }
  private animation(value?: Animation): Animation {
    return value === true ? this.options.animation || true : (value ?? this.options.animation ?? false);
  }
  async setElementState(
    id: ID | Record<ID, string | string[]>,
    state?: string | string[] | boolean,
    animation?: Animation,
  ) {
    const map = asMap(id, state);
    const settings = this.animation(typeof state === 'boolean' ? state : animation);
    const before = new Map<ID, Style>();
    if (animated(settings)) {
      this.scene.sync();
      for (const key of Object.keys(map)) {
        const item = this.scene.get(key);
        if (item) before.set(key, item.style);
      }
    }
    this.writeAttributes(
      Object.fromEntries(
        Object.entries(map).map(([key, s]) => [key, { states: Array.isArray(s) ? s : s ? [s] : [] }]),
      ),
    );
    if (before.size && !(await this.motion.state(before, settings))) return;
    if (!this.destroyed) await this.draw();
  }
  async setElementVisibility(
    id: ID | Record<ID, Visibility>,
    visibility?: Visibility | boolean,
    animation?: Animation,
  ) {
    const map = asMap(id, visibility);
    const settings = this.animation(typeof visibility === 'boolean' ? visibility : animation);
    const next: Record<ID, { style: Style }> = Object.create(null);
    const delayed: Record<ID, { style: Style }> = Object.create(null);
    const targets = new Map<ID, boolean>();
    for (const [key, v] of Object.entries(map)) {
      if (v !== 'visible' && v !== 'hidden') fail('Expected visible or hidden for ' + key);
      this.model.get(key);
      const show = v === 'visible';
      const group = show || !animated(settings) ? next : delayed;
      group[key] = { style: { visibility: v } };
      targets.set(key, show);
    }
    if (Object.keys(next).length) this.writeAttributes(next);
    if (animated(settings) && !(await this.motion.reveal(targets, settings))) return;
    if (this.destroyed) return;
    if (Object.keys(delayed).length) this.writeAttributes(delayed);
    await this.draw();
  }
  showElement(id: ID | ID[], animation?: Animation) {
    return this.setElementVisibility(
      Object.fromEntries((Array.isArray(id) ? id : [id]).map((k) => [k, 'visible'])),
      undefined,
      animation,
    );
  }
  hideElement(id: ID | ID[], animation?: Animation) {
    return this.setElementVisibility(
      Object.fromEntries((Array.isArray(id) ? id : [id]).map((k) => [k, 'hidden'])),
      undefined,
      animation,
    );
  }
  setElementZIndex(id: ID | Record<ID, number>, zIndex?: number) {
    return this.alter(
      Object.fromEntries(
        Object.entries(asMap(id, zIndex)).map(([key, v]) => [key, { style: { zIndex: v } }]),
      ),
    );
  }
  frontElement(id: ID | ID[]) {
    this.scene.sync();
    let top = 0;
    for (const group of [this.scene.vertices, this.scene.links])
      for (const item of group.values()) top = Math.max(top, finite(item.style.zIndex));
    return this.setElementZIndex(Object.fromEntries((Array.isArray(id) ? id : [id]).map((k) => [k, ++top])));
  }
  translateElementTo(id: ID | Record<ID, Point>, position?: Point | boolean, animation?: Animation) {
    const offsets: Record<ID, Point> = Object.create(null);
    for (const [key, p] of Object.entries(asMap(id, position))) {
      const [x, y] = this.getElementPosition(key);
      offsets[key] = [p[0] - x, p[1] - y];
    }
    return this.translateElementBy(offsets, undefined, typeof position === 'boolean' ? position : animation);
  }
  private movedRoutes(moves: Map<ID, Point>) {
    const routes: MovedRoute[] = [];
    // Only a loop can have both ends displaced by a single-vertex drag.
    // Avoid walking all incident edges of a high-degree node on every frame.
    const index = moves.size === 1 ? this.model.index.loops : this.model.index.outgoing;
    for (const [source, delta] of moves) {
      const ids = index.get(source);
      if (!ids || (!delta[0] && !delta[1])) continue;
      for (const id of ids) {
        const edge = this.model.edges.get(id)!;
        const points = edge.style?.controlPoints;
        if (!points?.length) continue;
        const other = moves.get(edge.target);
        if (!other || Math.abs(other[0] - delta[0]) > 1e-8 || Math.abs(other[1] - delta[1]) > 1e-8) continue;
        routes.push({ id, points, delta });
      }
    }
    return routes;
  }
  async translateElementBy(id: ID | Record<ID, Point>, offset?: Point | boolean, animation?: Animation) {
    const offsets = asMap(id, offset);
    const origins = new Map<ID, Point>();
    const moves = new Map<ID, Point>();
    for (const [key, p] of Object.entries(offsets)) {
      if (this.hasEdge(key)) fail('Edges move with their endpoints');
      moves.set(key, p);
      if (this.hasCombo(key)) for (const child of this.model.descendants(key)) moves.set(child.id, p);
    }
    this.scene.sync();
    for (const key of moves.keys()) {
      const v = this.scene.vertices.get(key),
        style = this.model.get(key).style;
      origins.set(key, [v?.x ?? finite(style?.x), v?.y ?? finite(style?.y)]);
    }
    this.emit('beforeelementtranslate', { data: offsets });
    const settings = this.animation(typeof offset === 'boolean' ? offset : animation);
    const routes = this.movedRoutes(moves);
    if (animated(settings) && !(await this.motion.translate(origins, moves, routes, settings))) return;
    if (this.destroyed) return;
    const items: Required<PartialGraphData> = { nodes: [], edges: [], combos: [] };
    for (const [key, p] of moves) {
      const [x, y] = origins.get(key)!;
      const item = { id: key, style: { x: x + p[0], y: y + p[1] } };
      if (this.hasNode(key)) items.nodes.push(item);
      else items.combos.push(item);
    }
    for (const route of routes)
      items.edges.push({ id: route.id, style: { controlPoints: routeAt(route, 1) } });
    this.updateData(items);
    for (const route of routes) this.layouts.movedRoute(route.id, route.points);
    this.paint();
    this.emit('afterelementtranslate', { data: offsets });
  }
  stopAnimation() {
    this.animator.stop();
    this.motion.stop();
    this.paint();
  }
  async animateElement(id: ID | ID[], name: ElementAnimationName, options: ElementAnimationOptions = {}) {
    const ids = Array.isArray(id) ? id : [id];
    if (!ids.length) return;
    if (name === 'translate') {
      const offset = options.offset ?? fail('translate requires offset');
      await this.translateElementBy(Object.fromEntries(ids.map((k) => [k, offset])), undefined, options);
      return;
    }
    if (name === 'fade') {
      if (options.direction === 'out') await this.hideElement(ids, options);
      else await this.showElement(ids, options);
      return;
    }
    if (name === 'path-in' || name === 'path-out') {
      const show = name === 'path-in';
      for (const key of ids) if (!this.hasEdge(key)) fail(name + ' requires edges');
      if (show)
        this.writeAttributes(
          Object.fromEntries(ids.map((key) => [key, { style: { visibility: 'visible' } }])),
        );
      if (!(await this.motion.reveal(new Map(ids.map((key) => [key, show])), options, true, name))) return;
      if (!show) await this.hideElement(ids, false);
      else await this.draw();
      return;
    }
    const [kind, action] = name.split('-');
    if (ids.length !== 1 || this.getElementType(ids[0]) !== kind || !['collapse', 'expand'].includes(action))
      fail('Invalid animation target for ' + name);
    await this.fold(ids[0], action === 'collapse', { animation: options, align: options.align });
  }
  private async fold(
    id: ID,
    collapsed: boolean,
    options?: boolean | { animation?: Animation; align?: boolean },
  ) {
    if (this.hasEdge(id)) fail('Only nodes and combos can be collapsed');
    this.motion.stop();
    const before = this.getElementPosition(id);
    const settings = this.animation(typeof options === 'boolean' ? options : options?.animation);
    if (collapsed && animated(settings) && !(await this.motion.fold(id, true, before, settings))) return;
    await this.alter({ [id]: { style: { collapsed } } });
    const layouts = this.options.layout;
    if (layouts && this.hasNode(id)) {
      const success = await this.layouts.execute(layouts);
      if (success && (typeof options !== 'object' || options.align !== false)) {
        const after = this.getElementPosition(id);
        const a = this.camera.screen(before),
          b = this.camera.screen(after);
        await this.translateBy([a[0] - b[0], a[1] - b[1]], false);
      }
    }
    if (this.destroyed || !this.model.index.get(id)) return;
    if (!collapsed && animated(settings)) {
      if (!(await this.motion.fold(id, false, this.getElementPosition(id), settings))) return;
      this.paint();
    }
    this.emit(collapsed ? 'collapse' : 'expand', { data: { id } });
  }
  collapseElement(id: ID, options?: boolean | { animation?: Animation; align?: boolean }) {
    return this.fold(id, true, options);
  }
  expandElement(id: ID, options?: boolean | { animation?: Animation; align?: boolean }) {
    return this.fold(id, false, options);
  }
}
