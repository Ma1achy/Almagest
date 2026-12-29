import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { COSTS, LivingClouds, type CloudView } from '../../../src/kinds/planet/living/clouds';
import { WORLDS } from '../../../src/kinds/planet/living/record';
import { STRIDES, WEATHER_STEP_H, strideFor, type CloudJob } from '../../../src/kinds/planet/living/weather';
import { AIR_FLOATS } from '../../../src/engine/body/air';
import { RendererSession, defaultSessionState } from '../../../src/session/renderer-session';
import { Planet as Passes } from '../../../src/kinds/planet/planet';

afterEach(() => vi.restoreAllMocks());
const P = { ...WORLDS.wet, clouds: 'cheap' as const }, R = 6.2e6, unit = (v: number[]) => v.map(x => x / Math.hypot(...v)) as [number, number, number];
const TURN = 2 * Math.PI / 24;
const view = (lon: number, altKm: number, hours: number): CloudView => { const a = lon * Math.PI / 180, at = unit([Math.cos(a), Math.sin(a), .3]); return { at, altKm, right: unit([-at[1], at[0], 0]), up: [0, 0, 1], fwd: at.map(x => -x) as [number, number, number], focalPx: 500, width: 320, height: 200, sun: [Math.cos(TURN * hours), Math.sin(TURN * hours), 0], turn: TURN, hours }; };
interface Seen { places: unknown; states: unknown[][]; share: number; air: unknown; since: unknown[] }
type Page = { c: unknown; lo: Float32Array; hi: Float32Array; name: { step: number } };
/** The clouds over passes that only write down what they are given, and a worker that takes its time. */
function stand(wait = 2, again = () => {}) {
  const seen: Seen = { places: null, states: [], share: 0, air: null, since: [] }, asked: number[][] = [];
  vi.spyOn(Passes, 'create').mockImplementation((_d, _s, light) => { seen.air = light; return Promise.resolve({ radius: R / 1e3, pageSide: COSTS.cheap.side, setStates: (p: Page[], s: Page[][]) => { seen.places = p.map(x => [x.c, [...x.lo], [...x.hi]]); seen.states = s.map(q => q.map(x => x.name)); }, setShare: (x: number) => { seen.share = x; }, setAir: (a: unknown) => { seen.air = a; }, cut: () => { seen.since = ['from nothing']; }, frame: (_e: unknown, cam: unknown, sun: unknown, n: number, still: boolean) => { seen.since.push([cam, sun, seen.share, n, still]); }, destroy() {} } as unknown as Passes); });
  const page = (q: CloudJob, c: { step: number; page: number }) => { const m = (q.side / 16) ** 2 * 2, lo = new Float32Array(m).fill(c.step % 3 + c.page); return { c: q.at[c.page], e: [1, 0, 0], n: [0, 1, 0], texel: q.finest * 4 ** c.page, size: q.side, lo, hi: lo.map(x => x + 2), span: [], name: { ...c, at: q.at[c.page], side: q.side, finest: q.finest } }; };
  const store = { ask: async (job: { pages?: CloudJob }) => { await new Promise(r => setTimeout(r, wait)); const q = job.pages; if (q) asked.push(q.cells.map(c => c.step)); return q ? { pages: q.cells.map(c => page(q, c)) } : { lumps: new Int8Array(1) }; } };
  const clouds = new LivingClouds({} as GPUDevice, store as never, again), globe = {} as never, tables = new Float32Array(AIR_FLOATS); tables[1] = 60; tables[2] = 8; tables[3] = -9;
  const frame = async (v: CloudView, pause = 0) => { if (clouds.update(P, globe, R, v, () => tables, 'air', [.1, .1, .1])) clouds.encode({} as GPUCommandEncoder); await new Promise(r => setTimeout(r, pause)); };
  return { seen, asked, clouds, frame };
}
/** What decides the picture: pages, light, the clock's share, and every frame since the clouds last began from nothing. */
async function walk(way: [CloudView, number][]): Promise<Seen> {
  const { seen, clouds, frame } = stand(); let v = way[0]![0];
  for (const [at, frames] of way) { v = at; for (let i = 0; i < frames; i++) await frame(v, i % 7 ? 0 : 3); }
  for (let i = 0; i < 900 && clouds.settling; i++) await frame(v);
  expect(clouds.settling).toBe(false);
  return { ...seen, since: seen.since.slice(0, COSTS.cheap.settle - 1) };
}
it('clouds at rest are one picture for one place and moment, however one came there', async () => {
  const end = view(40, 900, 7.2), straight = await walk([[end, 1]]);
  expect(straight.since[0]).toBe('from nothing'); expect(straight.share).toBeCloseTo(.4, 9); expect(straight.states.map(s => (s[0] as { step: number }).step)).toEqual([14, 15]);
  expect(await walk([[view(10, 20, 2), 9], [view(100, 4000, 30), 25], [end, 1]])).toEqual(straight);
  expect(await walk([[view(39, 880, 7.1), 80], [view(41, 900, 7.2), 1], [end, 1]])).toEqual(straight);
  // With the clock running up to it, and running back.
  expect(await walk([...Array.from({ length: 60 }, (_, i): [CloudView, number] => [view(40, 900, 6.4 + i / 75), 1]), [end, 1]])).toEqual(straight);
  expect(await walk([...Array.from({ length: 60 }, (_, i): [CloudView, number] => [view(40, 900, 8.1 - i / 75), 1]), [end, 1]])).toEqual(straight);
  expect(await walk([[view(40, 900, 7.3), 1]])).not.toEqual(straight);
}, 60000);
it('the weather passes from one state to the next without a jump: at the step the later state has all the weight, and is there before it', async () => {
  const { seen, asked, clouds, frame } = stand(20);
  for (let i = 0; i < 200 && !clouds.ready; i++) await frame(view(40, 900, 6.9), 2);
  let last = NaN, crossed = 0;
  for (let i = 0; i <= 120; i++) {
    const hours = 6.9 + i / 200; await frame(view(40, 900, hours), 2);
    const [a, b] = seen.states.map(s => (s[0] as { step: number }).step) as [number, number], moment = a + seen.share;
    expect(b).toBe(a + 1); expect(moment).toBeCloseTo(hours / WEATHER_STEP_H, 9);
    if (last < 14 && moment >= 14) crossed++; last = moment;
  }
  expect(crossed).toBe(1); expect(asked.flat().filter(s => s === 13)).toHaveLength(4); expect(asked.flat().filter(s => s === 15)).toHaveLength(4);
}, 30000);
it('a fast clock mixes states farther apart, so that two are always there; when it stands it is the half hours again', async () => {
  // Hours a second at the clock's own rates (ui/engine.ts, RATES): real time, a minute, ten minutes, an hour, six hours, a day.
  expect([1, 60, 600, 3600, 21600, 86400].map(r => strideFor(r / 3600))).toEqual([1, 1, 1, 6, 48, 192]);
  expect(strideFor(-6)).toBe(strideFor(6)); expect(strideFor(0)).toBe(1); expect(strideFor(1e9)).toBe(STRIDES.at(-1));
  // Six hours a second with a worker that takes 0.3 s for a job: the share runs on, never held at an end.
  vi.useFakeTimers();
  onTestFinished(() => { vi.useRealTimers(); });
  const { seen, clouds, frame: draw } = stand(300), dt = 1 / 60, at = (h: number): CloudView => ({ ...view(40, 900, h), seconds: dt });
  const frame = async (v: CloudView, ms: number) => {
    const drawn = draw(v, ms);
    await vi.advanceTimersByTimeAsync(ms);
    await drawn;
  };
  for (let i = 0; i < 400 && !clouds.ready; i++) await frame(at(20), 4);
  let held = 0, n = 0, hours = 20;
  const frameMs = 12;
  for (let elapsedMs = frameMs; elapsedMs <= 6000; elapsedMs += frameMs) {
    const seconds = frameMs / 1000 * (n % 2 ? 1.15 : .85);
    hours = 20 + 6 * elapsedMs / 1000;
    await frame({ ...view(40, 900, hours), seconds }, frameMs);
    if (elapsedMs < 2500) continue;
    const [a, b] = seen.states.map(s => (s[0] as { step: number }).step) as [number, number]; n++;
    if (Math.abs((a + seen.share * (b - a)) * WEATHER_STEP_H - hours) > 1e-6) held++;
  }
  expect(n).toBeGreaterThan(50);
  expect(n).toBe(6000 / frameMs - Math.floor(2500 / frameMs));
  expect(held / n).toBeLessThan(.02);
  for (let i = 0; i < 1500 && (i < 3 || clouds.settling); i++) await frame(at(hours), 1);
  expect(clouds.settling).toBe(false); expect(seen.states.map(s => (s[0] as { step: number }).step)).toEqual([Math.floor(hours * 2), Math.floor(hours * 2) + 1]);
}, 60000);

