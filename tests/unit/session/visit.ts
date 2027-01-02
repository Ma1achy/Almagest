import { catalogueWork } from '../../../src/session/workers/catalogue-work';
import { recovery } from '../../../src/app/storage/recovery';
import { AsyncLocalStorage } from 'node:async_hooks';
import { vi } from 'vitest';
import { heard } from '../../../src/core/workers/spawn';
import { defaultCamera } from '../../../src/engine/render/camera/flight/state';
import { webTileJobs } from '../../../src/engine/simulate/web/work';
import type { Destination } from '../../../src/session/workers/address';
import type { BareSession } from '../../../src/session/index';
import { simulated } from './device';
import { fakeWorkerClass } from '../helpers/worker';
import { markPositions } from '../../../src/engine/render/debug-picture/mark-positions.dev';

export interface MarkDraw { views: Float32Array; rows: Uint32Array; first: number; count: number; stars?: true }

type Handler = (event: { data: unknown }) => void | Promise<void>;
type Scope = { onmessage?: Handler; postMessage(data: unknown, options?: { transfer?: Transferable[] }): void };
const workers = new Map<string, () => Promise<unknown>>([
  ['crew.worker.ts', () => import('../../../src/session/workers/crew.worker')],
  ['address.worker.ts', () => import('../../../src/session/workers/address.worker')],
  ['star.worker.ts', () => import('../../../src/session/workers/star.worker')],
]);

