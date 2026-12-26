/** The bare page as a whole on Node: its session, its real workers' code, its row edits and uploads, and what the chip would place on the picture. */
import { vi } from 'vitest';
import { defaultCamera } from '../../src/core/camera';
import type { Destination } from '../../src/session/bare/address';
import type { BareSession } from '../../src/session/bare/session';
import { GLYPHS } from '../../src/ui/dots';
import { simulated } from './bare-device';

export interface MarkDraw { views: Float32Array; rows: Uint32Array; count: number }

type Handler = (event: { data: unknown }) => void;

export async function visit(destination: Destination = { at: null, seed: 1 }, width = 756, height = 473) {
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
  const asked: unknown[] = [];
  class TestWorker {
    onmessage?: Handler;
    onerror?: (event: unknown) => void;
    private handler?: Handler;
    private readonly scope = {
      set onmessage(h: Handler) { this.handler = h; },
      get onmessage() { return this.handler!; },
      handler: undefined as Handler | undefined,
      postMessage: (data: unknown) => { jobs.push(() => this.onmessage?.({ data: structuredClone(data) })); },
    };
    constructor(private readonly url: URL) {}
    postMessage(message: unknown) {
      const data = structuredClone(message);
      jobs.push(() => this.take(data));
    }
    private async take(data: unknown) {
      const name = this.url.pathname.split('/').pop()!;
      if (name === 'web.worker.ts') {
        asked.push(data);
        vi.stubGlobal('self', this.scope);
        const { streamBall } = await import('../../src/session/bare/web.worker');
        streamBall(data as never, this.scope.postMessage);
      } else if (name === 'address.worker.ts') {
        vi.stubGlobal('self', this.scope);
        if (!this.handler) {
          await import('../../src/session/bare/address.worker');
          this.handler = this.scope.handler;
        }
        this.scope.handler = this.handler;
        this.handler!({ data });
        this.handler = this.scope.handler;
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
  /** Runs frames and workers until nothing more is asked for. */
  async function settle(frames = 3) {
    for (let quiet = 0; quiet < frames;) {
      for (let i = 0; i < 4; i++) await tick();
      const job = jobs.shift();
      if (job) { await job(); quiet = 0; continue; }
      session.markDirty();
      session.frame(width, height);
      // The web is fetched as a module of its own after the first picture.
      const { requests, replies } = session.flat!.numbers;
      if (!jobs.length && session.web && !session.web.making && requests === replies) quiet++;
      else await new Promise(done => setTimeout(done, 5));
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

  return { session, settle, picture, asked };
}
