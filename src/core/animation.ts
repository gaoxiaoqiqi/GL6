import type { Animation } from '../types.js';
import { getExtension } from './registry.js';
export class Animator {
  private jobs = new Map<string, () => void>();
  stop(name?: string) {
    if (name) this.jobs.get(name)?.();
    else for (const cancel of [...this.jobs.values()]) cancel();
  }
  run(name: string, options: Animation | undefined, fn: (fraction: number) => void) {
    this.stop(name);
    const settings = typeof options === 'object' ? options : {};
    const duration = settings.duration ?? 250;
    if (!Number.isFinite(duration)) throw new Error('[GL6] Invalid animation duration');
    if (!options || duration <= 0 || typeof requestAnimationFrame === 'undefined') {
      fn(1);
      return Promise.resolve();
    }
    const easing = getExtension('animation', settings.easing ?? '');
    const start = performance.now();
    return new Promise<void>((resolve, reject) => {
      let frame = 0;
      const cancel = () => {
        cancelAnimationFrame(frame);
        this.jobs.delete(name);
        resolve();
      };
      const tick = (now: number) => {
        const t = Math.min(1, Math.max(0, (now - start) / duration));
        try {
          fn(t === 1 ? 1 : easing ? easing(t) : settings.easing === 'linear' ? t : 1 - (1 - t) ** 3);
        } catch (error) {
          this.jobs.delete(name);
          reject(error);
          return;
        }
        if (this.jobs.get(name) !== cancel) return;
        if (t === 1) cancel();
        else frame = requestAnimationFrame(tick);
      };
      this.jobs.set(name, cancel);
      frame = requestAnimationFrame(tick);
    });
  }
}
