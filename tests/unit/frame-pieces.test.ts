// A frame in several submissions (exp/paced) on a device that is kept after errors of our own (exp/steady).
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GpuContext } from '../../src/photometric/gpu/context';
import { PassGraph, type TimedContext } from '../../src/photometric/gpu/pass-graph';
import { FramePieces } from '../../src/photometric/gpu/pieces';
import { GpuClock, SUBMIT_BUDGET_MS, splitEncoder } from '../../src/photometric/gpu/submit-budget';

type Commands = { passes: string[]; bad: string };
/** Like a real one: a wrong command shows when its encoder is finished, and the submission of it does nothing. */
class Device {
  scopes: { filter: string; error: { message: string } | null }[] = []; ran: string[][] = []; destroyed = 0; now = 0;
  limits = { maxTextureDimension2D: 16384 }; lost = new Promise(() => {}); addEventListener() {}
  destroy() { this.destroyed++; }
  pushErrorScope(filter: string) { this.scopes.push({ filter, error: null }); }
  popErrorScope() { return Promise.resolve(this.scopes.pop()!.error); }
  error(message: string) { const s = [...this.scopes].reverse().find(x => x.filter === 'validation'); if (!s) throw Error(`outside every scope: ${message}`); s.error ??= { message }; }
  queue = { submit: ([c]: Commands[]) => { if (c!.bad) this.error('[Invalid CommandBuffer]'); else this.ran.push(c!.passes); }, onSubmittedWorkDone: () => Promise.resolve() };
  createCommandEncoder() { const c: Commands = { passes: [], bad: '' }; return { record: (pass: string, bad: boolean) => { c.passes.push(pass); if (bad) c.bad = pass; }, finish: () => { if (c.bad) this.error(`a wrong binding in ${c.bad}`); return c; } }; }
}
type Recorder = { record(pass: string, bad: boolean): void };

async function world(split = true) {
  const device = new Device(), broken = new Set<string>(), filled = new Set<string>(), clock = new GpuClock(() => device.now);
  clock.splitRest = split;
  vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => ({ limits: device.limits, features: new Set(), info: {}, requestDevice: async () => device }) } });
  const gpu = new GpuContext(() => {}, () => {}, () => {}, () => {}), show = vi.fn();
  gpu.picture = { show }; gpu.onForget = () => filled.clear();
  await gpu.connect();
  let cut: (kind: 'rest' | 'fill') => void = () => {};
  const pass = (name: string, encode: (enc: Recorder) => void = enc => enc.record(name, broken.has(name))) => ({ name, reads: [], writes: [], encode: (enc: GPUCommandEncoder) => encode(enc as never as Recorder) });
  const graph = new PassGraph<TimedContext>('pieces', {}, [pass('cull'),
    // Bricks go in a piece of their own and are marked as filled at once, before anybody knows whether the device took them.
    pass('dust', enc => { if (!filled.has('brick')) { enc.record('fill', broken.has('fill')); filled.add('brick'); cut('fill'); } enc.record('march', false); }),
    pass('look'), pass('compose-display')], {});
  const draw = () => {
    const lease = gpu.lease!, { faults } = gpu;
    lease.scope('Display frame', () => {
      const pieces = new FramePieces((l, r) => lease.scope(l, r), () => faults.careful > 0), { refusals } = lease, sound = () => lease.settled().then(() => lease.refusals === refusals);
      const { enc, cut: raw, send } = splitEncoder(device as never as GPUDevice, (c, kind, ms) => { device.queue.submit([c as never as Commands]); clock.track(device.queue.onSubmittedWorkDone(), kind, ms, 0, undefined, sound); });
      cut = kind => pieces.send(() => raw(kind, SUBMIT_BUDGET_MS, 0));
      graph.execute(enc, { tsOn: false, guard: pieces.noting(faults.guard((l, r) => lease.scope(l, r), send)), between: () => { if (clock.splitRest && !faults.careful) cut('rest'); } });
      pieces.send(() => device.queue.submit([enc.finish() as never as Commands]));
      gpu.submitted(device.queue.onSubmittedWorkDone() as Promise<undefined>);
    });
  };
  const frame = async () => { device.ran = []; draw(); await vi.advanceTimersByTimeAsync(5); return device.ran.flat(); };
  const said = () => vi.mocked(console.error).mock.calls.map(c => String(c[1]));
  return { device, gpu, broken, filled, clock, show, frame, said };
}
beforeEach(() => { vi.useFakeTimers(); vi.spyOn(console, 'error').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it('sends every pass in order, in pieces or in one', async () => {
  const a = await world(), b = await world(false); b.filled.add('brick');
  expect(await a.frame()).toEqual(['cull', 'fill', 'march', 'look', 'compose-display']); expect(a.device.ran.length).toBe(5);
  expect(await b.frame()).toEqual(['cull', 'march', 'look', 'compose-display']); expect(b.device.ran.length).toBe(1);
  expect(a.show).not.toHaveBeenCalled(); expect(a.device.scopes).toEqual([]);
});

it.each(['cull', 'look', 'compose-display'])('a refused piece is named by its pass at its first refusal: %s', async name => {
  const { frame, broken, said, show, device, gpu } = await world(); broken.add(name);
  await frame();
  expect(said()).toHaveLength(1); expect(said()[0]).toContain(`pass '${name}'. a wrong binding in ${name}`);
  expect(show).toHaveBeenCalledOnce(); expect([device.destroyed, gpu.phase]).toEqual([0, 'ready']);
});

it('bricks of a refused piece do not stay marked as filled', async () => {
  const { frame, broken, filled, said, show, gpu } = await world(); broken.add('fill');
  const ran = await frame();
  expect(ran).not.toContain('fill'); expect(ran).toContain('compose-display');  // the pieces after it do run: the picture is covered instead
  expect(show).toHaveBeenCalledOnce(); expect(said()[0]).toContain("pass 'dust'"); expect(filled.size).toBe(0);
  broken.clear(); expect(await frame()).toContain('fill'); expect(gpu.faults.passesOut).toEqual([]);
});

it('a pass refused in a careful frame leaves nothing marked either', async () => {
  const { frame, broken, filled, gpu } = await world(false); filled.add('brick'); broken.add('look');
  await frame(); expect(gpu.faults.careful).toBeGreaterThan(0);
  broken.clear(); broken.add('fill'); filled.clear();
  await frame(); expect(filled.size).toBe(0);
});

it('a careful frame sends each pass once, alone', async () => {
  const { frame, broken, device, gpu } = await world(); await frame(); broken.add('look');
  await frame(); await frame();
  expect(gpu.faults.passesOut).toEqual(['look']);
  expect(await frame()).toContain('fill');  // the refusal had the bricks forgotten: they are filled once more
  expect(await frame()).toEqual(['cull', 'march', 'compose-display']); expect(device.ran.filter(p => p.length)).toHaveLength(3);
});

it('the clock learns nothing from a refused frame', async () => {
  const { frame, broken, clock, filled } = await world(); clock.brickMs = 5; broken.add('fill');
  await frame(); expect([clock.brickMs, clock.splitRest]).toEqual([5, true]);
  broken.clear(); filled.clear(); await frame(); expect(clock.brickMs).toBeLessThan(5);
});
