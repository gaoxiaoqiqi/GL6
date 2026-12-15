import type { PluginFactory, ID, Point, ExtensionOptions, InputEventData } from '../types.js';
import type { PaintHook } from '../render/surface.js';
import type { Graph } from '../graph.js';
import { finite, clamp } from '../core/util.js';
import { simplePath } from '../render/geometry.js';
import { BubbleSets } from 'bubblesets-js';

function add(graph: Graph, paint: PaintHook, background = false) {
  const hooks = background ? graph.surface!.underlays : graph.surface!.paints;
  hooks.add(paint);
  return () => {
    hooks.delete(paint);
  };
}
export const background: PluginFactory = (graph, cfg) => {
  const image = cfg.image ?? cfg.src;
  return add(
    graph,
    (ctx, cam) => {
      ctx.fillStyle = cfg.fill ?? cfg.color ?? cfg.background ?? graph.scene.background;
      ctx.fillRect(0, 0, cam.width, cam.height);
      const loaded = graph.surface?.images.get(image);
      if (loaded) {
        ctx.globalAlpha = finite(cfg.opacity, 1);
        ctx.drawImage(loaded, 0, 0, cam.width, cam.height);
      }
    },
    true,
  );
};
export const gridLine: PluginFactory = (graph, cfg) =>
  add(
    graph,
    (ctx, cam) => {
      const step = Math.max(5, finite(cfg.size ?? cfg.strokeSpacing, 24)) * cam.zoom;
      const stride = step < 6 ? step * Math.ceil(6 / step) : step;
      const { x, y, width, height } = cam;
      ctx.strokeStyle = cfg.stroke ?? '#8295b726';
      ctx.fillStyle = cfg.stroke ?? '#8295b755';
      ctx.lineWidth = finite(cfg.lineWidth, 1);
      ctx.beginPath();
      if (cfg.dot) {
        for (let i = x % stride; i <= width; i += stride)
          for (let j = y % stride; j <= height; j += stride) ctx.fillRect(i, j, 1.5, 1.5);
      } else {
        for (let i = x % stride; i <= width; i += stride) {
          ctx.moveTo(i, 0);
          ctx.lineTo(i, height);
        }
        for (let j = y % stride; j <= height; j += stride) {
          ctx.moveTo(0, j);
          ctx.lineTo(width, j);
        }
        ctx.stroke();
      }
    },
    true,
  );
export const title: PluginFactory = (graph, cfg) =>
  add(graph, (ctx, cam) => {
    const style = cfg.style ?? {};
    const fontSize = finite(cfg.fontSize ?? style.fontSize, 18);
    const align = cfg.align ?? 'center';
    const x = finite(cfg.x, align === 'left' ? 12 : align === 'right' ? cam.width - 12 : cam.width / 2);
    const y = finite(cfg.y, 14);
    ctx.textAlign = align;
    ctx.textBaseline = 'top';
    ctx.fillStyle = cfg.fill ?? style.fill ?? '#334155';
    ctx.font = '600 ' + fontSize + 'px sans-serif';
    ctx.fillText(String(cfg.text ?? cfg.title ?? ''), x, y);
    if (cfg.subtitle) {
      ctx.font = '12px sans-serif';
      ctx.fillStyle = cfg.subtitleFill ?? '#64748b';
      ctx.fillText(String(cfg.subtitle), x, y + fontSize + 6);
    }
  });
export const watermark: PluginFactory = (graph, cfg) =>
  add(graph, (ctx, cam) => {
    ctx.font = finite(cfg.fontSize, 16) + 'px sans-serif';
    ctx.fillStyle = cfg.fill ?? '#8090aa';
    ctx.globalAlpha = finite(cfg.opacity, 0.18);
    const image = graph.surface?.images.get(cfg.image);
    const dx = Math.max(32, finite(cfg.width, 220)),
      dy = Math.max(24, finite(cfg.height, 150));
    for (let y = dy / 2; y < cam.height + dy; y += dy)
      for (let x = dx / 2; x < cam.width + dx; x += dx) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(finite(cfg.rotate, -0.35));
        ctx.textAlign = 'center';
        if (image) ctx.drawImage(image, -dx * 0.25, -dy * 0.25, dx * 0.5, dy * 0.5);
        else ctx.fillText(String(cfg.text ?? 'GL6'), 0, 0);
        ctx.restore();
      }
  });

