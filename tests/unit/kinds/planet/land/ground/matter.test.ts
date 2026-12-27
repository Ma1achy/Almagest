// The ground close by, made of the engine's materials (kinds/planet/land/ground/matter.wgsl, engine/matter/surface/ground.ts). Run by the wgsl_reflect interpreter; no graphics chip has run it.
import { afterEach, describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import wgsl from '../../../../../../src/kinds/planet/land/ground/matter.wgsl?raw';
import { GROUND_CELL_M, WIDEST_M, groundEye, groundMatterCode, groundRows, groundWords, type GroundPlace } from '../../../../../../src/engine/matter/surface/ground';
import { DRY } from '../../../../../../src/kinds/planet/land/ground/relief';
import { LIVE } from '../../../../../../src/kinds/planet/living/ground/relief';
import { SUBSTANCES as SOILS, reflectance, type Substance } from '../../../../../../src/kinds/planet/land/page/spectra';
import { exact } from '../../../../engine/matter/twin';

const BANDS = { channels: [[[.65, 1]], [[.55, 1]], [[.45, 1]]] as [number, number][][], z: 0 }, MARS: GroundPlace = { seed: 7, gravity: 3.7, ageGyr: 4, air: true, rainMm: 0 }, R = 3.39e6;
const EARTH: GroundPlace = { seed: 7, gravity: 9.8, ageGyr: 3, air: true, rainMm: 2 };
let list: readonly Substance[] = DRY, words = groundWords(DRY, MARS, BANDS);
type V3 = readonly [number, number, number];
const unit = (v: readonly number[]): V3 => { const l = Math.hypot(...v); return [v[0]! / l, v[1]! / l, v[2]! / l]; };
/** `body` for each of n places; `g`: its numbers from `given`, a vec4 each `wide`. What the trace gives the text (land.wgsl) stands for itself here. */
function run(n: number, given: number[], body: string, each: number, eye = groundEye([0, 0, 1], R, 0, MARS), under: V3 = [0, 0, 1], aboveM = 2): Float32Array {
  const all = words.slice(); all.set(eye); const out = new Float32Array(n * each), code = exact(groundMatterCode(wgsl)).replaceAll('0xffffffffu', '0xffff00u').replace('@group(0) @binding(23) var<uniform> near_ground', '@group(0) @binding(0) var<storage, read> near_ground');
  const w = all.map(x => x === 0xffffffff ? 0xffff00 : x), soil = Array.from({ length: 8 }, (_, i) => list[i] ? [.65, .55, .45].map(um => reflectance(list[i]!, um)) : [.3, .3, .3]);
  new WgslExec(new WgslParser().parse(`struct Lie { slope: vec3f, spread: f32, sent: vec3f, high: f32, strewn: vec4f, soils: array<f32, 8>, grain: vec3f, sand: vec3f }
struct SoilHere { sent: vec3f, inertia: f32 }
struct BodyHere { under: vec3f, radius: f32, above: f32, pixel: f32, pad0: f32, pad1: f32, soils: array<SoilHere, 8> }
struct LandsHere { bodies: array<BodyHere, 1> }
@group(0) @binding(3) var<storage, read> lands: LandsHere;
var<private> ground: u32;
${code}
@group(0) @binding(1) var<storage, read> given: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;
fn put(slot_at: u32, given_v: vec3f) { out[slot_at] = given_v.x; out[slot_at + 1u] = given_v.y; out[slot_at + 2u] = given_v.z; }
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; let o = i * ${each}u; ground = 0u;
  ${body} }`)).dispatchWorkgroups('main', [n, 1, 1], { 0: { 0: w, 1: new Float32Array(given), 2: out, 3: new Float32Array([...under, R / 1e3, aboveM / 1e3, .0005, 0, 0, ...soil.flatMap(s => [...s, 0])]) } });
  return out;
}
/** Places on a square of `wide` m, with their soils. The broad noise is asked at every height: in the level of its own whole numbers it is stronger than elsewhere, and no ground lies there alone. */
const PATTERN = (soils: number[], pebbles: number) => `let g = given[i]; var s: array<f32, 8>; ${soils.map((x, k) => `s[${k}] = ${x.toFixed(4)};`).join(' ')}
  let q = ground_pattern(s, ${pebbles.toFixed(4)}, g.xyz, vec3f(0.0, 0.0, 1.0), g.w, 5u, vec2f(broad_noise(vec3f(g.xy * 11.0, g.x * 3.7), 8.0, 1u), broad_noise(vec3f(g.xy * 17.0, g.y * 5.3), 32.0, 2u))); put(o, q.sent); put(o + 3u, q.n); put(o + 6u, q.sand); out[o + 9u] = q.rough2;`;
let state = 5; const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
const square = (n: number, wide: number, fp: number) => Array.from({ length: n }, () => [random() * wide, random() * wide, 0, fp]).flat();
const mean = (soils: number[], um: number) => soils.reduce((a, x, i) => a + (x && list[i] ? x * reflectance(list[i]!, um) : x * .3), 0);

// The interpreter works without a pause: let the runner hear from it between two tests.
afterEach(() => new Promise<void>(r => { setTimeout(r); }));

describe('the rows of a ground', () => {
  it('has one for every soil its pages can name, the same for the same world, others for another', () => {
    const a = groundRows(DRY, MARS); expect(a).toHaveLength(DRY.length + 2); expect(a.every(r => r)).toBe(true); expect(groundRows(DRY, MARS)).toEqual(a); expect(groundRows(DRY, { ...MARS, seed: 8 })).not.toEqual(a);
    expect(groundRows(['shade'], MARS)[0]).toBeNull();
    const all = (Object.keys(SOILS) as Substance[]).filter(x => x !== 'shade'); groundRows(all, MARS).forEach((r, i) => expect(r, all[i] ?? 'more').not.toBeNull());
  });
  it('grows nothing where no rain falls, and has ripples only where there is air', () => {
    for (const r of groundRows(DRY, MARS)) { expect(r!.answers.life).toBe(0); expect(r!.answers.water).toBe(0); }
    const ripple = (w: GroundPlace) => groundRows(DRY, w)[DRY.indexOf('dark sand')]!.own[4]!; expect(ripple({ ...MARS, air: false })).toBe(0); expect(ripple({ ...MARS, gravity: 1.5 })).toBeGreaterThan(ripple(MARS));
  });
});

describe('the pattern', () => {
  const soils = [.2, .1, .3, .25, .1, .05, 0, 0];
  it.each([[soils, 0, .001], [soils, .15, .02], [soils, 0, .1], [soils, .15, .5], [[0, 0, 0, 1, 0, 0, 0, 0], 0, .002], [[1, 0, 0, 0, 0, 0, 0, 0], .1, .002]])('keeps the colour the pages give: soils %j, pebbles %f, %f m a pixel', (s, pebbles, fp) => {
    const N = 700, out = run(N, square(N, 90, fp), PATTERN(s, pebbles), 10), sum = [0, 0, 0]; for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) sum[c]! += out[10 * i + c]! / N;
    [.65, .55, .45].forEach((um, c) => expect(Math.abs(sum[c]! / mean(s, um) - 1), `${sum[c]} for ${mean(s, um)}`).toBeLessThan(.15));
  }, 240000);
  it('is no even sheet close by: grains tilt, and their colours differ; from afar it is one', () => {
    const N = 250, of = (fp: number) => { const out = run(N, square(N, 20, fp), PATTERN(soils, .1), 10), r = Array.from({ length: N }, (_, i) => out[10 * i]!), m = r.reduce((a, x) => a + x / N, 0); return { spread: Math.sqrt(r.reduce((a, x) => a + (x - m) ** 2 / N, 0)) / m, tilt: Array.from({ length: N }, (_, i) => 1 - out[10 * i + 5]!).reduce((a, x) => a + x / N, 0) }; };
    const near = of(.002), far = of(60); expect(near.spread).toBeGreaterThan(.25); expect(near.tilt).toBeGreaterThan(.005);   // 6 degrees and more, as a mean
     expect(far.spread).toBeLessThan(.02); expect(far.tilt).toBeLessThan(.002);
  }, 240000);
  it('has pebbles on as much of the ground as the pages say, and its soil between them', () => {
    const N = 900, at = square(N, 30, .002), bare = run(N, at, PATTERN([0, 0, 0, 1, 0, 0, 0, 0], 0), 10);
    for (const share of [.02, .1, .3]) { const some = run(N, at, PATTERN([0, 0, 0, 1, 0, 0, 0, 0], share), 10); let other = 0; for (let i = 0; i < N; i++) if (Math.abs(some[10 * i]! / bare[10 * i]! - 1) > .02 || Math.abs(some[10 * i + 3]! - bare[10 * i + 3]!) > .02) other++;
      console.log(`pebbles ${share}: ${(other / N).toFixed(3)} of the places are other than bare soil`); expect(other / N).toBeGreaterThan(.6 * share); expect(other / N).toBeLessThan(1.4 * share + .01); }
  }, 240000);
  it('says by how much it changes the second soil, and leaves it alone under grass', () => {
    const N = 700, sand = run(N, square(N, 90, .002), PATTERN([.3, .7, 0, 0, 0, 0, 0, 0], 0), 10); let m = 0; for (let i = 0; i < N; i++) m += sand[10 * i + 6]! / N; expect(Math.abs(m - 1)).toBeLessThan(.18);
    const none = run(20, square(20, 9, .002), PATTERN([1, 0, 0, 0, 0, 0, 0, 0], 0), 10); for (let i = 0; i < 20; i++) expect(none[10 * i + 6]).toBe(1);
    const grass = run(60, square(60, 90, 60), PATTERN([0, .5, 0, 0, 0, 0, .5, 0], 0), 10); for (let i = 0; i < 60; i++) expect(grass[10 * i + 6]).toBeCloseTo(1, 3);
  }, 240000);
});

