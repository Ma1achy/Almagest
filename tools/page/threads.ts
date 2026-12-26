import { Worker as Thread } from 'node:worker_threads';
import { build } from 'vite';
import { Shelf } from '../../src/engine/shelf';

const bridge = `
const { parentPort, workerData: d, Worker: Thread } = require('node:worker_threads');
Object.defineProperty(globalThis, 'navigator', { value: { hardwareConcurrency: d.cores, userAgent: d.agent } });
Object.assign(globalThis, {
  self: globalThis, location: { href: d.name, search: '' }, name: d.role, WorkerGlobalScope: true,
  fetch() { throw new Error('Unexpected network request'); },
  postMessage(data, options) { parentPort.postMessage(data, options?.transfer ?? options); },
  room: {
    async get(key) { return d.cache.get(key); },
    async put(note, made) { parentPort.postMessage({ saved: note.name, made }); },
    async notes() { return []; }, async touch() {}
  },
  Worker: class {
    constructor(url, options) {
      this.thread = new Thread(d.bridge, { eval: true, workerData: { ...d, cache: new Map(), role: options.name } });
      this.thread.on('message', data => this.onmessage?.({ data }));
      this.thread.on('error', e => { throw e; });
    }
    postMessage(msg) { this.thread.postMessage(msg); }
    terminate() { this.thread.terminate(); }
  }
});
parentPort.on('message', data => globalThis.onmessage({ data }));
(0, eval)(d.code);
`;

const entries = ['app/catalogue-worker', 'engine/points/lod-worker', 'kinds/nebula/pn-worker', 'makers/galaxy/subsystems/near-groups-worker', 'universe/worker', 'kinds/worker'];
export async function scripts() {
  const code = new Map<string, string>();
  for (const entry of entries) {
    const result = await build({ configFile: false, envFile: false, logLevel: 'error',
      define: { __ALMAGEST_BUILD_SOURCE__: JSON.stringify({ mode: 'build', commit: 'bench', dirty: false }) },
      plugins: [{ name: 'in-memory-room', transform(source, id) {
        if (id.endsWith('/src/app/catalogue-worker.ts'))
          return source.replace('import { browserShelf }', 'import { Shelf }').replace('browserShelf()', 'new Shelf(self.room)');
      } }],
      build: { write: false, target: 'es2022', lib: { name: 'worker', entry: 'src/' + entry + '.ts', formats: ['iife'] } },
    });
    const output = (Array.isArray(result) ? result[0] : result)!.output[0]!;
    code.set(entry + '.ts', output.code);
  }
  return code;
}

export function profile(code: Map<string, string>, cores: number, agent: string, cache: Map<string, object>) {
  const threads = new Set<Thread>(), faults: Error[] = [];
  const shelf = new Shelf({
    async get(key) { return structuredClone(cache.get(key)); },
    async put(note, made) { cache.set(note.name, made); },
    async notes() { return []; }, async touch() {}, async drop() {},
  });
  class Worker {
    private readonly t: Thread;
    private listen?: (event: MessageEvent) => void;
    onmessage?: (event: MessageEvent) => void;
    constructor(url: URL, options?: WorkerOptions) {
      const name = [...code.keys()].find(k => String(url).split('?')[0]!.endsWith(k));
      if (!name) { const e = new Error('No script for ' + url); faults.push(e); throw e; }
      const stored = name === 'app/catalogue-worker.ts' && !options?.name ? cache : new Map();
      this.t = new Thread(bridge, { eval: true, workerData: { bridge, code: code.get(name), cache: stored, name, cores, agent, role: options?.name } });
      threads.add(this.t);
      this.t.on('error', e => faults.push(e));
      this.t.on('message', data => {
        if (data.saved) { cache.set(data.saved, data.made); return; }
        let stopped = false;
        const e = { data, stopImmediatePropagation: () => { stopped = true; } } as MessageEvent;
        this.listen?.(e);
        if (!stopped) this.onmessage?.(e);
      });
    }
    postMessage(data: unknown, transfer?: ArrayBuffer[]) { this.t.postMessage(data, transfer); }
    addEventListener(type: string, fn: (e: MessageEvent) => void) { if (type === 'message') this.listen = fn; }
    terminate() { this.onmessage = undefined; void this.t.terminate(); }
  }
  return { cores, agent, Worker, faults, shelf, close: () => Promise.all([...threads].map(t => t.terminate())) };
}
