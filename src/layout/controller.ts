import type { Graph } from '../graph.js';
import type { ID, LayoutConfig, LayoutOptions, LayoutResult, PartialGraphData, Point } from '../types.js';
import { fail } from '../core/util.js';
import { getExtension } from '../core/registry.js';
import { prepareJob, type LayoutJob } from './job.js';

const cancelled = Symbol('layout cancelled');
function raceCancellation<T>(promise: Promise<T>, signal: AbortSignal): Promise<T | typeof cancelled> {
  return new Promise((resolve, reject) => {
    const stop = () => resolve(cancelled);
    signal.addEventListener('abort', stop, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
    if (signal.aborted) stop();
  });
}
/** Whether a layout configuration can cross the Worker boundary. */
function cloneable(value: unknown, seen = new Set<object>()): boolean {
  if (typeof value === 'function' || typeof value === 'symbol') return false;
  if (!value || typeof value !== 'object' || seen.has(value)) return true;
  seen.add(value);
  if (Array.isArray(value)) return value.every((item) => cloneable(item, seen));
  const proto = Object.getPrototypeOf(value);
  // Leave Map, Date, typed arrays and other platform objects to the platform.
  if (proto !== Object.prototype && proto !== null)
    return !(typeof Node !== 'undefined' && value instanceof Node);
  return Object.values(value).every((item) => cloneable(item, seen));
}
/** A worker that has finished its job and can take the next one. */
interface Parked {
  worker: Worker;
  timer: ReturnType<typeof setTimeout>;
}
// Starting a worker means parsing its script and running every solver cold, which
// costs more than most layouts themselves. A worker that finished its job is kept
// for the next layout, keyed by its script ('' is the embedded one), and is
// released once it has been idle for a while.
const parked = new Map<string, Parked>();
const idleLimit = 30_000;
function park(key: string, worker: Worker) {
  const previous = parked.get(key);
  if (previous) {
    clearTimeout(previous.timer);
    previous.worker.terminate();
  }
  const timer = setTimeout(() => {
    if (parked.get(key)?.worker !== worker) return;
    parked.delete(key);
    worker.terminate();
  }, idleLimit);
  parked.set(key, { worker, timer });
}
async function runWorker(
  job: LayoutJob,
  signal: AbortSignal,
  url: string | URL | undefined,
  tick?: (r: LayoutResult) => void,
) {
  const key = url ? String(url) : '';
  let worker = parked.get(key)?.worker;
  let blob: string | undefined;
  // The worker is free again once it has answered, or if the job never reached it.
  let free = false;
  try {
    if (worker) {
      clearTimeout(parked.get(key)!.timer);
      parked.delete(key);
    } else {
      const src =
        url ??
        (blob = URL.createObjectURL(
          new Blob([(await import('./embedded.js')).workerSource], { type: 'text/javascript' }),
        ));
      if (signal.aborted) return cancelled;
      worker = new Worker(src);
    }
    if (signal.aborted) {
      free = true;
      return cancelled;
    }
    const current = worker;
    const result = new Promise<LayoutResult>((resolve, reject) => {
      current.onmessage = (e) => {
        const { error, tick: value, result } = e.data;
        if (!value) free = true;
        if (signal.aborted) return;
        if (error) reject(new Error('[GL6 layout] ' + error));
        else if (value) {
          try {
            tick?.(value);
          } catch (err) {
            reject(err);
          }
        } else resolve(result);
      };
      current.onerror = (e) =>
        reject(
          new Error(
            '[GL6] Layout worker failed: ' +
              e.message +
              '. Use workerURL or enableWorker: false if your site restricts blob workers.',
          ),
        );
      current.onmessageerror = () => reject(new Error('[GL6] Invalid worker response'));
      try {
        current.postMessage({ job, progress: !!tick });
      } catch (error) {
        free = true;
        throw error;
      }
    });
    return await raceCancellation(result, signal);
  } finally {
    if (worker) {
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      if (free) park(key, worker);
      else worker.terminate();
    }
    if (blob) URL.revokeObjectURL(blob);
  }
}
export class LayoutController {
  private running?: AbortController;
  private stage?: LayoutOptions;
  private paused?: LayoutOptions;
  private pinned = false;
  private generated = new Map<ID, Point[]>();
  private updating = false;
  /** The last run ended because the data changed under it, not because it was stopped or replaced. */
  interrupted = false;
  constructor(private graph: Graph) {
    graph.onInternal('datachange', (e) => {
      if (this.updating) return;
      if (e.data.kind === 'set') this.generated.clear();
      if (this.running) {
        this.stop();
        this.interrupted = true;
      }
    });
    graph.onInternal('dragpin', () => {
      if (this.running) {
        this.pinned = true;
        this.stop();
      }
    });
    graph.onInternal('dragrelease', (event) => {
      const current = graph.getLayout();
      if (event.data.force && current) {
        const stages = Array.isArray(current) ? current : [current];
        if (
          this.pinned ||
          stages.some((l) => ['force', 'd3-force', 'force-atlas2', 'fruchterman'].includes(l.type))
        ) {
          void graph.layout().catch((error) => graph.emit('layouterror', { data: error }));
        }
      }
      this.pinned = false;
    });
  }
  stop() {
    this.running?.abort();
    this.running = undefined;
    this.stage = undefined;
    this.paused = undefined;
  }
  pause() {
    const stage = this.stage;
    this.stop();
    this.paused = stage;
  }
  async resume() {
    if (this.paused) await this.execute(this.paused);
  }
  // A rigid translation is still the same route. Preserve layout ownership so a
  // following layout can discard these bends without clearing manually edited ones.
  movedRoute(id: ID, previous: Point[]) {
    if (this.generated.get(id) !== previous) return;
    const points = this.graph.model.edges.get(id)?.style?.controlPoints;
    if (points) this.generated.set(id, points);
    else this.generated.delete(id);
  }
  private apply(result: LayoutResult, final: boolean, config: LayoutConfig) {
    const graph = this.graph;
    const changes: Required<PartialGraphData> = { nodes: [], combos: [], edges: [] };
    const nodes = new Map<ID, Point>();
    for (const { id, x, y } of result.nodes) {
      if (!Number.isFinite(x) || !Number.isFinite(y))
        fail('Layout ' + config.type + ' returned a non-finite position for ' + id);
      if (graph.hasNode(id)) nodes.set(id, [x, y]);
      else if (graph.hasCombo(id)) {
        const v = graph.scene.vertices.get(id);
        if (v?.style.collapsed) {
          for (const child of graph.model.descendants(id)) {
            const px = (child.style?.x ?? 0) + x - v.x;
            const py = (child.style?.y ?? 0) + y - v.y;
            if (graph.hasNode(child.id)) nodes.set(child.id, [px, py]);
            else changes.combos.push({ id: child.id, style: { x: px, y: py } });
          }
        }
        changes.combos.push({ id, style: { x, y } });
      } else fail('Unknown node in layout result: ' + id);
    }
    for (const [id, [x, y]] of nodes) changes.nodes.push({ id, style: { x, y } });
    const current = new Set<ID>();
    if (final) {
      for (const edge of result.edges || []) {
        if (config.controlPoints === false || !graph.hasEdge(edge.id)) continue;
        const link = graph.scene.links.get(edge.id);
        if (link?.shape !== 'polyline' && config.controlPoints !== true) continue;
        changes.edges.push({ id: edge.id, style: { controlPoints: edge.controlPoints } });
        current.add(edge.id);
      }
      for (const [id, points] of this.generated) {
        const edge = graph.model.edges.get(id);
        // A later manual edit takes ownership of the path. A filtered stage
        // cannot invalidate routes between two untouched vertices.
        if (current.has(id) || !edge || edge.style?.controlPoints !== points) continue;
        if (!nodes.has(edge.source) && !nodes.has(edge.target)) current.add(id);
        else changes.edges.push({ id, style: { controlPoints: undefined } });
      }
    }
    this.updating = true;
    try {
      graph.updateData(changes);
      if (final) {
        this.generated.clear();
        for (const id of current) {
          const points = graph.model.edges.get(id)?.style?.controlPoints;
          if (points) this.generated.set(id, points);
        }
      }
    } finally {
      this.updating = false;
    }
    graph.paint();
  }
  async execute(layout: LayoutOptions) {
    this.stop();
    this.interrupted = false;
    const controller = (this.running = new AbortController());
    const { signal } = controller;
    const graph = this.graph;
    this.stage = layout;
    graph.emit('beforelayout', { data: { layout } });
    try {
      for (const config of Array.isArray(layout) ? layout : [layout]) {
        if (signal.aborted) return false;
        graph.scene.sync();
        const version = graph.model.version;
        let expected = version;
        const custom = getExtension('layout', config.type, graph.config);
        const job = prepareJob(graph, config);
        // A job is posted with the structured clone algorithm, which rejects
        // functions. G6-style callbacks such as collide.radius run on the main thread.
        let useWorker =
          !custom && typeof Worker !== 'undefined' && config.enableWorker !== false && cloneable(job.config);
        const tick =
          config.onTick || config.animation
            ? (r: LayoutResult) => {
                if (!signal.aborted && expected === graph.model.version) {
                  if (config.animation) {
                    this.apply(r, false, config);
                    expected = graph.model.version;
                  }
                  config.onTick?.(r);
                }
              }
            : undefined;
        graph.emit('beforestagelayout', { data: { type: config.type, worker: useWorker } });
        let result: LayoutResult | typeof cancelled = cancelled;
        if (custom)
          result = await raceCancellation(Promise.resolve(custom(graph.getData(), config, signal)), signal);
        else {
          if (useWorker)
            try {
              result = await runWorker(job, signal, graph.config.workerURL, tick);
            } catch (error) {
              // G6 accepts callbacks such as getSide or nodeStrength, which cannot cross into a worker.
              if ((error as Error)?.name !== 'DataCloneError') throw error;
              useWorker = false;
            }
          if (!useWorker) {
            const { compute } = await import('./algorithms.js');
            if (signal.aborted) return false;
            result = await raceCancellation(compute(job, tick), signal);
          }
        }
        if (result === cancelled || signal.aborted || expected !== graph.model.version || graph.destroyed)
          return false;
        this.apply(result, true, config);
        graph.emit('afterstagelayout', { data: { type: config.type, worker: useWorker } });
      }
      return !signal.aborted;
    } finally {
      if (this.running === controller) {
        this.running = undefined;
        this.stage = undefined;
      }
      if (!graph.destroyed) graph.emit('afterlayout', { data: { cancelled: signal.aborted } });
    }
  }
}
