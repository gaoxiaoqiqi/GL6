// Interactive DOM children receive native clicks. A deliberate drag moves the whole card.
function draggableCards(graph) {
  const root = graph.getContainer();
  const controller = new AbortController();
  const use = { capture: true, signal: controller.signal };
  const css = document.createElement('style');
  css.textContent =
    '.gl6-html{touch-action:none;user-select:none;-webkit-user-select:none;cursor:grab}.gl6-html img{-webkit-user-drag:none}';
  root.append(css);
  let down = null,
    ignoreClick = false;
  root.addEventListener(
    'pointerdown',
    (e) => {
      const card = e.target.closest('.gl6-html');
      if (!card || e.button !== 0 || !e.isPrimary || e.target.closest('input,textarea,select')) return;
      const id = card.dataset.elementId;
      const [x, y] = graph.getElementPosition(id);
      const [a, b] = graph.getCanvasByClient([e.clientX, e.clientY]);
      ignoreClick = false;
      down = {
        id,
        x,
        y,
        dx: x - a,
        dy: y - b,
        clientX: e.clientX,
        clientY: e.clientY,
        pointerId: e.pointerId,
      };
    },
    use,
  );
  root.addEventListener(
    'dragstart',
    (e) => {
      if (down) e.preventDefault();
    },
    use,
  );
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!down || down.pointerId !== e.pointerId || !e.buttons) return;
      if (!down.moving) {
        if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 5) return;
        down.moving = true;
        root.setPointerCapture(e.pointerId);
      }
      const [x, y] = graph.getCanvasByClient([e.clientX, e.clientY]);
      graph.translateElementTo(down.id, [x + down.dx, y + down.dy], false);
    },
    use,
  );
  function release(cancelled) {
    if (!down) return;
    const { id, x, y, pointerId, moving } = down;
    down = null;
    if (root.hasPointerCapture(pointerId)) root.releasePointerCapture(pointerId);
    if (cancelled && moving) graph.translateElementTo(id, [x, y], false);
    ignoreClick = !!moving;
    setTimeout(() => {
      ignoreClick = false;
    }, 0);
  }
  window.addEventListener(
    'pointerup',
    (e) => {
      if (down?.pointerId === e.pointerId) release(false);
    },
    use,
  );
  window.addEventListener('pointercancel', () => release(true), use);
  window.addEventListener('blur', () => release(true), use);
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') release(true);
    },
    use,
  );
  root.addEventListener(
    'click',
    (e) => {
      if (ignoreClick) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    use,
  );
  root.addEventListener(
    'wheel',
    (e) => {
      if (!e.target.closest('.gl6-html')) return;
      e.preventDefault();
      const origin = graph.getViewportByCanvas(graph.getCanvasByClient([e.clientX, e.clientY]));
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
      graph.zoomBy(Math.exp(Math.max(-1, Math.min(1, -delta * 0.0015))), false, origin);
    },
    { ...use, passive: false },
  );
  graph.once('beforedestroy', () => {
    controller.abort();
    css.remove();
    down = null;
  });
}
