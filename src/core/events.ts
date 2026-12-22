import type { GraphEventData } from '../types.js';
const pointer = {
  CLICK: 'click',
  DBLCLICK: 'dblclick',
  POINTER_OVER: 'pointerover',
  POINTER_LEAVE: 'pointerleave',
  POINTER_ENTER: 'pointerenter',
  POINTER_MOVE: 'pointermove',
  POINTER_OUT: 'pointerout',
  POINTER_DOWN: 'pointerdown',
  POINTER_UP: 'pointerup',
  CONTEXT_MENU: 'contextmenu',
  DRAG_START: 'dragstart',
  DRAG: 'drag',
  DRAG_END: 'dragend',
  DRAG_ENTER: 'dragenter',
  DRAG_OVER: 'dragover',
  DRAG_LEAVE: 'dragleave',
  DROP: 'drop',
  KEY_DOWN: 'keydown',
  KEY_UP: 'keyup',
  WHEEL: 'wheel',
  PINCH: 'pinch',
} as const;
const namespaced = (type: string) =>
  Object.fromEntries(Object.entries(pointer).map(([k, v]) => [k, type + ':' + v])) as Record<
    keyof typeof pointer,
    string
  >;
export const CommonEvent = pointer,
  NodeEvent = namespaced('node'),
  EdgeEvent = namespaced('edge'),
  ComboEvent = namespaced('combo'),
  CanvasEvent = namespaced('canvas'),
  ContainerEvent = namespaced('container');
export const GraphEvent = {
  BEFORE_CANVAS_INIT: 'beforecanvasinit',
  AFTER_CANVAS_INIT: 'aftercanvasinit',
  BEFORE_SIZE_CHANGE: 'beforesizechange',
  AFTER_SIZE_CHANGE: 'aftersizechange',
  BEFORE_ELEMENT_CREATE: 'beforeelementcreate',
  AFTER_ELEMENT_CREATE: 'afterelementcreate',
  BEFORE_ELEMENT_UPDATE: 'beforeelementupdate',
  AFTER_ELEMENT_UPDATE: 'afterelementupdate',
  BEFORE_ELEMENT_DESTROY: 'beforeelementdestroy',
  AFTER_ELEMENT_DESTROY: 'afterelementdestroy',
  BEFORE_ELEMENT_TRANSLATE: 'beforeelementtranslate',
  AFTER_ELEMENT_TRANSLATE: 'afterelementtranslate',
  BEFORE_RENDER: 'beforerender',
  AFTER_RENDER: 'afterrender',
  BEFORE_DRAW: 'beforedraw',
  AFTER_DRAW: 'afterdraw',
  BEFORE_TRANSFORM: 'beforetransform',
  AFTER_TRANSFORM: 'aftertransform',
  VIEWPORT_CHANGE: 'viewportchange',
  BEFORE_LAYOUT: 'beforelayout',
  AFTER_LAYOUT: 'afterlayout',
  BEFORE_STAGE_LAYOUT: 'beforestagelayout',
  AFTER_STAGE_LAYOUT: 'afterstagelayout',
  BEFORE_ANIMATE: 'beforeanimate',
  AFTER_ANIMATE: 'afteranimate',
  BATCH_START: 'batchstart',
  BATCH_END: 'batchend',
  BEFORE_DESTROY: 'beforedestroy',
  AFTER_DESTROY: 'afterdestroy',
  DATA_CHANGE: 'datachange',
  CONTEXT_LOST: 'contextlost',
  CONTEXT_RESTORED: 'contextrestored',
} as const;
export const HistoryEvent = {
  UNDO: 'history:undo',
  REDO: 'history:redo',
  CHANGE: 'history:change',
  CLEAR: 'history:clear',
  ADD: 'history:add',
} as const;

type Listener = (e: any) => void;
export class Emitter {
  private listeners = new Map<string, Map<Listener, 'once' | 'regular' | 'internal'>>();
  private subscribe(name: string, callback: Listener, kind: 'once' | 'regular' | 'internal') {
    let group = this.listeners.get(name);
    if (!group) {
      group = new Map();
      this.listeners.set(name, group);
    }
    group.set(callback, kind);
    return this;
  }
  on<T = GraphEventData>(name: string, callback: (event: T) => void, once = false) {
    return this.subscribe(name, callback, once ? 'once' : 'regular');
  }
  once<T = GraphEventData>(name: string, callback: (event: T) => void) {
    return this.on(name, callback, true);
  }
  /** @internal Built-ins must survive consumers clearing their own subscriptions. */
  onInternal<T = GraphEventData>(name: string, callback: (event: T) => void) {
    return this.subscribe(name, callback, 'internal');
  }
  off(name?: string, callback?: Listener) {
    const remove = (key: string) => {
      const group = this.listeners.get(key);
      if (!group) return;
      if (callback) group.delete(callback);
      else for (const [fn, kind] of group) if (kind !== 'internal') group.delete(fn);
      if (!group.size) this.listeners.delete(key);
    };
    if (name === undefined) for (const key of this.listeners.keys()) remove(key);
    else remove(name);
    return this;
  }
  protected clearListeners() {
    this.listeners.clear();
  }
  hasListener(name: string) {
    return !!this.listeners.get(name)?.size;
  }
  emit(name: string, event?: Partial<GraphEventData>) {
    const group = this.listeners.get(name);
    if (group?.size) {
      const data = { targetType: 'graph', target: { id: 'graph', type: 'graph' }, ...event, type: name };
      for (const [fn, kind] of [...group]) {
        if (kind === 'once') group.delete(fn);
        fn.call(this, data);
      }
    }
    return this;
  }
}
