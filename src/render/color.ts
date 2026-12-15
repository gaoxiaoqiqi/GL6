export type RGBA = [number, number, number, number];
export const isGradient = (value?: string) =>
  !!value && (value.startsWith('linear-gradient(') || value.startsWith('radial-gradient('));
const cache = new Map<string, RGBA>();
let probe: CanvasRenderingContext2D | undefined;
export function color(input: string | undefined, alpha = 1): RGBA {
  if (!input || input === 'none' || input === 'transparent') return [0, 0, 0, 0];
  let value = cache.get(input);
  if (!value) {
    let hex = input;
    if (typeof document === 'undefined' && !hex.startsWith('#')) return [0, 0, 0, alpha];
    if (!/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(hex)) {
      probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
      probe.fillStyle = '#000000';
      probe.fillStyle = input;
      hex = probe.fillStyle;
      if (!hex.startsWith('#')) {
        probe.clearRect(0, 0, 1, 1);
        probe.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
        value = [r / 255, g / 255, b / 255, a / 255];
      }
    }
    if (!value) {
      if (hex.length <= 5)
        hex =
          '#' +
          hex
            .slice(1)
            .split('')
            .map((x) => x + x)
            .join('');
      const n = parseInt(hex.slice(1, 7), 16);
      value = [
        (n >>> 16) / 255,
        ((n >> 8) & 255) / 255,
        (n & 255) / 255,
        hex.length === 9 ? parseInt(hex.slice(7), 16) / 255 : 1,
      ];
    }
    if (cache.size >= 8192) cache.clear();
    cache.set(input, value);
  }
  return alpha === 1 ? value : [value[0], value[1], value[2], value[3] * alpha];
}
