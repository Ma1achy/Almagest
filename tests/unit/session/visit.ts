import { catalogueWork } from '../../../src/session/workers/catalogue-work';
import { interstellarJobs } from '../../../src/engine/render/volume/scene/jobs';
import { webBandWork } from '../../../src/engine/render/web/band-work';
import { clusterWork } from '../../../src/kinds/cosmos/primordial/web/cluster-work';
import { recovery } from '../../../src/app/storage/recovery';
import { vi } from 'vitest';
import { heard } from '../../../src/core/workers/spawn';
import { defaultCamera } from '../../../src/engine/render/camera/flight/state';
import { answerJobs, READY, type CrewCall } from '../../../src/engine/run/jobs/crew';
import { galaxyJobs } from '../../../src/engine/render/web/galaxy-work';
import { webCatalogue, webTileJobs } from '../../../src/engine/simulate/web/work';
import { searchCatalogueHere } from '../../../src/universe/catalogue/here';
import solidContact from '../../../src/engine/simulate/solid/plug';
import deepField from '../../../src/session/deep-field/plug';
import { thingJobs } from '../../../src/kinds/shared/registry/thing-jobs';
import { WORLD_KINDS } from '../../../src/kinds/shared/registry/world';
import { groundJobs } from '../../../src/kinds/land/planet/land/page/work';
import { planetPlan } from '../../../src/kinds/land/planet/requests';
import type { Destination } from '../../../src/session/workers/address';
import type { BareSession } from '../../../src/session/index';
import { pluggedJobs } from '../../../src/session/plug/jobs';
import { simulated } from './device';
import { fakeWorkerClass } from '../helpers/worker';
import { markPositions } from '../engine/render/debug-picture/mark-positions';

export interface MarkDraw { views: Float32Array; rows: Uint32Array; first: number; count: number; stars?: true }

type Handler = (event: { data: unknown }) => void;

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
  let tiles = 0;
  let primed = false;
  vi.stubGlobal('navigator', { ...globalThis.navigator, gpu: globalThis.navigator.gpu, hardwareConcurrency: 1 });
  const make = answerJobs([interstellarJobs, galaxyJobs, webTileJobs, catalogueWork, webBandWork, clusterWork, { id: planetPlan.id, jobs: groundJobs }, ...thingJobs(WORLD_KINDS)]);
  // source: session/workers/crew.worker.ts, the crew searches in its own copy of the modules; one that is loaded after the frame worker's would bear its mark and refuse
  searchCatalogueHere(webCatalogue);
  const contactJobs = pluggedJobs([solidContact, deepField]);
  const scopes = new WeakMap<object, { onmessage?: Handler; postMessage(data: unknown): void }>();
  const TestWorker = fakeWorkerClass<unknown, unknown>(
    (message, worker, url) => {
      const name = url?.pathname.split('/').pop() ?? '';
      const data = structuredClone(message);
      if (name === 'crew.worker.ts') {
        if ('topic' in (data as object)) return;
        const call = data as CrewCall;
        if (crew === 'never ends') {
          if (call.source === webTileJobs.id && call.job === 'tile' && !primed) primed = true;
          else if (call.source !== catalogueWork.id && !(call.source === webTileJobs.id && call.job === 'stands')) return;
        }
        if (call.source === webTileJobs.id) tiles++;
        jobs.push(async () => {
          const contact = contactJobs(call.source, call.job);
          if (!contact) {
            const worked = await make(call);
            if (worked) worker.onmessage?.({ data: worked.reply });
            return;
          }
          heard(contact.then(async loaded => {
            if (!loaded.ok) {
              worker.onmessage?.({ data: { id: call.id, error: loaded.error.why } });
              return;
            }
            const worked = await loaded.value(call);
            if (worked) worker.onmessage?.({ data: worked.reply });
          }), 'Contact job reply');
        });
      } else {
        jobs.push(async () => {
          if (name === 'address.worker.ts') {
            const scope = scopes.get(worker)!;
            if (!scope.onmessage) {
              const before = globalThis.self;
              vi.stubGlobal('self', scope);
              try {
                vi.resetModules();
                await import('../../../src/session/workers/address.worker');
              } finally {
                vi.stubGlobal('self', before);
              }
            }
            scope.onmessage!({ data });
          } else if (name === 'star.worker.ts') {
            const scope = scopes.get(worker)!;
            if (!scope.onmessage) {
              const before = globalThis.self;
              vi.stubGlobal('self', scope);
              vi.resetModules();
              await import('../../../src/session/workers/star.worker');
              vi.stubGlobal('self', before);
            }
            scope.onmessage!({ data });
          }
        });
      }
    },
    (worker, url) => {
      if (url?.pathname.endsWith('/crew.worker.ts')) jobs.push(() => worker.onmessage?.({ data: READY }));
      scopes.set(worker, {
        onmessage: undefined,
        postMessage: (data: unknown) => { const sent = structuredClone(data); jobs.push(() => worker.onmessage?.({ data: sent })); },
      });
    },
  );
  vi.stubGlobal('Worker', TestWorker);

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

  return { session, settle, turn, picture, get tiles() { return tiles; } };
}
