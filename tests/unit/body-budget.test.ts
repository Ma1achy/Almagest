import { afterEach, expect, it, vi } from 'vitest';
import { bodyTraceCode } from '../../src/photometric/body/pass';
import { BodyTables, LAYER_TEXELS } from '../../src/photometric/body/tables';
import { ACROSS, LEVELS, profile, ringPart, tableOf } from '../../src/photometric/body/ring';
import { COLUMNS, ROWS } from '../../src/photometric/body/land/heat';
import { mixes, parts } from './engine/trace-parts';

afterEach(() => vi.unstubAllGlobals());
/** What the trace may bind, and who brings it. The portable limit is 16 sampled textures a stage; four stay free, for the maps of shadows and what comes. A small table belongs among the shared ones (body/tables.ts), a picture into an array that is there: do not add a line here for one. */
const TEXTURES: Record<string, readonly string[]> = {
  trace: ['ball_warm', 'land_height', 'land_share', 'land_state', 'land_cover'],
  living: ['t_weather', 't_cloud', 't_cloud_place', 't_cloud_sun', 't_patch', 't_waves'],
  star: [], rings: [], hole: ['hole_seen'], close: [], thrown: [], zodiac: [],
};
/** Of the portable 8 storage and 12 uniform buffers a stage. */
const MOST = { textures: 12, storage: 7, uniforms: 11, written: 3, samplers: 6 };
/** Four written textures a stage is the portable limit. The living part has the last one, `water_mirror`, for engine/surface/mirror.wgsl; without it the trace writes three. */
const most = (k: keyof typeof MOST, on: readonly string[]) => MOST[k] + Number(k === 'written' && on.includes('living'));
/** Bindings a layout made from this text has: those that some function reads. */
function bound(code: string) {
  const text = code.replace(/\/\/.*$/gm, '').replace(/fn wind_of_pages\([\s\S]*?\n}/, ''), all = [...text.matchAll(/@group\(\d+\)\s*@binding\(\d+\)\s*var(<[^>]*>)?\s+(\w+)\s*:\s*([\w]+)/g)].filter(m => text.split(new RegExp(`\\b${m[2]}\\b`)).length > 2);
  const names = (f: (m: RegExpMatchArray) => boolean) => all.filter(f).map(m => m[2]!);
  return { textures: names(m => /^texture_(?!storage)/.test(m[3]!)), storage: names(m => /storage/.test(m[1] ?? '')), uniforms: names(m => m[1] === '<uniform>'), written: names(m => /^texture_storage/.test(m[3]!)), samplers: names(m => /^sampler/.test(m[3]!)) };
}
it('no mix of parts binds more than its budget, and no part a texture that is not on the list', () => {
  for (const [name, code] of Object.entries(mixes())) {
    const b = bound(code), on = name.split('-');
    expect(b.textures.sort(), name).toEqual(on.flatMap(p => TEXTURES[p]!).sort());
    for (const k of ['textures', 'storage', 'uniforms', 'written', 'samplers'] as const) expect(b[k].length, `${name}: ${k} ${b[k].join(' ')}`).toBeLessThanOrEqual(most(k, on));
  }
  expect(Object.keys(TEXTURES).sort()).toEqual(['trace', ...parts.map(p => p.id)].sort());
  expect(16 - bound(bodyTraceCode(parts)).textures.length).toBeGreaterThanOrEqual(4);
});
it('gives each part its own run of layers, and says when what was there is gone', () => {
  vi.stubGlobal('GPUTextureUsage', { TEXTURE_BINDING: 4, COPY_DST: 2 });
  const made: number[][] = [], wrote: { origin: number[]; size: number[] }[] = [], dev = { createTexture: (d: { size: number[] }) => { made.push(d.size); return { destroy() {} }; }, queue: { writeTexture: (to: { origin: number[] }, _d: unknown, _l: unknown, size: number[]) => { wrote.push({ origin: to.origin, size }); }, onSubmittedWorkDone: () => Promise.resolve() } } as unknown as GPUDevice, t = new BodyTables(dev);
  expect(t.lay([['heat', 2]])).toBe(true); expect(made).toEqual([[COLUMNS, ROWS, 2]]); expect(t.lay([['heat', 2]])).toBe(false); expect(t.room('heat').fresh).toBe(false);
  expect(t.lay([['heat', 2], ['rings', ringPart.tables!]])).toBe(true);
  const r = t.room('rings'); expect(r).toMatchObject({ first: 2, fresh: true }); r.put(3, new Float32Array(4 * LAYER_TEXELS * 3)); expect(wrote).toEqual([{ origin: [0, 0, 5], size: [COLUMNS, ROWS, 3] }]);
  expect(() => t.room('star')).toThrow('star'); expect(() => r.put(0, new Float32Array(4))).toThrow('whole layers'); expect(() => t.lay([['heat', 1], ['heat', 1]])).toThrow('heat');
});
it('keeps a ring as its rows were: texel by number, as body/ring.wgsl reads them', () => {
  const ring = { inner: 1, outer: 2, depth: 1.1, ice: .9, seed: 5, kelvin: 95 }, table = tableOf(ring), whole = profile(ring), code = bodyTraceCode([ringPart]);
  expect([...table.slice(0, 4 * ACROSS)]).toEqual([...whole]); expect(table.length % (4 * LAYER_TEXELS)).toBe(0); expect(ringPart.tables! % 3).toBe(0);
  // The second row is the mean of what passes through each pair.
  const at = 4 * ACROSS + 4 * 100; expect(table[at]).toBeCloseTo(-Math.log((Math.exp(-whole[800]!) + Math.exp(-whole[804]!)) / 2), 5);
  expect(code).toContain(`const RING_LAYERS = ${ringPart.tables! / 3}u;`); expect(code).toContain(`i % ${LAYER_TEXELS}u`); expect(code).toContain(`vec2u(in_layer % ${COLUMNS}u, in_layer / ${COLUMNS}u)`);
  expect(code).toContain(`RING_LEVELS = ${LEVELS}`); expect(code).toContain(`RING_ACROSS = ${ACROSS}.0`); expect(code).toContain('u32(row) * 1024u');
});
