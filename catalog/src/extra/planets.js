// Procedural spherical textures. Longitude wraps through 3D noise.
function planetMap(kind) {
  const w = 512,
    h = 256,
    rng = demo.rnd(47);
  const values = Float32Array.from({ length: 64 ** 3 }, () => rng());
  const at = (x, y, z) => values[(x & 63) + ((y & 63) << 6) + ((z & 63) << 12)];
  const curve = (x) => x * x * (3 - 2 * x);
  const mix = (x, y, t) => x + t * (y - x);
  function noise(a, b, c) {
    const x = Math.floor(a),
      y = Math.floor(b),
      z = Math.floor(c);
    const u = curve(a - x),
      v = curve(b - y),
      k = curve(c - z);
    const plane = (s) =>
      mix(mix(at(x, y, s), at(x + 1, y, s), u), mix(at(x, y + 1, s), at(x + 1, y + 1, s), u), v);
    return mix(plane(z), plane(z + 1), k);
  }
  const bytes = new Uint8Array(w * h * 4);
  const palette = {
    sun: [0x992000, 0xde4204, 0xff7904, 0xffb714, 0xffff9e, 0xfffeed],
    earth: [0x081445, 0x123c8b, 0x197ccc, 0x62904a, 0x296342, 0xcbb776],
    mars: [0x502d23, 0x783923, 0xab4929, 0xd17d45, 0xffc993, 0xfff0c7],
    jupiter: [0x814231, 0xad6a45, 0xd59a69, 0xe7c4a2, 0xffeed7, 0xc6bcb3],
  }[kind];
  for (let iy = 0; iy < h; iy++) {
    const v = iy / (h - 1),
      theta = (v - 0.5) * Math.PI;
    const r = Math.cos(theta),
      y = Math.sin(theta);
    for (let ix = 0; ix < w; ix++) {
      const u = ix / w,
        a = u * 2 * Math.PI,
        x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      let fractal = 0,
        f = kind === 'sun' ? 9 : 3,
        amp = 0.5;
      for (let octave = 0; octave < 6; octave++) {
        fractal += amp * noise(x * f, y * f, z * f);
        amp *= 0.5;
        f *= 2.06;
      }
      let t = fractal;
      if (kind === 'sun') t = (fractal - 0.46) * 1.69 + 0.54 + 0.085 * Math.sin(37 * fractal) + 0.07 * rng();
      if (kind === 'earth') t = fractal < 0.51 ? fractal * 0.69 : 0.61 + (fractal - 0.51) * 1.24;
      if (kind === 'jupiter')
        t =
          0.51 +
          0.19 * Math.sin(46 * v + fractal * 1.25) +
          0.17 * Math.sin(138 * v + fractal * 2) +
          0.18 * (fractal - 0.5);
      t = Math.max(0, Math.min(4.999, t * 5));
      const i = Math.floor(t),
        offset = 4 * (iy * w + ix);
      const clouds =
        kind === 'earth'
          ? Math.min(0.92, Math.max(0, (noise(7 * x, 9 * y, 7 * z) + fractal - 0.99) * 2.7))
          : 0;
      const ice = (kind === 'earth' || kind === 'mars') && Math.abs(y) > 0.92 + fractal * 0.092 ? 0.83 : 0;
      for (let j = 0; j < 3; j++) {
        const shift = 8 * (2 - j);
        const c = mix((palette[i] >> shift) & 255, (palette[i + 1] >> shift) & 255, t - i);
        bytes[offset + j] = mix(c, 248, Math.max(ice, clouds));
      }
      bytes[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(bytes, w, h);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
function glow() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  gradient.addColorStop(0, 'rgba(255,215,100,.72)');
  gradient.addColorStop(0.47, 'rgba(255,118,21,.34)');
  gradient.addColorStop(1, 'rgba(255,100,8,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(c),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  sprite.scale.set(146, 146, 1);
  return sprite;
}