// source: vite-node/client ModuleCacheMap, the one list of the modules that a test has loaded; OURS, page and workers each have their own, as threads have, so that code which the page loads late is still the page's
interface ModuleList { getByModuleId(path: string): object; setByModuleId(path: string, mod: object): unknown; deleteByModuleId(path: string): boolean }
const thread = new AsyncLocalStorage<string>();
function partModules() {
  const list = (globalThis as unknown as { __vitest_worker__: { moduleCache: ModuleList & { parted?: true } } }).__vitest_worker__.moduleCache;
  if (list.parted) return;
  const { getByModuleId: get, setByModuleId: set, deleteByModuleId: remove } = Object.getPrototypeOf(list) as ModuleList;
  const own = (path: string) => { const name = thread.getStore(); return name && !path.startsWith(name) && !/node_modules|\/vitest\//.test(path) ? name + path : path; };
  Object.assign(list, { parted: true, getByModuleId: (path: string) => get.call(list, own(path)), setByModuleId: (path: string, mod: object) => set.call(list, own(path), mod), deleteByModuleId: (path: string) => remove.call(list, own(path)) });
}

async function openWorker(scope: Scope, load: () => Promise<unknown>) {
  const before = globalThis.self;
  vi.stubGlobal('self', scope);
  try {
    await load();
  } finally {
    vi.stubGlobal('self', before);
  }
}

let threads = 0;
export async function visit(destination: Destination = { at: null, seed: 1 }, width = 756, height = 473, crew: 'ends' | 'never ends' = 'ends') {
  const base = simulated(), device = base.device as unknown as Record<string, unknown> & { queue: Record<string, unknown> };
  const shadows = new Map<object, Uint32Array>();
  const shadow = (buffer: { size: number }) => {
    let held = shadows.get(buffer);
    if (!held) shadows.set(buffer, held = new Uint32Array(buffer.size / 4));
    return held;
  };
  device.queue.writeBuffer = (buffer: { size: number }, at: number, data: ArrayBuffer | ArrayBufferView, from = 0, size?: number) => {
    if (data instanceof ArrayBuffer) shadow(buffer).set(new Uint32Array(data, from, (size ?? data.byteLength - from) / 4), at / 4);
    else shadow(buffer).set(new Uint32Array(data.buffer, data.byteOffset, data.byteLength / 4), at / 4);
  };
  device.createRenderPipelineAsync = async (d: { label: string }) => ({ label: d.label, getBindGroupLayout: () => ({}) });
  device.createBindGroup = ({ entries }: { entries: { binding: number; resource: { buffer: { size: number } } }[] }) => entries;

  let draws: MarkDraw[] = [], pipe = '', group: { binding: number; resource: { buffer: { size: number } } }[] = [];
  const pass = {
    setViewport() {},
    setScissorRect() {},
    setPipeline: (p: { label: string }) => { pipe = p.label; },
    setBindGroup: (_: number, g: typeof group) => { group = g; },
    draw: (_: number, count: number, __ = 0, first = 0) => {
      const buffer = (binding: number) => shadow(group.find(e => e.binding === binding)!.resource.buffer);
      if (pipe === 'Starlight') draws.push({ views: new Float32Array(buffer(0).buffer), rows: buffer(4), first: 0, count, stars: true });
      if (pipe !== 'Marks') return;
      draws.push({ views: new Float32Array(buffer(0).buffer), rows: buffer(2), first, count });
    },
    end() {},
  };
  device.createCommandEncoder = () => ({ beginRenderPass: () => pass,
    beginComputePass: () => ({ setPipeline() {}, setBindGroup() {}, dispatchWorkgroups() {}, end() {} }), finish() {}, resolveQuerySet() {}, clearBuffer() {}, copyBufferToBuffer() {}, copyTextureToTexture() {} });
  device.queue.submit = () => {};

  const jobs: (() => unknown)[] = [];
  let tiles = 0, works = 0;
  let primed = false;
  vi.stubGlobal('navigator', { ...globalThis.navigator, gpu: globalThis.navigator.gpu, hardwareConcurrency: 1 });
  partModules();
  const scopes = new WeakMap<object, { scope: Scope; name: string }>();
  const TestWorker = fakeWorkerClass<unknown, unknown>(
    (message, worker, url, move) => {
      const name = url?.pathname.split('/').pop() ?? '';
      // source: HTML, structured clone: a port goes over only when it is handed along
      const data = structuredClone(message, { transfer: move?.filter(one => one instanceof MessagePort) ?? [] });
      if (name === 'crew.worker.ts') {
        if (typeof data === 'object' && data && 'job' in data && 'source' in data) {
          const { job, source } = data;
          if (crew === 'never ends') {
            if (source === webTileJobs.id && job === 'tile' && !primed) primed = true;
            else if (source !== catalogueWork.id && !(source === webTileJobs.id && job === 'stands')) return;
          }
          if (source === webTileJobs.id) tiles++;
        }
      }
      const held = scopes.get(worker);
      if (held) jobs.push(() => thread.run(held.name, () => {
        if (name !== 'address.worker.ts') works++;
        const reply = held.scope.onmessage?.({ data });
        if (reply) heard(reply, 'Worker reply');
      }));
    },
    (worker, url) => {
      const load = workers.get(url?.pathname.split('/').pop() ?? '');
      if (!load) return;
      const scope: Scope = { postMessage(data, options) {
        const sent = structuredClone(data, options);
        jobs.push(() => thread.exit(() => worker.onmessage?.({ data: sent })));
      } };
      const name = `worker ${++threads}|`;
      scopes.set(worker, { scope, name });
      jobs.push(() => thread.run(name, () => openWorker(scope, load)));
    },
  );
  vi.stubGlobal('Worker', TestWorker);

  // source: app/main.ts, the page gives its own code the same hands before it opens a visit
  (await import('../../../src/session/workers/job-port')).installJobPort('page');
  const { BareSession } = await import('../../../src/session/index');
  const session: BareSession = new BareSession(base.canvas, destination, () => {}, recovery(undefined));
  Object.assign(session.camera, defaultCamera(width, height));
  if (!globalThis.requestAnimationFrame) {
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
  }
  await session.gpu.connect();

  const tick = () => new Promise(done => setTimeout(done, 0));
  async function deliver() {
    for (let i = 0; i < 20 && jobs.length; i++) await jobs.shift()!();
  }
  async function settle() {
    const { numbers } = session.flat!, before = numbers.requests;
    for (let still = 0; still < 3;) {
      for (let i = 0; i < 4; i++) await tick();
      const idle = !jobs.length;
      await deliver();
      session.markDirty();
      session.frame(width, height);
      const late = session.flat!.answer?.reading.late, whole = tiles && late && !late.some(what => what.startsWith('web')) && !late.includes('galaxies');
      if (whole && numbers.replies >= before + 2) return;
      if (whole && idle && numbers.requests === numbers.replies) still++; else still = 0;
      if (idle) await new Promise(done => setTimeout(done, 5));
    }
  }

  function picture(every = 1) {
    draws = [];
    session.flat!.host.draw(session.flat!.scene, session.camera, session.flightFrames(), true);
    const bySpace = new Map<number, number>();
    let onScreen = 0;
    const seen = (frame: number) => { onScreen++; bySpace.set(frame, (bySpace.get(frame) ?? 0) + 1); };
    for (const { views, rows, first, count, stars } of draws) {
      if (stars) {
        const floats = new Float32Array(rows.buffer), way = (view: number, star: number) => views[view]! * floats[star]! + views[view + 1]! * floats[star + 1]! + views[view + 2]! * floats[star + 2]!;
        // source: engine/render/debug-picture/points/pass.wgsl, a star of eight words in a view of twenty-four
        for (let n = 0; n < count; n += every) {
          const star = 8 * n, frame = rows[star + 7]!, view = 24 * frame, cosine = -way(view + 16, star), focalPx = views[view + 11]!;
          if (cosine > 0 && Math.abs(way(view + 8, star) * focalPx * views[3]!) <= cosine && Math.abs(way(view + 12, star) * focalPx * views[7]!) <= cosine) seen(frame);
        }
        continue;
      }
      const many = Math.ceil(count / every), shown = new Uint32Array(12 * many);
      for (let n = 0; n < many; n++) shown.set(rows.subarray(12 * (first + n * every), 12 * (first + n * every + 1)), 12 * n);
      const at = markPositions(views, shown);
      for (let n = 0; n < many; n++) {
        const x = at[4 * n]!, y = at[4 * n + 1]!, w = at[4 * n + 3]!, frame = shown[12 * n + 7]!;
        if (!(w >= 1e-3) || !(Math.abs(x) <= w) || !(Math.abs(y) <= w)) continue;
        seen(frame);
      }
    }
    return { onScreen, bySpace, drawn: draws.reduce((sum, d) => sum + d.count, 0) };
  }

  async function turn() {
    await tick();
    await deliver();
    session.markDirty();
    session.frame(width, height);
  }

  return { session, settle, turn, picture, get tiles() { return tiles; }, get works() { return works; } };
}
