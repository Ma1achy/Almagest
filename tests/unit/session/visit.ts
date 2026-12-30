import { recovery } from '../../../src/app/storage/recovery';
import { vi } from 'vitest';
import { defaultCamera } from '../../../src/engine/render/camera/flight/state';
import { answer, type CrewCall } from '../../../src/engine/run/jobs/crew';
import { galaxyJobs } from '../../../src/engine/render/web/galaxy-work';
import { webTileJobs } from '../../../src/engine/simulate/web/work';
import { thingJobs } from '../../../src/kinds/shared/registry/thing-jobs';
import { WORLD_KINDS } from '../../../src/kinds/shared/registry/world';
import { groundJobs } from '../../../src/kinds/land/planet/land/page/work';
import { planetPlan } from '../../../src/kinds/land/planet/requests';
import type { Destination } from '../../../src/session/workers/address';
import type { BareSession } from '../../../src/session/index';
import { GLYPHS } from '../../../src/engine/render/glyphs/dots';
import { simulated } from './device';
import { fakeWorkerClass } from '../helpers/worker';
import { markPositions } from '../engine/render/debug-picture/mark-positions';

export interface MarkDraw { views: Float32Array; rows: Uint32Array; first: number; count: number }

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
    setPipeline: (p: { label: string }) => { pipe = p.label; },
    setBindGroup: (_: number, g: typeof group) => { group = g; },
    draw: (_: number, count: number, __ = 0, first = 0) => {
      if (pipe !== 'Marks') return;
      const buffer = (binding: number) => shadow(group.find(e => e.binding === binding)!.resource.buffer);
      draws.push({ views: new Float32Array(buffer(0).buffer), rows: buffer(2), first, count });
    },
    end() {},
  };
  device.createCommandEncoder = () => ({ beginRenderPass: () => { return pass; }, finish() {}, resolveQuerySet() {}, copyBufferToBuffer() {}, copyTextureToTexture() {} });
  device.queue.submit = () => {};

  const jobs: (() => unknown)[] = [];
  let tiles = 0;
  vi.stubGlobal('navigator', { ...globalThis.navigator, gpu: globalThis.navigator.gpu, hardwareConcurrency: 1 });
  const make = answer([galaxyJobs, webTileJobs, { id: planetPlan.id, jobs: groundJobs }, ...thingJobs(WORLD_KINDS)]);
  const scopes = new WeakMap<object, { onmessage?: Handler; postMessage(data: unknown): void }>();
  const TestWorker = fakeWorkerClass<unknown, unknown>(
    (message, worker, url) => {
      const name = url?.pathname.split('/').pop() ?? '';
      const data = structuredClone(message);
      if (name === 'crew.worker.ts') {
        if ('topic' in (data as object) || crew === 'never ends') return;
        if ((data as CrewCall).source === webTileJobs.id) tiles++;
        jobs.push(() => worker.onmessage?.({ data: make(data as CrewCall).reply }));
      } else {
        jobs.push(async () => {
          if (name === 'address.worker.ts') {
            const scope = scopes.get(worker)!;
            if (!scope.onmessage) {
              const before = globalThis.self;
              vi.stubGlobal('self', scope);
              try {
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
              await import('../../../src/session/workers/star.worker');
              vi.stubGlobal('self', before);
            }
            scope.onmessage!({ data });
          }
        });
      }
    },
    (worker) => {
      scopes.set(worker, {
        onmessage: undefined,
        postMessage: (data: unknown) => { const sent = structuredClone(data); jobs.push(() => worker.onmessage?.({ data: sent })); },
      });
    },
  );
  vi.stubGlobal('Worker', TestWorker);

  const { BareSession } = await import('../../../src/session/index');
  const session: BareSession = new BareSession(base.canvas, destination, GLYPHS, () => {}, recovery(undefined));
  Object.assign(session.camera, defaultCamera(width, height));
  if (!globalThis.requestAnimationFrame) {
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
  }
  await session.gpu.connect();

  const tick = () => new Promise(done => setTimeout(done, 0));
  async function settle() {
    const { numbers } = session.flat!, before = numbers.requests;
    for (let still = 0; still < 3;) {
      for (let i = 0; i < 4; i++) await tick();
      const idle = !jobs.length;
      for (let i = 0; i < 20 && jobs.length; i++) await jobs.shift()!();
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
    for (const { views, rows, first, count } of draws) {
      const many = Math.ceil(count / every), shown = new Uint32Array(12 * many);
      for (let n = 0; n < many; n++) shown.set(rows.subarray(12 * (first + n * every), 12 * (first + n * every + 1)), 12 * n);
      const at = markPositions(views, shown);
      for (let n = 0; n < many; n++) {
        const x = at[4 * n]!, y = at[4 * n + 1]!, w = at[4 * n + 3]!, frame = shown[12 * n + 7]!;
        if (!(w >= 1e-3) || !(Math.abs(x) <= w) || !(Math.abs(y) <= w)) continue;
        onScreen++;
        bySpace.set(frame, (bySpace.get(frame) ?? 0) + 1);
      }
    }
    return { onScreen, bySpace, drawn: draws.reduce((sum, d) => sum + d.count, 0) };
  }

  async function turn() {
    await tick();
    if (jobs.length) await jobs.shift()!();
    session.markDirty();
    session.frame(width, height);
  }

  return { session, settle, turn, picture, get tiles() { return tiles; } };
}
