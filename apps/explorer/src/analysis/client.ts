// Promise wrapper around the analysis worker. Starting a new run cancels the
// previous one by terminating the worker, since the algorithms are synchronous.
import type { Algorithm, AnalysisInput, AnalysisOutput } from './algorithms';

let worker: Worker | null = null;
let seq = 0;
let pending: { id: number; reject: (e: Error) => void } | null = null;

function spawn(): Worker {
  return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
}

export function cancelAnalysis() {
  if (pending) {
    pending.reject(new Error('cancelled'));
    pending = null;
    worker?.terminate();
    worker = null;
  }
}

export function analyze(
  algorithm: Algorithm,
  input: AnalysisInput,
): Promise<AnalysisOutput & { ms: number }> {
  cancelAnalysis();
  worker ??= spawn();
  const id = ++seq;
  const w = worker;
  return new Promise((resolve, reject) => {
    pending = { id, reject };
    w.onmessage = (e) => {
      if (e.data.id !== id) return;
      pending = null;
      if (e.data.error) reject(new Error(e.data.error));
      else resolve({ ...e.data.output, ms: e.data.ms });
    };
    w.onerror = (e) => {
      pending = null;
      reject(new Error(e.message));
    };
    w.postMessage({ id, algorithm, input });
  });
}
