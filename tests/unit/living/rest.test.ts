import { afterEach, expect, it, vi } from 'vitest';
import { COSTS, LivingClouds, type CloudView } from '../../../src/photometric/body/living/clouds';
import { WORLDS } from '../../../src/photometric/body/living/record';
import type { CloudJob } from '../../../src/photometric/body/living/weather';
import { AIR_FLOATS } from '../../../src/photometric/body/air';
import { Planet as Passes } from '../../../src/photometric/planet/planet';

afterEach(() => vi.restoreAllMocks());
const P = { ...WORLDS.wet, clouds: 'cheap' as const }, R = 6.2e6, unit = (v: number[]) => v.map(x => x / Math.hypot(...v)) as [number, number, number];
const view = (lon: number, altKm: number, hours: number): CloudView => { const a = lon * Math.PI / 180, at = unit([Math.cos(a), Math.sin(a), .3]); return { at, altKm, right: unit([-at[1], at[0], 0]), up: [0, 0, 1], fwd: at.map(x => -x) as [number, number, number], focalPx: 500, width: 320, height: 200, sun: unit([1, hours / 24, 0]), hours }; };
/** The passes after they last began from nothing: pages and light they stand on, and every frame since, in order. This decides the picture. */
async function walk(way: [CloudView, number][]): Promise<unknown> {
  let pages: unknown[] = [], air: unknown, since: unknown[] = [];
  vi.spyOn(Passes, 'create').mockImplementation((_d, _s, light, first) => { pages = [...first]; air = light; return Promise.resolve({ radius: R / 1e3, setPages: (p: (object | null)[]) => p.forEach((x, i) => { if (x) pages[i] = x; }), setAir: (a: unknown) => { air = a; }, cut: () => { since = ['from nothing']; }, frame: (_e: unknown, cam: unknown, sun: unknown, n: number, still: boolean) => { since.push([cam, sun, n, still]); }, destroy() {} } as unknown as Passes); });
  const store = { ask: async (job: { pages?: CloudJob }) => { await new Promise(r => setTimeout(r, 2)); const q = job.pages; return q ? { pages: q.at.map((c, i) => c && { c, e: [1, 0, 0], n: [0, 1, 0], texel: 1, size: 2, name: [i, c, q.hours, q.side, q.finest] }) } : { lumps: new Int8Array(1) }; } };
  const clouds = new LivingClouds({} as GPUDevice, store as never, () => {}), globe = {} as never, tables = new Float32Array(AIR_FLOATS); tables[1] = 60; tables[2] = 8; tables[3] = -9;
  const frame = () => { if (clouds.update(P, globe, R, v, () => tables, 'air', [.1, .1, .1])) clouds.encode({} as GPUCommandEncoder); }; let v = way[0]![0];
  for (const [at, frames] of way) { v = at; for (let i = 0; i < frames; i++) { frame(); await new Promise(r => setTimeout(r, i % 7 ? 0 : 3)); } }
  for (let i = 0; i < 600 && clouds.settling; i++) { frame(); await new Promise(r => setTimeout(r, 0)); }
  expect(clouds.settling).toBe(false);
  return { pages, air, since: since.slice(0, COSTS.cheap.settle - 1) };
}
it('clouds at rest are one picture for one place and moment, however one came there', async () => {
  const end = view(40, 900, 7.2), straight = await walk([[end, 1]]);
  expect((straight as { since: unknown[] }).since[0]).toBe('from nothing');
  expect(await walk([[view(10, 20, 2), 9], [view(100, 4000, 30), 25], [end, 1]])).toEqual(straight);
  expect(await walk([[view(39, 880, 7.1), 80], [view(41, 900, 7.2), 1], [end, 1]])).toEqual(straight);
  expect(await walk([[view(40, 900, 8.2), 1]])).not.toEqual(straight);
}, 30000);
