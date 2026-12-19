// Runs analysis off the main thread so a long betweenness run never blocks the canvas.
import { run, type Algorithm, type AnalysisInput } from './algorithms';

self.onmessage = (e: MessageEvent<{ id: number; algorithm: Algorithm; input: AnalysisInput }>) => {
  const { id, algorithm, input } = e.data;
  const started = performance.now();
  try {
    const output = run(algorithm, input);
    self.postMessage({ id, output, ms: performance.now() - started });
  } catch (err) {
    self.postMessage({ id, error: (err as Error).message });
  }
};
