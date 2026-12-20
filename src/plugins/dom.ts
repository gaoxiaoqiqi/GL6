import type { Graph } from '../graph.js';
import type {
  ElementDatum,
  ExtensionOptions,
  GraphEventData,
  InputEventData,
  PluginFactory,
} from '../types.js';
import { clamp, finite } from '../core/util.js';

const panelStyle =
  'box-sizing:border-box;background:var(--gl6-panel,#fff);color:var(--gl6-ink,#243044);font:13px/1.45 system-ui,sans-serif;border:1px solid var(--gl6-line,#d8dee9);border-radius:8px;box-shadow:0 3px 10px #0f244218;';
function panel(graph: Graph, config: ExtensionOptions, defaultPosition: string) {
  const node = document.createElement('div');
  node.className = 'gl6-' + config.type;
  node.dataset.key = config.key ?? config.type;
  const parent = config.container
    ? typeof config.container === 'string'
      ? document.querySelector(config.container)
      : config.container
    : graph.surface!.root;
  const position = (config.position || defaultPosition) as string;
  const top = position.includes('bottom') ? 'bottom' : 'top',
    left = position.includes('right') ? 'right' : 'left';
  node.style.cssText = panelStyle + 'position:absolute;z-index:4;' + top + ':12px;' + left + ':12px;';
  if (config.container) node.style.position = 'relative';
  Object.assign(node.style, config.style);
  parent.appendChild(node);
  return node;
}
function control(text: string, label: string, cb: () => void) {
  const b = document.createElement('button');
  b.type = 'button';
  b.title = label;
  b.setAttribute('aria-label', label);
  b.textContent = text;
  b.style.cssText =
    'border:0;border-radius:5px;background:transparent;color:inherit;min-width:28px;min-height:28px;cursor:pointer;font:inherit;padding:5px 8px;text-align:left;';
  b.onmouseenter = () => (b.style.background = '#7789a322');
  b.onmouseleave = () => (b.style.background = 'transparent');
  b.onclick = cb;
  return b;
}
function at(node: HTMLElement, g: Graph, e: InputEventData, offset = 12) {
  const { x, y } = e.viewport,
    [w, h] = g.getSize();
  node.style.left = clamp(x + offset, 0, Math.max(0, w - node.offsetWidth - 4)) + 'px';
  node.style.top = clamp(y + offset, 0, Math.max(0, h - node.offsetHeight - 4)) + 'px';
}
function applies(options: ExtensionOptions, event: GraphEventData) {
  return typeof options.enable !== 'function' || options.enable(event);
}
export const tooltip: PluginFactory = (graph, config) => {
  const node = panel(graph, config, 'top-left');
  node.style.cssText +=
    'padding:7px 10px;pointer-events:none;z-index:8;max-width:320px;white-space:pre-wrap;overflow-wrap:anywhere;display:none;';
  node.setAttribute('role', 'tooltip');
  let token = 0;
  const hide = () => {
    token++;
    node.style.display = 'none';
  };
  const move = (e: InputEventData) => {
    if (node.style.display !== 'none') at(node, graph, e, config.offset ?? 12);
  };
  const show = async (e: InputEventData) => {
    // A listener that ran earlier for the same event may have removed the target.
    if (e.targetType === 'canvas' || !graph.model.index.get(e.target.id) || !applies(config, e)) {
      hide();
      return;
    }
    const n = ++token;
    const datum = graph.getElementData(e.target.id);
    const content = config.getContent
      ? await config.getContent(e, [datum])
      : (datum.data?.label ?? datum.style?.labelText ?? datum.id);
    if (token !== n) return;
    node.replaceChildren();
    if (content instanceof Node) node.appendChild(content);
    else node.textContent = String(content ?? '');
    node.style.display = 'block';
    move(e);
  };
  const trigger = config.trigger === 'click' ? 'click' : 'pointerenter';
  graph.onInternal(trigger, show).onInternal('dragstart', hide).onInternal('aftertransform', hide);
  if (trigger !== 'click') graph.onInternal('pointerleave', hide).onInternal('pointermove', move);
  return {
    hide,
    show,
    destroy() {
      hide();
      node.remove();
      graph
        .off(trigger, show)
        .off('dragstart', hide)
        .off('aftertransform', hide)
        .off('pointerleave', hide)
        .off('pointermove', move);
    },
  };
};
export const contextmenu: PluginFactory = (graph, config) => {
  const menu = panel(graph, config, 'top-left');
  menu.setAttribute('role', 'menu');
  menu.style.cssText += 'display:none;flex-direction:column;min-width:125px;padding:4px;z-index:10;';
  const hide = () => {
    menu.style.display = 'none';
  };
  const close = (e: Event) => {
    if (!menu.contains(e.target as Node)) hide();
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') hide();
  };
  const show = (e: InputEventData) => {
    if (!applies(config, e)) {
      hide();
      return;
    }
    const id = e.target.id;
    const items =
      config.getItems?.(e) ??
      config.items ??
      (e.targetType === 'canvas'
        ? [{ name: '适应画布', value: 'fit' }]
        : [
            { name: '定位元素', value: 'focus' },
            { name: '隐藏元素', value: 'hide' },
          ]);
    menu.replaceChildren();
    for (const item of items) {
      const b = control(
        String(item.name ?? item.label ?? item.value),
        String(item.name ?? item.value),
        () => {
          hide();
          if (config.onClick) config.onClick(item.value, item, e.target, e);
          else if (item.value === 'fit') void graph.fitView();
          // The menu can outlive its target while it is open.
          else if (!graph.model.index.get(id) || graph.getElementVisibility(id) !== 'visible') return;
          else if (item.value === 'focus') void graph.focusElement(id);
          else if (item.value === 'hide') void graph.hideElement(id);
        },
      );
      b.disabled = !!item.disabled;
      b.setAttribute('role', 'menuitem');
      menu.appendChild(b);
    }
    menu.style.display = 'flex';
    at(menu, graph, e, 0);
  };
  graph.onInternal('contextmenu', show).onInternal('aftertransform', hide);
  document.addEventListener('pointerdown', close, true);
  document.addEventListener('keydown', keys);
  return {
    hide,
    destroy() {
      menu.remove();
      graph.off('contextmenu', show).off('aftertransform', hide);
      document.removeEventListener('pointerdown', close, true);
      document.removeEventListener('keydown', keys);
    },
  };
};
export const fullscreen: PluginFactory = (graph, config) => {
  const root = graph.surface!.root;
  const request = () => root.requestFullscreen();
  const exit = () => (document.fullscreenElement === root ? document.exitFullscreen() : Promise.resolve());
  const toggle = () => (document.fullscreenElement === root ? exit() : request());
  let saved = graph.getSize(),
    active = false;
  const changed = () => {
    if (document.fullscreenElement === root) {
      saved = graph.getSize();
      active = true;
      graph.resize(window.innerWidth, window.innerHeight);
      config.onEnter?.();
    } else if (active) {
      active = false;
      graph.resize(...saved);
      config.onExit?.();
    }
  };
  const keydown = (e: GraphEventData) => {
    if (config.trigger && e.key === config.trigger) void toggle();
  };
  document.addEventListener('fullscreenchange', changed);
  graph.onInternal('keydown', keydown);
  return {
    request,
    exit,
    toggle,
    destroy() {
      document.removeEventListener('fullscreenchange', changed);
      graph.off('keydown', keydown);
      void exit();
    },
  };
};
export const toolbar: PluginFactory = (graph, config) => {
  const node = panel(graph, config, 'top-left');
  node.style.display = 'flex';
  node.style.padding = '3px';
  if (config.orientation === 'vertical') node.style.flexDirection = 'column';
  const icons: Record<string, string> = {
    'zoom-in': '+',
    'zoom-out': '−',
    'auto-fit': '⊡',
    reset: '1:1',
    undo: '↶',
    redo: '↷',
    fullscreen: '⛶',
  };
  const names: Record<string, string> = {
    'zoom-in': '放大',
    'zoom-out': '缩小',
    'auto-fit': '适应画布',
    reset: '原始缩放',
    undo: '撤销',
    redo: '重做',
    fullscreen: '全屏',
  };
  const handle = (key: string) => {
    if (config.onClick) return config.onClick(key);
    if (key === 'zoom-in') return graph.zoomBy(1.2);
    if (key === 'zoom-out') return graph.zoomBy(1 / 1.2);
    if (key === 'auto-fit' || key === 'fit-view') return graph.fitView();
    if (key === 'reset') return graph.zoomTo(1);
    if (key === 'undo' || key === 'redo') return graph[key]();
    if (key === 'fullscreen') {
      const root = graph.surface!.root;
      return document.fullscreenElement === root ? document.exitFullscreen() : root.requestFullscreen();
    }
  };
  const items = config.getItems?.() ?? config.items ?? ['zoom-in', 'zoom-out', 'auto-fit'];
  for (const it of items) {
    const value = typeof it === 'string' ? it : (it.value ?? it.id);
    const b = control(it.text ?? icons[value] ?? it.title ?? value, it.title ?? names[value] ?? value, () =>
      handle(value),
    );
    b.dataset.action = value;
    node.appendChild(b);
  }
  return {
    destroy() {
      node.remove();
    },
  };
};
export const legend: PluginFactory = (graph, config) => {
  const node = panel(graph, config, 'top-right');
  node.style.padding = '5px';
  const field = config.nodeField ?? config.field ?? 'category';
  const hidden = new Set<string>();
  const key = 'legend:' + (config.key || 'legend');
  const category = (id: string) => {
    const d = graph.model.nodes.get(id);
    return String(
      typeof field === 'function' ? field(d) : (d?.data?.[field] ?? d?.[field] ?? d?.type ?? 'node'),
    );
  };
  const draw = () => {
    const colors = new Map<string, string>();
    for (const n of graph.model.nodes.values()) {
      const name = category(n.id);
      if (!colors.has(name))
        colors.set(name, graph.scene.vertices.get(n.id)?.style.fill ?? n.style?.fill ?? '#6493e5');
    }
    node.replaceChildren();
    for (const [name, fill] of colors) {
      const b = control(name, name, () => toggle(name));
      const dot = document.createElement('span');
      dot.style.cssText = 'display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px;';
      dot.style.backgroundColor = fill;
      b.prepend(dot);
      b.style.opacity = hidden.has(name) ? '.45' : '1';
      b.setAttribute('aria-pressed', String(!hidden.has(name)));
      node.appendChild(b);
    }
  };
  const toggle = async (name: string) => {
    if (hidden.has(name)) hidden.delete(name);
    else hidden.add(name);
    await graph.setFilter(
      key,
      hidden.size ? (d, t) => t !== 'node' || !hidden.has(category(d.id)) : undefined,
    );
    config.onChange?.([...hidden]);
  };
  graph.onInternal('afterdraw', draw);
  if (graph.rendered) draw();
  return {
    toggle,
    destroy() {
      node.remove();
      graph.off('afterdraw', draw);
      graph.releaseFilter(key);
    },
  };
};
export const minimap: PluginFactory = (graph, config) => {
  const node = panel(graph, config, 'bottom-right');
  const [width, height] = config.size ?? [164, 108];
  const map = document.createElement('canvas');
  const ratio = window.devicePixelRatio || 1;
  map.width = width * ratio;
  map.height = height * ratio;
  map.style.cssText = 'display:block;cursor:crosshair;touch-action:none;';
  map.style.width = width + 'px';
  map.style.height = height + 'px';
  node.appendChild(map);
  const ctx = map.getContext('2d')!;
  let scale = 1,
    dx = 0,
    dy = 0;
  const draw = () => {
    const scene = graph.scene,
      b = scene.bounds();
    scale = Math.min(
      (width - 16) / Math.max(1, b.maxX - b.minX),
      (height - 16) / Math.max(1, b.maxY - b.minY),
    );
    dx = (width - scale * (b.minX + b.maxX)) / 2;
    dy = (height - scale * (b.minY + b.maxY)) / 2;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = config.fill || '#7291b4';
    for (const v of scene.vertices.values()) {
      if (v.type === 'combo') continue;
      const w = Math.max(2, v.w * scale),
        h = Math.max(2, v.h * scale);
      ctx.fillRect(dx + v.x * scale - w / 2, dy + v.y * scale - h / 2, w, h);
    }
    const [w, h] = graph.getSize();
    ctx.beginPath();
    for (const [x, y] of [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ]) {
      const p = graph.getCanvasByViewport([x, y]);
      ctx.lineTo(dx + p[0] * scale, dy + p[1] * scale);
    }
    ctx.closePath();
    ctx.fillStyle = '#468ee525';
    ctx.fill();
    ctx.strokeStyle = '#478ae0';
    ctx.stroke();
  };
  const go = (e: PointerEvent) => {
    const r = map.getBoundingClientRect();
    const p = graph.getViewportByCanvas([
      (e.clientX - r.left - dx) / scale,
      (e.clientY - r.top - dy) / scale,
    ]);
    const [cx, cy] = graph.getCanvasCenter();
    void graph.translateBy([cx - p[0], cy - p[1]]);
  };
  map.onpointerdown = (e) => {
    map.setPointerCapture(e.pointerId);
    go(e);
  };
  map.onpointermove = (e) => {
    if (map.hasPointerCapture(e.pointerId)) go(e);
  };
  const events = ['afterdraw', 'aftertransform', 'afterelementtranslate', 'aftersizechange', 'afterlayout'];
  for (const event of events) graph.onInternal(event, draw);
  if (graph.rendered) draw();
  return {
    destroy() {
      node.remove();
      for (const event of events) graph.off(event, draw);
    },
  };
};

