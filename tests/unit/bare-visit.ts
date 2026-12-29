/** The bare page as a whole on Node: its session, its real workers' code, its row edits and uploads, and what the chip would place on the picture. */
import { vi } from 'vitest';
import { defaultCamera } from '../../src/core/camera';
import { answer, type CrewCall } from '../../src/engine/crew';
import { galaxyJobs } from '../../src/engine/galaxy-work';
import { webTileJobs } from '../../src/engine/web-work';
import { thingJobs } from '../../src/kinds/thing-jobs';
import { WORLD_KINDS } from '../../src/kinds/world';
import { groundJobs } from '../../src/kinds/planet/land/work';
import { planetPlan } from '../../src/kinds/planet/requests';
import type { Destination } from '../../src/session/bare/address';
import type { BareSession } from '../../src/session/bare/session';
import { GLYPHS } from '../../src/ui/dots';
import { simulated } from './bare-device';

export interface MarkDraw { views: Float32Array; rows: Uint32Array; count: number }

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
    draw: (_: number, count: number) => {
      if (pipe !== 'Marks') return;
      const buffer = (binding: number) => shadow(group.find(e => e.binding === binding)!.resource.buffer);
      draws.push({ views: new Float32Array(buffer(0).buffer), rows: buffer(2), count });
    },
    end() {},
  };
  device.createCommandEncoder = () => ({ beginRenderPass: () => { return pass; }, finish() {}, resolveQuerySet() {}, copyBufferToBuffer() {}, copyTextureToTexture() {} });
  device.queue.submit = () => {};

  const jobs: (() => unknown)[] = [];
  let tiles = 0;
  vi.stubGlobal('navigator', { ...globalThis.navigator, gpu: globalThis.navigator.gpu, hardwareConcurrency: 1 });
  const make = answer([galaxyJobs, webTileJobs, { id: planetPlan.id, jobs: groundJobs }, ...thingJobs(WORLD_KINDS)]);
  class TestWorker {
    onmessage?: Handler;
    onerror?: (event: unknown) => void;
    private readonly name: string;
    private readonly scope = {
      onmessage: undefined as Handler | undefined,
      postMessage: (data: unknown) => { const sent = structuredClone(data); jobs.push(() => this.onmessage?.({ data: sent })); },
    };
    constructor(url: URL) { this.name = url.pathname.split('/').pop()!; }
    postMessage(message: unknown) {
      const data = structuredClone(message);
      if (this.name === 'crew.worker.ts') {
        if ('topic' in (data as object) || crew === 'never ends') return;
        if ((data as CrewCall).source === webTileJobs.id) tiles++;
        jobs.push(() => this.onmessage?.({ data: make(data as CrewCall).reply }));
      } else jobs.push(() => this.take(data));
    }
    private async take(data: unknown) {
      if (this.name === 'address.worker.ts') {
        if (!this.scope.onmessage) {
          vi.stubGlobal('self', this.scope);
          await import('../../src/session/bare/address.worker');
        }
        this.scope.onmessage!({ data });
      }
    }
    terminate() {}
  }
  vi.stubGlobal('Worker', TestWorker);

  const { BareSession } = await import('../../src/session/bare/session');
  const session: BareSession = new BareSession(base.canvas, destination, GLYPHS, () => {});
  Object.assign(session.camera, defaultCamera(width, height));
  await session.gpu.connect();

  const tick = () => new Promise(done => setTimeout(done, 0));
  /** Runs frames and workers until this eye has its answer, with the web and every galaxy that it asks for. Ground goes on coming, and each piece asks for one answer more. */
  async function settle() {
    const { numbers } = session.flat!, before = numbers.requests;
    for (let still = 0; still < 3;) {
      for (let i = 0; i < 4; i++) await tick();
      const idle = !jobs.length;
      for (let i = 0; i < 20 && jobs.length; i++) await jobs.shift()!();
      session.markDirty();
      session.frame(width, height);
      const late = session.flat!.answer?.reading.late, whole = tiles && late && !late.includes('web') && !late.includes('galaxies');
      // The answer under way at the start may be of the eye before.
      if (whole && numbers.replies >= before + 2) return;
      if (whole && idle && numbers.requests === numbers.replies) still++; else still = 0;
      if (idle) await new Promise(done => setTimeout(done, 5));
    }
  }

  /** What the chip holds of the last picture's marks, by the maths of engine/shaders/flat.wgsl. */
  function picture() {
    draws = [];
    session.flat!.host.draw(session.flat!.scene, session.camera, session.flightFrames(), true);
    const bySpace = new Map<number, number>();
    let onScreen = 0;
    for (const { views, rows, count } of draws) {
      const floats = new Float32Array(rows.buffer, rows.byteOffset, rows.length);
      for (let n = 0; n < count; n++) {
        const at = n * 12, frame = rows[at + 7]!, v = frame * 20;
        const d = [0, 1, 2].map(k => Math.fround(Math.fround(floats[at + k]! - views[v + k]!) + Math.fround(floats[at + 4 + k]! - views[v + 4 + k]!)));
        const dot = (row: number) => Math.fround(views[v + row]! * d[0]! + views[v + row + 1]! * d[1]! + views[v + row + 2]! * d[2]!);
        const metres = views[v + 15]!, focalPx = views[v + 11]!, shift = views[v + 19]!;
        const x = Math.fround(Math.fround(Math.fround(dot(8) * views[v + 3]!) * focalPx) * metres);
        const y = Math.fround(Math.fround(Math.fround(dot(12) * views[v + 7]!) * focalPx) * metres);
        const w = Math.fround(Math.fround(shift - dot(16)) * metres);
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
