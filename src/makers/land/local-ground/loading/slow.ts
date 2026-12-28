import { spawn } from '../../../../core/workers/spawn';

export interface Slow<T> {   here(id: string, onHere?: () => void): boolean;   got(id: string): T | undefined }
const page = () => typeof document !== 'undefined';
export function slow<T>(kind: string): Slow<T> {
  const had = new Map<string, T>(), wait = new Map<string, (() => void)[]>();
  return {
    got: id => page() ? had.get(id) : undefined,
    here(id, onHere = () => {}) {
      if (!page() || had.has(id)) return true;
      const l = wait.get(id); if (l) { l.push(onHere); return false; }
      wait.set(id, [onHere]);
      const w = spawn(`place ${id}`, () => new Worker(new URL('./slow.worker.ts', import.meta.url), { type: 'module' }), why => { wait.delete(id); console.error(new Error(`The place "${id}" was not worked out: ${why}`)); });
      w.addEventListener('message', (e: MessageEvent<T>) => { w.terminate(); had.set(id, e.data); const all = wait.get(id) ?? []; wait.delete(id); for (const f of all) f(); });
      w.postMessage({ kind, id });
      return false;
    },
  };
}
