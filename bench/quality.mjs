import { PNG } from 'pngjs';
import { readFile } from 'node:fs/promises';
import { graphData } from './data.mjs';

/** Sanity checks on the original viewport image. Overlap can hide ink or create false positives.
 * This is not a substitute for the raw screenshots or a test of glyph accuracy. */
export async function checkImage(file, name) {
  const { data, width, height } = PNG.sync.read(await readFile(file));
  const ratio = width / 1920;
  const { nodes } = graphData(name, 'inline');
  const result = {
    nodes: nodes.length,
    centers: 0,
    unmatchedCenterIds: [],
    labelWindows: 0,
    darkWindows: 0,
    icons: 0,
    whiteCenters: 0,
    redBadges: 0,
    dimensions: [width, height],
  };
  const matches = (x, y, x1, y1, test, min = 1) => {
    let count = 0;
    const right = Math.min(width, Math.ceil(x1 * ratio)),
      bottom = Math.min(height, Math.ceil(y1 * ratio));
    for (let j = Math.max(0, Math.floor(y * ratio)); j < bottom; j++) {
      for (let i = Math.max(0, Math.floor(x * ratio)); i < right; i++) {
        const index = (j * width + i) * 4;
        if (test(data[index], data[index + 1], data[index + 2]) && ++count >= min) return true;
      }
    }
    return false;
  };
  const dark = (r, g, b) => r < 108 && g < 124 && b < 155;
  const white = (r, g, b) => r > 224 && g > 224 && b > 224;
  const red = (r, g, b) => r > 178 && g < 105 && b < 121;
  for (const { id, style: s } of nodes) {
    const { x, y, size } = s;
    const expected = parseInt(s.fill.slice(1), 16);
    const tolerance = 22;
    const fill = (r, g, b) =>
      Math.abs(r - (expected >> 16)) < tolerance &&
      Math.abs(g - ((expected >> 8) & 255)) < tolerance &&
      Math.abs(b - (expected & 255)) < tolerance;
    const radius = s.icon ? 6 : 1;
    if (matches(x - radius, y - radius, x + radius, y + radius, fill)) result.centers++;
    else result.unmatchedCenterIds.push(id);
    if (s.labelText) {
      result.labelWindows++;
      if (matches(x - 17, y + size / 2 + 1, x + 17, y + size / 2 + 20, dark, 4)) result.darkWindows++;
    }
    if (s.icon) {
      result.icons++;
      if (matches(x - 2, y - 2, x + 2, y + 2, white, 3)) result.whiteCenters++;
      if (matches(x + 4, y - 16, x + 19, y + 3, red, 6)) result.redBadges++;
    }
  }
  return result;
}