describe('living ground', () => {
  // The land at 0 N 170 W of the wet world, as its page has it.
  const here = [.02, .06, .01, .11, 0, 0, .8, 0], lum = (o: Float32Array, i: number) => (o[10 * i]! + o[10 * i + 1]! + o[10 * i + 2]!) / 3;
  it('has a build for its leaves, keeps the colour of its page at every distance, and is even at none that a person sees', () => {
    list = LIVE; words = groundWords(LIVE, EARTH, BANDS);
    try {
      const rows: string[] = [], seen: number[] = [], most: number[] = [];
      // Leaves alone, for what their build itself is off by.
      { const only = [0, 0, 0, 0, 0, 0, 1, 0], N = 1200, out = run(N, square(N, 2000, .001), PATTERN(only, 0), 10, groundEye([0, 0, 1], R, 0, EARTH)); rows.push(`leaves alone, 0.001 m a pixel: over the page ${[.65, .55, .45].map((um, c) => { let a = 0; for (let i = 0; i < N; i++) a += out[10 * i + c]! / N; return (a / mean(only, um)).toFixed(3); }).join(' ')}`); }
      // Two kilometres of ground: soils lie in fields of 32 m, and 90 m hold too few of them to have the shares of the page.
      for (const fp of [.001, .005, .02, .1, .4, 1, 3, 10, 60]) {
        const N = 1800, out = run(N, square(N, 2000, fp), PATTERN(here, .014), 10, groundEye([0, 0, 1], R, 0, EARTH)), m = [0, 1, 2].map(c => { let a = 0; for (let i = 0; i < N; i++) a += out[10 * i + c]! / N; return a; }), mid = (m[0]! + m[1]! + m[2]!) / 3; let s = 0; for (let i = 0; i < N; i++) s += (lum(out, i) / mid - 1) ** 2 / N;
        const over = [.65, .55, .45].map((um, c) => m[c]! / mean(here, um)); rows.push(`${fp} m a pixel: over the page ${over.map(x => x.toFixed(2)).join(' ')}, differs by ${Math.sqrt(s).toFixed(3)}`); seen.push(Math.sqrt(s)); most.push(Math.max(...over.map(x => Math.abs(x - 1))));
      }
      console.log(rows.join('\n')); expect(Math.max(...most), rows.join('\n')).toBeLessThan(.12); expect(seen[0]).toBeGreaterThan(.3); for (const s of seen.slice(0, 7)) expect(s).toBeGreaterThan(.08); expect(seen.at(-1)).toBeLessThan(.02);
      // It fades: no step from one distance to the next.
      for (let i = 1; i < seen.length; i++) expect(seen[i]!).toBeLessThan(1.25 * seen[i - 1]! + .02);
    } finally { list = DRY; words = groundWords(DRY, MARS, BANDS); }
  }, 600000);
});

