import { afterEach, expect, it, vi } from 'vitest';
import { COSTS, LivingClouds, type CloudView } from '../../../src/kinds/planet/living/clouds';
import { WORLDS } from '../../../src/kinds/planet/living/record';
import type { CloudJob } from '../../../src/kinds/planet/living/weather';
import { AIR_FLOATS } from '../../../src/engine/body/air';
import { RendererSession, defaultSessionState } from '../../../src/session/renderer-session';
import { Planet as Passes } from '../../../src/kinds/planet/planet';

afterEach(() => vi.restoreAllMocks());
const P = { ...WORLDS.wet, clouds: 'cheap' as const }, R = 6.2e6, unit = (v: number[]) => v.map(x => x / Math.hypot(...v)) as [number, number, number];
const TURN = 2 * Math.PI / 24;
const view = (lon: number, altKm: number, hours: number): CloudView => { const a = lon * Math.PI / 180, at = unit([Math.cos(a), Math.sin(a), .3]); return { at, altKm, right: unit([-at[1], at[0], 0]), up: [0, 0, 1], fwd: at.map(x => -x) as [number, number, number], focalPx: 500, width: 320, height: 200, sun: [Math.cos(TURN * hours), Math.sin(TURN * hours), 0], turn: TURN, hours }; };
interface Seen { places: unknown; states: unknown[][]; share: number; air: unknown; since: unknown[] }
type Page = { c: unknown; lo: Float32Array; hi: Float32Array; name: { step: number } };
function stand(wait = 2, again = () => {}) {
  const seen: Seen = { places: null, states: [], share: 0, air: null, since: [] }, asked: number[][] = [];
  vi.spyOn(Passes, 'create').mockImplementation((_d, _s, light) => { seen.air = light; return Promise.resolve({ radius: R / 1e3, pageSide: COSTS.cheap.side, setStates: (p: Page[], s: Page[][]) => { seen.places = p.map(x => [x.c, [...x.lo], [...x.hi]]); seen.states = s.map(q => q.map(x => x.name)); }, setShare: (x: number) => { seen.share = x; }, setAir: (a: unknown) => { seen.air = a; }, cut: () => { seen.since = ['from nothing']; }, frame: (_e: unknown, cam: unknown, sun: unknown, n: number, still: boolean) => { seen.since.push([cam, sun, seen.share, n, still]); }, destroy() {} } as unknown as Passes); });
  const page = (q: CloudJob, c: { step: number; page: number }) => { const m = (q.side / 16) ** 2 * 2, lo = new Float32Array(m).fill(c.step % 3 + c.page); return { c: q.at[c.page], e: [1, 0, 0], n: [0, 1, 0], texel: q.finest * 4 ** c.page, size: q.side, lo, hi: lo.map(x => x + 2), span: [], name: { ...c, at: q.at[c.page], side: q.side, finest: q.finest } }; };
  const store = { ask: async (job: { pages?: CloudJob }) => { await new Promise(r => setTimeout(r, wait)); const q = job.pages; if (q) asked.push(q.cells.map(c => c.step)); return q ? { pages: q.cells.map(c => page(q, c)) } : { lumps: new Int8Array(1) }; } };
  const clouds = new LivingClouds({} as GPUDevice, store as never, again);
  return { clouds };
}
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
  await turn(100); expect(r.drawn).toBe(early);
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
