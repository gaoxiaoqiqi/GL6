import type {
  ExtensionName,
  GraphOptions,
  NodeFactory,
  EdgeFactory,
  LayoutFactory,
  Theme,
  PluginFactory,
  TransformFactory,
} from '../types.js';
import { fail } from './util.js';

export const ExtensionCategory = {
  NODE: 'node',
  EDGE: 'edge',
  COMBO: 'combo',
  THEME: 'theme',
  PALETTE: 'palette',
  LAYOUT: 'layout',
  BEHAVIOR: 'behavior',
  PLUGIN: 'plugin',
  ANIMATION: 'animation',
  TRANSFORM: 'transform',
  SHAPE: 'shape',
} as const;
interface Factories {
  node: NodeFactory;
  combo: NodeFactory;
  edge: EdgeFactory;
  layout: LayoutFactory;
  theme: Theme;
  palette: string[];
  behavior: PluginFactory;
  plugin: PluginFactory;
  transform: TransformFactory;
  animation: (fraction: number) => number;
  shape: (ctx: CanvasRenderingContext2D, part: unknown) => void;
}
const registry = new Map<ExtensionName, Map<string, unknown>>();
export function register<C extends ExtensionName>(category: C, name: string, factory: Factories[C]) {
  if (!name || !factory) fail('Missing extension name or implementation');
  let space = registry.get(category);
  if (!space) {
    space = new Map();
    registry.set(category, space);
  }
  space.set(name, factory);
}
export function getExtension<C extends ExtensionName>(
  category: C,
  name: string,
  options?: GraphOptions,
): Factories[C] | undefined {
  return (options?.extensions?.[category]?.[name] ?? registry.get(category)?.get(name)) as
    Factories[C] | undefined;
}
export function getExtensions<C extends ExtensionName>(category: C): Record<string, Factories[C]> {
  return Object.fromEntries(registry.get(category) || []) as Record<string, Factories[C]>;
}
export function unregister(category: ExtensionName, name: string) {
  return registry.get(category)?.delete(name) ?? false;
}
export const palettes: Record<string, string[]> = {
  tableau: [
    '#4e79a7',
    '#f28e2c',
    '#e15759',
    '#76b7b2',
    '#59a14f',
    '#edc949',
    '#af7aa1',
    '#ff9da7',
    '#9c755f',
    '#bab0ab',
  ],
  spectral: [
    '#9e0142',
    '#d53e4f',
    '#f46d43',
    '#fdae61',
    '#fee08b',
    '#ffffbf',
    '#e6f598',
    '#abdda4',
    '#66c2a5',
    '#3288bd',
    '#5e4fa2',
  ],
  blues: ['#eff3ff', '#c6dbef', '#9ecae1', '#6baed6', '#3182bd', '#08519c'],
  greens: ['#edf8e9', '#c7e9c0', '#a1d99b', '#74c476', '#31a354', '#006d2c'],
  oranges: ['#feedde', '#fdd0a2', '#fdae6b', '#fd8d3c', '#e6550d', '#a63603'],
};
for (const [name, colors] of Object.entries(palettes)) register('palette', name, colors);
