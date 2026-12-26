import { afterEach, expect, it, vi } from 'vitest';
import { bodyTraceCode } from '../../src/photometric/body/pass';
import { BodyTables, LAYER_TEXELS } from '../../src/photometric/body/tables';
import { ringPart } from '../../src/photometric/body/ring';
import { COLUMNS, ROWS } from '../../src/photometric/body/land/heat';
import { AirBuffer } from '../../src/photometric/body/air-buffer';
import { AIR_BYTES } from '../../src/photometric/body/air';
import { HEAD } from '../../src/photometric/body/aurora';
import { mixes, parts, whole } from './engine/trace-parts';

afterEach(() => vi.unstubAllGlobals());
/** What the trace may bind, and who brings it. The portable limit is 16 sampled textures a stage; with every part there is none left. The views from the suns (body/sunview.ts), the small world's pages, the disc in which planets form and the shadows of things (body/thingsun.ts) have one each; the hole and the sky through bent space share one and never stand together. A small table belongs among the shared ones (body/tables.ts), a picture into an array that is there: do not add a line here for one. */
const TEXTURES: Record<string, readonly string[]> = {
  trace: ['ball_warm', 'land_height', 'land_share', 'land_state', 'land_cover'],
  living: ['t_weather', 't_cloud', 't_cloud_place', 't_cloud_sun', 't_patch', 't_waves'],
  sun: [], giant: [], star: [], rings: [], hole: ['hole_seen'], close: [], sunview: ['sun_sheet_view'], towns: [], thingsun: ['sun_depth'], thrown: [], zodiac: [], bent: ['hole_seen'], small: ['small_sheets'], birth: ['birth_seen'], aurora: [], mirage: [], neutron: [], feeding: [], gassy: [], corona: ['hole_seen'], novashell: ['hole_seen'], mist: [], gas: [], tilted: [], ringforms: [],
};
/** Of the portable 8 storage and 12 uniform buffers a stage. With every part none of either is left: the small world has the last storage buffer. What comes next belongs among the shared tables. */
const MOST = { textures: 16, storage: 7, uniforms: 12, written: 3, samplers: 6 };
/** Four written textures a stage is the portable limit. The living part has the last one, `water_mirror`, for engine/surface/mirror.wgsl; without it the trace writes three. */
const most = (k: keyof typeof MOST, on: readonly string[]) => MOST[k] + Number(k === 'written' && on.includes('living') || k === 'storage' && on.includes('small'));
/** Bindings a layout made from this text has: those that some function reads. */
function bound(code: string) {
  const text = code.replace(/\/\/.*$/gm, '').replace(/fn wind_of_pages\([\s\S]*?\n}/, ''), all = [...text.matchAll(/@group\(\d+\)\s*@binding\(\d+\)\s*var(<[^>]*>)?\s+(\w+)\s*:\s*([\w]+)/g)].filter(m => text.split(new RegExp(`\\b${m[2]}\\b`)).length > 2);
  const names = (f: (m: RegExpMatchArray) => boolean) => all.filter(f).map(m => m[2]!);
  return { textures: names(m => /^texture_(?!storage)/.test(m[3]!)), storage: names(m => /storage/.test(m[1] ?? '')), uniforms: names(m => m[1] === '<uniform>'), written: names(m => /^texture_storage/.test(m[3]!)), samplers: names(m => /^sampler/.test(m[3]!)) };
}
it('no mix of parts binds more than its budget, and no part a texture that is not on the list', () => {
  for (const [name, code] of Object.entries(mixes())) {
    const b = bound(code), on = name.split('-');
    expect(b.textures.sort(), name).toEqual([...new Set(on.flatMap(p => TEXTURES[p]!))].sort());
    for (const k of ['textures', 'storage', 'uniforms', 'written', 'samplers'] as const) expect(b[k].length, `${name}: ${k} ${b[k].join(' ')}`).toBeLessThanOrEqual(most(k, on));
  }
  expect(Object.keys(TEXTURES).sort()).toEqual(['trace', ...parts.map(p => p.id)].sort());
  for (const on of whole) expect(16 - bound(bodyTraceCode(on)).textures.length).toBe(0);
});
it('gives each part its own run of layers, and says when what was there is gone', () => {
  vi.stubGlobal('GPUTextureUsage', { TEXTURE_BINDING: 4, COPY_DST: 2 });
  const made: number[][] = [], wrote: { origin: number[]; size: number[] }[] = [], dev = { createTexture: (d: { size: number[] }) => { made.push(d.size); return { destroy() {} }; }, queue: { writeTexture: (to: { origin: number[] }, _d: unknown, _l: unknown, size: number[]) => { wrote.push({ origin: to.origin, size }); }, onSubmittedWorkDone: () => Promise.resolve() } } as unknown as GPUDevice, t = new BodyTables(dev);
  expect(t.lay([['heat', 2]])).toBe(true); expect(made).toEqual([[COLUMNS, ROWS, 2]]); expect(t.lay([['heat', 2]])).toBe(false); expect(t.room('heat').fresh).toBe(false);
  expect(t.lay([['heat', 2], ['rings', ringPart.tables!]])).toBe(true);
  const r = t.room('rings'); expect(r).toMatchObject({ first: 2, fresh: true }); r.put(3, new Float32Array(4 * LAYER_TEXELS * 3)); expect(wrote).toEqual([{ origin: [0, 0, 5], size: [COLUMNS, ROWS, 3] }]);
  expect(() => t.room('star')).toThrow('star'); expect(() => r.put(0, new Float32Array(4))).toThrow('whole layers'); expect(() => t.lay([['heat', 1], ['heat', 1]])).toThrow('heat');
});
it('reads a texel by number where the tables lay it', () => {
  const code = bodyTraceCode([ringPart]); expect(code).toContain(`i % ${LAYER_TEXELS}u`); expect(code).toContain(`vec2u(in_layer % ${COLUMNS}u, in_layer / ${COLUMNS}u)`);
});
it('lays cloud, aurora and smoke in the one buffer of the air, and all of the largest have room in the portable 128 MiB', () => {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 128, COPY_DST: 8 });
  const sizes: number[] = [], wrote: [number, number][] = [], dev = { createBuffer: (d: { size: number }) => { sizes.push(d.size); return { size: d.size, destroy() {} }; }, queue: { writeBuffer: (_b: unknown, at: number, d: ArrayBufferView) => { wrote.push([at - AIR_BYTES, d.byteLength]); }, onSubmittedWorkDone: async () => {} } } as unknown as GPUDevice;
  // The ovals of Jupiter and Mars are the largest: 1500 by 3000 places, a light on the ground of 125 by 250, 26 tables of heights. The clouds of old places measured so far take up to 3 MB; here one takes ten times that.
  const a = new AirBuffer(dev, 'air'), words = (n: number) => new Uint32Array(n), cloud = { words: words(32 * 2 ** 18), version: 1 }, sky = { words: words(HEAD + 4.5e6 + 125 * 250 + 26 * 256), version: 1 }, fume = { head: words(1536), data: [words(1e5)], words: 1e5, key: 'a' };
  wrote.length = 0; expect(a.lay(cloud, fume, sky)).toBe(true); const c = cloud.words.byteLength, s = sky.words.byteLength; expect(wrote).toEqual([[0, c], [c, s], [c + s, 6144], [c + s + 6144, 4e5]]); expect(a.sky).toBe(cloud.words.length + 1);
  expect(Math.max(...sizes)).toBeLessThan(2 ** 27);
  // The next picture writes the smoke's head and the aurora's, and no map again.
  wrote.length = 0; expect(a.lay(cloud, fume, sky)).toBe(false); a.skyHead(words(HEAD)); expect(wrote).toEqual([[c + s, 6144], [c, 4 * HEAD]]);
  // Another map is laid anew; without any the head of the view says so.
  expect(a.lay(cloud, fume, { ...sky, version: 2 })).toBe(true); expect(a.lay(cloud, fume)).toBe(true); expect(a.sky).toBe(0);
});
