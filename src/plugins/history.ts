import type { Graph } from '../graph.js';
import type { ExtensionOptions, GraphSnapshot, PluginInstance } from '../types.js';
import { copy } from '../core/model.js';
import { HistoryEvent } from '../core/events.js';
import { finite } from '../core/util.js';

interface Command {
  before: GraphSnapshot;
  after: GraphSnapshot;
}
// Keep immutable record sharing private. Only materialize a public snapshot
// when a consumer reads it, so checking stack length stays inexpensive.
function inspectCommand(command: Command): Command {
  function snapshot({ nodes, edges, combos }: GraphSnapshot) {
    return { nodes: nodes.map(copy), edges: edges.map(copy), combos: combos.map(copy) };
  }
  let before: GraphSnapshot | undefined;
  let after: GraphSnapshot | undefined;
  return {
    get before() {
      return (before ??= snapshot(command.before));
    },
    get after() {
      return (after ??= snapshot(command.after));
    },
  };
}
export class History implements PluginInstance {
  private past: Command[] = [];
  private future: Command[] = [];
  private before?: GraphSnapshot;
  private replaying = false;
  private batch = 0;
  private changed = false;
  private max: number;
  constructor(
    private graph: Graph,
    private config: ExtensionOptions,
  ) {
    this.max = Math.max(1, finite(config.maxStackSize, 50));
    graph.onInternal('beforedatachange', this.prepare).onInternal('datachange', this.record);
    graph.onInternal('batchstart', this.begin).onInternal('batchend', this.end);
    graph.onInternal('keydown', this.keyboard);
  }
  private keyboard = (e: { originalEvent: KeyboardEvent }) => {
    const k = e.originalEvent;
    if (this.config.keyboard === false || !k || !(k.metaKey || k.ctrlKey)) return;
    if (k.key.toLowerCase() === 'z') {
      k.preventDefault();
      if (k.shiftKey) void this.redo();
      else void this.undo();
    } else if (k.key.toLowerCase() === 'y') {
      k.preventDefault();
      void this.redo();
    }
  };
  private begin = () => {
    if (this.batch++ === 0) {
      this.changed = false;
      this.before = this.graph.model.snapshot(false);
    }
  };
  private end = (event: { data?: { cancelled?: boolean } }) => {
    if (!this.batch || --this.batch) return;
    if (this.changed && !event.data?.cancelled) this.push();
    this.before = undefined;
  };
  private prepare = () => {
    if (!this.batch && !this.replaying) this.before = this.graph.model.snapshot(false);
  };
  private record = () => {
    if (this.replaying || !this.before) return;
    if (this.batch) {
      this.changed = true;
      return;
    }
    this.push();
  };
  private push() {
    // Model records are replaced on change. Snapshots share immutable unchanged records.
    const command = { before: this.before!, after: this.graph.model.snapshot(false) };
    this.before = undefined;
    if (this.config.beforeAddCommand?.(inspectCommand(command)) === false) return;
    this.past.push(command);
    if (this.past.length > this.max) this.past.shift();
    this.future = [];
    this.notify(HistoryEvent.ADD);
  }
  private notify(name: string) {
    const data = { canUndo: this.canUndo(), canRedo: this.canRedo() };
    this.graph.emit(name, { data });
    this.graph.emit(HistoryEvent.CHANGE, { data });
  }
  canUndo() {
    return !!this.past.length;
  }
  canRedo() {
    return !!this.future.length;
  }
  private async replay(undo: boolean) {
    if (this.replaying || this.batch) return false;
    const from = undo ? this.past : this.future,
      to = undo ? this.future : this.past;
    const command = from.pop();
    if (!command) return false;
    this.replaying = true;
    try {
      this.graph.setData(undo ? command.before : command.after);
      to.push(command);
      await this.graph.draw();
      this.notify(undo ? HistoryEvent.UNDO : HistoryEvent.REDO);
      return true;
    } finally {
      this.replaying = false;
    }
  }
  undo() {
    return this.replay(true);
  }
  redo() {
    return this.replay(false);
  }
  clear() {
    this.past = [];
    this.future = [];
    this.before = undefined;
    this.notify(HistoryEvent.CLEAR);
  }
  getUndoStack() {
    return this.past.map(inspectCommand);
  }
  getRedoStack() {
    return this.future.map(inspectCommand);
  }
  destroy() {
    this.graph.off('beforedatachange', this.prepare).off('datachange', this.record);
    this.graph.off('batchstart', this.begin).off('batchend', this.end).off('keydown', this.keyboard);
    this.past = [];
    this.future = [];
    this.before = undefined;
  }
}
