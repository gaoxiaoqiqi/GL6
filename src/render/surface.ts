import type {
  ExportOptions,
  GraphOptions,
  GraphStats,
  Overlay,
  OverlayOptions,
  OverlayPainter,
} from '../types.js';
import { DOMNodes } from './dom.js';
import { Device } from './device.js';
import { Atlas, Images } from './atlas.js';
import type { Scene } from './scene.js';
import type { Camera } from '../core/camera.js';
import { fail, padding, findOption, finite } from '../core/util.js';

export type PaintHook = (ctx: CanvasRenderingContext2D, camera: Camera) => void;
function layer(parent: HTMLElement, css: string) {
  const canvas = parent.ownerDocument.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;' + css;
  parent.appendChild(canvas);
  return canvas;
}
function dimensions(canvas: HTMLCanvasElement, w: number, h: number, dpr: number) {
  const x = Math.max(1, Math.round(w * dpr)),
    y = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== x) canvas.width = x;
  if (canvas.height !== y) canvas.height = y;
}
function hooks(canvas: HTMLCanvasElement, items: Iterable<PaintHook>, camera: Camera, dpr: number) {
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, camera.width, camera.height);
  for (const fn of items) {
    ctx.save();
    try {
      fn(ctx, camera);
    } finally {
      ctx.restore();
    }
  }
}
// WebKit counts even explicitly lost contexts until GC. Reuse a recently detached,
// unexposed canvas for rapid remounts on the same host. Buffers are always disposed.
const recycled = new WeakMap<
  HTMLElement,
  { canvas: HTMLCanvasElement; timer: ReturnType<typeof setTimeout> }
