import type { GraphOptions, Part } from '../types.js';
import type { Camera } from '../core/camera.js';
import { clamp, fail, findOption, finite, padding } from '../core/util.js';
import { isGradient } from './color.js';
import { getExtension } from '../core/registry.js';
import {
  anchor,
  isSimple,
  pathAt,
  polygon,
  portMargin,
  portPosition,
  simplePath,
  type Link,
  type Vertex,
} from './geometry.js';
import { Occupancy } from './occupancy.js';
import { TilePool, type Tile, type TilePage } from './tiles.js';
import type { Scene } from './scene.js';

type Ctx = CanvasRenderingContext2D;
type Painter = (ctx: Ctx) => void;
type ImageRecord = {
  image: HTMLImageElement;
  promise: Promise<void>;
  ready: boolean;
  error: boolean;
  cancel?: () => void;
};
export class Images {
  private cache = new Map<string, ImageRecord>();
  private alive = true;
  constructor(private refresh: () => void) {}
  get(src?: string) {
    if (!src || !this.alive) return;
    let rec = this.cache.get(src);
    if (!rec) {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      rec = { image, promise: Promise.resolve(), ready: false, error: false };
      this.cache.set(src, rec);
      rec.promise = new Promise((resolve) => {
        rec!.cancel = () => {
          image.onload = image.onerror = null;
          if (!rec!.ready && !rec!.error) image.removeAttribute('src');
          resolve();
        };
        image.onload = () => {
          rec!.ready = true;
          resolve();
          if (this.alive) this.refresh();
        };
        image.onerror = () => {
          rec!.error = true;
          resolve();
          if (this.alive) this.refresh();
        };
      });
      image.src = src;
    }
    return rec.ready ? rec.image : undefined;
  }
  retain(scene: Scene, options: GraphOptions) {
    if (!this.cache.size) return;
    const urls = new Set<string>();
    for (const plugin of options.plugins || []) {
      if (typeof plugin === 'string' || plugin.enable === false) continue;
      if (plugin.type === 'background' || plugin.type === 'watermark') {
        const url = plugin.image ?? plugin.src;
        if (url) urls.add(url);
      }
    }
    const visit = (parts?: Part[]) => {
      for (const part of parts || []) {
        if (part.type === 'image' && part.src) urls.add(part.src);
        if (part.children) visit(part.children);
      }
    };
    for (const v of scene.vertices.values()) {
      const { src, img, iconSrc, icon, parts } = v.style;
      if (src || img) urls.add((src || img)!);
      if (icon !== false && iconSrc) urls.add(iconSrc);
      if (parts) visit(parts);
    }
    for (const [key, entry] of this.cache)
      if (!urls.has(key)) {
        entry.cancel?.();
        this.cache.delete(key);
      }
  }
  async ready() {
    await Promise.all([...this.cache.values()].map((it) => it.promise));
  }
  errors() {
    return [...this.cache].filter(([, v]) => v.error).map(([key]) => key.slice(0, 160));
  }
  destroy() {
    this.alive = false;
    for (const record of this.cache.values()) record.cancel?.();
    this.cache.clear();
  }
}
/** Everything besides the text that decides how a label looks. */
type Typography = [
  fontSize: number,
  weight: string | number,
  family: string,
  lineHeight: number,
  maxWidth: number,
  maxLines: number,
  wrap: boolean,
  top: number,
  right: number,
  bottom: number,
  left: number,
  background: boolean,
  bg: string,
  fill: string,
];
/** A typeset label. Equal labels share it. */
interface Text {
  typography: Typography;
  key: string;
  width: number;
  height: number;
  paint: Painter;
}
interface Sprite {
  key: string;
  /** The node or combo it moves with. Edge labels have a place of their own instead. */
  vertex?: Vertex;
  /** Drawing order of the element. */
  rank: number;
  slot: number;
  dx: number;
  dy: number;
  width: number;
  height: number;
  rotation: number;
  /** Size of the upright box around the rotated sprite. */
  boxWidth: number;
  boxHeight: number;
  opacity: number;
  label: boolean;
  priority: number;
  paint: Painter;
  removed?: boolean;
}
function equal(a: Typography, b: Typography) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
/** Take over all fields of a newer sprite. Faster than Object.assign, which counts with thousands. */
function update(a: Sprite, b: Sprite) {
  a.key = b.key;
  a.vertex = b.vertex;
  a.rank = b.rank;
  a.slot = b.slot;
  a.dx = b.dx;
  a.dy = b.dy;
  a.width = b.width;
  a.height = b.height;
  a.rotation = b.rotation;
  a.boxWidth = b.boxWidth;
  a.boxHeight = b.boxHeight;
  a.opacity = b.opacity;
  a.paint = b.paint;
  return a;
}
interface Entry {
  decor?: Sprite;
  label?: Sprite;
}
/** Icons first, then labels by priority. Elements drawn first win ties. */
const before = (a: Sprite, b: Sprite) =>
  Number(a.label) - Number(b.label) ||
  (a.priority === b.priority ? 0 : b.priority - a.priority) ||
  a.rank - b.rank;
