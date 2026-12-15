import { example } from '../record.mjs';

example(
  'feature/default/lite-solar-system',
  '拖动改变视角，滚轮缩放。可暂停公转或调整速度。行星大小和距离为示意比例。',
  async () => {
    const bodies = [
      { id: 'sun', name: 'Sun', radius: 35, orbit: 0, phase: 0, e: 0, period: 1 },
      { id: 'earth', name: 'Earth', radius: 10, orbit: 73, phase: 3.64, e: 0.017, period: 13 },
      { id: 'mars', name: 'Mars', radius: 7, orbit: 104, phase: 2.37, e: 0.093, period: 24.5 },
      { id: 'jupiter', name: 'Jupiter', radius: 20, orbit: 151, phase: 0.53, e: 0.049, period: 154 },
    ];
    const nodes = bodies.map((b) => demo.node(b.id, b.orbit, 0, { size: b.radius * 2 }, b));
    await showSpace(
      { nodes },
      ({ scene, label, stars, pickables, sunlight }, { nodes }) => {
        stars(9000);
        scene.add(glow());
        sunlight.intensity = 0.55;
        scene.add(new THREE.PointLight(0xffecd1, 70000, 0, 2));
        const objects = nodes.map(({ id, data }) => {
          const map = planetMap(id);
          const material =
            id === 'sun'
              ? new THREE.MeshBasicMaterial({ map })
              : new THREE.MeshStandardMaterial({ map, roughness: 1 });
          const body = new THREE.Mesh(new THREE.SphereGeometry(data.radius, 72, 48), material);
          body.userData.id = id;
          const caption = label(data.name, 10);
          pickables.push(body);
          scene.add(body, caption);
          return { body, caption, data };
        });
        let elapsed = 0,
          speed = 1,
          paused = false;
        demo.button('暂停', (b) => {
          paused = !paused;
          b.textContent = paused ? '继续' : '暂停';
        });
        demo.slider('速度', 0.25, 4, 1, 0.25, (v) => (speed = v));
        function update(_, dt) {
          if (!paused) elapsed += dt * speed;
          for (const { body, caption, data } of objects) {
            // Solve Kepler's equation for an elliptical orbit.
            const { e, orbit, phase, period, radius } = data;
            const mean = phase + (elapsed * 2 * Math.PI) / period;
            let E = mean;
            for (let i = 0; i < 4; i++) E -= (E - e * Math.sin(E) - mean) / (1 - e * Math.cos(E));
            body.position.set(orbit * (Math.cos(E) - e), 0, orbit * Math.sqrt(1 - e * e) * Math.sin(E));
            body.rotation.y = elapsed * 0.22 + phase;
            caption.position.copy(body.position);
            caption.position.y -= radius + 8;
          }
        }
        update(0, 0);
        return { update };
      },
      { title: '精简太阳系', radius: 120, horizontalRadius: 186, eye: [0, 0.235, 1], background: '#02040b' },
    );
  },
  {
    files: ['orbit.js', 'planets.js'],
    libraries: ['space'],
    delay: 180,
    note: 'Three.js 扩展负责三维场景与相机。贴图由球面噪声生成，公转周期保留近似相对比例。',
  },
);
example(
  'feature/default/3d-massive',
  '拖动旋转，滚轮缩放，点击球体查询关联边。可关闭连线观察空间分布。',
  async () => {
    const count = 7167,
      groups = 32;
    const rng = demo.rnd(2045),
      nodes = [],
      edges = [];
    for (let i = 0; i < count; i++) {
      const g = i % groups,
        j = Math.floor(i / groups),
        a = g * 2.399963;
      const h = ((g + 0.5) / groups) * 2 - 1,
        r = Math.sqrt(1 - h * h) * 145;
      const scatter = () => (j ? (rng() + rng() + rng() - 1.5) * 38 : 0);
      const x = Math.cos(a) * r + scatter(),
        y = h * 145 + scatter(),
        z = Math.sin(a) * r + scatter();
      nodes.push(
        demo.node(
          i,
          x,
          y,
          { z, size: j ? 1 + rng() * 1.9 : 6, fill: demo.colors[g % 10] },
          { name: '星团 ' + g + ' / ' + i },
        ),
      );
      if (j) {
        edges.push(demo.edge(i, g + groups * Math.floor(rng() * j)));
        if (j > 3 && rng() < 0.33) edges.push({ id: 'core' + i, ...demo.edge(g, i) });
      } else if (i) edges.push(demo.edge(i, Math.floor(i * rng())));
    }
    edges.length = 5421;
    const degrees = new Map(nodes.map((n) => [n.id, 0]));
    for (const edge of edges)
      for (const id of [edge.source, edge.target]) degrees.set(id, degrees.get(id) + 1);
    for (const node of nodes) node.style.size = 1.75 + Math.sqrt(degrees.get(node.id)) * 0.68;
    await showSpace({ nodes, edges }, drawSpaceNetwork, {
      title: '3D 大数据',
      projection: 'orthographic',
      autorotate: true,
      radius: 205,
      background: '#03060e',
    });
  },
  {
    files: ['orbit.js'],
    libraries: ['space'],
    note: '7,167 个球体使用 Three.js 实例化绘制。连接通过单次线段批处理提交。',
  },
);
example(
  'layout/force-directed/3d-force',
  '用三维力导向求解位置，拖动观察空间中的连边，点击节点查看连接数。',
  async () => {
    const data = demo.network(77, 35, 6);
    const rng = demo.rnd(5);
    const seen = new Set(data.edges.map((e) => e.source + '-' + e.target));
    while (data.edges.length < 254) {
      const a = Math.floor(rng() * 77),
        b = Math.floor(rng() * 77);
      if (a === b || seen.has(a + '-' + b) || seen.has(b + '-' + a)) continue;
      seen.add(a + '-' + b);
      data.edges.push({ id: 'link' + data.edges.length, ...demo.edge(a, b) });
    }
    const points = data.nodes.map((d) => ({
      id: d.id,
      x: (rng() - 0.5) * 60,
      y: (rng() - 0.5) * 60,
      z: (rng() - 0.5) * 60,
    }));
    // Clone links because d3-force replaces source and target IDs with object references.
    const links = data.edges.map(({ source, target }) => ({ source, target }));
    const simulation = force3d
      .forceSimulation(points, 3)
      .force('charge', force3d.forceManyBody().strength(-27))
      .force(
        'link',
        force3d
          .forceLink(links)
          .id((d) => d.id)
          .distance(23)
          .strength(0.72),
      )
      .force('center', force3d.forceCenter())
      .force('collide', force3d.forceCollide(5))
      .stop();
    simulation.tick(240);
    let radius = 0;
    data.nodes.forEach((n, i) => {
      const { x, y, z } = points[i];
      radius = Math.max(radius, Math.hypot(x, y, z));
      Object.assign(n.style, { x, y, z, size: i < 6 ? 12 : 6 });
    });
    await showSpace(data, drawSpaceNetwork, { title: '3D 力导向', radius: radius * 1.05, autorotate: true });
  },
  {
    files: ['orbit.js'],
    libraries: ['space'],
    note: 'd3-force-3d 计算三维位置，GL6 管理图数据，Three.js 场景负责光照和交互。',
  },
);
example(
  'element/node/3d-node',
  '拖动观察七种立体图元，滚轮缩放，点击模型读取名称。',
  async () => {
    const shapes = {
      sphere: new THREE.SphereGeometry(22, 48, 32),
      plane: new THREE.PlaneGeometry(44, 44),
      cylinder: new THREE.CylinderGeometry(19, 19, 43, 48),
      cone: new THREE.ConeGeometry(23, 48, 48),
      cube: new THREE.BoxGeometry(37, 37, 37),
      capsule: new THREE.CapsuleGeometry(14, 27, 12, 32),
      torus: new THREE.TorusGeometry(19, 7, 24, 62),
    };
    const nodes = Object.keys(shapes).map((id, i) =>
      demo.node(
        id,
        i < 4 ? (i - 1.5) * 81 : (i - 5) * 85,
        i < 4 ? 50 : -48,
        { z: 0, fill: demo.colors[i] },
        { name: id },
      ),
    );
    await showSpace(
      { nodes },
      ({ scene, label, pickables }, { nodes }) => {
        for (const { id, style } of nodes) {
          const material = new THREE.MeshStandardMaterial({
            color: style.fill,
            roughness: 0.36,
            metalness: 0.12,
            side: THREE.DoubleSide,
          });
          const mesh = new THREE.Mesh(shapes[id], material);
          mesh.position.set(style.x, style.y, 0);
          mesh.rotation.set(0.23, -0.46, 0.08);
          mesh.userData.id = id;
          const caption = label(id, 11, '#293b54');
          caption.position.copy(mesh.position);
          caption.position.y -= 39;
          scene.add(mesh, caption);
          pickables.push(mesh);
        }
      },
      { title: '立体节点', background: '#ffffff', radius: 122, horizontalRadius: 159, eye: [0.015, 0.08, 1] },
    );
  },
  { files: ['orbit.js'], libraries: ['space'] },
);
