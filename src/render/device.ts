import type { Point } from '../types.js';
import { Camera } from '../core/camera.js';
import { fail } from '../core/util.js';
import { color } from './color.js';
import {
  nodeVertex,
  nodeFragment,
  edgeVertex,
  edgeFragment,
  type EdgeVariant,
  spriteVertex,
  spriteFragment,
} from './shaders.js';

/** A packed stream of instances. Dirty intervals refer to rows, not bytes. */
export class Stream {
  data = new Float32Array(0);
  count = 0;
  private ranges: [number, number][] = [];
  private complete = false;
  first = Infinity;
  last = 0;
  constructor(readonly width: number) {}
  reset(count: number, align = 1) {
    const size = Math.ceil(count / align) * align * this.width;
    if (this.data.length < size || this.data.length > Math.max(1024, size * 4))
      this.data = new Float32Array(size);
    this.count = count;
    this.first = 0;
    this.last = count;
    this.ranges.length = 0;
    this.complete = true;
  }
  mark(index: number, count = 1) {
    // Keep sparse changes separate. Long, dense edits fall back to a single sub-upload.
    if (this.complete) return;
    if (this.ranges.length < 512) this.ranges.push([index, index + count]);
    this.first = Math.min(index, this.first);
    this.last = Math.max(index + count, this.last);
  }
  intervals() {
    if (!this.ranges.length || this.ranges.length >= 512 || this.last - this.first < 64 || this.complete)
      return [[this.first, this.last]];
    const ranges = this.ranges.sort((a, b) => a[0] - b[0]);
    const merged: number[][] = [];
    for (const [start, end] of ranges) {
      const last = merged.at(-1);
      if (last && start - last[1] < 16) last[1] = Math.max(last[1], end);
      else merged.push([start, end]);
    }
    return merged.length > 64 ? [[this.first, this.last]] : merged;
  }
  clean() {
    this.first = Infinity;
    this.last = 0;
    this.ranges.length = 0;
    this.complete = false;
  }
}
// Use the simplest fragment program that covers the entire edge batch.
// An incremental write can promote it. A full rebuild can also demote it.
export class EdgeStream extends Stream {
  variant: EdgeVariant = 'line';
  constructor() {
    super(20);
  }
  override reset(count: number) {
    super.reset(count);
    this.variant = 'line';
  }
}
export interface Page {
  canvas: HTMLCanvasElement;
  /** The whole canvas has to be uploaded. */
  changed: boolean;
  /** Otherwise only these areas, as x, y, width and height. */
  dirty: [number, number, number, number][];
  /** Labels of all pages are drawn after the icons of all pages. */
  icons: Stream;
  labels: Stream;
}
export interface RenderList {
  origin: Point;
  positions: Stream;
  nodes: Stream;
  combos: Stream;
  edges: EdgeStream;
  pages: Page[];
}
type GL = WebGL2RenderingContext;
class Program {
  program: WebGLProgram;
  private camera: WebGLUniformLocation | null;
  private viewport: WebGLUniformLocation | null;
  private pixelRatio: WebGLUniformLocation | null;
  constructor(
    private gl: GL,
    vertex: string,
    fragment: string,
  ) {
    const program = (this.program = gl.createProgram()!);
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        fail('Shader compilation: ' + gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      fail('WebGL link: ' + gl.getProgramInfoLog(program));
    gl.useProgram(program);
    this.camera = gl.getUniformLocation(program, 'uCamera');
    this.viewport = gl.getUniformLocation(program, 'uViewport');
    this.pixelRatio = gl.getUniformLocation(program, 'uDpr');
    gl.uniform1i(gl.getUniformLocation(program, 'uPositions'), 0);
    gl.uniform1i(gl.getUniformLocation(program, 'uAtlas'), 1);
  }
  activate(camera: Camera, dpr: number) {
    const gl = this.gl;
    gl.useProgram(this.program);
    gl.uniform4f(this.camera, camera.x, camera.y, camera.zoom, camera.angle);
    gl.uniform2f(this.viewport, camera.width, camera.height);
    gl.uniform1f(this.pixelRatio, dpr);
  }
  destroy() {
    this.gl.deleteProgram(this.program);
  }
}
class VertexBuffer {
  vao: WebGLVertexArrayObject;
  buffer: WebGLBuffer;
  size = 0;
  constructor(
    private gl: GL,
    width: number,
  ) {
    this.vao = gl.createVertexArray()!;
    this.buffer = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    for (let k = 0; k < width / 4; k++) {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribPointer(k, 4, gl.FLOAT, false, width * 4, k * 16);
      gl.vertexAttribDivisor(k, 1);
    }
    gl.bindVertexArray(null);
  }
  draw(stream: Stream) {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    let bytes = 0;
    if (this.size !== stream.data.byteLength) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, stream.data, gl.DYNAMIC_DRAW);
      this.size = bytes = stream.data.byteLength;
    } else if (stream.last > stream.first) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      for (const [a, b] of stream.intervals()) {
        const start = a * stream.width;
        const length = (b - a) * stream.width;
        gl.bufferSubData(gl.ARRAY_BUFFER, start * 4, stream.data, start, length);
        bytes += length * 4;
      }
    }
    stream.clean();
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, stream.count);
    return bytes;
  }
  destroy() {
    this.gl.deleteVertexArray(this.vao);
    this.gl.deleteBuffer(this.buffer);
  }
}
export class Device {
  readonly gl: GL;
  readonly maxTextureSize: number;
  private node: Program;
  private edgePrograms = new Map<EdgeVariant, Program>();
  private sprite: Program;
  private positions: WebGLTexture;
  private rows = 0;
  private buffers = new Map<Stream, VertexBuffer>();
  private textures = new Map<Page, WebGLTexture>();
  private drawCalls = 0;
  private uploadedBytes = 0;
  constructor(canvas: HTMLCanvasElement) {
    const gl = (this.gl =
      canvas.getContext('webgl2', {
        alpha: true,
        antialias: false,
        premultipliedAlpha: true,
        depth: false,
        stencil: false,
      }) ?? fail('WebGL2 unavailable. Check your browser and graphics settings.'));
    this.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.node = new Program(gl, nodeVertex, nodeFragment);
    this.sprite = new Program(gl, spriteVertex, spriteFragment);
    this.positions = this.texture(false);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  private texture(linear: boolean) {
    const gl = this.gl,
      texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }
  private uploadPositions(stream: Stream) {
    const gl = this.gl;
    const height = stream.count ? stream.data.length / 4096 : 0;
    if (height > this.maxTextureSize) fail('Node position texture exceeds GPU capacity');
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.positions);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (!height) {
      if (this.rows) {
        gl.deleteTexture(this.positions);
        this.positions = this.texture(false);
        this.rows = 0;
      }
      return;
    }
    if (height !== this.rows) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1024, height, 0, gl.RGBA, gl.FLOAT, stream.data);
      this.rows = height;
      this.uploadedBytes += stream.data.byteLength;
    } else if (stream.last > stream.first) {
      for (const [a, b] of stream.intervals()) {
        let start = a * 2,
          end = b * 2;
        if (Math.floor(start / 1024) !== Math.floor((end - 1) / 1024)) {
          start = Math.floor(start / 1024) * 1024;
          end = Math.ceil(end / 1024) * 1024;
        }
        gl.texSubImage2D(
          gl.TEXTURE_2D,
          0,
          start % 1024,
          Math.floor(start / 1024),
          Math.min(1024, end - start),
          Math.ceil((end - start) / 1024),
          gl.RGBA,
          gl.FLOAT,
          stream.data,
          start * 4,
        );
        this.uploadedBytes += (end - start) * 16;
      }
    }
    stream.clean();
  }
  private uploadPage(page: Page, size: number) {
    const { gl } = this,
      { dirty, canvas } = page;
    if (!page.changed && !dirty.length) return;
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    // Neighbors in a row are usually written together. Merge them to save calls.
    const areas: Page['dirty'] = [];
    let bytes = 0;
    if (!page.changed)
      for (const [x, y, w, h] of dirty) {
        const last = areas.at(-1);
        if (last && last[1] === y && last[3] === h && last[0] + last[2] === x) last[2] += w;
        else areas.push([x, y, w, h]);
        bytes += w * h * 4;
      }
    if (page.changed || bytes > size / 2 || areas.length > 128) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      bytes = size;
    } else {
      for (const [x, y, w, h] of areas) {
        gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x);
        gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      }
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    }
    page.changed = false;
    dirty.length = 0;
    this.uploadedBytes += bytes;
  }
  private drawBatch(stream: Stream, program: Program, camera: Camera, dpr: number) {
    if (!stream.count) {
      this.buffers.get(stream)?.destroy();
      this.buffers.delete(stream);
      return;
    }
    let buffer = this.buffers.get(stream);
    if (!buffer) {
      buffer = new VertexBuffer(this.gl, stream.width);
      this.buffers.set(stream, buffer);
    }
    program.activate(camera, dpr);
    this.uploadedBytes += buffer.draw(stream);
    this.drawCalls++;
  }
  draw(list: RenderList, camera: Camera, dpr: number, background: string, hideEdges = false) {
    const gl = this.gl;
    if (list.origin[0] || list.origin[1]) {
      const [x, y] = camera.screen(list.origin);
      camera = Object.assign(camera.clone(), { x, y });
    }
    this.uploadedBytes = this.drawCalls = 0;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    const [r, g, b, a] = color(background);
    gl.clearColor(r * a, g * a, b * a, a);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.uploadPositions(list.positions);
    this.drawBatch(list.combos, this.node, camera, dpr);
    if (!hideEdges) {
      const { variant } = list.edges;
      let program = this.edgePrograms.get(variant);
      if (!program) {
        program = new Program(gl, edgeVertex, edgeFragment(variant));
        this.edgePrograms.set(variant, program);
      }
      this.drawBatch(list.edges, program, camera, dpr);
    }
    this.drawBatch(list.nodes, this.node, camera, dpr);
    gl.activeTexture(gl.TEXTURE1);
    for (const [page, texture] of this.textures) {
      if (!list.pages.includes(page)) {
        gl.deleteTexture(texture);
        for (const stream of [page.icons, page.labels]) {
          this.buffers.get(stream)?.destroy();
          this.buffers.delete(stream);
        }
        this.textures.delete(page);
      }
    }
    let textureBytes = this.rows * 1024 * 16;
    for (const page of list.pages) {
      let texture = this.textures.get(page);
      if (!texture) {
        texture = this.texture(true);
        this.textures.set(page, texture);
        page.changed = true;
      }
      gl.bindTexture(gl.TEXTURE_2D, texture);
      const bytes = page.canvas.width * page.canvas.height * 4;
      textureBytes += bytes;
      this.uploadPage(page, bytes);
      this.drawBatch(page.icons, this.sprite, camera, dpr);
    }
    for (const page of list.pages) {
      if (page.labels.count) gl.bindTexture(gl.TEXTURE_2D, this.textures.get(page)!);
      this.drawBatch(page.labels, this.sprite, camera, dpr);
    }
    gl.bindVertexArray(null);
    let bufferBytes = 0;
    for (const v of this.buffers.values()) bufferBytes += v.size;
    return { drawCalls: this.drawCalls, uploadedBytes: this.uploadedBytes, bufferBytes, textureBytes };
  }
  destroy() {
    const gl = this.gl;
    for (const buffer of this.buffers.values()) buffer.destroy();
    for (const texture of this.textures.values()) gl.deleteTexture(texture);
    this.textures.clear();
    this.buffers.clear();
    gl.deleteTexture(this.positions);
    this.node.destroy();
    for (const program of this.edgePrograms.values()) program.destroy();
    this.edgePrograms.clear();
    this.sprite.destroy();
  }
}
