// The bare page in node: its own script, controls and workers, on a graphics device that keeps what it is given and draws nothing.
import { resolve } from 'node:path';
import { keepingDevice } from './device.mjs';
import { fakePage } from './dom.mjs';
import { bareQuery } from './query.mjs';
import { bundle, workerBundle } from './bundle.mjs';
import { pageHost } from '../remote.mjs';
import { pageWords } from '../../../src/ui/agent/verbs.dev.mjs';

const workers = [
  ['/search/find.worker.ts', 'src/search/find.worker.ts'],
  ['/grid/field.worker.ts', 'src/ui/field/grid/field.worker.ts'],
  ['/apart.worker.ts', 'src/ui/agent/apart.worker.ts'],
  ['/star.worker.ts', 'src/session/workers/star.worker.ts'],
  ['/address.worker.ts', 'src/session/workers/address.worker.ts'], ['/crew.worker.ts', 'src/session/workers/crew.worker.ts'],
];

// Node keeps a module by its address: each opening and each worker needs an address of its own, or its code never runs again.
let opened = 0;
const anew = () => `\n/* ${++opened} */`;

function keptHere() {
  const kept = new Map();
  return { getItem: k => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, String(v)); }, removeItem: k => { kept.delete(k); }, clear: () => kept.clear(), key: i => [...kept.keys()][i] ?? null, get length() { return kept.size; } };
}

export async function bareTwin(flags, define, graphics = keepingDevice()) {
  const [width, height] = (flags.size ?? '320x240').split('x').map(Number);
  const page = fakePage(graphics.context, width, height);
  const due = new Map(), faults = [], scopes = [], live = new Set();
  let flying = 0;
  const later = f => { flying++; setImmediate(() => { flying--; f(); }); };
  const aside = f => setTimeout(f, 20).unref();
  const before = new Map();
  function set(name, value) {
    if (!before.has(name)) before.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  class Worker {
    constructor(url) {
      const found = workers.find(([end]) => String(url).endsWith(end));
      if (!found) throw Error('This worker is not in the twin: ' + String(url).split('/').at(-1));
      const id = scopes.length, waiting = [], webTiles = new Set();
      const scope = scopes[id] = {
        onmessage: null,
        postMessage: (data, options) => {
          const copy = structuredClone(data, options?.transfer ? { transfer: options.transfer } : undefined);
          (webTiles.delete(copy?.id) ? aside : later)(() => { if (live.has(this)) this.onmessage?.({ data: copy }); });
        },
      };
      live.add(this);
      const failed = e => { if (!live.has(this)) return; faults.push(e.message); this.onerror?.({ message: e.message, preventDefault() {} }); };
      this.send = data => (data?.source === 'web tiles' && webTiles.add(data.id) ? aside : later)(() => { if (!live.has(this)) return; try { scope.onmessage?.({ data }); } catch (e) { failed(e); } });
      // What a worker throws after a wait ends that worker, not this server.
      scope.setTimeout = (f, ms, ...a) => setTimeout(() => { try { f(...a); } catch (e) { failed(e); } }, ms);
      this.waiting = waiting;
      flying++;
      workerBundle(`import './${found[1]}';`, define, `\nconst self = globalThis.__bareWorkers[${id}], setTimeout = self.setTimeout;` + anew(),
        'worker ' + (id + 1) + ' ' + found[1], () => live.has(this))
        .then(() => { if (!live.has(this)) return; for (const data of waiting) this.send(data); this.waiting = null; })
        .catch(failed)
        .finally(() => { flying--; });
    }
    postMessage(data, transfer) {
      const copy = structuredClone(data, transfer ? { transfer: Array.isArray(transfer) ? transfer : transfer.transfer } : undefined);
      if (this.waiting) this.waiting.push(copy); else this.send(copy);
    }
    terminate() { live.delete(this); }
  }
  const window = { addEventListener() {}, removeEventListener() {} };
  set('localStorage', keptHere());
  set('addEventListener', window.addEventListener); set('removeEventListener', window.removeEventListener);
  set('__bareWorkers', scopes); set('window', window); set('document', page.document); set('Worker', Worker);
  set('navigator', { gpu: graphics.gpu, userAgent: 'twin', hardwareConcurrency: 1 });
  set('location', { search: bareQuery(flags), hash: '', href: 'twin:/index.html' });
  set('devicePixelRatio', 1); set('ResizeObserver', class { observe() {} disconnect() {} });
  let nextFrame = 0;
  const schedule = call => { const key = ++nextFrame; due.set(key, call); return key; };
  set('MessageChannel', class { port1 = { onmessage: null }; port2 = { postMessage: () => { schedule(() => this.port1.onmessage?.()); } }; });
  set('requestAnimationFrame', schedule);
  set('cancelAnimationFrame', key => { due.delete(key); });
  set('Option', function Option(text, value) { return { textContent: text, value }; });
  set('GPUBufferUsage', { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, UNIFORM: 64, STORAGE: 128, QUERY_RESOLVE: 512 });
  set('GPUTextureUsage', { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 });
  set('GPUShaderStage', { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 }); set('GPUMapMode', { READ: 1, WRITE: 2 });
  set('__bareDraws', graphics.draws);
  async function turn() {
    await new Promise(r => setImmediate(r));
    const now = [...due.keys()];
    for (const key of now) {
      const call = due.get(key);
      due.delete(key);
      call?.(performance.now());
    }
    if (!now.length && !flying) await new Promise(r => setTimeout(r, 5));
  }
  const say = console.error, short = x => String(x?.stack ?? x).replace(/data:text\/javascript;base64,[A-Za-z0-9+\/=]+/g, 'bundle');
  console.error = (...words) => say(...words.map(short));
  const close = () => {
    console.error = say;
    live.clear();
    for (const [name, was] of before) if (was) Object.defineProperty(globalThis, name, was); else delete globalThis[name];
    globalThis.requestAnimationFrame ??= () => 0;
    globalThis.cancelAnimationFrame ??= () => {};
  };
  try {
    // The page's own naps and waits do not hold a command that has its answer.
    await bundle(`import './src/app/main.ts';`, define, `\nconst setTimeout = (f, ms, ...a) => { const t = globalThis.setTimeout(f, ms, ...a); t.unref?.(); return t; };` + anew(), 'page');
    const until = performance.now() + 60_000;
    while (!window.almagest?.ready && !faults.length && performance.now() < until) await turn();
    if (!window.almagest) throw Error('The bare page did not open. ' + [page.output.value, ...faults].join(' '));
    const host = await pageHost({
      close,
      async call(ask) {
        const heap = ['bench', 'watch'].includes(ask.name) ? await import('../profile/heap.mjs') : undefined;
        return window.almagest.ask(pageWords(ask), undefined, { turn, measureHeap: heap?.measureHeap });
      },
    }, { graphics: false, engine: 'bare' });
    // A step of the mouse wheel on the picture, as the page hears it.
    const wheel = deltaY => page.canvas.dispatchEvent({ type: 'wheel', deltaY, deltaX: 0, deltaMode: 0, ctrlKey: false, shiftKey: false,
      clientX: width / 2, clientY: height / 2, timeStamp: performance.now(), preventDefault() {} });
    return { ...host, faults, turn, wheel, directory: resolve('.') };
  } catch (error) { close(); throw error; }
}