export const timebar: PluginFactory = (graph, config) => {
  const node = panel(graph, config, 'bottom-left');
  node.style.cssText += 'display:flex;align-items:center;gap:8px;padding:4px 10px;';
  const key = 'timebar:' + (config.key ?? 'timebar');
  const time = (data: ElementDatum) => Number(config.getTime?.(data) ?? data.data?.[config.field ?? 'time']);
  const values = Array.from(graph.model.nodes.values(), time).filter(Number.isFinite);
  const lo = config.min ?? values.reduce((a, b) => Math.min(a, b), values[0] ?? 0);
  const hi = config.max ?? values.reduce((a, b) => Math.max(a, b), values[0] ?? 100);
  const slider = document.createElement('input'),
    label = document.createElement('output');
  slider.type = 'range';
  slider.min = String(lo);
  slider.max = String(hi);
  slider.step = String(config.step ?? 1);
  slider.value = String(hi);
  slider.setAttribute('aria-label', '时间范围');
  let timer: ReturnType<typeof setInterval> | undefined;
  const format = (v: number) => config.format?.(v) ?? String(v);
  label.textContent = format(hi);
  const filter = async (range: number | [number, number]) => {
    const [start, end] = Array.isArray(range) ? range : [lo, range];
    slider.value = String(end);
    label.textContent = format(end);
    await graph.setFilter(key, (item, kind) => {
      if (kind === 'combo') return true;
      const t = time(item);
      return !Number.isFinite(t) || (t >= start && t <= end);
    });
    config.onChange?.([start, end]);
  };
  const pause = () => {
    clearInterval(timer);
    timer = undefined;
    button.textContent = '▶';
  };
  const play = () => {
    pause();
    if (+slider.value >= hi) slider.value = String(lo);
    button.textContent = 'Ⅱ';
    timer = setInterval(
      () => {
        slider.stepUp();
        void filter(+slider.value);
        if (+slider.value >= hi) pause();
      },
      finite(config.interval, 400),
    );
  };
  const button = control('▶', '播放或暂停', () => (timer ? pause() : play()));
  slider.oninput = () => {
    pause();
    void filter(+slider.value);
  };
  node.append(button, slider, label);
  return {
    filter,
    play,
    pause,
    destroy() {
      pause();
      node.remove();
      graph.releaseFilter(key);
    },
  };
};
