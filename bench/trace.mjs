function summarize(rows, key) {
  const v = rows
    .map((row) => row[key])
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  return {
    samples: v.length,
    median: v[Math.floor(v.length * 0.5)],
    p95: v[Math.ceil(v.length * 0.95) - 1],
    max: v.at(-1),
  };
}

export function combineTraces(parts) {
  const rows = parts.flatMap(({ rows }, index) => rows.map((row) => ({ ...row, block: index + 1 })));
  return {
    mode: parts[0].mode,
    requested: parts.reduce((n, p) => n + p.requested, 0),
    dataLoss: parts.some((p) => p.dataLoss),
    inputs: rows.length,
    capture: summarize(rows, 'captureMs'),
    display: summarize(rows, 'displayMs'),
    blocks: parts.map(({ rows: _rows, ...info }) => info),
    rows,
  };
}

// Keep one graph and input sequence throughout. Only the Chrome recording session
// is restarted. A single long trace can exceed the event buffer on complex graphs.
export async function traceIsolated(p, info, total, blockSize, onBlock) {
  if (!Number.isInteger(blockSize) || blockSize <= 0) throw Error('TRACE_BLOCK must be a positive integer');
  const parts = [];
  for (let first = 0; first < total; first += blockSize) {
    const n = Math.min(blockSize, total - first);
    const offset = first === 0 ? 0 : first + 6;
    const warmup = first === 0 ? 6 : 0;
    const piece = await tracePresentation(p, info, 'isolated', n, offset, warmup);
    parts.push(piece);
    await onBlock?.(combineTraces(parts));
  }
  return combineTraces(parts);
}

export async function tracePresentation(p, info, mode, count, offset = 0, warmup = 6) {
  const cdp = await p.context().newCDPSession(p);
  const records = [];
  cdp.on('Tracing.dataCollected', ({ value }) => {
    for (const event of value)
      if (
        ['DrawFrame', 'Screenshot', 'Display::FrameDisplayed'].includes(event.name) ||
        event.name.startsWith('gl6-input-')
      )
        records.push(event);
  });
  await cdp.send('Tracing.start', {
    categories:
      'blink.user_timing,devtools.timeline,cc,benchmark,viz,disabled-by-default-devtools.timeline.frame,disabled-by-default-devtools.screenshot',
    options: 'record-as-much-as-possible',
    transferMode: 'ReportEvents',
  });
  // Warm up screenshot collection before measuring. No other page animations run.
  await p.waitForTimeout(500);
  if (mode === 'changes' || mode === 'isolated') {
    await p.evaluate(
      async ({ count, isolated, offset, warmup }) => {
        const start = performance.now();
        for (let i = offset; i < offset + count + warmup; i++) {
          // Isolated probes wait for the previous batch to finish and for two frames.
          // This prevents throttled renderers from coalescing several changes into one image.
          if (isolated) {
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            await new Promise((resolve) => setTimeout(resolve, 80));
          } else await new Promise((r) => setTimeout(r, Math.max(0, start + i * 100 - performance.now())));
          performance.mark('gl6-input-' + i);
          // n0 is a fixed sentinel among 100 changes. 99 other vertices rotate.
          graph.updateNodeData(
            Array.from({ length: 100 }, (_, j) => ({
              id: j ? 'n' + (1 + ((i * 99 + j) % 9999)) : 'n0',
              style: { fill: j ? ['#df633f', '#189f83', '#7648a8'][i % 3] : i % 2 ? '#ff0000' : '#00ff00' },
            })),
          );
          await graph.draw();
        }
        if (isolated)
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      },
      { count, isolated: mode === 'isolated', offset, warmup },
    );
  } else {
    for (let i = 0; i < count + 6; i++) {
      await p.evaluate((i) => (window.sequence = i), i);
      await p.mouse.move(...(i % 2 ? [10, 10] : info.probe));
      await p.waitForTimeout(90);
    }
  }
  await p.waitForTimeout(180);
  const end = new Promise((resolve) => cdp.once('Tracing.tracingComplete', resolve));
  await cdp.send('Tracing.end');
  const trace = await end;
  await cdp.detach();
  const delays = await p.evaluate(() => window.timeOrigins || []);
  records.sort((a, b) => a.ts - b.ts);
  const shots = records.filter((e) => e.name === 'Screenshot');
  for (let i = 0; i < shots.length; i += 20) {
    const batch = shots.slice(i, i + 20);
    const colors = await p.evaluate(
      async ({ images, probe }) => {
        const canvas = document.createElement('canvas'),
          ctx = canvas.getContext('2d', { willReadFrequently: true });
        const results = [];
        for (const data of images) {
          const image = new Image();
          image.src = 'data:image/jpeg;base64,' + data;
          await image.decode();
          canvas.width = image.width;
          canvas.height = image.height;
          ctx.drawImage(image, 0, 0);
          const [x, y] = probe;
          results.push([
            ...ctx.getImageData((x * image.width) / 1920, (y * image.height) / 1080, 1, 1).data.slice(0, 3),
          ]);
        }
        return results;
      },
      { images: batch.map((e) => e.args.snapshot), probe: info.probe },
    );
    batch.forEach((e, j) => {
      e.color = colors[j];
      delete e.args.snapshot;
    });
  }
  const displays = records.filter((e) => e.name === 'Display::FrameDisplayed');
  const draws = records.filter((e) => e.name === 'DrawFrame');
  const input = records
    .filter((e) => e.name.startsWith('gl6-input-'))
    .filter((e) => {
      const id = Number(e.name.split('-').at(-1));
      return id >= offset + warmup && id < offset + warmup + count;
    });
  const rows = [];
  for (const [i, e] of input.entries()) {
    const key = Number(e.name.split('-').at(-1));
    const start = e.ts - 1000 * (delays[key] || 0),
      limit = input[i + 1]?.ts ?? Infinity;
    const shot = shots.find(
      (s) =>
        s.ts >= e.ts &&
        s.ts < limit &&
        (key % 2 ? s.color[0] > s.color[1] + 45 : s.color[1] > s.color[0] + 45),
    );
    const row = { key, dispatch: (e.ts - start) / 1000 };
    if (shot) {
      const seq = shot.args.frame_sequence;
      const draw = draws.find((d) => d.args.frameSeqId === seq && d.ts >= e.ts && d.ts <= shot.ts);
      // Match an isolated display event only when its submitted frame and JPEG both exist.
      const shown = displays.filter(
        (d) => d.ts >= (draw?.ts ?? Infinity) && d.ts < limit && Math.abs(shot.ts - d.ts) < 35000,
      );
      row.frame = seq;
      row.rgb = shot.color;
      row.captureMs = (shot.ts - start) / 1000;
      if (shown.length === 1) row.displayMs = (shown[0].ts - start) / 1000;
    }
    rows.push(row);
  }
  const result = {
    mode,
    requested: count,
    first: offset + warmup,
    warmup,
    dataLoss: trace.dataLossOccurred || false,
    screenshots: shots.length,
    inputs: input.length,
    capture: summarize(rows, 'captureMs'),
    display: summarize(rows, 'displayMs'),
    rows,
  };
  console.log(mode, result.inputs, result.capture, result.display);
  return result;
}