function round(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.max(0, r));
}
function drawPart(ctx: Ctx, p: Part, images: Images, options: GraphOptions) {
  if (p.type === 'html') return;
  const { x = 0, y = 0, width = 0, height = 0 } = p;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = p.fill || '#25364a';
  ctx.strokeStyle = p.stroke || '#25364a';
  ctx.lineWidth = p.lineWidth ?? 1;
  const extension = getExtension('shape', p.type, options);
  if (extension) extension(ctx, p);
  else if (p.type === 'group') {
    for (const part of p.children || []) drawPart(ctx, part, images, options);
  } else if (p.type === 'text' || p.type === 'label' || p.type === 'badge') {
    ctx.font = p.font || '12px sans-serif';
    ctx.textAlign = p.align || 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.text || '', 0, 0, width || 1e5);
  } else if (p.type === 'image') {
    const image = images.get(p.src);
    if (image) ctx.drawImage(image, -width / 2, -height / 2, width, height);
  } else {
    const path = new Path2D(p.path || '');
    if (p.type === 'circle') path.arc(0, 0, p.r ?? width / 2, 0, Math.PI * 2);
    if (p.type === 'rect') path.roundRect(-width / 2, -height / 2, width, height, p.radius || 0);
    if (p.type === 'ellipse') path.ellipse(0, 0, width / 2, height / 2, 0, 0, Math.PI * 2);
    if (p.points) {
      for (const [i, [px, py]] of p.points.entries()) i === 0 ? path.moveTo(px, py) : path.lineTo(px, py);
      if (p.type === 'polygon') path.closePath();
    }
    if (p.fill) ctx.fill(path);
    if (p.stroke) ctx.stroke(path);
  }
  ctx.restore();
}
function gradient(ctx: Ctx, value: string, w: number, h: number) {
  const parts = value
    .slice(value.indexOf('(') + 1, -1)
    .split(/,(?![^()]*\))/)
    .map((s) => s.trim());
  let paint: CanvasGradient;
  if (value.startsWith('linear')) {
    const angle = ((parts[0]?.endsWith('deg') ? parseFloat(parts.shift()!) : 180) * Math.PI) / 180;
    const dx = Math.sin(angle),
      dy = -Math.cos(angle),
      r = (Math.abs(dx) * w + Math.abs(dy) * h) / 2;
    paint = ctx.createLinearGradient(-dx * r, -dy * r, dx * r, dy * r);
  } else {
    const center = /^(?:circle|ellipse)?\s*at\s+([\d.]+)%\s+([\d.]+)%$/.exec(parts[0]);
    const x = center ? (Number(center[1]) / 100 - 0.5) * w : 0,
      y = center ? (Number(center[2]) / 100 - 0.5) * h : 0;
    if (center || parts[0] === 'circle' || parts[0] === 'ellipse') parts.shift();
    paint = ctx.createRadialGradient(x, y, 0, x, y, Math.max(w, h) / 2);
  }
  if (parts.length < 2) fail('Expected at least two gradient color stops');
  for (const [i, stop] of parts.entries()) {
    const match = /\s+([\d.]+)%$/.exec(stop);
    const offset = match ? clamp(Number(match[1]) / 100, 0, 1) : i / (parts.length - 1);
    paint.addColorStop(offset, match ? stop.slice(0, match.index) : stop);
  }
  return paint;
}
function outline(ctx: Ctx, v: Vertex) {
  const { w, h } = v;
  ctx.beginPath();
  if (v.shape === 'donut') ctx.arc(0, 0, Math.min(w, h) / 2, 0, Math.PI * 2);
  else if (v.kind === 0) ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (v.kind === 2) {
    ctx.moveTo(0, -h / 2);
    ctx.lineTo(w / 2, 0);
    ctx.lineTo(0, h / 2);
    ctx.lineTo(-w / 2, 0);
    ctx.closePath();
  } else if (isSimple(v.shape)) ctx.roundRect(-w / 2, -h / 2, w, h, Math.max(0, finite(v.style.radius)));
  else {
    for (const [x, y] of polygon(v)) ctx.lineTo(x, y);
    ctx.closePath();
  }
}
function outerHalo(v: Vertex) {
  return v.style.halo && !isSimple(v.shape) ? Math.max(0, finite(v.style.haloLineWidth, 5)) : 0;
}
function drawDecor(ctx: Ctx, v: Vertex, images: Images, options: GraphOptions) {
  const { style: s, w, h, x, y } = v;
  const src = s.src ?? s.img;
  const image = images.get(src);
  const fill = isGradient(s.fill) ? gradient(ctx, s.fill!, w, h) : s.fill || 'transparent';
  // Non-analytic shapes share their actual outline with the halo. Erase the
  // inner half of the stroke so transparent fills and donut holes stay clear.
  const halo = outerHalo(v);
  if (halo) {
    ctx.save();
    outline(ctx, v);
    ctx.lineJoin = 'round';
    ctx.lineWidth = halo * 2 + Math.max(0, finite(s.lineWidth));
    ctx.globalAlpha = finite(s.haloStrokeOpacity, 0.22);
    ctx.strokeStyle = s.haloStroke || s.stroke || fill;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.restore();
  }
  if (v.shape === 'donut') {
    const attrs = s.donutAttrs || [{ value: 1, color: s.fill }];
    const total = attrs.reduce((n, d) => n + Math.max(0, d.value), 0) || 1;
    const outer = Math.min(w, h) / 2;
    const inner = clamp(
      typeof s.innerR === 'string' ? (parseFloat(s.innerR) * outer) / 100 : finite(s.innerR, outer * 0.6),
      0,
      outer,
    );
    let start = -Math.PI / 2;
    ctx.save();
    ctx.globalAlpha = finite(s.fillOpacity, 1);
    for (const a of attrs) {
      const end = start + (2 * Math.PI * Math.max(a.value, 0)) / total;
      ctx.beginPath();
      ctx.arc(0, 0, outer, start, end);
      ctx.arc(0, 0, inner, end, start, true);
      ctx.closePath();
      ctx.fillStyle = a.color || fill;
      ctx.fill();
      start = end;
    }
    if (s.stroke && s.lineWidth) {
      outline(ctx, v);
      ctx.globalAlpha = finite(s.strokeOpacity, 1);
      ctx.lineWidth = s.lineWidth;
      ctx.strokeStyle = s.stroke;
      ctx.stroke();
    }
    ctx.restore();
  } else if (!isSimple(v.shape) || isGradient(s.fill)) {
    outline(ctx, v);
    ctx.save();
    ctx.globalAlpha = finite(s.fillOpacity, 1);
    ctx.fillStyle = fill;
    ctx.fill();
    if (!isSimple(v.shape) && s.stroke && s.lineWidth) {
      ctx.globalAlpha = finite(s.strokeOpacity, 1);
      ctx.lineWidth = s.lineWidth;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = s.stroke;
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.save();
  if (s.clipPath) ctx.clip(new Path2D(s.clipPath));
  if (image) {
    ctx.save();
    outline(ctx, v);
    ctx.clip();
    ctx.drawImage(image, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (s.icon !== false) {
    const icon = images.get(s.iconSrc);
    const iw = s.iconWidth ?? w * 0.58,
      ih = s.iconHeight ?? h * 0.58;
    if (icon) ctx.drawImage(icon, -iw / 2, -ih / 2, iw, ih);
    if (s.iconText) {
      ctx.fillStyle = s.iconFill || '#fff';
      ctx.font =
        String(s.iconFontWeight || 500) +
        ' ' +
        (s.iconFontSize ?? Math.min(w, h) * 0.43) +
        'px ' +
        (s.iconFontFamily || 'sans-serif');
      ctx.fillText(String(s.iconText), 0, 0, w);
    }
  }
  for (const part of s.parts || []) drawPart(ctx, part, images, options);
  ctx.restore();
  if (s.port !== false)
    for (const [i, p] of (s.ports || []).entries()) {
      const loc = portPosition(v, p.key ?? String(i))!;
      ctx.beginPath();
      ctx.arc(loc[0] - x, loc[1] - y, p.r ?? s.portR ?? 4, 0, Math.PI * 2);
      ctx.fillStyle = p.fill ?? s.portFill ?? '#fff';
      ctx.fill();
      ctx.lineWidth = p.lineWidth ?? finite(s.portLineWidth, 1.5);
      ctx.strokeStyle = p.stroke ?? s.portStroke ?? s.stroke ?? '#537ccc';
      ctx.stroke();
    }
  if (s.badge !== false)
    for (const badge of s.badges || []) {
      const [dx, dy] = anchor(badge.placement || 'right-top', w, h);
      const x = dx + (badge.offsetX || 0),
        y = dy + (badge.offsetY || 0);
      const size = badge.fontSize || 10,
        text = String(badge.text ?? '');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '600 ' + size + 'px sans-serif';
      const height = size + 6,
        width = Math.max(height, ctx.measureText(text).width + 8);
      round(ctx, x - width / 2, y - height / 2, width, height, height / 2);
      ctx.fillStyle = badge.backgroundFill || '#e34d59';
      ctx.fill();
      ctx.fillStyle = badge.fill || '#fff';
      ctx.fillText(text, x, y);
    }
}
/**
 * Everything drawDecor reads, and nothing else. Nodes that differ only in their label, position,
 * opacity or an analytically drawn fill share one tile, so a thousand equal icons cost one.
 */
function decorKey(v: Vertex, margin: number) {
  const { style: s } = v;
  const complex = !isSimple(v.shape);
  const ports = s.port !== false && s.ports?.length ? s.ports : undefined;
  const key: unknown[] = [v.shape, v.w, v.h, margin, s.src ?? s.img, s.radius, s.clipPath];
  if (complex || isGradient(s.fill)) key.push(s.fill, s.fillOpacity);
  // The default port color and the outline that ports sit on follow the body's stroke.
  if (complex || ports) key.push(s.stroke, s.lineWidth);
  if (complex)
    key.push(s.strokeOpacity, s.halo && [s.haloLineWidth, s.haloStrokeOpacity, s.haloStroke], s.innerR);
  if (v.shape === 'donut') key.push(s.donutAttrs);
  if (s.icon !== false) {
    if (s.iconSrc) key.push(s.iconSrc, s.iconWidth, s.iconHeight);
    if (s.iconText) key.push(s.iconText, s.iconFill, s.iconFontSize, s.iconFontFamily, s.iconFontWeight);
  }
  if (ports) key.push(ports, s.portR, s.portFill, s.portStroke, s.portLineWidth);
  if (s.badge !== false && s.badges?.length) key.push(s.badges);
  // Conditional entries differ in number and type. Record which ones are present.
  const flags =
    (complex ? 1 : 0) |
    (isGradient(s.fill) ? 2 : 0) |
    (ports ? 4 : 0) |
    (s.icon !== false && s.iconSrc ? 8 : 0) |
    (s.icon !== false && s.iconText ? 16 : 0) |
    (s.badge !== false && s.badges?.length ? 32 : 0);
  key.push(flags);
  if (!s.parts?.length) return 'd' + JSON.stringify(key);
  key.push(s.parts);
  return 'd' + JSON.stringify(key, (name, value) => (name === 'innerHTML' ? undefined : value));
}
function lines(ctx: Ctx, text: string, width: number, wrap: boolean, max: number) {
  const result: string[] = [];
  let overflow = false;
  outer: for (const paragraph of text.split('\n')) {
    if (result.length >= max) {
      overflow = true;
      break;
    }
    if (ctx.measureText(paragraph).width <= width) {
      result.push(paragraph);
      continue;
    }
    let line = '';
    for (const char of paragraph) {
      if (line && ctx.measureText(line + char).width > width) {
        result.push(line);
        line = '';
        if (!wrap || result.length >= max) {
          overflow = true;
          break outer;
        }
      }
      line += char;
    }
    if (line) result.push(line);
  }
  if (overflow && result.length) {
    const last = Array.from(result.pop()!);
    while (last.length && ctx.measureText(last.join('') + '…').width > width) last.pop();
    result.push(last.join('') + '…');
  }
  return result;
}

export class Atlas {
  private pool = new TilePool();
  private measure = document.createElement('canvas').getContext('2d')!;
  private epoch = -1;
  private cursor = 0;
  private entries = new Map<Vertex | Link, Entry>();
  private texts = new Map<string, Text[]>();
  private textCount = 0;
  /** One string object per distinct key makes looking up its tile a pointer comparison. */
  private keys = new Map<string, string>();
  private candidates: Sprite[] = [];
  private lastView = '';
  private taken = new Occupancy();
  /** Screen box of each sprite in view, as minX, minY, maxX, maxY. */
  private boxes = new Float64Array(0);
  private warned = false;
  labels = 0;
  labelCandidates = 0;
  dropped = 0;

  constructor(private images: Images) {}
  clear() {
    this.pool.clear();
    this.candidates = [];
    this.entries.clear();
    this.texts.clear();
    this.textCount = 0;
    this.epoch = -1;
    this.lastView = '';
  }
  private tile(item: Sprite, index: Map<string, Tile>, scale: number): Tile | undefined {
    const { pool } = this;
    const fitted = Math.min(scale, (pool.size - 4) / Math.max(item.width, item.height));
    const w = Math.ceil(item.width * fitted),
      h = Math.ceil(item.height * fitted);
    const tile = pool.add(index, item.key, w, h);
    if (!tile) return;
    const { ctx } = tile.page;
    const x = tile.x + 1,
      y = tile.band.y + 1;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.scale(w / item.width, h / item.height);
    item.paint(ctx);
    ctx.restore();
    return tile;
  }
  private text(v: Vertex | Link): Text {
    const s = v.style,
      text = String(s.labelText);
    const fontSize = s.labelFontSize ?? 12;
    const weight = s.labelFontWeight || 400,
      family = s.labelFontFamily || 'sans-serif';
    const lineHeight = finite(s.labelLineHeight, fontSize * 1.25);
    const maxWidth =
      typeof s.labelMaxWidth === 'string'
        ? (parseFloat(s.labelMaxWidth) * (v.type === 'edge' ? 160 : v.w)) / 100
        : (s.labelMaxWidth ?? Infinity);
    const maxLines = s.labelMaxLines ?? Infinity;
    const [t, r, b, l] = padding(s.labelPadding ?? (s.labelBackground ? [2, 5] : 0));
    const background = !!s.labelBackground,
      bg = s.labelBackgroundFill || '#fff',
      fill = s.labelFill || '#27364c';
    const wrap = !!s.labelWordWrap;
    const typography: Typography = [
      fontSize,
      weight,
      family,
      lineHeight,
      maxWidth,
      maxLines,
      wrap,
      t,
      r,
      b,
      l,
      background,
      bg,
      fill,
    ];
    let known = this.texts.get(text);
    if (known) for (const it of known) if (equal(it.typography, typography)) return it;
    const font = weight + ' ' + fontSize + 'px ' + family;
    this.measure.font = font;
    const content = lines(this.measure, text, maxWidth, wrap, maxLines);
    const width = Math.ceil(
      Math.max(...content.map((str) => this.measure.measureText(str).width), 1) + l + r + 3,
    );
    const height = Math.ceil(Math.max(1, content.length) * lineHeight + t + b + 2);
    const result: Text = {
      typography,
      key: this.intern(
        JSON.stringify([content, font, width, height, lineHeight, l, r, t, b, background, bg, fill]),
      ),
      width,
      height,
      paint: (ctx) => {
        if (background) {
          round(ctx, -width / 2, -height / 2, width, height, 4);
          ctx.fillStyle = bg;
          ctx.fill();
        }
        ctx.fillStyle = fill;
        ctx.font = font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        content.forEach((str, i) =>
          ctx.fillText(str, (l - r) / 2, (i - (content.length - 1) / 2) * lineHeight + (t - b) / 2),
        );
      },
    };
    // One text in ever new styles, or ever new texts, must not grow without bound.
    if (++this.textCount > 2 * this.entries.size + 1000) {
      this.texts.clear();
      this.textCount = 1;
      known = undefined;
    }
    if (known && known.length < 32) known.push(result);
    else this.texts.set(text, [result]);
    return result;
  }
  private intern(key: string) {
    const known = this.keys.get(key);
    if (known !== undefined) return known;
    if (this.keys.size > 4 * this.entries.size + 1000) this.keys.clear();
    this.keys.set(key, key);
    return key;
  }
  private label(v: Vertex | Link, rank: number, radial?: Record<string, any>): Sprite {
    const s = v.style;
    const { key, width, height, paint } = this.text(v);
    let dx = s.labelOffsetX ?? 0,
      dy = s.labelOffsetY ?? 0,
      rotation = (finite(s.labelRotation) * Math.PI) / 180;
    if (v.type === 'edge') {
      const p = pathAt(
        v.path ?? simplePath(v),
        s.labelPlacement === 'start' ? 0.1 : s.labelPlacement === 'end' ? 0.9 : finite(s.labelPlacement, 0.5),
      );
      dx += p.x;
      dy += p.y;
      if (s.labelAutoRotate) rotation += p.angle + (Math.cos(p.angle) < 0 ? Math.PI : 0);
    } else if (radial) {
      const [cx, cy] = radial.center || [0, 0];
      const angle = Math.atan2(v.y - cy, v.x - cx);
      dx += (Math.cos(angle) * (v.w + width + 8)) / 2;
      dy += (Math.sin(angle) * (v.h + width + 8)) / 2;
      rotation += angle + (Math.cos(angle) < 0 ? Math.PI : 0);
    } else {
      const p = s.labelPlacement ?? (s.collapsed ? 'center' : 'bottom');
      if (typeof p === 'string' && p !== 'start' && p !== 'end') {
        const [a, b] = anchor(p, v.w + width + 4, v.h + height + 4);
        dx += a;
        dy += b;
      }
    }
    const c = Math.abs(Math.cos(rotation)),
      q = Math.abs(Math.sin(rotation));
    return {
      key,
      vertex: v.type === 'edge' ? undefined : v,
      rank,
      slot: v.type === 'edge' ? -1 : v.slot,
      dx,
      dy,
      width,
      height,
      rotation,
      boxWidth: c * width + q * height,
      boxHeight: q * width + c * height,
      opacity: finite(s.opacity, 1),
      label: true,
      priority: v.selected ? Infinity : finite(s.labelPriority, v.type === 'edge' ? -1 : 0),
      paint,
    };
  }
  private decor(v: Vertex, options: GraphOptions): Sprite | undefined {
    const s = v.style;
    if (
      isSimple(v.shape) &&
      !isGradient(s.fill) &&
      !s.src &&
      !s.img &&
      !s.badges?.length &&
      !s.iconText &&
      !s.iconSrc &&
      !s.parts?.length &&
      !s.ports?.length
    )
      return;
    const margin = Math.max(
      3,
      finite(s.lineWidth) + outerHalo(v) + 1,
      s.badges?.length ? 28 : 0,
      s.ports?.length ? portMargin(v) : 0,
    );
    return {
      key: this.intern(decorKey(v, margin)),
      vertex: v,
      rank: v.slot,
      slot: v.slot,
      dx: 0,
      dy: 0,
      width: v.w + margin * 2,
      height: v.h + margin * 2,
      boxWidth: v.w + margin * 2,
      boxHeight: v.h + margin * 2,
      opacity: finite(s.opacity, 1),
      rotation: 0,
      label: false,
      priority: Infinity,
      paint: (ctx) => drawDecor(ctx, v, this.images, options),
    };
  }
  /** Follow the scene. Returns whether any icon or label changed. */
  private collect(scene: Scene, options: GraphOptions) {
    const { spriteLog: log, spriteBase: base } = scene;
    const all = this.epoch !== scene.spriteEpoch || this.cursor < base;
    const end = base + log.length;
    if (!all && this.cursor === end) return false;
    const radial = findOption(options.transforms, 'place-radial-labels');
    const count = scene.vertices.size;
    const added: Sprite[] = [];
    let retain = all,
      removed = false;
    // Replace a sprite in place unless it has to move within the list.
    const swap = (old: Sprite | undefined, next: Sprite | undefined) => {
      if (old && next && old.priority === next.priority) return update(old, next);
      if (old) removed = old.removed = true;
      if (next) added.push(next);
      return next;
    };
    const visit = (item: Vertex | Link) => {
      let entry = this.entries.get(item);
      if (!entry) this.entries.set(item, (entry = {}));
      if (item.type !== 'edge') {
        const next = this.decor(item, options);
        if (entry.decor?.key !== next?.key) retain = true;
        entry.decor = swap(entry.decor, next);
      }
      const { label, labelText } = item.style;
      const next =
        label !== false && labelText != null && labelText !== ''
          ? this.label(item, item.type === 'edge' ? count + item.order : item.slot, radial)
          : undefined;
      this.labelCandidates += Number(!!next) - Number(!!entry.label);
      entry.label = swap(entry.label, next);
    };
    if (all) {
      this.candidates = [];
      this.entries.clear();
      this.labelCandidates = 0;
      for (const v of scene.vertices.values()) visit(v);
      for (const link of scene.links.values()) visit(link);
    } else for (const item of new Set(log.slice(this.cursor - base))) visit(item);
    if (removed) this.candidates = this.candidates.filter((item) => !item.removed);
    if (added.length) {
      for (const item of added) this.candidates.push(item);
      this.candidates.sort(before);
    }
    if (retain) this.images.retain(scene, options);
    this.epoch = scene.spriteEpoch;
    this.cursor = end;
    return true;
  }
  prepare(scene: Scene, camera: Camera, dpr: number, options: GraphOptions, moving = false) {
    const adapt = findOption(options.behaviors, 'auto-adapt-label');
    const optimize = moving && findOption(options.behaviors, 'optimize-viewport-transform');
    // Below half size one texel per unit still oversamples the screen at least twice.
    const scale =
      camera.zoom * dpr <= 0.5 ? 1 : clamp(Math.pow(2, Math.round(Math.log2(camera.zoom * dpr))), 2, 4);
    const size = clamp(Math.floor(options.atlasSize ?? 1024), 256, 4096),
      limit = clamp(options.maxAtlasPages ?? 8, 1, 64);
    const { pool } = this;
    if (size !== pool.size || limit < pool.pages.length) this.clear();
    pool.size = size;
    pool.limit = limit;
    const dirty = this.collect(scene, options);
    const dynamic = adapt || this.labelCandidates > (options.labelBudget ?? 2000) || this.dropped > 0;
    const key = [
      !!optimize,
      scene.origin,
      dynamic
        ? [
            camera.x,
            camera.y,
            camera.zoom,
            camera.rotation,
            camera.width,
            camera.height,
            scene.revision,
          ].join(',')
        : '',
    ].join(';');
    if (!dirty && this.lastView === key) return pool.pages;
    this.lastView = key;
    this.labels = 0;
    this.dropped = 0;
    const selected = this.select(camera, options, !!dynamic, adapt, optimize);
    const tiles = this.place(selected, scale);
    const [ox, oy] = scene.origin;
    const found = selected.map((item) => tiles.get(item.key));
    const counts = new Map<TilePage, [number, number]>(pool.pages.map((page) => [page, [0, 0]]));
    for (let i = 0; i < selected.length; i++) {
      const tile = found[i],
        { label } = selected[i];
      if (tile) counts.get(tile.page)![+label]++;
      else {
        this.dropped++;
        if (label) this.labels--;
      }
    }
    for (const [page, count] of counts) {
      page.icons.reset(count[0]);
      page.labels.reset(count[1]);
      count[0] = count[1] = 0;
    }
    for (let i = 0; i < selected.length; i++) {
      const tile = found[i],
        item = selected[i];
      if (!tile) continue;
      const count = counts.get(tile.page)!;
      const { data } = item.label ? tile.page.labels : tile.page.icons;
      const k = count[+item.label]++ * 12,
        fixed = item.slot < 0;
      data[k] = item.slot;
      data[k + 1] = fixed ? item.dx - ox : item.dx;
      data[k + 2] = fixed ? item.dy - oy : item.dy;
      data[k + 3] = item.rotation;
      data[k + 4] = item.width;
      data[k + 5] = item.height;
      data[k + 6] = item.opacity;
      data[k + 7] = 0;
      data[k + 8] = tile.uv[0];
      data[k + 9] = tile.uv[1];
      data[k + 10] = tile.uv[2];
      data[k + 11] = tile.uv[3];
    }
    if (this.dropped && !this.warned) {
      this.warned = true;
      console.warn(
        '[GL6] The sprite atlas is full: ' +
          this.dropped +
          ' icons or labels are not drawn. Raise maxAtlasPages or atlasSize, or lower labelBudget. ' +
          'See droppedSprites in getStats().',
      );
    }
    return pool.pages;
  }
  /** Sprites to draw: those in view, without labels that overlap or exceed the budget. */
  private select(
    camera: Camera,
    options: GraphOptions,
    dynamic: boolean,
    adapt?: Record<string, any>,
    optimize?: Record<string, any> | false,
  ) {
    const { candidates, taken } = this;
    const { x: cx, y: cy, zoom, width, height, angle } = camera;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const budget = options.labelBudget ?? 2000;
    const skipEdges = !!optimize && optimize.hideEdges !== false;
    const crowded = !!adapt && zoom < finite(adapt.minZoom, 0.15);
    if (this.boxes.length < candidates.length * 4) this.boxes = new Float64Array(candidates.length * 5);
    const { boxes } = this;
    let visible: Sprite[] = candidates,
      labelWidth = 0,
      labelHeight = 0,
      labels = 0;
    if (dynamic) {
      visible = [];
      for (const item of candidates) {
        const { vertex } = item;
        const wx = (vertex ? vertex.x : 0) + item.dx,
          wy = (vertex ? vertex.y : 0) + item.dy;
        // The same operations as in Camera.screen and box, without their arrays and objects.
        const x = cx + (c * wx - s * wy) * zoom,
          y = cy + (s * wx + c * wy) * zoom;
        const w = item.boxWidth * zoom,
          h = item.boxHeight * zoom;
        if (x + w / 2 < 0 || y + h / 2 < 0 || x - w / 2 > width || y - h / 2 > height) continue;
        const k = visible.length * 4;
        boxes[k] = x - w / 2;
        boxes[k + 1] = y - h / 2;
        boxes[k + 2] = x + w / 2;
        boxes[k + 3] = y + h / 2;
        if (item.label) {
          labels++;
          labelWidth += w;
          labelHeight += h;
        }
        visible.push(item);
      }
      if (adapt) taken.reset(width, height, labelWidth / labels || 1, labelHeight / labels || 1);
    }
    const selected: Sprite[] = [];
    for (let i = 0; i < visible.length; i++) {
      const item = visible[i];
      if (skipEdges && item.slot < 0) continue;
      if (item.label) {
        const forced = item.priority === Infinity;
        // Labels are sorted by priority. None of the remaining ones can be drawn.
        if (!forced && (optimize || crowded || this.labels >= budget)) break;
        if (dynamic && adapt) {
          const k = i * 4;
          if (!taken.claim(boxes[k], boxes[k + 1], boxes[k + 2], boxes[k + 3], forced)) continue;
        }
        this.labels++;
      }
      selected.push(item);
    }
    return selected;
  }
  /** Texels that the sprites need without any waste between them. */
  private area(selected: Sprite[], scale: number) {
    const seen = new Set<string>();
    let sum = 0;
    for (const { key, width, height } of selected) {
      if (seen.has(key)) continue;
      seen.add(key);
      sum += this.pool.cost(Math.ceil(width * scale), Math.ceil(height * scale));
    }
    return sum;
  }
  /** Give every selected sprite a tile, most important first, and return the tiles by key. */
  private place(selected: Sprite[], scale: number) {
    const { pool } = this;
    for (let attempt = 0; ; attempt++) {
      const index = pool.at(scale);
      const missing: number[] = [];
      pool.begin();
      // Mark what is already cached first. Only the rest may be evicted.
      for (let i = 0; i < selected.length; i++) {
        const tile = index.get(selected[i].key);
        if (!tile) missing.push(i);
        else if (tile.used !== pool.frame) {
          tile.used = pool.frame;
          tile.first = i;
        }
      }
      let last = selected.length - 1,
        full = false;
      for (const i of missing) {
        const item = selected[i];
        if (index.has(item.key)) continue;
        let tile = this.tile(item, index, scale);
        // Everything left is visible. Take the place of the least important sprites.
        while (!tile && last > i) {
          const victim = index.get(selected[last].key);
          if (victim && victim.first === last) {
            pool.release(victim);
            tile = this.tile(item, index, scale);
          }
          last--;
        }
        if (tile) tile.first = i;
        else full = true;
      }
      if (!full || attempt || !pool.repack(this.area(selected, scale))) return index;
    }
  }
  overall(scene: Scene, options: GraphOptions) {
    // Text and parts follow slots on the GPU. Compute their world-space bounds only for fit/export.
    if (this.collect(scene, options)) this.lastView = '';
    const bounds = { ...scene.bounds() };
    for (const item of this.candidates) {
      const { vertex } = item;
      const x = (vertex?.x ?? 0) + item.dx,
        y = (vertex?.y ?? 0) + item.dy;
      const c = Math.abs(Math.cos(item.rotation)),
        s = Math.abs(Math.sin(item.rotation));
      const w = (c * item.width + s * item.height) / 2,
        h = (s * item.width + c * item.height) / 2;
      bounds.minX = Math.min(bounds.minX, x - w);
      bounds.maxX = Math.max(bounds.maxX, x + w);
      bounds.minY = Math.min(bounds.minY, y - h);
      bounds.maxY = Math.max(bounds.maxY, y + h);
    }
    return bounds;
  }
  assertComplete() {
    if (this.dropped)
      fail('Atlas capacity exceeded. Increase atlasSize or maxAtlasPages, or reduce visible content.');
  }
}
