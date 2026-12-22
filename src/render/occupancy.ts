/**
 * Screen areas taken by labels, in a uniform grid.
 *
 * Labels are small and at most a few thousand, all inserted and queried once per frame. A flat grid
 * answers exactly like a search tree there and does not have to be balanced.
 */
export class Occupancy {
  private heads = new Int32Array(0);
  /** Pairs of rectangle and next pair, linked per cell. */
  private links = new Int32Array(1024);
  private used = 0;
  private rects: number[] = [];
  private columns = 1;
  private rows = 1;
  private x = 1;
  private y = 1;

  /** Start over with cells of about the given size. */
  reset(width: number, height: number, cellWidth: number, cellHeight: number) {
    this.columns = Math.min(512, Math.max(1, Math.ceil(width / Math.max(4, cellWidth))));
    this.rows = Math.min(512, Math.max(1, Math.ceil(height / Math.max(4, cellHeight))));
    this.x = this.columns / Math.max(1, width);
    this.y = this.rows / Math.max(1, height);
    const size = this.columns * this.rows;
    if (this.heads.length < size) this.heads = new Int32Array(size);
    this.heads.fill(-1, 0, size);
    this.used = 0;
    this.rects.length = 0;
  }
  /** Areas outside of the screen count for the nearest cell, so overlaps there are found too. */
  private cell(value: number, scale: number, count: number) {
    return Math.min(count - 1, Math.max(0, Math.floor(value * scale) || 0));
  }
  /** Take an area. Unless forced, this fails when it touches one that is already taken. */
  claim(minX: number, minY: number, maxX: number, maxY: number, force: boolean) {
    const { heads, rects, columns } = this;
    const left = this.cell(minX, this.x, columns),
      right = this.cell(maxX, this.x, columns),
      top = this.cell(minY, this.y, this.rows),
      bottom = this.cell(maxY, this.y, this.rows);
    if (!force)
      for (let row = top; row <= bottom; row++)
        for (let column = left; column <= right; column++)
          for (let at = heads[row * columns + column]; at >= 0; at = this.links[at + 1]) {
            const k = this.links[at];
            if (rects[k] <= maxX && rects[k + 1] <= maxY && rects[k + 2] >= minX && rects[k + 3] >= minY)
              return false;
          }
    const index = rects.length;
    rects.push(minX, minY, maxX, maxY);
    const end = this.used + 2 * (right - left + 1) * (bottom - top + 1);
    if (end > this.links.length) {
      const grown = new Int32Array(Math.max(end, this.links.length * 2));
      grown.set(this.links);
      this.links = grown;
    }
    for (let row = top; row <= bottom; row++)
      for (let column = left; column <= right; column++) {
        const cell = row * columns + column;
        this.links[this.used] = index;
        this.links[this.used + 1] = heads[cell];
        heads[cell] = this.used;
        this.used += 2;
      }
    return true;
  }
}
