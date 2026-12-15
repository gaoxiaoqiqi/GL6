// A 3D view adapter. GL6 owns graph data, event lifetime and selection.
// Three.js owns a single WebGL2 surface. No second, hidden renderer is created.
function showSpace(data, build, options = {}) {
  GL6.register('plugin', 'space-view', (graph) => {
    const { Scene, Color, WebGLRenderer, PerspectiveCamera, Vector3, Raycaster } = THREE;
    const host = demo.container;
    const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    const canvas = renderer.domElement;
    canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
    canvas.setAttribute('aria-label', options.title || 'GL6 · 3D');
    host.append(canvas);
    const scene = new Scene();
    scene.background = new Color(options.background || '#061022');
    const ortho = options.projection === 'orthographic';
    const camera = ortho
      ? new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 14000)
      : new PerspectiveCamera(41, 1, 0.05, 14000);
    camera.aspect = 1;
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.1;
    controls.enablePan = true;
    controls.autoRotate = !!options.autorotate;
    controls.autoRotateSpeed = 0.75;
    const sunlight = new THREE.DirectionalLight('#fff6de', 2.25);
    sunlight.position.set(-2, 4, 6);
    scene.add(sunlight, new THREE.HemisphereLight(0xe0efff, 0x69708e, 1.1));
    const pickables = [];
    function label(text, size = 10, color = 'white') {
      const c = document.createElement('canvas'),
        ctx = c.getContext('2d');
      c.width = 384;
      c.height = 80;
      ctx.font = '500 48px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.fillText(text, 192, 40, 374);
      const map = new THREE.CanvasTexture(c);
      map.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }),
      );
      sprite.scale.set(size * 4.8, size, 1);
      return sprite;
    }
    function stars(count, seed = 52) {
      const rng = demo.rnd(seed);
      const position = [],
        color = [];
      for (let i = 0; i < count; i++) {
        const y = rng() * 2 - 1,
          a = rng() * 2 * Math.PI,
          r = Math.sqrt(1 - y * y);
        position.push(r * Math.cos(a) * 2600, y * 2600, r * Math.sin(a) * 2600);
        const t = 0.15 + Math.pow(rng(), 6) * 0.78;
        color.push(t * 0.81, t * 0.91, t);
      }
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      geom.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
      scene.add(
        new THREE.Points(
          geom,
          new THREE.PointsMaterial({
            size: 1.35,
            vertexColors: true,
            transparent: true,
            opacity: 0.58,
            sizeAttenuation: false,
          }),
        ),
      );
    }
    const api = { graph, scene, renderer, camera, controls, sunlight, pickables, label, stars };
    const anim = build(api, graph.getData()) || {};
    const radius = options.radius || 170;
    function distanceFor(aspect) {
      if (ortho) return radius * 4;
      const halfY = (camera.fov * Math.PI) / 360;
      const halfX = Math.atan(Math.tan(halfY) * aspect);
      // Fit the orbit envelope or the entire row of models, even with a tall
      // viewport. Measure from the camera to the tangent of the bounding sphere.
      return Math.max(radius / Math.sin(halfY), (options.horizontalRadius ?? radius) / Math.sin(halfX));
    }
    function resize(reset = false) {
      const w = Math.max(1, host.clientWidth),
        h = Math.max(1, host.clientHeight);
      const aspect = w / h;
      const previous = camera.aspect;
      renderer.setSize(w, h, false);
      camera.aspect = aspect;
      if (ortho) {
        const extent = radius * Math.max(1, 1 / aspect);
        camera.left = -extent * aspect;
        camera.right = extent * aspect;
        camera.top = extent;
        camera.bottom = -extent;
        if (reset) camera.zoom = 1;
        controls.minZoom = 0.32;
        controls.maxZoom = 12;
      }
      camera.updateProjectionMatrix();
      const distance = distanceFor(aspect);
      controls.minDistance = radius * 0.22;
      controls.maxDistance = distance * 3.4;
      if (reset) {
        camera.position.copy(
          new Vector3(...(options.eye || [0.09, 0.23, 1])).normalize().multiplyScalar(distance),
        );
        controls.target.set(0, 0, 0);
      } else if (!ortho) {
        const factor = distance / distanceFor(previous);
        camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target);
      }
      controls.update();
      renderer.render(scene, camera);
    }
    resize(true);
    const observer = new ResizeObserver(() => resize());
    observer.observe(host);
    let last = 0;
    const stop = demo.animate(graph, (time) => {
      const step = Math.min(0.05, time - last);
      last = time;
      anim.update?.(time, step);
      controls.update(step);
      renderer.render(scene, camera);
    });
    const ray = new Raycaster();
    let anchor, old;
    function down(event) {
      anchor = [event.clientX, event.clientY];
    }
    function click(event) {
      if (!anchor || Math.hypot(event.clientX - anchor[0], event.clientY - anchor[1]) > 5) return;
      const r = canvas.getBoundingClientRect();
      ray.setFromCamera(
        { x: (2 * (event.clientX - r.left)) / r.width - 1, y: 1 - (2 * (event.clientY - r.top)) / r.height },
        camera,
      );
      const hit = ray.intersectObjects(pickables, false)[0];
      const id = hit && (hit.object.userData.ids?.[hit.instanceId] ?? hit.object.userData.id);
      if (old !== undefined) graph.setElementState(old, []);
      if (id !== undefined) {
        graph.setElementState(id, ['selected']);
        const node = graph.getNodeData(id);
        demo.tell((node.data.name || id) + '  ·  ' + graph.getRelatedEdgesData(id).length + ' 条边');
        graph.emit('node:click', { target: { id, type: 'node' }, originalEvent: event });
      }
      anim.select?.(id, old);
      old = id;
    }
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('click', click);
    const reset = demo.button('重置视角', () => resize(true));
    window.space = api;
    return {
      camera,
      renderer,
      scene,
      destroy() {
        stop();
        observer.disconnect();
        controls.dispose();
        reset.remove();
        anim.destroy?.();
        canvas.removeEventListener('pointerdown', down);
        canvas.removeEventListener('click', click);
        const used = new Set();
        scene.traverse((o) => {
          if (o.geometry) used.add(o.geometry);
          const materials = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of materials) {
            if (m) {
              used.add(m);
              if (m.map) used.add(m.map);
            }
          }
        });
        for (const item of used) item.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        canvas.remove();
        delete window.space;
      },
    };
  });
  const graph = new GL6.Graph({ data, plugins: ['space-view'] });
  window.graph = graph;
  return graph.render();
}

