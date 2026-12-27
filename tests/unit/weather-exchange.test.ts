import { afterAll, beforeAll, expect, it } from 'vitest';
import { freeRetired } from '../../src/engine/gpu/retired';
import { takeTurn, turnFree } from '../../src/engine/gpu/turns';
import { mapBytes, WeatherLayer } from '../../src/kinds/weather/layer';
import type { Eye } from '../../src/engine/body/weather-view';
import { placed, shareFor } from '../../src/kinds/weather/place';
import { skyWords, marchWords, WIDE_WORD } from '../../src/kinds/weather/march/sky';
import { ROOM } from '../../src/kinds/weather/columns/maps';

const MB = 1e6, G = globalThis as Record<string, unknown>, kept = { U: G.GPUBufferUsage, T: G.GPUTextureUsage };
beforeAll(() => { G.GPUBufferUsage = { STORAGE: 128, COPY_DST: 8, COPY_SRC: 4, UNIFORM: 64 }; G.GPUTextureUsage = {}; });
afterAll(() => { G.GPUBufferUsage = kept.U; G.GPUTextureUsage = kept.T; });
interface Held { label: string; size: number; gone: boolean; destroy(): void }
/** A device that only counts what it holds. */
function counting() {
  const live = new Set<Held>(); let now = 0, most = 0;
  const device = { limits: { maxStorageBufferBindingSize: ROOM }, createBuffer: ({ label, size }: { label: string; size: number }) => { const b: Held = { label, size, gone: false, destroy() { if (!b.gone) { b.gone = true; now -= size; live.delete(b); } } }; live.add(b); now += size; most = Math.max(most, now); return b; },
    createCommandEncoder: () => ({ copyBufferToBuffer: () => {}, finish: () => ({}) }), queue: { writeBuffer: () => {}, submit: () => {}, onSubmittedWorkDone: async () => {} } } as unknown as GPUDevice;
  return { device, live, now: () => now, reset: () => { most = now; }, most: () => most };
}
const eye = (km: number, altKm = 380, star: [number, number, number] = [0, 0, 1]): Eye => ({ at: [Math.cos(km / 6371), Math.sin(km / 6371), 0], altKm, axes: [[0, 0, 1], [1, 0, 0], [0, -1, 0]], focalPx: 400, width: 400, height: 250, star, shares: [] });
/** The layer without its shaders: pages and depth are "made" by a wait. `laid` tells which. */
function layerOn(c: ReturnType<typeof counting>) {
  const laid: string[] = [], l = Object.create(WeatherLayer.prototype) as Record<string, unknown> & { block: { sheets: { half: number }[]; words: Held[]; wide: Held; spans: Held; toward: Held; vols: unknown[] } | null; lay(v: Eye, w: ReturnType<typeof placed>): Promise<void> };
  Object.assign(l, { device: c.device, world: { radiusKm: 6371, topKm: 19, hours: 48 }, took: {}, frames: 0, gone: false, block: null, job: null, lumps: {}, air: {}, again: () => {}, ask: async (q: object) => 'flowAt' in q ? { flow: [0, 0, 0] } : { storms: [] },
    maps: { lay: async (_: unknown, s: { half: number }) => { laid.push(`page ${s.half}`); await new Promise(r => setTimeout(r, 5)); } }, stars: { fill: async () => { laid.push('depth'); } }, domes: { draw: async () => ({ destroy() {} }) } });
  return { l, laid };
}
/** Frames go on beside it, and give back what was put away. In every one of them there is something to draw with. */
async function during(c: ReturnType<typeof counting>, l: ReturnType<typeof layerOn>['l'], work: Promise<void>, had: boolean) {
  let done = false; void work.finally(() => { done = true; }); while (!done) { await new Promise(r => setTimeout(r, 4)); (l.frames as number)++; const b = l.block; if (had) expect(b).not.toBeNull(); if (b) for (const x of [...b.words, b.wide, b.spans, b.toward]) expect(x.gone).toBe(false); freeRetired(c.device); } await work; freeRetired(c.device);
}
it('holds one part twice at most while the eye moves on, and always has clouds to draw', async () => {
  const c = counting(), { l, laid } = layerOn(c), go = async (v: Eye) => { const had = !!l.block; c.reset(); await during(c, l, l.lay(v, placed(v.at, [0, 1, 0], v.altKm, 6371, shareFor(v.altKm, mapBytes(4 * 2 ** 30)))), had); return [c.now() / MB, c.most() / MB] as const; };
  const [first, most0] = await go(eye(0)); expect(first).toBeLessThan(505); expect(most0).toBeLessThan(first + 1); expect(laid).toEqual(['page 540', 'page 1900', 'depth']); laid.length = 0;
  const [after, most] = await go(eye(150)); if (process.env.SHOW) console.log('HELD', first.toFixed(0), 'at the highest', most.toFixed(0), 'after', after.toFixed(0)); expect(laid).toEqual(['page 1900', 'page 540', 'depth']); expect(after).toBeCloseTo(first, 3); expect(most - first).toBeLessThan(290); laid.length = 0;
  // The star alone has moved: the pages stay.
  const [still, light] = await go(eye(150, 380, [0, 0.1, 0.995])); expect(laid).toEqual(['depth']); expect(still).toBeCloseTo(first, 3); expect(light - first).toBeLessThan(100); laid.length = 0;
  // Down to a plane's height, up to the whole globe, and back.
  for (const alt of [9, 380, 25000, 380]) { const [, m] = await go(eye(200, alt)); if (process.env.SHOW) console.log('HELD to', alt, 'km', c.now() / MB, 'highest', m); expect(m).toBeLessThan(910); laid.length = 0; } expect(c.now() / MB).toBeCloseTo(first, 3);
}, 60000);
it('gives everything back when a page cannot be made, and keeps the old ones', async () => {
  const c = counting(), { l } = layerOn(c), w = (v: Eye) => placed(v.at, [0, 1, 0], v.altKm, 6371, 0.5); await during(c, l, l.lay(eye(0), w(eye(0))), false); const held = c.now(), was = l.block;
  (l.maps as { lay: unknown }).lay = async () => { throw new Error('no page'); }; await expect(l.lay(eye(150), w(eye(150)))).rejects.toThrow('no page'); expect(c.now()).toBe(held); expect(l.block).toBe(was);
});
it('tells the march where each part begins', () => {
  const p = placed([1, 0, 0], [0, 1, 0], 380, 6371, 0.8), s = new Uint32Array(skyWords({ radiusKm: 6371, topKm: 19, hours: 48, eye: [1, 0, 0], flow: [0, 0, 0], sheets: p.sheets })), m = new Uint32Array(marchWords({ radiusKm: 6371, eye: [1, 0, 0], star: [0, 0, 1], quality: 1, vols: p.vols }));
  expect([s[32], s[52]]).toEqual([0, WIDE_WORD]); expect(WIDE_WORD).toBe(3 * ROOM / 4); const [a] = p.vols; expect([m[24], m[44]]).toEqual([0, a!.cells ** 2 * a!.levels]);
});
it('makes no part anew while another holds something twice, and lets others in between two parts', async () => {
  const c = counting(), { l, laid } = layerOn(c), w = (v: Eye) => placed(v.at, [0, 1, 0], v.altKm, 6371, 0.5); await during(c, l, l.lay(eye(0), w(eye(0))), false); laid.length = 0; const held = c.now(); expect(turnFree(c.device)).toBe(true);
  // The ground has the turn: no page is begun and nothing more is held.
  const give = await takeTurn(c.device), work = l.lay(eye(150), w(eye(150))); await new Promise(r => setTimeout(r, 40)); expect(laid).toEqual([]); expect(c.now()).toBe(held); give(); give();
  // Asked for during the first part, had after it, when the old page of that part is given back.
  const order: string[] = []; const other = (async () => { while (!laid.length) await new Promise(r => setTimeout(r, 1)); expect(turnFree(c.device)).toBe(false); const end = await takeTurn(c.device); order.push(...laid); expect(c.now()).toBeCloseTo(held, -5); end(); })();
  await during(c, l, work, true); await other; expect(order).toEqual(['page 1900']); expect(laid).toEqual(['page 1900', 'page 540', 'depth']); expect(turnFree(c.device)).toBe(true);
  // A part that fails gives its turn back.
  (l.maps as { lay: unknown }).lay = async () => { throw new Error('no page'); }; await expect(l.lay(eye(300), w(eye(300)))).rejects.toThrow('no page'); expect(turnFree(c.device)).toBe(true);
});
