import { mark } from '../core/start';
import { spawn } from '../core/spawn';
import type { PreparedScene } from '../makers/galaxy/catalogue-work';

type Reply = PreparedScene | { share: number };
type Request = { key: string; params: PreparedScene['data']['structureCtx']['params']; reuseStars: boolean };
type Handle = { onmessage: ((event: MessageEvent<Reply>) => void) | null; postMessage(job: Request): void; terminate(): void };

const hire = (quick: boolean, failed: () => void) => {
  const worker = spawn(quick ? 'quick catalogue' : 'catalogue',
    () => quick ? new Worker(new URL('../app/catalogue-worker.ts', import.meta.url), { type: 'module', name: 'sketch' })
      : new Worker(new URL('../app/catalogue-worker.ts', import.meta.url), { type: 'module' }), failed);
  worker.addEventListener('message', event => {
    if (!event.data.times) return;
    event.stopImmediatePropagation();
    const { times, originMs } = event.data;
    for (const [name, ms] of Object.entries(times as Record<string, number>))
      mark((quick ? 'coarse ' : 'full ') + name, originMs + ms - performance.timeOrigin);
  });
  return worker;
};

interface Ahead { worker: Worker; key?: string; result?: MessageEvent<Reply>; failed(): void }
const waiting = new Map<boolean, Ahead>();

export function startCatalogues(scenario: string | null) {
  if (!globalThis.navigator?.gpu || typeof Worker === 'undefined') return;
  for (const quick of [false, true]) {
    if (quick && (navigator.hardwareConcurrency ?? 4) < 4) continue;
    try {
      const worker = hire(quick, () => early.failed());
      const early: Ahead = { worker, failed() { worker.terminate(); waiting.delete(quick); } };
      waiting.set(quick, early);
      worker.onmessage = event => {
        if ('starting' in event.data) early.key = event.data.starting;
        else early.result = event;
      };
      worker.postMessage({ scenario, trace: true });
    } catch { discardCatalogues(); return; }
  }
}

export function discardCatalogues() {
  for (const early of waiting.values()) early.failed();
}

export function catalogueWorker(quick: boolean, failed: () => void): Handle {
  const early = waiting.get(quick);
  if (!early) return hire(quick, failed);
  waiting.delete(quick);
  let worker = early.worker, first = true;
  early.failed = failed;
  const handle: Handle = {
    onmessage: null,
    terminate() { worker.terminate(); handle.onmessage = null; },
    postMessage(job) {
      const send = () => {
        if (first && early.key !== job.key) {
          early.result = undefined;
          worker.terminate();
          worker = hire(quick, failed);
        }
        worker.onmessage = e => handle.onmessage?.(e);
        if (!first || early.key !== job.key) worker.postMessage(job);
        else if (early.result) {
          const result = early.result;
          early.result = undefined;
          queueMicrotask(() => handle.onmessage?.(result));
        }
        first = false;
      };
      if (!first || early.key !== undefined) send();
      else worker.onmessage = e => { early.key = e.data.starting; send(); };
    },
  };
  return handle;
}