// Instanced spheres and a single line batch. Data positions use world units in all three axes.
function drawSpaceNetwork({ scene, pickables, controls }, { nodes, edges }) {
  const geometry = new THREE.SphereGeometry(1, nodes.length > 1000 ? 8 : 18, nodes.length > 1000 ? 6 : 14);
  const spheres = new THREE.InstancedMesh(
    geometry,
    new THREE.MeshStandardMaterial({ roughness: 0.52 }),
    nodes.length,
  );
  spheres.userData.ids = nodes.map((d) => d.id);
  const tmp = new THREE.Object3D(),
    byId = new Map();
  nodes.forEach((n, i) => {
    byId.set(n.id, i);
    const { x, y, z, size, fill } = n.style;
    tmp.position.set(x, y, z);
    tmp.scale.setScalar(size / 2);
    tmp.updateMatrix();
    spheres.setMatrixAt(i, tmp.matrix);
    spheres.setColorAt(i, new THREE.Color(fill));
  });
  scene.add(spheres);
  pickables.push(spheres);
  const coordinates = [];
  for (const { source, target } of edges)
    for (const id of [source, target]) {
      const { x, y, z } = nodes[byId.get(id)].style;
      coordinates.push(x, y, z);
    }
  const lines = new THREE.BufferGeometry();
  lines.setAttribute('position', new THREE.Float32BufferAttribute(coordinates, 3));
  const material = new THREE.LineBasicMaterial({
    color: 0xc0d7f6,
    transparent: true,
    opacity: nodes.length > 1000 ? 0.075 : 0.41,
    depthWrite: false,
  });
  const mesh = new THREE.LineSegments(lines, material);
  scene.add(mesh);
  demo.button('暂停旋转', (button) => {
    controls.autoRotate = !controls.autoRotate;
    button.textContent = controls.autoRotate ? '暂停旋转' : '继续旋转';
  });
  demo.button('隐藏边', (button) => {
    mesh.visible = !mesh.visible;
    button.textContent = mesh.visible ? '隐藏边' : '显示边';
  });
  return {
    select(id, old) {
      if (old !== undefined)
        spheres.setColorAt(byId.get(old), new THREE.Color(nodes[byId.get(old)].style.fill));
      if (id !== undefined) spheres.setColorAt(byId.get(id), new THREE.Color(0xffffff));
      spheres.instanceColor.needsUpdate = true;
    },
  };
}
