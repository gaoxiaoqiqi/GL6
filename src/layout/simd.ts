// The inner loop of the radial layout visits every pair of nodes a thousand times. Two at a time it
// takes about half as long. IEEE 754 defines the result of each operation, and the terms are added
// one by one in the same order, so both versions return the same bits.

/** Assembled by scripts/simd.mjs. Run it after changing the kernel there. */
const source =
  'AGFzbQEAAAABDAFgCH9/f39/fHx/AAIIAQFtAW0CAAADAgEABwUBAWYAAAqgAgGdAgEIeyAF/RQhCCAG/RQhCQNAIA' +
  'D9AAMAIQogAf0AAwAhCyAIIAr98QEhDCAJIAv98QEhDSAMIAz98gEgDSAN/fIB/fAB/e8BIQ79DAAAAAAAAPA/AAAA' +
  'AAAA8D8gDv3zASAO/QwAAAAAAAAAAAAAAAAAAAAA/Uj9TiEOIAP9AAMAIAogAv0AAwAgDP3yASAO/fIB/fAB/fIBIQ' +
  'ogA/0AAwAgCyAC/QADACAN/fIBIA798gH98AH98gEhCyAPIAogC/0NAAECAwQFBgcQERITFBUWF/3wASAKIAv9DQgJ' +
  'CgsMDQ4PGBkaGxwdHh/98AEhDyABQRBqIQEgAkEQaiECIANBEGohAyAAQRBqIQAgACAESQ0ACyAHIA/9CwMACw==';

type Kernel = (
  xs: number,
  ys: number,
  wanted: number,
  weights: number,
  end: number,
  x: number,
  y: number,
  out: number,
) => void;
let module: WebAssembly.Module | null | undefined;

export interface Attraction {
  /** Length of a row in the matrices. */
  stride: number;
  xs: Float64Array;
  ys: Float64Array;
  /** Ideal distance and weight of each pair. A node has weight zero for itself. */
  wanted: Float64Array;
  weights: Float64Array;
  /** Results of the last call to pull. */
  sums: Float64Array;
  /** Weighted sum of the places that all nodes want node i at. */
  pull(i: number): void;
}

/** The same in plain JavaScript, for browsers or security policies without WebAssembly. */
function attract(
  i: number,
  xs: Float64Array,
  ys: Float64Array,
  wanted: Float64Array,
  weights: Float64Array,
  sums: Float64Array,
) {
  const n = xs.length,
    row = i * n;
  const x = xs[i],
    y = ys[i];
  let xm = 0,
    ym = 0;
  for (let j = 0; j < n; j++) {
    const ux = xs[j],
      uy = ys[j];
    const dx = x - ux,
      dy = y - uy;
    const gap = Math.sqrt(dx * dx + dy * dy);
    const reciprocal = gap === 0 ? 0 : 1 / gap;
    const d = wanted[row + j],
      w = weights[row + j];
    // The own weight is zero, so the node itself adds nothing.
    xm += w * (ux + d * dx * reciprocal);
    ym += w * (uy + d * dy * reciprocal);
  }
  sums[0] = xm;
  sums[1] = ym;
}

export function attraction(n: number, simd = true): Attraction {
  // Rows are padded to an even length. The extra entry has no weight.
  const stride = n + (n % 2);
  const sizes = [stride, stride, stride * n, stride * n, 2];
  try {
    if (simd && module === undefined) {
      module = null;
      module = new WebAssembly.Module(Uint8Array.from(atob(source), (c) => c.charCodeAt(0)));
    }
    if (simd && module) {
      const bytes = sizes.reduce((a, b) => a + b, 0) * 8;
      const memory = new WebAssembly.Memory({ initial: Math.ceil(bytes / 65536) });
      const kernel = new WebAssembly.Instance(module, { m: { m: memory } }).exports.f as Kernel;
      let offset = 0;
      const [xs, ys, wanted, weights, sums] = sizes.map((size) => {
        const view = new Float64Array(memory.buffer, offset, size);
        offset += size * 8;
        return view;
      });
      const row = stride * 8;
      const pull = (i: number) =>
        kernel(
          xs.byteOffset,
          ys.byteOffset,
          wanted.byteOffset + i * row,
          weights.byteOffset + i * row,
          xs.byteOffset + row,
          xs[i],
          ys[i],
          sums.byteOffset,
        );
      return { stride, xs, ys, wanted, weights, sums, pull };
    }
  } catch {
    // Not available here. Continue without it.
  }
  const [xs, ys, wanted, weights, sums] = sizes.map((size) => new Float64Array(size));
  return {
    stride,
    xs,
    ys,
    wanted,
    weights,
    sums,
    pull: (i) => attract(i, xs, ys, wanted, weights, sums),
  };
}
