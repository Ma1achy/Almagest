/**
 * Makers that need a minute for a place, asked by the page itself: it may not stand still so long, so a worker of its own works the place out and hands over what the page needs.
 * Workers that make pages or things work it out for themselves.
 */
import { spawn } from '../../core/spawn';

export interface Slow<T> { /** Whether it can be asked now. In a worker always. */ here(id: string, onHere?: () => void): boolean; /** On the page: what came. Elsewhere undefined. */ got(id: string): T | undefined }
const page = () => typeof document !== 'undefined';
/** `kind`: which of the makers slow-worker.ts asks. */
export function slow<T>(kind: string): Slow<T> {
  const had = new Map<string, T>(), wait = new Map<string, (() => void)[]>();
  return {
    got: id => page() ? had.get(id) : undefined,
    here(id, onHere = () => {}) {
      if (!page() || had.has(id)) return true;
      const l = wait.get(id); if (l) { l.push(onHere); return false; }
      wait.set(id, [onHere]);
      const w = spawn(`place ${id}`, () => new Worker(new URL('./slow-worker.ts', import.meta.url), { type: 'module' }), why => { wait.delete(id); console.error(new Error(`The place "${id}" was not worked out: ${why}`)); });
      w.addEventListener('message', (e: MessageEvent<T>) => { w.terminate(); had.set(id, e.data); const all = wait.get(id) ?? []; wait.delete(id); for (const f of all) f(); });
      w.postMessage({ kind, id });
      return false;
    },
  };
}
