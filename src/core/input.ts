import type { Graph } from '../graph.js';
import type { EdgeData, ExtensionOptions, GraphEventData, Hit, ID, InputEventData, Point } from '../types.js';
import { box, clamp, extents, finite, option, point } from './util.js';
import { contains, portPosition, type Vertex } from '../render/geometry.js';
import type { PaintHook, Surface } from '../render/surface.js';

type Mode = 'pan' | 'move' | 'brush' | 'lasso' | 'edge' | 'pending';
interface Gesture {
  mode: Mode;
  config: ExtensionOptions;
  first: InputEventData;
  pointer: number;
  origin: Point;
  from: Point;
  at: Point;
  trail: Point[];
  initial: Map<ID, Point>;
  moved: boolean;
  snapX?: number;
  snapY?: number;
  snapIgnored?: Set<ID>;
  zones?: Vertex[];
  over?: Vertex;
}
function viewport(event: InputEventData): Point {
  return [event.viewport.x, event.viewport.y];
}
function keys(event: MouseEvent, trigger: string | string[] | undefined) {
  if (!trigger) return true;
  return (Array.isArray(trigger) ? trigger : [trigger]).every((key) => {
    switch (key.toLowerCase()) {
      case 'shift':
        return event.shiftKey;
      case 'alt':
        return event.altKey;
      case 'control':
      case 'ctrl':
        return event.ctrlKey;
      case 'meta':
      case 'cmd':
        return event.metaKey;
      default:
        return true;
    }
  });
}
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const middle = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
function isEnabled(opt: ExtensionOptions, event: GraphEventData) {
  return typeof opt.enable === 'function' ? opt.enable(event) : opt.enable !== false;
}
export class Input {
  private abort = new AbortController();
  private hover?: InputEventData;
  private gesture?: Gesture;
  private contacts = new Map<number, Point>();
  private pinch?: { center: Point; distance: number };
  private wheelTimer?: ReturnType<typeof setTimeout>;
  private skipClick = false;
  private edgeCounter = 0;
  private edgeStart?: InputEventData;
  private movePreview?: Point;
  private keysDown = new Set<string>();
  constructor(
    private graph: Graph,
    private surface: Surface,
  ) {
    const canvas = surface.canvas;
    const listener = { signal: this.abort.signal };
    canvas.addEventListener('pointerdown', (e) => this.down(e), listener);
    canvas.addEventListener('pointermove', (e) => this.move(e), listener);
    canvas.addEventListener('pointerup', (e) => this.up(e), listener);
    canvas.addEventListener('pointercancel', () => this.cancel(), listener);
    canvas.addEventListener(
      'lostpointercapture',
      (e) => {
        if (this.gesture?.pointer === e.pointerId) this.cancel();
      },
      listener,
    );
    canvas.addEventListener(
      'pointerleave',
      () => {
        if (!this.gesture) this.setHover();
      },
      listener,
    );
    canvas.addEventListener('click', (e) => this.click(e), listener);
    canvas.addEventListener('dblclick', (e) => this.doubleClick(e), listener);
    canvas.addEventListener(
      'contextmenu',
      (e) => {
        const ev = this.event(e);
        this.send('contextmenu', ev);
        if (this.graph.hasListener('contextmenu') || this.graph.hasListener(ev.targetType + ':contextmenu'))
          e.preventDefault();
      },
      listener,
    );
    canvas.addEventListener('wheel', (e) => this.wheel(e), { ...listener, passive: false });
    canvas.addEventListener(
      'keydown',
      (e) => {
        this.keysDown.add(e.key);
        if (e.key === 'Escape') this.cancel();
        this.graph.emit('keydown', { targetType: 'canvas', originalEvent: e, key: e.key });
        this.graph.emit('canvas:keydown', { targetType: 'canvas', originalEvent: e, key: e.key });
      },
      listener,
    );
    canvas.addEventListener(
      'keyup',
      (e) => {
        this.keysDown.delete(e.key);
        this.graph.emit('keyup', { targetType: 'canvas', originalEvent: e, key: e.key });
        this.graph.emit('canvas:keyup', { targetType: 'canvas', originalEvent: e, key: e.key });
      },
      listener,
    );
    window.addEventListener(
      'blur',
      () => {
        this.keysDown.clear();
        this.cancel();
      },
      listener,
    );
  }
  onChange(kind: string) {
    if (kind !== 'set' && kind !== 'remove') return;
    this.resetHover();
    const gesture = this.gesture;
    const gone = (id: string) => kind === 'set' || !this.graph.model.index.get(id);
    if (
      gesture &&
      ([...gesture.initial.keys()].some(gone) ||
        (gesture.first.targetType !== 'canvas' && gone(gesture.first.target.id)))
    ) {
      gesture.initial.clear();
      this.cancel();
    }
    if (this.edgeStart && gone(this.edgeStart.target.id)) this.cancel();
  }
  private behavior(type: string, event: InputEventData) {
    for (const spec of this.graph.getBehaviors()) {
      const obj = option(spec);
      if (obj.type === type && isEnabled(obj, event)) return obj;
    }
  }
  private event(e: MouseEvent, dragging = false): InputEventData {
    const graph = this.graph;
    const world = graph.getCanvasByClient([e.clientX, e.clientY]),
      screen = graph.getViewportByCanvas(world);
    let hit: Hit | undefined = dragging ? undefined : graph.scene.pick(world, graph.getZoom());
    // Data can change without a draw. The scene then still holds elements that
    // no longer exist, and no listener should receive one as its target.
    if (hit && !graph.model.index.get(hit.id)) hit = undefined;
    const type = hit?.type || 'canvas';
    return {
      type: e.type,
      targetType: type,
      target: { type, id: hit?.id ?? 'canvas' },
      originalEvent: e,
      nativeEvent: e,
      canvas: point(world),
      viewport: point(screen),
      client: { x: e.clientX, y: e.clientY },
      part: hit?.part,
      port: hit?.port,
      button: e.button,
      shiftKey: e.shiftKey,
      ctrlKey: e.ctrlKey,
      altKey: e.altKey,
      metaKey: e.metaKey,
    };
  }
  private send(name: string, event: InputEventData) {
    this.graph.emit(event.targetType + ':' + name, event);
    this.graph.emit(name, event);
  }
  resetHover() {
    this.hover = undefined;
    this.graph.scene.setTransient(new Map());
  }
  private setHover(next?: InputEventData) {
    const old = this.hover;
    if (
      old?.target.id === next?.target.id &&
      old?.targetType === next?.targetType &&
      old?.part === next?.part
    )
      return;
    this.hover = next;
    if (old) {
      this.send('pointerout', old);
      this.send('pointerleave', old);
    }
    if (next) {
      this.send('pointerover', next);
      this.send('pointerenter', next);
    }
    const active = next && this.behavior('hover-activate', next);
    if (!active && !(old && this.behavior('hover-activate', old))) return;
    const states = new Map<ID, string[]>();
    const { graph } = this;
    if (active && next.targetType !== 'canvas') {
      let frontier = new Set([next.target.id]);
      const state = active.state || 'active';
      states.set(next.target.id, [state]);
      for (let i = 0; i < finite(active.degree, 0); i++) {
        const more = new Set<ID>();
        for (const id of frontier) {
          const edges = graph.hasEdge(id)
            ? [graph.model.edges.get(id)!]
            : graph.model.adjacent(id, active.direction || 'both');
          for (const edge of edges) {
            states.set(edge.id, [state]);
            for (const key of [edge.source, edge.target])
              if (!states.has(key)) {
                states.set(key, [state]);
                more.add(key);
              }
          }
        }
        frontier = more;
        if (!frontier.size) break;
      }
    }
    graph.scene.setTransient(
      states,
      active && next.targetType !== 'canvas' ? active.inactiveState : undefined,
    );
    graph.paint();
  }
  private down(e: PointerEvent) {
    if (e.button !== 0 && e.button !== 1) return;
    this.surface.canvas.focus({ preventScroll: true });
    this.skipClick = false;
    const first = this.event(e);
    this.send('pointerdown', first);
    if (
      this.graph.destroyed ||
      (first.targetType !== 'canvas' && !this.graph.model.index.get(first.target.id))
    )
      return;
    const from = viewport(first);
    this.contacts.set(e.pointerId, from);
    if (this.contacts.size === 2) {
      const [a, b] = this.contacts.values();
      this.finish(true);
      if (this.behavior('zoom-canvas', first))
        this.pinch = { distance: distance(a, b), center: middle(a, b) };
      this.skipClick = true;
      return;
    }
    if (this.contacts.size > 1) return;
    const { graph } = this;
    const create = this.behavior('create-edge', first);
    const drag = this.behavior('drag-element-force', first) || this.behavior('drag-element', first);
    const pan = this.behavior('drag-canvas', first);
    const brush = this.behavior('brush-select', first);
    const lasso = this.behavior('lasso-select', first);
    const entity = first.targetType === 'node' || first.targetType === 'combo';
    let mode: Mode = 'pending',
      config: ExtensionOptions = { type: '' };
    if (pan && (e.button === 1 || this.keysDown.has(' '))) {
      mode = 'pan';
      config = pan;
    } else if (
      entity &&
      create &&
      create.trigger !== 'click' &&
      (first.port || !drag || e.altKey || create.onlyFromPort === false)
    ) {
      mode = 'edge';
      config = create;
    } else if (entity && drag && graph.scene.get(first.target.id)?.style.draggable !== false) {
      mode = 'move';
      config = drag;
    } else if (lasso && keys(e, lasso.trigger ?? (brush ? 'alt' : 'shift'))) {
      mode = 'lasso';
      config = lasso;
    } else if (brush && keys(e, brush.trigger ?? 'shift')) {
      mode = 'brush';
      config = brush;
    } else if (
      pan &&
      (first.targetType === 'canvas' || first.targetType === 'edge') &&
      keys(e, pan.trigger)
    ) {
      mode = 'pan';
      config = pan;
    }
    const initial = new Map<ID, Point>();
    if (mode === 'move') {
      const key = first.target.id;
      initial.set(key, graph.getElementPosition(key));
      if (drag?.multi !== false && graph.getElementState(key).includes('selected')) {
        for (const type of ['node', 'combo'] as const)
          for (const d of graph.getElementDataByState(type, 'selected'))
            if (graph.scene.vertices.has(d.id)) initial.set(d.id, graph.getElementPosition(d.id));
      }
    }
    this.gesture = {
      mode,
      config,
      first,
      pointer: e.pointerId,
      from,
      at: from,
      trail: [from],
      moved: false,
      initial,
      origin: [graph.camera.x, graph.camera.y],
    };
    if (mode !== 'pending') this.surface.canvas.setPointerCapture(e.pointerId);
  }
  private move(e: PointerEvent) {
    const g = this.gesture,
      graph = this.graph;
    const event = this.event(e, !!g?.moved && g.mode !== 'edge');
    const at = viewport(event);
    if (this.contacts.has(e.pointerId)) this.contacts.set(e.pointerId, at);
    if (this.pinch && this.contacts.size === 2) {
      const [a, b] = this.contacts.values(),
        dist = distance(a, b),
        center = middle(a, b);
      const { x, y } = graph.camera;
      graph.camera.transform(
        (graph.getZoom() * dist) / Math.max(this.pinch.distance, 0.1),
        graph.getRotation(),
        this.pinch.center,
      );
      graph.camera.x += center[0] - this.pinch.center[0];
      graph.camera.y += center[1] - this.pinch.center[1];
      this.pinch = { distance: dist, center };
      graph.paint(true);
      graph.emit('pinch', { data: { center, x, y } });
      graph.emit('aftertransform');
      return;
    }
    if (!g || g.pointer !== e.pointerId || g.mode === 'pending') {
      this.setHover(event);
      this.send('pointermove', event);
      if (this.edgeStart) {
        this.movePreview = at;
        this.surface.drawFeedback();
      }
      return;
    }
    if (!g.moved && distance(g.from, at) < 2) return;
    if (!g.moved) {
      this.setHover();
      g.moved = true;
      this.skipClick = true;
      this.send('dragstart', g.first);
      if (this.gesture !== g || graph.destroyed) return;
      if (g.mode === 'move') {
        // Freeze target bounds: the old group's live bounds follow a member as it is dragged.
        if (graph.model.combos.size) {
          g.zones = [...graph.scene.vertices.values()]
            .filter(
              (v) =>
                v.type === 'combo' &&
                v.style.pointerEvents !== 'none' &&
                !g.initial.has(v.id) &&
                !graph.model.ancestors(v.id, 'combo').some((p) => g.initial.has(p.id)),
            )
            .map((v) => ({ ...v }));
        }
        graph.emit('batchstart');
        graph.emit('dragpin', { data: { id: g.first.target.id } });
      }
      this.surface.feedback.add(this.preview);
    }
    g.at = at;
    const dx = at[0] - g.from[0],
      dy = at[1] - g.from[1];
    if (g.mode === 'pan') {
      graph.camera.x = g.origin[0] + (g.config.direction === 'y' ? 0 : dx);
      graph.camera.y = g.origin[1] + (g.config.direction === 'x' ? 0 : dy);
      graph.paint(true);
      graph.emit('aftertransform');
    } else if (g.mode === 'move') {
      const [x, y] = graph.getCanvasByViewport(at);
      let tx = x - g.first.canvas.x,
        ty = y - g.first.canvas.y;
      const snap = graph
        .getPlugins()
        .map(option)
        .find((s) => s.type === 'snapline' && s.enable !== false);
      if (snap) {
        // A parent Combo follows its children and a dragged Combo carries
        // its descendants. None is an independent alignment reference.
        if (!g.snapIgnored) {
          g.snapIgnored = new Set(g.initial.keys());
          for (const id of g.initial.keys()) {
            for (const parent of graph.model.ancestors(id, 'combo')) g.snapIgnored.add(parent.id);
            if (graph.hasCombo(id))
              for (const child of graph.model.descendants(id)) g.snapIgnored.add(child.id);
          }
        }
        const base = g.initial.get(g.first.target.id)!;
        let bestX = finite(snap.tolerance, 5) / graph.getZoom(),
          bestY = bestX;
        g.snapX = g.snapY = undefined;
        for (const v of graph.scene.vertices.values()) {
          if (g.snapIgnored.has(v.id)) continue;
          const ax = Math.abs(v.x - base[0] - tx),
            ay = Math.abs(v.y - base[1] - ty);
          if (ax < bestX) {
            bestX = ax;
            g.snapX = v.x;
          }
          if (ay < bestY) {
            bestY = ay;
            g.snapY = v.y;
          }
        }
        if (snap.autoSnap !== false) {
          if (g.snapX !== undefined) tx = g.snapX - base[0];
          if (g.snapY !== undefined) ty = g.snapY - base[1];
        }
      }
      const positions: Record<string, Point> = Object.create(null);
      for (const [id, [a, b]] of g.initial) positions[id] = [a + tx, b + ty];
      void graph.translateElementTo(positions, false);
      if (g.zones) this.updateDropTarget(g, event);
    } else {
      if (g.mode === 'lasso') g.trail.push(at);
      this.surface.drawFeedback();
    }
    this.send('drag', { ...event, targetType: g.first.targetType, target: g.first.target, dx, dy });
  }
  private dropEvent(g: Gesture, event: InputEventData, target: Vertex): InputEventData {
    return {
      ...event,
      target: { id: target.id, type: target.type },
      targetType: target.type,
      source: g.first.target,
      dragged: [...g.initial.keys()],
    };
  }
  private updateDropTarget(g: Gesture, event: InputEventData) {
    const { x, y } = event.canvas;
    const target = g.zones?.filter((v) => contains(v, x, y)).at(-1);
    if (g.over !== target) {
      if (g.over) this.send('dragleave', this.dropEvent(g, event, g.over));
      if (target) this.send('dragenter', this.dropEvent(g, event, target));
      g.over = target;
    }
    if (target) this.send('dragover', this.dropEvent(g, event, target));
  }
  private preview: PaintHook = (ctx, cam) => {
    const g = this.gesture;
    ctx.strokeStyle = '#347ce2';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.fillStyle = 'rgba(52,124,226,.10)';
    ctx.beginPath();
    if (g?.mode === 'brush') ctx.rect(g.from[0], g.from[1], g.at[0] - g.from[0], g.at[1] - g.from[1]);
    else if (g?.mode === 'lasso') {
      for (const [x, y] of g.trail) ctx.lineTo(x, y);
      ctx.closePath();
    } else if (g?.mode === 'edge' || this.edgeStart) {
      const start = this.edgeStart ?? g!.first;
      const source = this.graph.scene.vertices.get(start.target.id);
      if (!source) return;
      const p = cam.screen(portPosition(source, start.port) ?? [source.x, source.y]);
      const at = g?.at ?? this.movePreview ?? p;
      ctx.moveTo(p[0], p[1]);
      ctx.lineTo(at[0], at[1]);
    } else if (g?.mode === 'move') {
      const [x, y] = cam.screen([g.snapX ?? 0, g.snapY ?? 0]);
      if (g.snapX !== undefined) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, cam.height);
      }
      if (g.snapY !== undefined) {
        ctx.moveTo(0, y);
        ctx.lineTo(cam.width, y);
      }
    }
    ctx.fill();
    ctx.stroke();
  };
  private up(e: PointerEvent) {
    this.contacts.delete(e.pointerId);
    if (this.pinch) {
      this.pinch = undefined;
      this.graph.paint();
      return;
    }
    const last = this.event(e);
    this.send('pointerup', last);
    if (this.gesture?.pointer === e.pointerId) this.finish(false, last);
  }
  private finish(cancelled: boolean, last?: InputEventData) {
    const g = this.gesture;
    this.gesture = undefined;
    if (!g?.moved) return;
    const graph = this.graph;
    this.surface.feedback.delete(this.preview);
    this.surface.drawFeedback();
    if (g.mode === 'move') {
      if (cancelled && g.initial.size) void graph.translateElementTo(Object.fromEntries(g.initial), false);
      if (!cancelled && last) {
        if (g.zones) this.updateDropTarget(g, last);
        const under = g.over && graph.hasCombo(g.over.id) ? g.over : undefined;
        if (g.config.dropEffect === 'move' && g.initial.size) {
          const ids = [...g.initial.keys()].filter(
            (id) =>
              graph.model.index.get(id) &&
              !graph.model.ancestors(id, 'combo').some((p) => g.initial.has(p.id)),
          );
          const parent = under?.id ?? null;
          const changes = ids
            .filter((id) => (graph.model.get(id).combo ?? null) !== parent)
            .map((id) => ({ id, combo: parent }));
          if (changes.length) {
            graph.updateData({
              nodes: changes.filter((d) => graph.hasNode(d.id)),
              combos: changes.filter((d) => graph.hasCombo(d.id)),
            });
            graph.paint();
          }
        }
        if (under) this.send('drop', this.dropEvent(g, last, under));
      }
      graph.emit('dragrelease', {
        data: { id: g.first.target.id, force: g.config.type === 'drag-element-force' },
      });
      graph.emit('batchend', { data: { cancelled } });
    } else if (g.mode === 'pan') {
      if (cancelled) [graph.camera.x, graph.camera.y] = g.origin;
      graph.paint();
    } else if (!cancelled && last) {
      if (g.mode === 'edge') this.create(g.first, last, g.config);
      else {
        const [x, y] = g.from,
          [u, v] = g.at;
        const points: Point[] =
          g.mode === 'lasso'
            ? g.trail
            : [
                [x, y],
                [x, v],
                [u, v],
                [u, y],
              ];
        const polygon = points.map((p) => graph.getCanvasByViewport(p));
        const bounds = extents(polygon.map(([x, y]) => box(x, y, 0, 0)));
        const matches = graph.scene.query(bounds, polygon, g.config.enableElements);
        this.select(matches, g.config, g.config.mode ?? 'default');
      }
    }
    this.send('dragend', { ...g.first, canvas: last?.canvas ?? g.first.canvas, cancelled });
  }
  private create(first: InputEventData, last: InputEventData, config: ExtensionOptions) {
    if (last.targetType !== 'node' && last.targetType !== 'combo') return;
    if (!this.graph.model.index.get(first.target.id) || !this.graph.model.index.get(last.target.id)) return;
    if (first.target.id === last.target.id && !config.allowLoop) return;
    let id: string;
    do {
      id = 'gl6-edge-' + ++this.edgeCounter;
    } while (this.graph.model.index.get(id));
    let edge: EdgeData = {
      id,
      source: first.target.id,
      target: last.target.id,
      style: { ...config.style, sourcePort: first.port, targetPort: last.port },
    };
    if (config.onCreate) {
      const next = config.onCreate(edge);
      if (next === false || next === null) return;
      if (next) edge = next;
    }
    this.graph.addEdgeData([edge]);
    void this.graph.draw();
    config.onFinish?.(edge);
    this.graph.emit('edgecreated', { data: edge });
  }
  private select(ids: ID[], config: ExtensionOptions, mode: string) {
    const state = config.state || 'selected',
      graph = this.graph;
    const current = new Set<ID>();
    for (const type of ['node', 'edge', 'combo'] as const)
      for (const d of graph.getElementDataByState(type, state)) current.add(d.id);
    const next = mode === 'default' ? new Set(ids) : new Set(current);
    if (
      mode === 'default' &&
      ids.length === 1 &&
      current.size === 1 &&
      current.has(ids[0]) &&
      config.unselected !== false
    )
      next.clear();
    if (mode !== 'default')
      for (const id of ids) {
        if (mode === 'remove' || (mode === 'diff' && next.has(id))) next.delete(id);
        else next.add(id);
      }
    const changes: Record<string, string[]> = Object.create(null);
    for (const id of new Set([...current, ...next])) {
      if (current.has(id) === next.has(id)) continue;
      const states = graph.model.get(id).states || [];
      changes[id] = next.has(id) ? [...states, state] : states.filter((s) => s !== state);
    }
    if (Object.keys(changes).length) void graph.setElementState(changes, false);
    graph.emit('selectionchange', { data: { ids: [...next], state } });
    config.onSelect?.(changes);
  }
  private click(e: MouseEvent) {
    if (this.skipClick) {
      this.skipClick = false;
      return;
    }
    const event = this.event(e);
    this.send('click', event);
    const graph = this.graph;
    if (graph.destroyed || (event.targetType !== 'canvas' && !graph.model.index.get(event.target.id))) return;
    const create = this.behavior('create-edge', event);
    if (create?.trigger === 'click') {
      if (this.edgeStart) {
        this.create(this.edgeStart, event, create);
        this.edgeStart = undefined;
        this.surface.feedback.delete(this.preview);
        this.surface.drawFeedback();
      } else if (event.targetType === 'node' || event.targetType === 'combo') {
        this.edgeStart = event;
        this.surface.feedback.add(this.preview);
      }
      return;
    }
    const sel = this.behavior('click-select', event);
    if (sel) {
      const multi =
        sel.multiple !== false && (sel.trigger ? keys(e, sel.trigger) : e.shiftKey || e.ctrlKey || e.metaKey);
      this.select(event.targetType === 'canvas' ? [] : [event.target.id], sel, multi ? 'diff' : 'default');
    }
    const focus = this.behavior('focus-element', event);
    if (focus && event.targetType !== 'canvas' && focus.trigger !== 'dblclick')
      void graph.focusElement(event.target.id, focus.animation);
    if (this.behavior('collapse-expand', event)?.trigger === 'click') this.toggle(event);
  }
  private doubleClick(e: MouseEvent) {
    const event = this.event(e);
    this.send('dblclick', event);
    if (
      this.graph.destroyed ||
      (event.targetType !== 'canvas' && !this.graph.model.index.get(event.target.id))
    )
      return;
    const focus = this.behavior('focus-element', event);
    if (focus?.trigger === 'dblclick' && event.targetType !== 'canvas')
      void this.graph.focusElement(event.target.id, focus.animation);
    const toggle = this.behavior('collapse-expand', event);
    if (toggle && toggle.trigger !== 'click') this.toggle(event);
  }
  private toggle(event: InputEventData) {
    if (event.targetType !== 'node' && event.targetType !== 'combo') return;
    const id = event.target.id;
    if (event.targetType === 'node' && !this.graph.getChildrenData(id).length) return;
    if (this.graph.getElementRenderStyle(id).collapsed) void this.graph.expandElement(id);
    else void this.graph.collapseElement(id);
  }
  private wheel(e: WheelEvent) {
    const event = this.event(e);
    this.send('wheel', event);
    const zoom = this.behavior('zoom-canvas', event),
      scroll = this.behavior('scroll-canvas', event);
    if (!zoom && !scroll) return;
    e.preventDefault();
    const graph = this.graph;
    if (zoom && (!scroll || e.ctrlKey || e.metaKey)) {
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
      const factor = Math.exp(-clamp(delta * finite(zoom.sensitivity, 1) * 0.0015, -1, 1));
      graph.camera.transform(graph.getZoom() * factor, graph.getRotation(), viewport(event));
    } else if (scroll) {
      const speed =
        finite(scroll.sensitivity, 1) *
        (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? graph.camera.height : 1);
      if (scroll.direction !== 'y') graph.camera.x -= e.deltaX * speed;
      if (scroll.direction !== 'x') graph.camera.y -= e.deltaY * speed;
    }
    graph.paint(true);
    graph.emit('aftertransform', { data: { zoom: graph.getZoom() } });
    clearTimeout(this.wheelTimer);
    this.wheelTimer = setTimeout(() => graph.paint(), 100);
  }
  private cancel() {
    this.pinch = undefined;
    this.contacts.clear();
    this.edgeStart = undefined;
    this.movePreview = undefined;
    this.finish(true);
    this.surface.feedback.delete(this.preview);
    this.surface.drawFeedback();
  }
  destroy() {
    this.abort.abort();
    clearTimeout(this.wheelTimer);
    this.surface.feedback.delete(this.preview);
  }
}
