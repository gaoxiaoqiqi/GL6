import { createHash } from 'node:crypto';
import { stat, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const digestBytes = (bytes) => createHash('sha256').update(bytes).digest('hex');

// Record the elapsed wall time around the five replay windows, separately from startup
// and CDP tracing. The two files are written immediately before and after the replays.
export async function recordWindowTime(dir, scene) {
  const image = scene + '-webgl-0.png';
  const screenshot = join(dir, image);
  const checkpoint = join(dir, 'partial.json');
  const raw = await readFile(checkpoint);
  const row = JSON.parse(raw);
  if (row.case !== scene || row.engine !== 'webgl' || row.additionalWindows?.length !== 4 || row.batchProbe)
    return false;
  const start = (await stat(screenshot)).mtimeMs;
  const end = (await stat(checkpoint)).mtimeMs;
  if (end < start) throw new Error('Unexpected order of benchmark checkpoints');
  const timing = {
    scene,
    engine: 'webgl',
    windows: 5,
    includesWarmup: true,
    includesTrace: false,
    image,
    imageSha256: digestBytes(await readFile(screenshot)),
    beforeWindows: new Date(start).toISOString(),
    checkpointSha256: digestBytes(raw),
    afterWindows: new Date(end).toISOString(),
    elapsedMs: Math.round(end - start),
  };
  await writeFile(join(dir, 'window-time.json'), JSON.stringify(timing, null, 2) + '\n');
  console.log('Timed windows', scene, timing.elapsedMs, 'ms');
  return true;
}
