/** Gas and spray over the old places (land-makers/cloud.ts) in the shader's own reading of them (body/mist.wgsl, mist_store), against what the old picture maker had there. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import mistWgsl from '../../src/shaders/photometric/body/mist.wgsl?raw';
import { CLOUD_HEAD, hasCloud, makeCloud } from '../../src/land-makers/cloud';
import { waterPlace } from '../../src/land-makers/landforms-water/place';
import { AIR_FLOATS, WATER_AT, airOver, airSteps } from '../../src/photometric/body/air';
import { LAND_VIEWS, landScene } from '../../src/photometric/body/land/views';
import { siteOf } from '../../src/photometric/body/land/made';

const forms = mistWgsl.slice(mistWgsl.indexOf('const MIST_FALL_STEPS'), mistWgsl.indexOf('// Depth of all mist'));
/** Loss, and what is left of sun and sky, at points from the box's middle on its own axes. */
function read(words: Uint32Array, body: number[], points: number[][]): Float32Array {
  const rows = new Float32Array(4 + 64 * 24 + words.length + 3 & ~3), out = new Float32Array(points.length * 4); rows[0] = 1; rows.set(body, 4); new Uint32Array(rows.buffer).set(words, 4 + 64 * 24);
  new WgslExec(new WgslParser().parse(`struct AirData { mist: vec4f, mists: array<vec4f, 384>, store: array<u32> }
struct Haze { light: vec3f, soft: vec3f, sharp: vec3f }
@group(0) @binding(0) var<storage, read> air: AirData;
@group(0) @binding(1) var<storage, read> at: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;
${forms}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let m = mist_body(0u); let q = at[id.x].xyz; out[id.x] = vec4f(mist_loss(m, q, 2u), mist_store_lit(m, q), 0.0); }`)).dispatchWorkgroups('main', [points.length, 1, 1], { 0: { 0: rows, 1: new Float32Array(points.flatMap(p => [...p, 0])), 2: out } });
  return out;
}
it('is told without making anything', () => { expect(['fire-geyser-ground', 'fire-eruption-air', 'fire-stripes-air', 'water-falls'].map(hasCloud)).toEqual([true, true, true, true]); expect(['fire-cinder-air', 'fire-smoker-ground', 'water-coast', 'arch'].map(hasCloud)).toEqual([false, false, false, false]); });
it('holds the spray of the falls as the old rays summed it', () => {
  const c = makeCloud({ site: 'water-falls', sun: [0.5, 0.5, 0.7071] }), q = waterPlace('water-falls'), M = q.region.mist!, sag = (c.half[0] ** 2 + c.half[1] ** 2) / (2 * c.R), body = [0, 0, 0, 4, c.half[0], c.half[1], c.half[2] + sag / 2, c.most, 1, 0, 0, c.half[2], 0, 1, 0, 0, 0, 0, 1, 1e4, 0, 0, -sag / 2, 1];
  const points = Array.from({ length: 60 }, (_, i) => c.half.map((h, k) => 0.95 * h * (2 * ((i * [0.618, 0.755, 0.57][k]!) % 1) - 1))), got = read(c.words, body, points); let worst = 0, most = 0;
  points.forEach((p, i) => {
    const x = c.at[0] + p[0]!, y = c.at[1] + p[1]!, z = c.at[2] - q.lift + p[2]! + (p[0]! ** 2 + p[1]! ** 2) / (2 * c.R) - sag / 2; let s = 0; for (const [a, b, h, R, d] of M) { const e = ((x - a) ** 2 + (y - b) ** 2 + (z - h) ** 2) / (R * R); if (e < 9) s += d * Math.exp(-e / 2); }
    worst = Math.max(worst, Math.abs(got[4 * i]! - s)); most = Math.max(most, s); expect(got[4 * i + 1]!).toBeGreaterThanOrEqual(0); expect(got[4 * i + 2]!).toBeLessThanOrEqual(1);
  });
  console.log('falls: words', c.words.length, 'thickest', c.most.toPrecision(3), '1/m; off by at most', worst.toPrecision(2), 'where up to', most.toPrecision(3)); expect(c.words[7]).toBeGreaterThan(CLOUD_HEAD); expect(worst).toBeLessThan(0.04 * c.most);
}, 200000);
it('is as deep, and as bright, along the old camera\'s own rays through the geyser', () => {
  // Fixture: the picture `geyser-ground`, its camera, its maker's own grid and reader; way, depth, light sent and what is left, for a sun of one and a sky of a tenth.
  const old = JSON.parse(readFileSync(new URL('../fixtures/land-makers/gas.json', import.meta.url), 'utf8')) as { id: string; eye: number[]; sun: [number, number, number]; step: number; sky: number; rays: number[][] };
  const c = makeCloud({ site: old.id, sun: old.sun }), sag = (c.half[0] ** 2 + c.half[1] ** 2) / (2 * c.R), body = [0, 0, 0, 4, c.half[0], c.half[1], c.half[2] + sag / 2, c.most, 1, 0, 0, c.half[2], 0, 1, 0, 0, 0, 0, 1, 1e4, 0, 0, -sag / 2, 1], g = new Float32Array(c.words.buffer)[11]!, hg = (k: number, m: number) => (1 - k * k) / (4 * Math.PI * (1 + k * k - 2 * k * m) ** 1.5);
  let deepest = 0, off = 0, dim = 0;
  for (const [x, y, z, tau, light, left] of old.rays.filter(r => r[3]! > 0.3).slice(0, 9) as [number, number, number, number, number, number][]) {
    const points: number[][] = []; for (let t = old.step / 2; t < 140; t += old.step) { const q = [old.eye[0]! + x * t - c.at[0], old.eye[1]! + y * t - c.at[1], old.eye[2]! + z * t - c.at[2]]; q[2]! -= (q[0]! ** 2 + q[1]! ** 2) / (2 * c.R); if (q.every((v, i) => Math.abs(v) < c.half[i]!)) points.push(q); }
    const got = read(c.words, body, points), m = x * old.sun[0] + y * old.sun[1] + z * old.sun[2], ph = 0.75 * hg(g, m) + 0.25 * hg(-0.1, 0); let deep = 0, sent = 0, still = 1;
    points.forEach((_, i) => { const r = got[4 * i]!, k = 1 - Math.exp(-r * old.step); sent += still * k * 0.99 * (got[4 * i + 1]! * ph + old.sky * got[4 * i + 2]!); still *= 1 - k; deep += r * old.step; });
    deepest = Math.max(deepest, tau); off = Math.max(off, Math.abs(deep / tau - 1)); dim = Math.max(dim, Math.abs(sent / light - 1), Math.abs(still - left));
  }
  console.log('geyser: up to', deepest, 'deep; depth off by at most', (100 * off).toFixed(2), '%, light by', (100 * dim).toFixed(2), '%'); expect(off).toBeLessThan(0.02); expect(dim).toBeLessThan(0.02);
}, 300000);
it('leaves every other world without air as it was, with none', () => {
  let bare = 0, traced: string[] = [];
  for (const v of LAND_VIEWS) { const s = landScene(v).spheres[1]!, m = siteOf(v.made), old = m && !m.air; if (old && hasCloud(m.site)) { traced.push(v.id); const a = s.air!; expect(a.pressurePa / (s.gravity! * a.molarKg / 6.022e23) * a.rayleighM2, v.id).toBeLessThan(1e-9); expect(a.dust.depth).toBe(0); } else if (old) { bare++; expect(s.air, v.id).toBeUndefined(); } }
  console.log('air that does not show:', traced.join(' '), '; none:', bare, 'views'); expect(bare).toBeGreaterThan(8);
});
it('has air to be drawn in, without one that shows, where the old world had none', () => {
  for (const v of LAND_VIEWS) { const m = siteOf(v.made); if (!m || !hasCloud(m.site)) continue; const s = landScene(v).spheres[1]!; expect(s.air, v.id).toBeDefined(); }
  const g = 0.113, air = { pressurePa: 1e-7, temperatureK: 15000 * 0.04 * g / 8.314, molarKg: 0.04, rayleighM2: 1e-31, dust: { depth: 0, radiusUm: 1.5, variance: 0.3, index: 1.5, absorbs: [[0.38, 0.0145], [20, 0.1]] as const } }; let done, w = airSteps(air, 2.52e5, g, { channels: [[[0.61, 1]], [[0.55, 1]], [[0.465, 1]]], z: 0 } as never); do { done = w.next(); } while (!done.done);
  const t = airOver(done.value as never, [0.8, 0.8, 0.8]); expect(t.length).toBe(AIR_FLOATS); expect(t.every(Number.isFinite)).toBe(true); expect(t[1]).toBeGreaterThan(90); expect(WATER_AT).toBeGreaterThan(AIR_FLOATS);
}, 60000);