export function convexHull(points: Point[]): Point[] {
  if (points.length <= 2) return points;
  const list = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (a: Point, b: Point, c: Point) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  function half(sorted: Point[]) {
    const out: Point[] = [];
    for (const p of sorted) {
      while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  }
  return [...half(list), ...half(list.reverse())];
}
export const hull: PluginFactory = (graph, cfg) => {
  const set = new Set<ID>(cfg.members ?? []);
  let revision = -1;
  let points: Point[] = [];
  const padding = finite(cfg.padding, 12);
  const build = () => {
    const members = [],
      other = [];
    for (const v of graph.scene.vertices.values()) {
      if (v.type !== 'node') continue;
      const rect = { x: v.minX, y: v.minY, width: v.w, height: v.h };
      if (set.has(v.id)) members.push(rect);
      else if (cfg.type === 'bubble-sets') other.push(rect);
    }
    if (!members.length) return [];
    if (cfg.type === 'bubble-sets') {
      const group = new BubbleSets({
        pixelGroup: Math.max(1, finite(cfg.pixelGroup, 4)),
        virtualEdges: true,
      });
      for (const m of members) group.pushMember(m);
      for (const m of other) group.pushNonMember(m);
      const outline = group.compute();
      const path = outline.simplify(2).bSplines().points;
      if (path.length) return path.map(({ x, y }): Point => [x, y]);
    }
    return convexHull(
      members.flatMap(({ x, y, width: w, height: h }): Point[] => [
        [x - padding, y - padding],
        [x + w + padding, y - padding],
        [x + w + padding, y + h + padding],
        [x - padding, y + h + padding],
      ]),
    );
  };
  const detach = add(
    graph,
    (ctx, cam) => {
      if (revision !== graph.scene.revision) {
        points = build();
        revision = graph.scene.revision;
      }
      if (!points.length) return;
      ctx.beginPath();
      for (const p of points) {
        const [x, y] = cam.screen(p);
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = cfg.fill ?? '#4287f519';
      ctx.strokeStyle = cfg.stroke ?? '#4287f5';
      ctx.lineWidth = cfg.lineWidth ?? 1;
      ctx.lineJoin = 'round';
      ctx.globalAlpha = finite(cfg.fillOpacity, 1);
      ctx.fill();
      ctx.globalAlpha = finite(cfg.strokeOpacity, 1);
      ctx.stroke();
      if (cfg.labelText) {
        const [x, y] = cam.screen(points.reduce((a, b) => (a[1] < b[1] ? a : b)));
        ctx.fillStyle = cfg.labelFill ?? cfg.stroke ?? '#2563eb';
        ctx.font = '12px sans-serif';
        ctx.fillText(cfg.labelText, x, y - 6);
      }
    },
    true,
  );
  const change = () => {
    revision = -1;
    graph.paint();
  };
  return {
    getMembers: () => [...set],
    addMember(id: ID) {
      set.add(id);
      change();
    },
    removeMember(id: ID) {
      set.delete(id);
      change();
    },
    setMembers(ids: ID[]) {
      set.clear();
      for (const id of ids) set.add(id);
      change();
    },
    destroy: detach,
  };
};
function lens(graph: Graph, cfg: ExtensionOptions, apply: (center?: Point) => void) {
  let at: Point | undefined;
  const canvas = graph.surface!.canvas;
  const move = (e: InputEventData) => {
    if (e.originalEvent.buttons) return;
    at = [e.viewport.x, e.viewport.y];
    apply(at);
  };
  const leave = () => {
    at = undefined;
    apply();
  };
  const follow = cfg.trigger === 'click' ? 'click' : 'pointermove';
  graph.onInternal(follow, move);
  canvas.addEventListener('pointerleave', leave);
  const detach = add(graph, (ctx) => {
    if (!at) return;
    ctx.beginPath();
    ctx.arc(at[0], at[1], Math.max(1, finite(cfg.r, 100)), 0, Math.PI * 2);
    ctx.strokeStyle = cfg.stroke ?? '#6694d8';
    ctx.stroke();
    if (cfg.type !== 'edge-filter-lens') return;
    const cam = graph.camera;
    const within = (x: number, y: number) => {
      const [u, v] = cam.screen([x, y]);
      return Math.hypot(u - at![0], v - at![1]) <= finite(cfg.r, 100);
    };
    ctx.clip();
    ctx.fillStyle = cfg.fill ?? '#ffffffdd';
    ctx.fill();
    ctx.strokeStyle = cfg.edgeStroke ?? '#3267c6';
    ctx.lineWidth = finite(cfg.lineWidth, 1.4);
    for (const link of graph.scene.links.values()) {
      const a = within(link.source.x, link.source.y),
        b = within(link.target.x, link.target.y);
      const match =
        cfg.nodeType === 'source'
          ? a
          : cfg.nodeType === 'target'
            ? b
            : cfg.nodeType === 'either'
              ? a || b
              : a && b;
      if (!match || (cfg.filter && !cfg.filter(graph.model.get(link.id)))) continue;
      ctx.beginPath();
      for (const p of link.path ?? simplePath(link)) {
        const [x, y] = cam.screen(p);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    for (const v of graph.scene.vertices.values())
      if (v.type === 'node' && within(v.x, v.y)) {
        const [x, y] = cam.screen([v.x, v.y]);
        ctx.beginPath();
        ctx.arc(x, y, v.w * cam.zoom * 0.5, 0, Math.PI * 2);
        ctx.fillStyle = v.style.fill ?? '#4f79df';
        ctx.fill();
      }
  });
  return {
    destroy() {
      detach();
      graph.off(follow, move);
      canvas.removeEventListener('pointerleave', leave);
      apply();
    },
  };
}
export const edgeFilterLens: PluginFactory = (graph, cfg) => lens(graph, cfg, () => graph.paint());
export const fisheye: PluginFactory = (graph, cfg) =>
  lens(graph, cfg, (center) => {
    const focus = center && graph.getCanvasByViewport(center);
    graph.scene.fisheye = focus
      ? {
          center: focus,
          radius: Math.max(1, finite(cfg.r, 100)) / graph.getZoom(),
          strength: clamp(finite(cfg.d, 1.5), 0.1, 10),
        }
      : undefined;
    graph.scene.invalidate();
    graph.paint();
  });
