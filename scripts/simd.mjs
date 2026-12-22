// Assembles the SIMD kernel of the radial layout and prints it as base64 for src/layout/simd.ts.
// The kernel is small enough to spell out here, which saves a WebAssembly toolchain.
const [i32, f64, v128] = [0x7f, 0x7c, 0x7b];
const uint = (n) => (n < 128 ? [n] : [(n & 127) | 128, ...uint(n >> 7)]);
const section = (id, bytes) => [id, ...uint(bytes.length), ...bytes];
const simd = (code) => [0xfd, ...uint(code)];
const get = (i) => [0x20, i],
  set = (i) => [0x21, i];
const load = [...simd(0x00), 3, 0],
  store = [...simd(0x0b), 3, 0];
const splat = simd(0x14),
  notEqual = simd(0x48),
  and = simd(0x4e),
  sqrt = simd(0xef),
  add = simd(0xf0),
  subtract = simd(0xf1),
  multiply = simd(0xf2),
  divide = simd(0xf3);
const shuffle = (lanes) => [
  ...simd(0x0d),
  ...lanes.flatMap((l) => Array.from({ length: 8 }, (_, i) => l * 8 + i)),
];
const zero = [...simd(0x0c), ...new Array(16).fill(0)];
const one = [...simd(0x0c), ...new Uint8Array(new Float64Array([1, 1]).buffer)];

// attract(xs, ys, wanted, weights, end, x, y, out). Addresses in bytes, "end" is the end of xs.
const [xs, ys, wanted, weights, end, x, y, out] = [0, 1, 2, 3, 4, 5, 6, 7];
const [px, py, ux, uy, dx, dy, r, sum] = [8, 9, 10, 11, 12, 13, 14, 15];
const step = (pointer) => [...get(pointer), 0x41, 16, 0x6a, ...set(pointer)];
/** weight * (place + wanted * difference * reciprocal) */
const term = (place, difference) => [
  ...get(weights),
  ...load,
  ...get(place),
  ...get(wanted),
  ...load,
  ...get(difference),
  ...multiply,
  ...get(r),
  ...multiply,
  ...add,
  ...multiply,
];
const body = [
  ...[...get(x), ...splat, ...set(px), ...get(y), ...splat, ...set(py)],
  ...[0x03, 0x40], // loop
  ...[...get(xs), ...load, ...set(ux), ...get(ys), ...load, ...set(uy)],
  ...[...get(px), ...get(ux), ...subtract, ...set(dx), ...get(py), ...get(uy), ...subtract, ...set(dy)],
  ...[...get(dx), ...get(dx), ...multiply, ...get(dy), ...get(dy), ...multiply, ...add, ...sqrt, ...set(r)],
  // The reciprocal distance, or zero where nodes coincide.
  ...[...one, ...get(r), ...divide, ...get(r), ...zero, ...notEqual, ...and, ...set(r)],
  ...[...term(ux, dx), ...set(ux), ...term(uy, dy), ...set(uy)],
  // Add one node after the other, exactly like a scalar loop.
  ...[...get(sum), ...get(ux), ...get(uy), ...shuffle([0, 2]), ...add],
  ...[...get(ux), ...get(uy), ...shuffle([1, 3]), ...add, ...set(sum)],
  ...[...step(ys), ...step(wanted), ...step(weights), ...step(xs)],
  ...[...get(xs), ...get(end), 0x49, 0x0d, 0, 0x0b], // while xs < end
  ...[...get(out), ...get(sum), ...store],
  0x0b,
];
const name = (s) => [s.length, ...Buffer.from(s)];
const code = [1, 8, v128, ...body];
const module = Buffer.from([
  ...[0, 0x61, 0x73, 0x6d, 1, 0, 0, 0],
  ...section(1, [1, 0x60, 8, i32, i32, i32, i32, i32, f64, f64, i32, 0]),
  ...section(2, [1, ...name('m'), ...name('m'), 2, 0, 0]),
  ...section(3, [1, 0]),
  ...section(7, [1, ...name('f'), 0, 0]),
  ...section(10, [1, ...uint(code.length), ...code]),
]);
if (!WebAssembly.validate(module)) throw new Error('Invalid module');
console.log(module.toString('base64'));
