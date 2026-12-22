import type { Graph } from './graph.js';

export type ID = string;
export type State = string;
export type ElementType = 'node' | 'edge' | 'combo';
export type HierarchyKey = 'tree' | 'combo';
export type EdgeDirection = 'in' | 'out' | 'both';
export type Point = [number, number, number?];
/** Serializable camera pose, anchored at the viewport's center in world coordinates. */
export interface Viewport {
  center: Point;
  zoom: number;
  rotation: number;
}
export type Size = number | [number, number] | [number, number, number];
export type Padding = number | [number, number] | [number, number, number, number];
export type ArrowType =
  'default' | 'triangle' | 'simple' | 'vee' | 'circle' | 'rect' | 'diamond' | 'triangleRect';
export type Visibility = 'visible' | 'hidden';
export type Placement =
  | 'center'
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'left-top'
  | 'left-bottom'
  | 'right-top'
  | 'right-bottom'
  | 'top-left'
  | 'bottom-left'
  | 'top-right'
  | 'bottom-right';
export interface Port {
  key?: string;
  placement?: Placement | [number, number];
  r?: number;
  fill?: string;
  stroke?: string;
  lineWidth?: number;
  [key: string]: unknown;
}
export interface Badge {
  text?: string | number;
  placement?: Placement;
  offsetX?: number;
  offsetY?: number;
  fill?: string;
  backgroundFill?: string;
  fontSize?: number;
  [key: string]: unknown;
}
export interface HtmlContents {
  /** Strings render as text unless allowHTML is enabled. Use a DOM element for interactive content. */
  innerHTML?: string | HTMLElement;
  interactive?: boolean;
  dx?: number;
  dy?: number;
}
export interface Style extends HtmlContents {
  x?: number;
  y?: number;
  size?: Size;
  fill?: string;
  stroke?: string;
  radius?: number | number[];
  lineWidth?: number;
  opacity?: number;
  fillOpacity?: number;
  strokeOpacity?: number;
  lineDash?: number[];
  lineDashOffset?: number;
  visibility?: Visibility;
  zIndex?: number;
  pointerEvents?: string;
  cursor?: string;
  collapsed?: boolean;
  collapsedSize?: Size;
  padding?: Padding;
  draggable?: boolean;
  halo?: boolean;
  haloStroke?: string;
  haloLineWidth?: number;
  haloStrokeOpacity?: number;
  label?: boolean;
  labelText?: string | number;
  labelFill?: string;
  labelFontSize?: number;
  labelLineHeight?: number;
  labelFontFamily?: string;
  labelFontWeight?: number | string;
  labelPlacement?: Placement | 'start' | 'end' | number;
  labelOffsetX?: number;
  labelOffsetY?: number;
  labelBackground?: boolean;
  labelBackgroundFill?: string;
  labelPadding?: Padding;
  labelWordWrap?: boolean;
  labelMaxWidth?: number | string;
  labelMaxLines?: number;
  labelAutoRotate?: boolean;
  labelRotation?: number;
  labelPriority?: number;
  icon?: boolean;
  iconText?: string;
  iconSrc?: string;
  iconWidth?: number;
  iconHeight?: number;
  iconFill?: string;
  iconFontSize?: number;
  iconFontFamily?: string;
  iconFontWeight?: number | string;
  portLineWidth?: number;
  src?: string;
  img?: string;
  badge?: boolean;
  badges?: Badge[];
  port?: boolean;
  ports?: Port[];
  portR?: number;
  portFill?: string;
  portStroke?: string;
  donutAttrs?: Array<{ value: number; color?: string; [key: string]: unknown }>;
  innerR?: number | string;
  sourcePort?: string;
  targetPort?: string;
  startArrow?: boolean;
  endArrow?: boolean;
  startArrowType?: ArrowType;
  endArrowType?: ArrowType;
  startArrowSize?: Size;
  endArrowSize?: Size;
  controlPoints?: Point[];
  center?: Point;
  curveOffset?: number | number[];
  curvePosition?: number | number[];
  router?: { type: string; [key: string]: unknown } | boolean;
  loopPlacement?: Placement;
  loopDist?: number;
  increasedLineWidthForHitTesting?: number;
  /** Visible fraction of the edge, measured by arc length. */
  pathFraction?: number;
  parts?: Part[];
  /** Local SVG path clipping the node image, icon, and parts. */
  clipPath?: string;
  [key: string]: unknown;
}
export interface Part extends HtmlContents {
  key?: string;
  type:
    | 'circle'
    | 'rect'
    | 'image'
    | 'line'
    | 'polyline'
    | 'text'
    | 'label'
    | 'badge'
    | 'group'
    | 'ellipse'
    | 'polygon'
    | 'path'
    | 'html'
    | (string & {});
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  r?: number;
  radius?: number;
  fill?: string;
  stroke?: string;
  lineWidth?: number;
  text?: string;
  font?: string;
  align?: CanvasTextAlign;
  points?: Point[];
  path?: string;
  src?: string;
  children?: Part[];
}
interface Datum {
  type?: string;
  data?: Record<string, any>;
  style?: Style;
  states?: State[];
  [key: string]: unknown;
}
export interface NodeData extends Datum {
  id: ID;
  combo?: ID | null;
  children?: ID[];
  depth?: number;
}
export interface ComboData extends Datum {
  id: ID;
  combo?: ID | null;
}
export interface EdgeData extends Datum {
  id?: ID;
  source: ID;
  target: ID;
}
export type NodeLikeData = NodeData | ComboData;
export type EdgeRecord = EdgeData & { id: ID };
export type ElementDatum = NodeData | EdgeRecord | ComboData;
export interface GraphData {
  nodes?: NodeData[];
  edges?: EdgeData[];
  combos?: ComboData[];
}
export interface GraphSnapshot {
  nodes: NodeData[];
  edges: EdgeRecord[];
  combos: ComboData[];
}
export interface PartialGraphData {
  nodes?: NodeData[];
  edges?: ((Partial<EdgeData> & { id: ID }) | EdgeData)[];
  combos?: ComboData[];
}
export interface DataID {
  nodes?: ID[];
  edges?: ID[];
  combos?: ID[];
}
export type Updater<T, P = T> = T | ((prev: P) => T);
export type Mapper<T, R> = R | ((this: Graph, datum: T) => R);
export type StyleMap<T> =
  | ((this: Graph, datum: T) => Style)
  | {
      [K in keyof Style]?: Mapper<T, Style[K]>;
    };
