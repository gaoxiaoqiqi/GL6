import type { Graph } from '../graph.js';
import type { Animation, ID, Point, Style } from '../types.js';
import { color } from '../render/color.js';
import { Animator } from './animation.js';
import { finite, pair } from './util.js';
type Tween = (fraction: number) => Style;
export type MovedRoute = { id: ID; points: Point[]; delta: Point };
export function routeAt({ points, delta: [dx, dy] }: MovedRoute, t: number): Point[] {
  return points.map(([x, y, z]) =>
    z === undefined ? [x + dx * t, y + dy * t] : [x + dx * t, y + dy * t, z],
  );
}
export const animated = (a: Animation | undefined) =>
  !!a && typeof requestAnimationFrame === 'function' && (typeof a === 'boolean' || (a.duration ?? 250) > 0);
function mix(a: number, b: number, t: number) {
  return a + (b - a) * t;
}
function stateTween(before: Style, after: Style): Tween {
  const fields: Array<(s: Style, t: number) => void> = [];
  for (const k of ['fill', 'stroke', 'labelFill', 'haloStroke', 'iconFill'] as const) {
    if (before[k] === after[k]) continue;
    const from = color(before[k]),
      to = color(after[k]);
    fields.push((style, t) => {
      style[k] =
        '#' +
        from
          .map((c, i) =>
            Math.min(255, Math.max(0, Math.round(mix(c, to[i], t) * 255)))
              .toString(16)
              .padStart(2, '0'),
          )
          .join('');
    });
  }
  for (const k of [
    'lineWidth',
    'opacity',
    'fillOpacity',
    'strokeOpacity',
    'haloStrokeOpacity',
    'haloLineWidth',
    'x',
    'y',
  ] as const) {
    if (before[k] === after[k]) continue;
    const fallback = k.toLowerCase().includes('opacity') ? 1 : 0;
    const a = finite(before[k], fallback),
      b = finite(after[k], fallback);
    fields.push((style, t) => {
      style[k] = mix(a, b, t);
    });
  }
  if (before.size !== after.size) {
    const [w, h] = pair(before.size),
      [u, v] = pair(after.size);
    fields.push((style, t) => {
      style.size = [mix(w, u, t), mix(h, v, t)];
    });
  }
  return (t) => {
    const style: Style = {};
    for (const field of fields) field(style, t);
    return style;
  };
}
/** Transient styles never enter user data or history. A new write preempts a running motion. */
export class Motion {
  private token?: object;
  private clock = new Animator();
  constructor(private graph: Graph) {
    graph.onInternal('beforedatachange', () => this.stop());
  }
  stop() {
    if (!this.token) return;
    this.token = undefined;
    this.clock.stop();
    this.graph.scene.setEffects(new Map());
  }
  private async play(name: string, tweens: Map<ID, Tween>, options: Animation) {
    this.stop();
    if (!animated(options) || !tweens.size) return true;
    const token = (this.token = {});
    const graph = this.graph;
    const data = { animation: name, ids: [...tweens.keys()] };
    const frame = (fraction: number) => {
      if (this.token !== token || graph.destroyed) return;
      const effects = new Map<ID, Style>();
      for (const [id, tween] of tweens) effects.set(id, tween(fraction));
      graph.scene.setEffects(effects);
      graph.paint();
      graph.emit('animationframe', { data: { ...data, fraction } });
    };
    try {
      graph.emit('beforeanimate', { data });
      frame(0);
      if (this.token === token) await this.clock.run('motion', options, frame);
      return token === this.token && !graph.destroyed;
    } finally {
      const cancelled = this.token !== token;
      if (!cancelled) {
        this.token = undefined;
        graph.scene.setEffects(new Map());
      }
      if (!graph.destroyed) graph.emit('afteranimate', { data: { ...data, cancelled } });
    }
  }
  state(before: Map<ID, Style>, options: Animation) {
    const tweens = new Map<ID, Tween>();
    this.graph.scene.sync();
    for (const [id, style] of before) {
      const target = this.graph.scene.get(id);
      if (target) tweens.set(id, stateTween(style, target.style));
    }
    return this.play('state', tweens, options);
  }
  translate(origins: Map<ID, Point>, moves: Map<ID, Point>, routes: MovedRoute[], options: Animation) {
    const tweens = new Map<ID, Tween>();
    for (const [id, [x, y]] of origins) {
      const [dx, dy] = moves.get(id)!;
      tweens.set(id, (t) => ({ x: x + dx * t, y: y + dy * t }));
    }
    for (const route of routes) tweens.set(route.id, (t) => ({ controlPoints: routeAt(route, t) }));
    return this.play('translate', tweens, options);
  }
  reveal(ids: Map<ID, boolean>, options: Animation, paths = false, name = 'fade', center?: Point) {
    const tweens = new Map<ID, Tween>();
    this.graph.scene.sync();
    for (const [id, show] of ids) {
      const item = this.graph.scene.get(id);
      if (!item) continue;
      const alpha = finite(item.style.opacity, 1);
      const end = finite(item.style.pathFraction, 1);
      const pos: Point | undefined = center && item.type !== 'edge' ? [item.x, item.y] : undefined;
      tweens.set(id, (t) => {
        const k = show ? t : 1 - t;
        if (paths) return { pathFraction: k * end, opacity: k === 0 ? 0 : alpha };
        const style: Style = { opacity: k * alpha };
        if (pos && center) {
          style.x = mix(center[0], pos[0], k);
          style.y = mix(center[1], pos[1], k);
        }
        return style;
      });
    }
    return this.play(name, tweens, options);
  }
  fold(id: ID, collapsed: boolean, center: Point, options: Animation) {
    const ids = new Map<ID, boolean>();
    for (const item of this.graph.model.descendants(id)) {
      ids.set(item.id, !collapsed);
      for (const edge of this.graph.model.adjacent(item.id)) ids.set(edge.id, !collapsed);
    }
    const name = this.graph.getElementType(id) + (collapsed ? '-collapse' : '-expand');
    return this.reveal(ids, options, false, name, center);
  }
}