>();
function lose(gl: WebGL2RenderingContext) {
  if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
}
function acquire(root: HTMLDivElement, container: HTMLElement) {
  const entry = recycled.get(container);
  if (entry) {
    clearTimeout(entry.timer);
    recycled.delete(container);
    if (!entry.canvas.getContext('webgl2')?.isContextLost()) {
      root.appendChild(entry.canvas);
      return entry.canvas;
    }
  }
  return layer(root, 'outline-offset:-2px;touch-action:none;user-select:none;');
}
export class Surface {
  exposed = false;
  readonly root: HTMLDivElement;
  readonly canvas: HTMLCanvasElement;
  readonly images: Images;
  readonly dom: DOMNodes;
  readonly atlas: Atlas;
  readonly paints = new Set<PaintHook>();
  readonly underlays = new Set<PaintHook>();
  private underlay?: HTMLCanvasElement;
  readonly feedback = new Set<PaintHook>();
  private overlay?: HTMLCanvasElement;
  private readonly live = new Set<PaintHook>();
  private liveCanvas?: HTMLCanvasElement;
  private liveRedraw = 0;
  private interaction?: HTMLCanvasElement;
  private scratch?: HTMLCanvasElement;
  private device: Device;
  private abort = new AbortController();
  private resizeObserver?: ResizeObserver;
  private redraw = 0;
  private restoreTimer?: ReturnType<typeof setTimeout>;
  private lost = false;
  private disposed = false;
  private stats?: GraphStats;
  private frameCount = 0;
  dpr = 1;
  constructor(
    public container: HTMLElement,
    public camera: Camera,
    private scene: Scene,
    private options: GraphOptions,
    resize: (w: number, h: number) => void,
    private event: (name: string) => void,
  ) {
    const root = (this.root = document.createElement('div'));
    this.dom = new DOMNodes(root);
    root.className = 'gl6-root';
    root.style.cssText = 'position:relative;overflow:hidden;isolation:isolate;box-sizing:border-box;';
    const canvas = (this.canvas = acquire(root, container));
    canvas.className = 'gl6-canvas';
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'Interactive graph');
    this.size(options);
    this.device = new Device(canvas);
    this.images = new Images(() => this.invalidateImages());
    this.atlas = new Atlas(this.images);
    container.appendChild(root);
    const { signal } = this.abort;
    canvas.addEventListener(
      'webglcontextlost',
      (event) => {
        event.preventDefault();
        this.lost = true;
        this.event('contextlost');
      },
      { signal },
    );
    canvas.addEventListener(
      'webglcontextrestored',
      () => {
        this.device = new Device(canvas);
        this.lost = false;
        scene.invalidate();
        this.atlas.clear();
        this.paint();
        this.event('contextrestored');
      },
      { signal },
    );
    document.fonts?.addEventListener('loadingdone', () => this.invalidateImages(), { signal });
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        if (!this.options.autoResize || this.disposed) return;
        const { width, height } = entries[0].contentRect;
        if (width > 0 && height > 0 && (width !== camera.width || height !== camera.height))
          resize(width, height);
      });
      this.resizeObserver.observe(container);
    }
  }
  size(options = this.options) {
    this.options = options;
    this.dpr = options.devicePixelRatio ?? window.devicePixelRatio ?? 1;
    if (!Number.isFinite(this.dpr) || this.dpr <= 0) fail('devicePixelRatio must be positive');
    const { width, height } = this.camera;
    this.root.style.width = width + 'px';
    this.root.style.height = height + 'px';
    this.canvas.style.cursor = options.cursor || 'default';
    dimensions(this.canvas, width, height, this.dpr);
  }
  private invalidateImages() {
    if (this.disposed) return;
    this.atlas.clear();
    this.schedule();
  }
  private schedule() {
    if (this.disposed || this.redraw) return;
    this.redraw = requestAnimationFrame(() => {
      this.redraw = 0;
      this.paint();
    });
  }
  paint(moving = false) {
    if (this.lost || this.disposed) return;
    const start = performance.now();
    const { scene, camera, dpr } = this;
    const optimize = moving && findOption(this.options.behaviors, 'optimize-viewport-transform');
    clearTimeout(this.restoreTimer);
    scene.edgesSuspended = !!optimize && optimize.hideEdges !== false;
    if (optimize)
      this.restoreTimer = setTimeout(
        () => {
          this.paint();
          this.event('navigationend');
        },
        Math.max(16, finite(optimize.debounce, 200)),
      );
    scene.sync();
    scene.rebase(camera.world(camera.center()), camera.zoom);
    const synced = performance.now();
    scene.pages = this.atlas.prepare(scene, camera, dpr, this.options, moving);
    scene.trimSprites();
    const atlasReady = performance.now();
    if (this.underlays.size) {
      if (!this.underlay) {
        this.underlay = layer(this.root, 'pointer-events:none;z-index:-1');
      }
      dimensions(this.underlay, camera.width, camera.height, dpr);
      hooks(this.underlay, this.underlays, camera, dpr);
      this.root.style.background = scene.background;
    } else if (this.underlay) {
      this.underlay.remove();
      this.underlay = undefined;
      this.root.style.background = '';
    }
    const submit = performance.now();
    const stats = this.device.draw(
      scene,
      camera,
      dpr,
      this.underlays.size ? 'transparent' : scene.background,
      scene.edgesSuspended,
    );
    const submitted = performance.now();
    this.dom.paint(scene.domVertices, camera, this.options);
    this.stats = {
      ...stats,
      renderedEdges: scene.edgesSuspended ? 0 : scene.links.size,
      renderedSegments: scene.edgesSuspended ? 0 : scene.edges.count,
      sceneMs: synced - start,
      atlasMs: atlasReady - synced,
      submitMs: submitted - submit,
      overlayMs: submit - atlasReady,
      droppedSprites: this.atlas.dropped,
      domMounted: this.dom.size,
      domTotal: this.dom.total,
      frameMs: performance.now() - start,
      renderedFrames: ++this.frameCount,
      nodes: scene.nodes.count,
      edges: scene.links.size,
      combos: scene.combos.count,
      labels: this.atlas.labels,
      labelCandidates: this.atlas.labelCandidates,
      fullBuilds: scene.fullBuilds,
      partialUpdates: scene.partialUpdates,
    };
    if (this.paints.size || this.overlay) {
      this.overlay ??= layer(this.root, 'pointer-events:none;z-index:1');
      dimensions(this.overlay, camera.width, camera.height, dpr);
      hooks(this.overlay, this.paints, camera, dpr);
    }
    this.drawFeedback();
    // Live overlays follow the camera and the graph within the same frame.
    if (this.live.size) this.drawLive();
    const end = performance.now();
    if (this.stats) {
      this.stats.frameMs = end - start;
      this.stats.overlayMs += end - submitted;
    }
  }
  addOverlay(paint: OverlayPainter, { layer: kind = 'over' }: OverlayOptions = {}): Overlay {
    const set = { under: this.underlays, over: this.paints, live: this.live }[kind];
    if (!set) fail('Unknown overlay layer "' + kind + '". Use under, over or live');
    const hook: PaintHook = (ctx, camera) => {
      const { width, height, zoom, rotation } = camera;
      const view = camera.clone();
      paint(ctx, {
        width,
        height,
        zoom,
        rotation,
        toScreen: (point) => view.screen(point),
        toWorld: (point) => view.world(point),
      });
    };
    const redraw = () => {
      if (!set.has(hook)) return;
      if (kind === 'live') this.scheduleLive();
      else this.schedule();
    };
    set.add(hook);
    redraw();
    return {
      redraw,
      remove: () => {
        if (!set.delete(hook) || this.disposed) return;
        if (kind !== 'live') this.schedule();
        else if (this.live.size) this.scheduleLive();
        else {
          this.liveCanvas?.remove();
          this.liveCanvas = undefined;
        }
      },
    };
  }
  private scheduleLive() {
    if (this.disposed || this.liveRedraw) return;
    this.liveRedraw = requestAnimationFrame(() => {
      this.liveRedraw = 0;
      this.drawLive();
    });
  }
  private drawLive() {
    if (!this.live.size || this.disposed) return;
    const { camera, dpr } = this;
    this.liveCanvas ??= layer(this.root, 'pointer-events:none;z-index:3');
    dimensions(this.liveCanvas, camera.width, camera.height, dpr);
    hooks(this.liveCanvas, this.live, camera, dpr);
  }
  drawFeedback() {
    if (!this.interaction && !this.feedback.size) return;
    const { camera, dpr } = this;
    this.interaction ??= layer(this.root, 'pointer-events:none;z-index:2');
    dimensions(this.interaction, camera.width, camera.height, dpr);
    hooks(this.interaction, this.feedback, camera, dpr);
  }
  getStats() {
    return this.stats ? { ...this.stats } : undefined;
  }
  async ready() {
    if (!this.disposed && (this.scene.needsSync || !this.stats)) this.paint();
    await document.fonts?.ready;
    await this.images.ready();
    if (this.disposed) return;
    if (this.redraw) {
      cancelAnimationFrame(this.redraw);
      this.redraw = 0;
    }
    this.paint();
  }
  async export(options: ExportOptions) {
    // Browsers answer an unknown type with a PNG. Callers would save it under the wrong name.
    const type = String(options.type ?? 'png')
      .toLowerCase()
      .replace(/^image\//, '');
    if (!['png', 'jpeg', 'webp'].includes(type))
      fail('Unsupported export type "' + options.type + '". Use image/png, image/jpeg or image/webp');
    await this.ready();
    if (this.disposed || this.lost) fail('Cannot export while the canvas is unavailable');
    if (this.dom.total && options.html !== 'omit')
      fail('DOM content cannot be rasterized. Use html: "omit" to export only graph layers.');
    const pixelRatio = options.pixelRatio ?? this.dpr;
    if (!Number.isFinite(pixelRatio) || pixelRatio <= 0) fail('pixelRatio must be positive');
    const camera = this.camera.clone();
    const { scene } = this;
    if (options.mode === 'overall' || options.mode === 'full') {
      const bounds = this.atlas.overall(scene, this.options);
      const [top, right, bottom, left] = padding(options.padding ?? 16);
      camera.width = Math.max(1, Math.ceil(bounds.maxX - bounds.minX + left + right));
      camera.height = Math.max(1, Math.ceil(bounds.maxY - bounds.minY + top + bottom));
      camera.zoom = 1;
      camera.rotation = 0;
      camera.x = left - bounds.minX;
      camera.y = top - bounds.minY;
    }
    const w = Math.ceil(camera.width * pixelRatio),
      h = Math.ceil(camera.height * pixelRatio);
    if (w * h > (options.maxPixels ?? 32 * 1024 * 1024) || Math.max(w, h) > 32767)
      fail('Export is too large. Reduce pixelRatio or use viewport mode.');
    const output = document.createElement('canvas');
    output.width = w;
    output.height = h;
    const ctx = output.getContext('2d') ?? fail('Cannot allocate export image');
    const atlas = new Atlas(this.images);
    const settings =
      options.mode === 'overall' || options.mode === 'full'
        ? { ...this.options, labelBudget: Infinity }
        : this.options;
    // Resolve offscreen image requests without replacing the display's sprite buffers.
    atlas.prepare(scene, camera, pixelRatio, settings);
    await this.images.ready();
    if (this.disposed || this.lost) fail('Graph was destroyed or lost its context during export');
    const errors = this.images.errors();
    if (errors.length) fail('Images unavailable for export. Check URLs and CORS: ' + errors.join(', '));
    atlas.clear();
    const pages = atlas.prepare(scene, camera, pixelRatio, settings);
    atlas.assertComplete();
    const scratch = (this.scratch ??= document.createElement('canvas'));
    const device = new Device(scratch);
    try {
      ctx.save();
      ctx.scale(pixelRatio, pixelRatio);
      ctx.fillStyle = options.background ?? scene.background;
      ctx.fillRect(0, 0, camera.width, camera.height);
      for (const paint of this.underlays) {
        ctx.save();
        paint(ctx, camera);
        ctx.restore();
      }
      ctx.restore();
      const step = Math.min(4096, device.maxTextureSize);
      for (let y = 0; y < h; y += step)
        for (let x = 0; x < w; x += step) {
          const tile = camera.clone();
          scratch.width = Math.min(step, w - x);
          scratch.height = Math.min(step, h - y);
          tile.width = scratch.width / pixelRatio;
          tile.height = scratch.height / pixelRatio;
          tile.x -= x / pixelRatio;
          tile.y -= y / pixelRatio;
          device.draw(
            {
              origin: scene.origin,
              positions: scene.positions,
              edges: scene.edges,
              nodes: scene.nodes,
              combos: scene.combos,
              pages,
            },
            tile,
            pixelRatio,
            'transparent',
          );
          ctx.drawImage(scratch, x, y);
        }
      ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      for (const paint of this.paints) {
        ctx.save();
        paint(ctx, camera);
        ctx.restore();
      }
      const url = output.toDataURL('image/' + type, options.quality);
      if (url === 'data:,') fail('Export exceeds the browser canvas limit');
      return url;
    } finally {
      device.destroy();
      output.width = output.height = scratch.width = scratch.height = 1;
    }
  }
  destroy() {
    this.disposed = true;
    clearTimeout(this.restoreTimer);
    if (this.scratch) {
      const gl = this.scratch.getContext('webgl2');
      if (gl) lose(gl);
      this.scratch = undefined;
    }
    this.abort.abort();
    this.resizeObserver?.disconnect();
    if (this.redraw) cancelAnimationFrame(this.redraw);
    if (this.liveRedraw) cancelAnimationFrame(this.liveRedraw);
    this.live.clear();
    this.images.destroy();
    this.atlas.clear();
    this.dom.destroy();
    this.paints.clear();
    this.feedback.clear();
    this.underlays.clear();
    this.root.remove();
    this.device.destroy();
    const { container, canvas } = this;
    const gl = this.device.gl;
    canvas.remove();
    canvas.width = canvas.height = 1;
    if (this.exposed || this.lost || recycled.has(container)) lose(gl);
    else {
      const timer = setTimeout(() => {
        recycled.delete(container);
        lose(gl);
      }, 1200);
      recycled.set(container, { canvas, timer });
    }
  }
}
