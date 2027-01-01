// The bare page in node: its own script, controls and workers, on a graphics device that keeps what it is given and draws nothing.
import { resolve } from 'node:path';
import { fetchWithFiles } from './files.mjs';
import { keepingDevice } from './device.mjs';
import { fakePage } from './dom.mjs';
import { bareQuery } from './query.mjs';
import { workerPending } from './pending.mjs';
import { pieceTimer } from './pieces.mjs';
import { Worker as Thread } from 'node:worker_threads';
import { bundle, bundled, workerBundle } from './bundle.mjs';
import { importCode } from './import-code.mjs';
import { laneClock } from './clock.mjs';
import { pageHost } from '../remote.mjs';
import { pageWords } from '../../../src/ui/agent/verbs.dev.mjs';

const workers = [
  ['/search/find/match.worker.ts', 'src/search/find/match.worker.ts'],
  ['/universe/catalogue/query.worker.ts', 'src/universe/catalogue/query.worker.ts'],
  ['/grid/field.worker.ts', 'src/ui/field/grid/field.worker.ts'],
  ['/apart.worker.ts', 'src/ui/agent/apart.worker.ts'],
  ['/star.worker.ts', 'src/session/workers/star.worker.ts'],
  ['/address.worker.ts', 'src/session/workers/address.worker.ts'], ['/crew.worker.ts', 'src/session/workers/crew.worker.ts'],
  ['/mix/strips/make.worker.ts', 'src/engine/sound/mix/strips/make.worker.ts'],
  ['/galaxy/subsystems/near/groups.worker.ts', 'src/makers/cosmos/galaxy/subsystems/near/groups.worker.ts'],
];

// Node keeps a module by its address: each opening and each worker needs an address of its own, or its code never runs again.
let opened = 0;
const anew = () => `\n/* ${++opened} */`;

function keptHere() {
  const kept = new Map();
  return { getItem: k => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, String(v)); }, removeItem: k => { kept.delete(k); }, clear: () => kept.clear(), key: i => [...kept.keys()][i] ?? null, get length() { return kept.size; } };
}

export function twinCores({ hands }) {
  if (!hands) return 1;
  // source: handCount in core/workers/cores reserves one desktop core through four cores, then two through eight.
  return Number(hands) + (Number(hands) <= 3 ? 1 : 2);
}

// source: a screen of 60 Hz
const FRAME_MS = 1000 / 60;

