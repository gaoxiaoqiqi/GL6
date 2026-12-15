import type { Graph } from '../graph.js';
import type { ExtensionOption, PluginFactory, PluginInstance } from '../types.js';
import { getExtension, register } from '../core/registry.js';
import { extKey, fail, option } from '../core/util.js';
import { contextmenu, fullscreen, legend, minimap, timebar, toolbar, tooltip } from './dom.js';
import { background, edgeFilterLens, fisheye, gridLine, hull, title, watermark } from './paint.js';
import { History } from './history.js';

const factories: Record<string, PluginFactory> = {
  tooltip,
  contextmenu,
  legend,
  fullscreen,
  minimap,
  toolbar,
  timebar,
  background,
  title,
  watermark,
  hull,
  'grid-line': gridLine,
  'bubble-sets': hull,
  'edge-filter-lens': edgeFilterLens,
  fisheye,
  history: (graph, cfg) => new History(graph, cfg),
  snapline: (graph) => ({
    get enabled() {
      return !!graph.surface;
    },
    destroy() {
      graph.surface?.drawFeedback();
    },
  }),
  'edge-bundling': (graph) => ({
    refresh: () => graph.refresh(),
    destroy() {
      graph.scene.invalidate();
    },
  }),
};
for (const [name, factory] of Object.entries(factories)) register('plugin', name, factory);
interface Installed {
  spec: ExtensionOption;
  instance: PluginInstance;
}
export class PluginManager {
  private plugins = new Map<string, Installed>();
  private behaviors = new Map<string, Installed>();
  constructor(private graph: Graph) {}
  install() {
    this.sync(this.plugins, this.graph.getPlugins(), 'plugin');
    this.sync(this.behaviors, this.graph.getBehaviors(), 'behavior');
  }
  private sync(current: Map<string, Installed>, items: ExtensionOption[], kind: 'behavior' | 'plugin') {
    const wanted = new Map<string, ExtensionOption>();
    for (const spec of items) {
      const cfg = option(spec),
        key = extKey(spec);
      if (cfg.enable === false) continue;
      if (wanted.has(key)) fail('Duplicate ' + kind + ' key: ' + key);
      wanted.set(key, spec);
    }
    for (const [key, item] of current) {
      const next = wanted.get(key);
      if (item.spec === next) continue;
      if (next && item.instance.update && option(next).type === option(item.spec).type) {
        item.instance.update(option(next));
        item.spec = next;
      } else {
        item.instance.destroy?.();
        current.delete(key);
      }
    }
    for (const [key, spec] of wanted) {
      if (current.has(key)) continue;
      const cfg = option(spec);
      const factory = getExtension(kind, cfg.type, this.graph.config);
      if (!factory) {
        if (kind === 'plugin') fail('Unknown plugin: ' + cfg.type);
        continue;
      }
      if (!this.graph.surface && factory === factories[cfg.type] && cfg.type !== 'history') continue;
      const obj = factory(this.graph, cfg);
      current.set(key, { spec, instance: typeof obj === 'function' ? { destroy: obj } : obj || {} });
    }
  }
  get(key: string) {
    return this.plugins.get(key)?.instance;
  }
  getByType(type: string) {
    for (const { spec, instance } of this.plugins.values()) if (option(spec).type === type) return instance;
  }
  destroy() {
    for (const collection of [this.behaviors, this.plugins]) {
      for (const { instance } of collection.values()) instance.destroy?.();
      collection.clear();
    }
  }
}
