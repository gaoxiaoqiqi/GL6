import { compute } from './algorithms.js';
import type { LayoutJob } from './job.js';
self.onmessage = async (e: MessageEvent<{ job: LayoutJob; progress: boolean }>) => {
  try {
    const result = await compute(
      e.data.job,
      e.data.progress ? (value) => self.postMessage({ tick: value }) : undefined,
    );
    self.postMessage({ result });
  } catch (err) {
    self.postMessage({ error: err instanceof Error ? err.message : String(err) });
  }
};