export async function bareTwin(flags, define, graphics = keepingDevice(), showTitle = false, task = (name, run) => run()) {
  const [width, height] = (flags.size ?? '320x240').split('x').map(Number);
  const page = fakePage(graphics.context, width, height);
  const due = new Map(), faults = [], scopes = [], live = new Set(), timers = new Set();
  const pending = () => [...live].flatMap(worker => worker.pending.list());
  let closed = false;
  const threadCode = new Map();
  let flying = 0;
  const clock = flags.clocked ? laneClock() : undefined;
  const later = (f, lane = 'page', over, what) => {
    if (clock) { clock.add(lane, f, { over, what }); return; }
    flying++; setImmediate(() => { flying--; f(); }); };
  const aside = f => setTimeout(f, 20);
  const before = new Map();
  function set(name, value) {
    if (!before.has(name)) before.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  let nextFrame = 0;
  const schedule = call => {
    const key = ++nextFrame;
    if (closed) return key;
    if (clock) due.set(key, clock.add('page', () => { due.delete(key); task('frame', () => call(clock.now())); }, { what: 'frame', afterMs: FRAME_MS - clock.now() % FRAME_MS }));
    else due.set(key, call);
    return key;
  };
  class TwinPort {
    onmessage = null;
    closed = false;
    peer = null;
    postMessage(data) {
      if (this.closed || !this.peer || this.peer.closed) return;
      const copy = structuredClone(data);
      const target = this.peer;
      later(() => { if (!closed && !target.closed) target.onmessage?.({ data: copy }); }, clock?.lane);
    }
    close() { this.closed = true; }
  }
  const isPort = value => value instanceof TwinPort;
  class Worker {
    constructor(url) {
      const found = workers.find(([end]) => String(url).endsWith(end));
      if (!found) throw Error('This worker is not in the twin: ' + String(url).split('/').at(-1));
      const id = scopes.length, waiting = [], webTiles = new Set();
      const name = found[1].split('/').at(-1), lane = `${name} #${id + 1}`, home = clock?.lane ?? 'page';
      const working = new Set();
      this.pending = workerPending(name, id + 1);
      const scope = scopes[id] = {
        onmessage: null,
        postMessage: (data, options) => {
          pieces?.ended(data);
          if (data?.fetching === undefined) working.delete(data?.id);
          const copy = structuredClone(data, options?.transfer ? { transfer: options.transfer } : undefined);
          (webTiles.delete(copy?.id) && !clock ? aside : later)(() => {
            if (!live.has(this)) return;
            this.pending.received(copy);
            task('answer of ' + name, () => this.onmessage?.({ data: copy }));
          }, home, undefined, 'answer of ' + name);
        },
      };
      live.add(this);
      const failed = e => {
        if (!live.has(this)) return;
        const description = this.pending.list();
        const message = [`${name} #${id + 1}: ${e.message}`, ...description].join(', ');
        faults.push(message);
        live.delete(this);
        working.clear();
        this.onerror?.({ message, preventDefault() {} });
      };
      const pieces = name === 'crew.worker.ts' ? pieceTimer(flags.pieces) : undefined;
      const names = new Map(), nameOf = data => {
        if (data?.job) names.set(data.id, data.source + ' ' + data.job);
        return names.get(data?.id) ?? data?.topic ?? Object.keys(data ?? {})[0];
      };
      const asked = name === 'crew.worker.ts' ? data => data?.job || data?.step === 'resume' : () => false;
      this.send = data => (data?.source === 'web tiles' && !clock && webTiles.add(data.id) ? aside : later)(() => {
        if (!live.has(this)) return;
        if (asked(data)) working.add(data.id);
        pieces?.begun(data);
        try { scope.onmessage?.({ data }); } catch (e) { failed(e); }
      }, lane, () => !working.has(data?.id), nameOf(data));
      // What a worker throws after a wait ends that worker, not this server.
      scope.setTimeout = (f, ms, ...a) => clock ? clock.add(lane, () => { try { f(...a); } catch (e) { failed(e); } }, { afterMs: ms ?? 0 }) : setTimeout(() => { try { f(...a); } catch (e) { failed(e); } }, ms);
      this.waiting = waiting;
      if (clock) {
        let loaded = false;
        this.waiting = null;
        clock.add(lane, () => {
          if (!live.has(this)) { loaded = true; return; }
          clock.outside(async () => {
            if (!threadCode.has(name)) threadCode.set(name, bundled(`import './${found[1]}';`, define, '\nconst document = undefined, window = undefined;'));
            const head = Buffer.from(`const self = globalThis.__bareWorkers[${id}], setTimeout = self.setTimeout;` + anew() + '\n');
            await importCode(Buffer.concat([head, await threadCode.get(name)]));
          }).then(() => { this.pending.started(); }, failed).finally(() => { loaded = true; });
        }, { over: () => loaded });
        return;
      }
      flying++;
      if (flags.hands && ['crew.worker.ts', 'star.worker.ts'].includes(name)) {
        if (!threadCode.has(name)) threadCode.set(name, bundled(`import './${found[1]}';`, define));
        threadCode.get(name).then(code => {
          if (!live.has(this)) return;
          const thread = this.thread = new Thread(new URL('./hand.mjs', import.meta.url), { workerData: code });
          thread.on('error', failed);
          thread.on('messageerror', failed);
          if (name === 'star.worker.ts') thread.once('online', () => this.pending.started());
          thread.on('message', data => {
            if (!live.has(this)) return;
            if (data.ready) this.pending.started();
            this.pending.received(data);
            task('answer of ' + name, () => this.onmessage?.({ data }));
          });
          for (const data of waiting) thread.postMessage(data);
          this.waiting = null;
        }).catch(failed).finally(() => { flying--; });
        return;
      }
      workerBundle(`import './${found[1]}';`, define, `\nconst self = globalThis.__bareWorkers[${id}], setTimeout = self.setTimeout;` + anew(),
        'worker ' + (id + 1) + ' ' + found[1], () => live.has(this))
        .then(() => {
          if (!live.has(this)) return;
          this.pending.started();
          for (const data of waiting) this.send(data);
          this.waiting = null;
        })
        .catch(failed)
        .finally(() => { flying--; });
    }
    postMessage(data, transfer) {
      const list = Array.isArray(transfer) ? transfer : transfer?.transfer ?? [];
      if (this.thread) {
        this.thread.postMessage(data, list);
        this.pending.sent(data);
        return;
      }
      const kept = new Map();
      const strip = value => {
        if (isPort(value)) { const key = kept.size; kept.set(key, value); return { __twinPort: key }; }
        if (Array.isArray(value)) return value.map(strip);
        if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
          const out = {};
          for (const [k, v] of Object.entries(value)) out[k] = strip(v);
          return out;
        }
        return value;
      };
      const restore = value => {
        if (value && typeof value === 'object' && '__twinPort' in value && Object.keys(value).length === 1) return kept.get(value.__twinPort);
        if (Array.isArray(value)) return value.map(restore);
        if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
          for (const k of Object.keys(value)) value[k] = restore(value[k]);
        }
        return value;
      };
      const realTransfer = list.filter(item => !isPort(item));
      const prepared = list.some(isPort) ? strip(data) : data;
      const copy = restore(structuredClone(prepared, realTransfer.length ? { transfer: realTransfer } : undefined));
      this.pending.sent(copy);
      if (this.waiting) this.waiting.push(copy); else this.send(copy);
    }
    terminate() {
      live.delete(this);
      this.thread?.terminate().catch(error => faults.push(String(error)));
    }
  }
  const window = new EventTarget();
  window.setTimeout = (call, ms, ...args) => {
    if (closed) return;
    if (clock) return clock.add('page', () => { task('timer', () => call(...args)); }, { afterMs: ms ?? 0 });
    const timer = setTimeout(() => { timers.delete(timer); task('timer', () => call(...args)); }, ms);
    timers.add(timer);
    return timer.unref();
  };
  window.clearTimeout = timer => { if (clock) { clock.drop(timer); return; } timers.delete(timer); clearTimeout(timer); };
  set('localStorage', keptHere());
  set('addEventListener', window.addEventListener.bind(window)); set('removeEventListener', window.removeEventListener.bind(window));
  set('__bareWorkers', scopes); set('window', window); set('document', page.document); set('Worker', Worker);
  set('navigator', { gpu: graphics.gpu, userAgent: 'twin', hardwareConcurrency: twinCores(flags) });
  const query = bareQuery(flags);
  set('location', { search: showTitle && !flags.scene && query === '?menu=0' ? '' : query, hash: '', href: 'twin:/index.html' });
  set('innerWidth', width); set('innerHeight', height);
  set('visualViewport', undefined);
  set('matchMedia', () => ({ matches: false }));
  set('getComputedStyle', node => node.style);
  set('HTMLInputElement', page.HTMLInputElement);
  set('ImageData', class { constructor(data, width, height) { Object.assign(this, { data, width, height }); } });
  const readFiles = fetchWithFiles(globalThis.fetch);
  set('fetch', clock ? (...asked) => clock.outside(() => readFiles(...asked)) : readFiles);
  if (clock) set('performance', { now: clock.now, timeOrigin: performance.timeOrigin, mark() {}, measure() {}, getEntriesByType: () => [], getEntriesByName: () => [] });
  set('devicePixelRatio', 1); set('ResizeObserver', class { observe() {} disconnect() {} });
  window.MessageChannel = class {
    constructor() {
      this.port1 = new TwinPort();
      this.port2 = new TwinPort();
      this.port1.peer = this.port2;
      this.port2.peer = this.port1;
    }
  };
  window.requestAnimationFrame = schedule;
  window.cancelAnimationFrame = key => { if (clock && due.has(key)) clock.drop(due.get(key)); due.delete(key); };
  for (const name of ['MessageChannel', 'requestAnimationFrame', 'cancelAnimationFrame']) set(name, window[name]);
  set('Option', function Option(text, value) { return Object.assign(page.element('option'), { textContent: text, value }); });
  set('GPUBufferUsage', { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, UNIFORM: 64, STORAGE: 128, QUERY_RESOLVE: 512 });
  set('GPUTextureUsage', { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 });
  set('GPUShaderStage', { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 }); set('GPUMapMode', { READ: 1, WRITE: 2 });
  set('__bareDraws', graphics.draws);
  for (const name of ['almagestPlace', 'almagestVisit', 'almagestWords']) before.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  let stepping;
  async function turn() {
    if (clock) {
      stepping ??= (closed ? Promise.resolve(true) : clock.step()).finally(() => { stepping = undefined; });
      if (!await stepping) await new Promise(r => setTimeout(r, 5));
      return;
    }
    await new Promise(r => setImmediate(r));
    if (closed) return;
    const now = [...due.keys()];
    for (const key of now) {
      const call = due.get(key);
      due.delete(key);
      task('frame', () => call?.(performance.now()));
    }
    if (!now.length && !flying) await new Promise(r => setTimeout(r, 5));
  }
  const close = () => {
    if (closed) return;
    closed = true;
    due.clear();
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    for (const worker of live) worker.terminate();
    for (const [name, was] of before) if (was) Object.defineProperty(globalThis, name, was); else delete globalThis[name];
  };
  try {
    const scope = `
const { window, document, navigator, location, localStorage, innerWidth, innerHeight, devicePixelRatio,
  addEventListener, removeEventListener, matchMedia, visualViewport, getComputedStyle, HTMLInputElement, ImageData,
  ResizeObserver, Worker, Option } = globalThis;
const { setTimeout, clearTimeout, requestAnimationFrame, cancelAnimationFrame, MessageChannel } = window;
`;
    await bundle(`import './src/app/main.ts';`, define, scope + anew(), 'page');
    const until = performance.now() + 60_000;
    while (!window.almagest?.ready && !faults.length && performance.now() < until) await turn();
    if (!window.almagest) throw Error('The bare page did not open. ' + [page.output.value, ...faults, ...pending()].join(' '));
    const host = await pageHost({
      close,
      async call(ask, progress) {
        const heap = ['bench', 'watch'].includes(ask.name) ? await import('../profile/heap.mjs') : undefined;
        // The page's own timers let Node end (unref), so a question that waits for one of them holds it open.
        const open = setInterval(() => {}, 1000);
        try {
          const told = window.almagest.ask(pageWords(ask), undefined, { turn, pending, measureHeap: heap?.measureHeap, doctorProgress: progress, findProgress: progress });
          // The twin's own clock stands while nobody turns it, and some questions wait for the frame worker.
          let over = !clock;
          const end = () => { over = true; };
          told.then(end, end);
          while (!over) await turn();
          return await told;
        }
        finally { clearInterval(open); }
      },
    }, { graphics: false, engine: 'bare' });
    // A step of the mouse wheel on the picture, as the page hears it.
    const wheel = deltaY => page.canvas.dispatchEvent({ type: 'wheel', deltaY, deltaX: 0, deltaMode: 0, ctrlKey: false, shiftKey: false,
      clientX: width / 2, clientY: height / 2, timeStamp: performance.now(), preventDefault() {} });
    const resize = (wide, high) => {
      Object.assign(page.canvas, { clientWidth: wide, clientHeight: high });
      set('innerWidth', wide); set('innerHeight', high);
      window.dispatchEvent(new Event('resize'));
    };
    return { ...host, faults, turn, wheel, resize, ...clock && { nowMs: clock.now, work: clock.done }, directory: resolve('.') };
  } catch (error) { close(); throw error; }
}