describe('on the ground', () => {
  /** The same places looked at with the eye over `e`: p in m along two ways from a fixed place. */
  const n0 = unit([.31, -.52, .79]), a = unit([n0[1], -n0[0], 0]), b: V3 = [n0[1] * a[2] - n0[2] * a[1], n0[2] * a[0] - n0[0] * a[2], n0[0] * a[1] - n0[1] * a[0]];
  const place = (x: number, y: number) => unit(n0.map((v, k) => v + (x * a[k]! + y * b[k]!) / R));
  const look = (e: V3, at: V3[], aboveM = 2) => run(at.length, at.flatMap(p => [...p.map((x, k) => x - e[k]!), 0]), `var l: Lie; l.sent = vec3f(0.1); l.soils[0] = 0.4; l.soils[3] = 0.6; let q = ground_near(l, given[i].xyz); put(o, q.sent); put(o + 3u, q.grain); put(o + 6u, q.sand); out[o + 9u] = q.spread;`, 10, groundEye(e, R, 0, MARS), e, aboveM);
  it('lies still when the eye moves, also over the border of a cube', () => {
    const at = Array.from({ length: 160 }, (_, i) => place(i * .71 % 6, i * .31 % 5)), one = look(place(0, 0), at), two = look(place(1.3, -.9), at); let worst = 0;
    // Another distance is another width of a pixel: the two eyes stand about as far from the middle, and the pattern may differ by that little.
    at.forEach((_, i) => { worst = Math.max(worst, Math.abs(one[10 * i]! - two[10 * i]!)); }); expect(at.filter((_, i) => Math.abs(one[10 * i]! - two[10 * i]!) > .02).length, `worst ${worst}`).toBeLessThan(8);
    const k = Math.floor(n0[0] * R / GROUND_CELL_M), step = (k * GROUND_CELL_M - n0[0] * R) / (a[0] || 1), over = Array.from({ length: 120 }, (_, i) => place(step + (i % 12 - 6) * .8, Math.floor(i / 12) * .6)), c1 = groundEye(place(step - 1, 2), R, 0, MARS), c2 = groundEye(place(step + 1, 2), R, 0, MARS);
    expect([...new Int32Array(c1.buffer, 0, 3)]).not.toEqual([...new Int32Array(c2.buffer, 0, 3)]);
    const l1 = look(place(step - 1, 2), over), l2 = look(place(step + 1, 2), over); expect(over.filter((_, i) => Math.abs(l1[10 * i]! - l2[10 * i]!) > .03).length).toBeLessThan(10);
  }, 240000);
  it.each([['snow', [.85, .87, .9]], ['sulphur', [.7, .6, .15]], ['red dust', [.3, .13, .05]], ['moss', [.05, .12, .03]]])('keeps the colour of ground that a maker painted, and lets its grains differ: %s', (_, c) => {
    const at = Array.from({ length: 300 }, (_, i) => place(i * .71 % 6, i * .31 % 5)), out = run(at.length, at.flatMap(p => [...p.map((x, k) => x - n0[k]!), 0]), `var l: Lie; l.sent = vec3f(${c.map(x => x.toFixed(3)).join(', ')}); l.soils[3] = 1.0; let q = ground_near(l, given[i].xyz); put(o, q.sent); put(o + 3u, q.grain);`, 10, groundEye(n0, R, 0, MARS), n0);
    const mean = [0, 1, 2].map(k => at.reduce((a, _, i) => a + out[10 * i + k]! / at.length, 0)), spread = Math.sqrt(at.reduce((a, _, i) => a + (out[10 * i]! / mean[0]! - 1) ** 2 / at.length, 0));
    console.log(`painted ${c.join(' ')}: near by ${mean.map(x => x.toFixed(3)).join(' ')}, grains differ by ${spread.toFixed(3)}`); mean.forEach((x, k) => expect(Math.abs(x / c[k]! - 1)).toBeLessThan(.15)); expect(spread).toBeGreaterThan(.02);
  }, 240000);
  it('is what the pages say where a pixel is too wide for it, and on any other ball', () => {
    const e = place(0, 0), out = look(e, [place(0, 0), place(5, 3)], WIDEST_M / .0005 * 1.01); for (const i of [0, 1]) { expect([...out.subarray(10 * i, 10 * i + 3)].every(x => Math.abs(x - .1) < 1e-7)).toBe(true); expect([...out.subarray(10 * i + 3, 10 * i + 9)]).toEqual([0, 0, 0, 1, 1, 1]); }
    const other = run(1, [0, 0, 0, 0], 'var l: Lie; l.sent = vec3f(0.1); l.soils[0] = 1.0; let q = ground_near(l, given[i].xyz); put(o, q.sent); put(o + 3u, q.sand);', 6, groundEye(e, R, -1, MARS), e); expect([...other].map(x => +x.toFixed(6))).toEqual([.1, .1, .1, 1, 1, 1]);
  });
});