export interface ElementOptions<T = ElementDatum> {
  type?: Mapper<T, string>;
  style?: StyleMap<T>;
  state?: Record<string, StyleMap<T>>;
  palette?: string | { type?: string; color?: string[] | string; field?: string | ((d: T) => string) };
  animation?: Record<string, unknown> | boolean;
}
export type NodeOptions = ElementOptions<NodeData>;
export type EdgeOptions = ElementOptions<EdgeRecord>;
export type ComboOptions = ElementOptions<ComboData>;
export interface Theme {
  background?: string;
  node?: ElementOptions<NodeData>;
  edge?: ElementOptions<EdgeRecord>;
  combo?: ElementOptions<ComboData>;
}
export type ThemeOptions = string | Theme;
export interface ExtensionOptions {
  type: string;
  key?: string;
  enable?: boolean | ((event: GraphEventData) => boolean);
  getContent?: (
    event: InputEventData,
    items: ElementDatum[],
  ) => string | Node | number | Promise<string | Node | number>;
  getItems?: (
    event?: InputEventData,
  ) => Array<{ name?: string; title?: string; value: string; disabled?: boolean }>;
  onClick?: (key: string, item?: any, target?: GraphEventData['target'], event?: GraphEventData) => void;
  onSelect?: (states: Record<ID, string[]>) => void;
  enableElements?: ElementType[];
  autoSnap?: boolean;
  onCreate?: (edge: EdgeData) => EdgeData | false | null | void;
  onFinish?: (edge: EdgeData) => void;
  nodeField?: string | ((node: NodeData) => string);
  getTime?: (datum: ElementDatum) => number;
  filter?: (datum: ElementDatum) => boolean;
  onChange?: (value: any) => void;
  format?: (n: number) => string;
  beforeAddCommand?: (command: { before: GraphSnapshot; after: GraphSnapshot }) => boolean | void;
  [key: string]: any;
}
export type ExtensionOption = string | ExtensionOptions;
export type Behaviors = ExtensionOption[];
export type Plugins = ExtensionOption[];
export type Transforms = ExtensionOption[];
export interface LayoutConfig {
  type: string;
  width?: number;
  height?: number;
  center?: Point;
  direction?: string;
  radial?: boolean;
  fixedRoot?: boolean;
  rankdir?: string;
  nodesep?: number;
  ranksep?: number;
  nodeSize?: number | [number, number] | ((node: NodeData) => Size);
  nodeSpacing?: number | ((node: NodeData) => number);
  iterations?: number;
  maxIteration?: number;
  enableWorker?: boolean;
  nodeFilter?: (node: NodeData) => boolean;
  getWidth?: (node: NodeData) => number;
  getHeight?: (node: NodeData) => number;
  getHGap?: (node: NodeData) => number;
  getVGap?: (node: NodeData) => number;
  preventOverlap?: boolean;
  innerLayout?: LayoutConfig | string;
  outerLayout?: LayoutConfig | string;
  comboSpacing?: number;
  comboPadding?: number;
  seed?: number;
  onTick?: (positions: LayoutResult) => void;
  [key: string]: any;
}
export type LayoutOptions = LayoutConfig | LayoutConfig[];
export interface LayoutResult {
  nodes: { id: ID; x: number; y: number }[];
  edges?: { id: ID; controlPoints: Point[] }[];
}
export interface AnimationOptions {
  duration?: number;
  easing?: string;
}
export type Animation = boolean | AnimationOptions;
export type ElementAnimationName =
  | 'fade'
  | 'path-in'
  | 'path-out'
  | 'translate'
  | 'node-collapse'
  | 'node-expand'
  | 'combo-collapse'
  | 'combo-expand';
