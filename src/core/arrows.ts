import type { ArrowType } from '../types.js';

// The numeric codes are shared with the signed distance functions in edgeFragment.
const kinds: Record<ArrowType, number> = Object.freeze({
  default: 0,
  triangle: 0,
  simple: 1,
  vee: 2,
  circle: 3,
  rect: 4,
  diamond: 5,
  triangleRect: 6,
});

export function arrowCode(type?: ArrowType) {
  return type && Object.hasOwn(kinds, type) ? kinds[type] : 0;
}
export function isArrowType(type: string) {
  return Object.hasOwn(kinds, type);
}
