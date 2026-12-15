// Fruchterman–Reingold in fragment passes. One texel per vertex, two position
// textures, a symmetric adjacency texture, and a single final position readback.
function createGpuLayout() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;
  const program = gl.createProgram();
  function shader(type, source) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(program, s);
    gl.deleteShader(s);
  }
  shader(
    gl.VERTEX_SHADER,
    `#version 300 es
  layout(location=0) in vec2 vertex;
  void main(){
    gl_Position = vec4(vertex,0.0,1.0);
  }`,
  );
  shader(
    gl.FRAGMENT_SHADER,
    `#version 300 es
  precision highp float;
  precision highp sampler2D;
  uniform sampler2D previous;
  uniform sampler2D adjacency;
  uniform int count;
  uniform float k;
  uniform float temperature;
  out vec4 position;
  void main(){
    int i=int(gl_FragCoord.x);
    vec2 p=texelFetch(previous,ivec2(i,0),0).xy;
    vec2 f=-p*0.22;
    for(int j=0;j<count;j++){
      if(i==j) continue;
      vec2 d=p-texelFetch(previous,ivec2(j,0),0).xy;
      float dist=max(0.01,length(d));
      float linked=texelFetch(adjacency,ivec2(i,j),0).r;
      // Fruchterman-Reingold pairwise repulsion and edge attraction.
      f+=d*((k*k)/(dist*dist) - linked*dist/k);
    }
    vec2 next=p+f*min(0.05,temperature/max(length(f),0.0001));
    position=vec4(next,0.,1.);
  }`,
  );
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  // Explicit location zero avoids vertex-array emulation in Firefox on macOS.
  const triangle = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const uniform = (n) => gl.getUniformLocation(program, n);
  const frame = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  function texture(w, h, internal, format, type, data) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    return tex;
  }
  function layout({ nodes, edges }, { iterations = 144, k = 27 }, signal) {
    const total = nodes.length;
    if (!total) return { nodes: [] };
    if (total > Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), 2048))
      throw Error('本示例使用二次方空间，仅适合 2,048 个以内的节点');
    const ids = new Map(nodes.map((n, i) => [n.id, i]));
    const links = new Uint8Array(total * total);
    for (const { source, target } of edges) {
      const a = ids.get(source),
        b = ids.get(target);
      if (a !== undefined && b !== undefined) links[a * total + b] = links[b * total + a] = 255;
    }
    const values = new Float32Array(total * 4);
    const rng = demo.rnd(17);
    nodes.forEach((n, i) => {
      values.set([(rng() - 0.5) * 420, (rng() - 0.5) * 320, 0, 1], i * 4);
    });
    const xy = () => texture(total, 1, gl.RGBA32F, gl.RGBA, gl.FLOAT, values);
    let src = xy(),
      dst = xy();
    gl.activeTexture(gl.TEXTURE1);
    const adjacency = texture(total, total, gl.R8, gl.RED, gl.UNSIGNED_BYTE, links);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(uniform('previous'), 0);
    gl.uniform1i(uniform('adjacency'), 1);
    gl.uniform1i(uniform('count'), total);
    gl.uniform1f(uniform('k'), k);
    const temp = uniform('temperature');
    gl.viewport(0, 0, total, 1);
    try {
      for (let i = 0; i < iterations; i++) {
        if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
        gl.bindTexture(gl.TEXTURE_2D, src);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dst, 0);
        if (!i && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
          throw Error('GPU 帧缓冲不可用');
        gl.uniform1f(temp, 15 * (1 - i / iterations));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        [src, dst] = [dst, src];
      }
      gl.readPixels(0, 0, total, 1, gl.RGBA, gl.FLOAT, values);
      const error = gl.getError();
      if (error !== gl.NO_ERROR) throw Error('GPU layout error ' + error);
      return { nodes: nodes.map(({ id }, i) => ({ id, x: values[i * 4], y: values[i * 4 + 1] })) };
    } finally {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
      for (const t of [src, dst, adjacency]) gl.deleteTexture(t);
    }
  }
  function destroy() {
    gl.deleteBuffer(triangle);
    gl.deleteFramebuffer(frame);
    gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return { layout, destroy };
}