export interface ElementAnimationOptions extends AnimationOptions {
  direction?: 'in' | 'out';
  offset?: Point;
  align?: boolean;
}
export interface FitViewOptions {
  when?: 'always' | 'overflow';
  direction?: 'x' | 'y' | 'both';
  padding?: Padding;
}
export interface GraphOptions {
  container?: string | HTMLElement;
  width?: number;
  height?: number;
  autoResize?: boolean;
  devicePixelRatio?: number;
  background?: string;
  cursor?: string;
  padding?: Padding;
  zoom?: number;
  rotation?: number;
  zoomRange?: [number, number];
  x?: number;
  y?: number;
  autoFit?: 'view' | 'center' | { type: 'view' | 'center'; options?: FitViewOptions; animation?: Animation };
  data?: GraphData;
  node?: NodeOptions;
  edge?: EdgeOptions;
  combo?: ComboOptions;
  theme?: ThemeOptions;
  transforms?: Transforms;
  behaviors?: Behaviors;
  plugins?: Plugins;
  layout?: LayoutOptions;
  animation?: Animation;
  strict?: boolean;
  labelBudget?: number;
  atlasSize?: number;
  maxAtlasPages?: number;
  maxDOMNodes?: number;
  /** Opt in only for trusted DOM strings. */
  allowHTML?: boolean;
  workerURL?: string | URL;
  /** Local implementations override global extensions for this graph. */
  extensions?: Partial<Record<ExtensionName, Record<string, unknown>>>;
}
export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}
export interface RenderBounds extends Bounds {
  min: [number, number, number];
  max: [number, number, number];
  center: [number, number, number];
  halfExtents: [number, number, number];
}
/** What an overlay may know about the camera while it paints. A snapshot that cannot move the graph. */
export interface OverlayCamera {
  readonly width: number;
  readonly height: number;
  readonly zoom: number;
  readonly rotation: number;
  /** Graph coordinates to CSS pixels on the canvas. */
  toScreen(point: Point): Point;
  /** CSS pixels on the canvas to graph coordinates. */
  toWorld(point: Point): Point;
}
/** Paint in CSS pixels. The canvas is cleared and its state restored around every call. */
export type OverlayPainter = (ctx: CanvasRenderingContext2D, camera: OverlayCamera) => void;
export interface OverlayOptions {
  /**
   * `under` and `over` are painted with the graph and included in exports. `live` lies on top,
   * can be redrawn without painting the graph, and is not exported. The default is `over`.
   */
  layer?: 'under' | 'over' | 'live';
}
export interface Overlay {
  /** Paint again in the next frame. Calls within one frame are merged. */
  redraw(): void;
  remove(): void;
}
export interface ExportOptions {
  mode?: 'viewport' | 'overall' | 'full';
  type?: 'image/png' | 'image/jpeg' | 'image/webp' | 'png' | 'jpeg' | 'webp';
  quality?: number;
  pixelRatio?: number;
  padding?: Padding;
  background?: string;
  maxPixels?: number;
  html?: 'omit' | 'error';
}
export interface Hit {
  id: ID;
  type: ElementType;
  part?: string;
  port?: string;
}
export interface GraphEventData {
  type: string;
  targetType: ElementType | 'canvas' | 'graph' | 'container';
  target: { id: ID; type: string };
  originalEvent?: Event;
  nativeEvent?: Event;
  canvas?: { x: number; y: number };
  viewport?: { x: number; y: number };
  client?: { x: number; y: number };
  part?: string;
  port?: string;
  data?: any;
  [key: string]: any;
}
export interface InputEventData extends GraphEventData {
  canvas: { x: number; y: number };
  viewport: { x: number; y: number };
  client: { x: number; y: number };
  originalEvent: PointerEvent | MouseEvent | WheelEvent;
}
export type IEvent = GraphEventData;
export type IPointerEvent = InputEventData;
export type IElementEvent = InputEventData;
export type ExtensionName =
  | 'node'
  | 'edge'
  | 'combo'
  | 'behavior'
  | 'plugin'
  | 'layout'
  | 'transform'
  | 'theme'
  | 'palette'
  | 'animation'
  | 'shape';
