import type { Bounds, FitViewOptions, Padding, Point } from '../types.js';
import { clamp, padding } from './util.js';

/** World to CSS pixels. x,y are the screen position of the canvas origin. */
export class Camera {
  x = 0;
  y = 0;
  zoom = 1;
  rotation = 0;
  range: [number, number] = [0.01, 100];
  constructor(
    public width: number,
    public height: number,
  ) {}
  // The public rotation describes the camera. Projected geometry rotates oppositely.
  get angle() {
    return (-this.rotation * Math.PI) / 180;
  }
  center(): Point {
    return [this.width / 2, this.height / 2];
  }
  world([x, y]: Point): Point {
    const c = Math.cos(this.angle),
      s = Math.sin(this.angle);
    const u = (x - this.x) / this.zoom,
      v = (y - this.y) / this.zoom;
    return [c * u + s * v, c * v - s * u];
  }
  screen([x, y]: Point): Point {
    const c = Math.cos(this.angle),
      s = Math.sin(this.angle);
    return [this.x + (c * x - s * y) * this.zoom, this.y + (s * x + c * y) * this.zoom];
  }
  anchor(world: Point, screen: Point) {
    const [x, y] = this.screen(world);
    this.x += screen[0] - x;
    this.y += screen[1] - y;
  }
  transform(zoom: number, rotation: number, origin = this.center()) {
    const p = this.world(origin);
    this.zoom = clamp(zoom, ...this.range);
    this.rotation = rotation;
    this.anchor(p, origin);
  }
  fit(bounds: Bounds, pad: Padding = 0, options: FitViewOptions = {}, centerOnly = false) {
    const [t, r, b, l] = padding(options.padding ?? pad);
    const dx = bounds.maxX - bounds.minX,
      dy = bounds.maxY - bounds.minY;
    const c = Math.abs(Math.cos(this.angle)),
      s = Math.abs(Math.sin(this.angle));
    const kx = (this.width - l - r) / Math.max(1, c * dx + s * dy);
    const ky = (this.height - t - b) / Math.max(1, c * dy + s * dx);
    const k = options.direction === 'x' ? kx : options.direction === 'y' ? ky : Math.min(kx, ky);
    if (!centerOnly && (options.when !== 'overflow' || k < this.zoom)) this.zoom = clamp(k, ...this.range);
    this.anchor(
      [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2],
      [(this.width + l - r) / 2, (this.height + t - b) / 2],
    );
  }
  clone() {
    return Object.assign(new Camera(this.width, this.height), this);
  }
}
