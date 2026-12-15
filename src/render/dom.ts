import type { ID, GraphOptions, HtmlContents, Part } from '../types.js';
import type { Camera } from '../core/camera.js';
import type { Vertex } from './geometry.js';
import { finite } from '../core/util.js';

interface Layer {
  root: HTMLDivElement;
  content?: string | HTMLElement;
  trusted?: boolean;
}
export class DOMNodes {
  private mounts = new Map<string, Layer>();
  total = 0;
  constructor(private host: HTMLElement) {}
  get size() {
    return this.mounts.size;
  }
  get(id: ID, part = '') {
    return this.mounts.get(JSON.stringify([id, part]))?.root;
  }
  paint(vertices: Set<Vertex>, camera: Camera, options: GraphOptions) {
    this.total = 0;
    if (!vertices.size && !this.mounts.size) return;
    const keep = new Set<string>();
    const limit = options.maxDOMNodes ?? 200;
    const zoom = camera.zoom,
      angle = camera.angle;
    const c = Math.abs(Math.cos(angle)),
      s = Math.abs(Math.sin(angle));
    const mount = (
      v: Vertex,
      k: string,
      item: HtmlContents,
      dx: number,
      dy: number,
      w: number,
      h: number,
    ) => {
      this.total++;
      if (keep.size >= limit) return;
      const [x, y] = camera.screen([v.x + dx + finite(item.dx), v.y + dy + finite(item.dy)]);
      const hw = (zoom * (c * w + s * h)) / 2,
        hh = (zoom * (s * w + c * h)) / 2;
      if (x + hw < 0 || y + hh < 0 || x - hw > camera.width || y - hh > camera.height) return;
      const key = JSON.stringify([v.id, k]);
      keep.add(key);
      let entry = this.mounts.get(key);
      if (!entry) {
        const root = this.host.ownerDocument.createElement('div');
        root.className = 'gl6-html';
        root.dataset.elementId = v.id;
        if (k) root.dataset.part = k;
        root.style.cssText =
          'position:absolute;left:0;top:0;transform-origin:50% 50%;overflow:hidden;z-index:1;box-sizing:border-box;';
        this.host.appendChild(root);
        entry = { root };
        this.mounts.set(key, entry);
      }
      const { root } = entry;
      if (entry.content !== item.innerHTML || entry.trusted !== options.allowHTML) {
        const value = (entry.content = item.innerHTML);
        entry.trusted = options.allowHTML;
        if (typeof value === 'string' && options.allowHTML) root.innerHTML = value;
        else if (typeof value === 'string' || value == null) root.textContent = value || '';
        else root.replaceChildren(value);
      }
      root.style.width = w + 'px';
      root.style.height = h + 'px';
      root.style.pointerEvents = item.interactive && v.style.pointerEvents !== 'none' ? 'auto' : 'none';
      root.style.opacity = String(finite(v.style.opacity, 1));
      root.style.transform =
        'translate(' + (x - w / 2) + 'px,' + (y - h / 2) + 'px) rotate(' + angle + 'rad) scale(' + zoom + ')';
    };
    const parts = (v: Vertex, list: Part[], dx = 0, dy = 0, prefix = '') => {
      for (let i = 0; i < list.length; i++) {
        const p = list[i],
          x = dx + finite(p.x),
          y = dy + finite(p.y);
        if (p.type === 'html') mount(v, p.key || prefix + i, p, x, y, p.width ?? v.w, p.height ?? v.h);
        else if (p.children) parts(v, p.children, x, y, prefix + i + '.');
      }
    };
    for (const v of vertices) {
      if (v.shape === 'html') mount(v, '', v.style, 0, 0, v.w, v.h);
      if (v.style.parts) parts(v, v.style.parts);
    }
    for (const [key, entry] of this.mounts)
      if (!keep.has(key)) {
        entry.root.remove();
        this.mounts.delete(key);
      }
  }
  destroy() {
    for (const entry of this.mounts.values()) entry.root.remove();
    this.mounts.clear();
  }
}