export interface PluginInstance {
  update?: (options: ExtensionOptions) => void;
  destroy?: () => void;
}
export type PluginFactory = (graph: Graph, options: ExtensionOptions) => PluginInstance | (() => void) | void;
export type HitTest = (local: Point, style: Style) => boolean | string;
export type NodeFactory = (
  datum: NodeData,
  style: Style,
  graph: Graph,
) => { type?: string; style?: Style; parts?: Part[]; hitTest?: HitTest };
export type EdgeFactory = (
  datum: EdgeRecord,
  style: Style,
  source: Point,
  target: Point,
  graph: Graph,
) => Point[];
export type LayoutFactory = (
  data: GraphSnapshot,
  config: LayoutConfig,
  signal: AbortSignal,
) => LayoutResult | Promise<LayoutResult>;
export type TransformFactory = (
  data: GraphSnapshot,
  options: ExtensionOptions,
  graph: Graph,
) => GraphSnapshot;
export interface GraphStats {
  nodes: number;
  edges: number;
  combos: number;
  labels: number;
  labelCandidates: number;
  drawCalls: number;
  uploadedBytes: number;
  bufferBytes: number;
  textureBytes: number;
  domMounted: number;
  domTotal: number;
  droppedSprites: number;
  /** Number of full relations and individual segments submitted in the last WebGL frame. */
  renderedEdges: number;
  renderedSegments: number;
  sceneMs: number;
  atlasMs: number;
  submitMs: number;
  overlayMs: number;
  frameMs: number;
  fullBuilds: number;
  partialUpdates: number;
  renderedFrames: number;
}
