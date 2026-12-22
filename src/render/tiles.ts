import { Stream, type Page } from './device.js';

type Ctx = CanvasRenderingContext2D;
/** Part of a row that no tile covers. */
type Gap = [x: number, width: number];
/** A horizontal strip of a page. An empty band can be cut into rows of any height. */
interface Band {
  y: number;
  height: number;
  tiles: number;
  gaps: Gap[];
}
export interface TilePage extends Page {
  ctx: Ctx;
  bands: Band[];
}
export interface Tile {
  page: TilePage;
  uv: [number, number, number, number];
  /** The last frame that showed this tile. */
  used: number;
  /** Position of the first sprite in that frame that needs the tile. */
  first: number;
  key: string;
  index: Map<string, Tile>;
  band: Band;
  x: number;
  width: number;
}
const gutter = 2;
/** Rows are cut in steps, so that a freed slot fits the next text of a similar size. */
const step = 8;

/**
 * Fixed-size texture pages holding rasterized icons and labels.
 *
 * Tiles stay cached after they leave the view. When the pages are full, those that have not been
 * shown for the longest time make room, so a moving view uploads only what it newly reveals.
 */
export class TilePool {
  pages: TilePage[] = [];
  size = 1024;
  limit = 8;
  frame = 0;
  private scales = new Map<number, Map<string, Tile>>();
  private freed = false;
  /** Smallest request that failed in this frame since space was last released. */
  private failed?: [number, number];

  clear() {
    this.pages = [];
    this.scales.clear();
    this.freed = false;
    this.failed = undefined;
  }
  /** Tiles that this frame does not mark as used may be replaced from now on. */
  begin() {
    this.frame++;
    this.failed = undefined;
  }
  at(scale: number) {
    let index = this.scales.get(scale);
    if (!index) this.scales.set(scale, (index = new Map()));
    return index;
  }
  private row(height: number) {
    return Math.min(this.size, Math.ceil((height + gutter) / step) * step);
  }
  cost(width: number, height: number) {
    return (width + gutter) * this.row(height);
  }
  /** Reserve and clear a slot. Returns undefined when visible tiles fill all pages. */
  add(index: Map<string, Tile>, key: string, width: number, height: number): Tile | undefined {
    const w = width + gutter,
      h = this.row(height);
    if (this.failed && w >= this.failed[0] && h >= this.failed[1]) return;
    let slot = this.find(w, h);
    while (!slot && this.evict()) slot = this.find(w, h);
    if (!slot) {
      this.failed = this.failed ? [Math.min(w, this.failed[0]), Math.min(h, this.failed[1])] : [w, h];
      return;
    }
    const { page, band, x } = slot;
    const { size } = this,
      left = x + 1,
      top = band.y + 1;
    const tile: Tile = {
      page,
      band,
      x,
      width: w,
      key,
      index,
      used: this.frame,
      first: 0,
      uv: [left / size, top / size, (left + width) / size, (top + height) / size],
    };
    band.tiles++;
    index.set(key, tile);
    // Reused slots still hold the pixels of their previous owner, gutter included.
    page.ctx.clearRect(x, band.y, w, band.height);
    page.dirty.push([x, band.y, w, band.height]);
    return tile;
  }
  private find(w: number, h: number) {
    if (w > this.size || h > this.size) return;
    let empty: { page: TilePage; band: Band } | undefined;
    for (const page of this.pages) {
      for (const band of page.bands) {
        if (band.height < h) continue;
        if (!band.tiles) {
          if (!empty || band.height < empty.band.height) empty = { page, band };
          continue;
        }
        if (band.height > h * 1.5) continue;
        for (let i = 0; i < band.gaps.length; i++) {
          const gap = band.gaps[i];
          if (gap[1] < w) continue;
          const x = gap[0];
          gap[0] += w;
          gap[1] -= w;
          if (!gap[1]) band.gaps.splice(i, 1);
          return { page, band, x };
        }
      }
    }
    if (!empty) {
      if (this.pages.length >= this.limit) return;
      const page = this.page();
      empty = { page, band: page.bands[0] };
    }
    const { page, band } = empty;
    if (band.height > h) {
      const rest: Band = { y: band.y + h, height: band.height - h, tiles: 0, gaps: [] };
      page.bands.splice(page.bands.indexOf(band) + 1, 0, rest);
      band.height = h;
    }
    band.gaps = this.size > w ? [[w, this.size - w]] : [];
    return { page, band, x: 0 };
  }
  private page() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = this.size;
    const page: TilePage = {
      canvas,
      ctx: canvas.getContext('2d')!,
      bands: [{ y: 0, height: this.size, tiles: 0, gaps: [] }],
      changed: true,
      dirty: [],
      icons: new Stream(12),
      labels: new Stream(12),
    };
    this.pages.push(page);
    return page;
  }
  /** Release the older half of the tiles that the current frame does not show. */
  private evict() {
    const stale: Tile[] = [];
    for (const index of this.scales.values())
      for (const tile of index.values()) if (tile.used !== this.frame) stale.push(tile);
    if (!stale.length) return false;
    stale.sort((a, b) => a.used - b.used);
    stale.length = Math.max(Math.min(stale.length, 64), Math.ceil(stale.length / 2));
    for (const tile of stale) this.release(tile);
    return true;
  }
  release(tile: Tile) {
    const { band, page, x, width } = tile;
    tile.index.delete(tile.key);
    this.freed = true;
    this.failed = undefined;
    if (--band.tiles) {
      const { gaps } = band;
      let i = 0;
      while (i < gaps.length && gaps[i][0] < x) i++;
      gaps.splice(i, 0, [x, width]);
      if (i + 1 < gaps.length && x + width === gaps[i + 1][0]) {
        gaps[i][1] += gaps[i + 1][1];
        gaps.splice(i + 1, 1);
      }
      if (i && gaps[i - 1][0] + gaps[i - 1][1] === x) {
        gaps[i - 1][1] += gaps[i][1];
        gaps.splice(i, 1);
      }
      return;
    }
    band.gaps = [];
    const { bands } = page;
    let i = bands.indexOf(band);
    if (i && !bands[i - 1].tiles) {
      bands[i - 1].height += band.height;
      bands.splice(i--, 1);
    }
    if (i + 1 < bands.length && !bands[i + 1].tiles) {
      bands[i].height += bands[i + 1].height;
      bands.splice(i + 1, 1);
    }
  }
  /**
   * Slots released one by one can leave room that no single tile fits. Start over when the needed
   * area would fit then. Otherwise the pool is full of visible tiles and repacking gains nothing.
   */
  repack(needed: number) {
    if (!this.freed || needed > this.size * this.size * this.limit * 0.9) return false;
    this.clear();
    return true;
  }
}