/** The real session over a renderer that draws only these clouds, turned as the page turns it. */
function page(wait: number) {
  const r = { gpu: {} as { onOpticsReady?: () => void }, drawn: 0, isGpuQueueSaturated: () => false, mayDraw: () => true, prepareEdit: (p: unknown) => p, render: () => {
    r.drawn++; if (clouds.update(P, globe, R, at, () => tables, 'air', [.1, .1, .1])) clouds.encode({} as GPUCommandEncoder);
    return { hierarchy: { spawnsThisFrame: 0 }, starfield: { baseStarCount: 0 }, dustAccumulating: false, unfinished: clouds.settling }; } };
  const { clouds } = stand(wait, () => r.gpu.onOpticsReady!()), globe = {} as never, at = view(40, 900, 7.2), tables = new Float32Array(AIR_FLOATS); tables[1] = 60; tables[2] = 8; tables[3] = -9;
  const make = RendererSession as unknown as new (r: unknown, b: string, i: ReturnType<typeof defaultSessionState>) => RendererSession, s = new make(r, 'webgpu', defaultSessionState(64, 48, 'spiral')); s.frameSeconds = .04;
  return { r, s, clouds, turn: async (ms: number) => { const end = performance.now() + ms; while (performance.now() < end) { s.frame(performance.now()); await new Promise(f => setTimeout(f, 1)); } } };
}
it('the page draws until the clouds are whole, sleeps while their worker is slow, and is never at rest before', async () => {
  const { r, s, clouds, turn } = page(300); await turn(150);
  const early = r.drawn; expect(clouds.settling).toBe(true); expect(s.atRest(performance.now())).toBe(false);
  await turn(100); expect(r.drawn).toBe(early);   // nothing new to show
  // The clouds may become whole between two pictures. The page rests with the one that shows them: not before it, and none comes after.
  let whole = -1;
  for (const end = performance.now() + 20000; !s.atRest(performance.now()) && performance.now() < end; await turn(1)) if (!clouds.settling && whole < 0) whole = r.drawn;
  expect(s.atRest(performance.now())).toBe(true); expect(clouds.settling).toBe(false); expect(clouds.ready).toBe(true);
  if (whole >= 0) expect(r.drawn - whole).toBeLessThanOrEqual(1);
  const all = r.drawn; await turn(100); expect(r.drawn).toBe(all);
}, 30000);
it('the page comes to rest where the clouds cannot be made', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { s, clouds, turn } = page(20); vi.spyOn(Passes, 'create').mockRejectedValue(new Error('refused'));
  await turn(400); expect(clouds.settling).toBe(false); expect(s.atRest(performance.now())).toBe(true);
});
