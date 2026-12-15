// Pointer gestures for GL6's fisheye and edge filter plugins.
// The plugin draws the lens. This adapter maps drag, wheel and panel changes to its public options.
function lensControls(graph) {
  const canvas = graph.getCanvas();
  const initial = graph.getPlugins().find((p) => p.key === 'lens');
  const fisheye = initial.type === 'fisheye';
  const [width, height] = graph.getSize();
  let center = { x: width * 0.48, y: height * 0.52 };
  let trigger = initial.trigger || 'pointermove',
    scaleRBy = 'wheel',
    scaleDBy = fisheye ? 'drag' : 'unset';
  let radius = initial.r,
    strength = initial.d,
    percent = true,
    borderless = false,
    dragging = null;
  const values = [
    ['pointermove', '移动'],
    ['click', '单击'],
    ['drag', '拖动'],
  ];
  const gestures = [
    ['wheel', '滚轮'],
    ['drag', '拖动'],
    ['unset', '关闭'],
  ];
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const label = document.createElement('span');
  label.style.cssText =
    'pointer-events:none;position:absolute;z-index:4;font:600 11px system-ui;border-radius:5px;padding:3px 7px;color:white;background:#385a9ae0;transform:translate(-50%,-100%)';
  demo.container.append(label);
  function showPercent() {
    label.hidden = !fisheye || !percent;
    if (label.hidden) return;
    label.textContent = 'D ' + Math.round(strength * 100) + '%';
    label.style.left = clamp(center.x, 35, innerWidth - 35) + 'px';
    label.style.top = Math.max(26, center.y - radius - 6) + 'px';
  }
  function focus() {
    const type = trigger === 'pointermove' ? 'pointermove' : 'click';
    graph.emit(type, {
      targetType: 'canvas',
      target: { id: 'canvas' },
      viewport: center,
      originalEvent: { buttons: 0 },
    });
    showPercent();
  }
  function apply(extra = {}) {
    graph.updatePlugin({
      key: 'lens',
      trigger: trigger === 'drag' ? 'click' : trigger,
      r: radius,
      ...(fisheye ? { d: strength, stroke: borderless ? 'transparent' : initial.stroke } : {}),
      ...extra,
    });
    focus();
  }
  function observe(event) {
    if (event.originalEvent?.buttons) return;
    if (event.type === trigger) {
      center = { x: event.viewport.x, y: event.viewport.y };
      showPercent();
    }
  }
  graph.on('pointermove', observe);
  graph.on('click', observe);
  function gesture() {
    const drag = trigger === 'drag' || scaleRBy === 'drag' || scaleDBy === 'drag';
    const wheel = scaleRBy === 'wheel' || scaleDBy === 'wheel';
    graph.setBehaviors([...(drag ? [] : ['drag-canvas']), ...(wheel ? [] : ['zoom-canvas'])]);
    apply();
  }
  demo.choose(
    '触发',
    values,
    (value) => {
      trigger = value;
      gesture();
    },
    trigger,
  );
  if (!fisheye)
    demo.choose('端点', ['both', 'either', 'source', 'target'], (nodeType) => apply({ nodeType }));
  demo.choose(
    '调半径',
    fisheye ? gestures : gestures.filter(([key]) => key !== 'drag'),
    (value) => {
      scaleRBy = value;
      gesture();
    },
    scaleRBy,
  );
  if (fisheye) {
    demo.choose(
      '调强度',
      gestures,
      (value) => {
        scaleDBy = value;
        gesture();
      },
      scaleDBy,
    );
    demo.choose('百分比', ['显示', '隐藏'], (value) => {
      percent = value === '显示';
      showPercent();
    });
    demo.choose('边框', ['显示', '隐藏'], (value) => {
      borderless = value === '隐藏';
      apply();
    });
  }
  const setRadius = demo.slider('半径', 40, 220, radius, 1, (value) => {
    radius = value;
    apply();
  });
  const setStrength =
    fisheye &&
    demo.slider('强度', 0.2, 5, strength, 0.1, (value) => {
      strength = value;
      apply();
    });
  function sync(field, value) {
    field.value = String(value);
    field.nextElementSibling.value = field.value;
  }
  function scale(r, d) {
    radius = clamp(Math.round(r), 40, 220);
    sync(setRadius, radius);
    if (fisheye) {
      strength = clamp(Math.round(d * 10) / 10, 0.2, 5);
      sync(setStrength, strength);
    }
    apply();
  }
  const controller = new AbortController();
  const { signal } = controller;
  const point = (event) => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  canvas.addEventListener(
    'pointerleave',
    () => {
      if (!dragging) label.hidden = true;
    },
    { signal },
  );
  canvas.addEventListener(
    'wheel',
    (event) => {
      if (scaleRBy !== 'wheel' && scaleDBy !== 'wheel') return;
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : 1);
      if (trigger === 'pointermove') center = point(event);
      scale(
        radius - (scaleRBy === 'wheel' ? delta * 0.2 : 0),
        strength - (scaleDBy === 'wheel' ? delta * 0.003 : 0),
      );
    },
    { signal, passive: false },
  );
  canvas.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 0 || (trigger !== 'drag' && scaleRBy !== 'drag' && scaleDBy !== 'drag')) return;
      dragging = { id: event.pointerId, ...point(event), radius, strength };
      canvas.setPointerCapture(event.pointerId);
      if (trigger === 'drag') {
        center = point(event);
        focus();
      }
    },
    { signal },
  );
  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (!dragging || dragging.id !== event.pointerId) return;
      const current = point(event);
      if (trigger === 'drag') {
        center = current;
        focus();
        return;
      }
      scale(
        dragging.radius + (scaleRBy === 'drag' ? current.x - dragging.x : 0),
        dragging.strength + (scaleDBy === 'drag' ? (dragging.y - current.y) * 0.018 : 0),
      );
    },
    { signal },
  );
  function up() {
    dragging = null;
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(type, up, { signal });
  graph.once('beforedestroy', () => {
    controller.abort();
    graph.off('click', observe);
    graph.off('pointermove', observe);
    label.remove();
  });
  gesture();
}
