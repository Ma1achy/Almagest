// Mist in the march of the air (surface/mist.ts, engine/body/shaders/mist.wgsl), its shader's own functions run by the wgsl_reflect interpreter.
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { inlined } from './inlined';
import mistWgsl from '../../../src/engine/body/shaders/mist.wgsl?raw';
import { bodyTraceCode } from '../../../src/engine/body/pass';
import { mistAt, mistNext, mistPart } from '../../../src/engine/body/mist-part';
import { livingPart } from '../../../src/kinds/planet/living/compose';
import { MIST_FLOATS, MOST_MIST, mistRows, mistsOf } from '../../../src/engine/surface/mist';
import type { Mist } from '../../../src/core/mist';
import type { Seen } from '../../../src/engine/items';
import { HOLM, isles } from '../../../src/makers/ground/isles/isles';
import { fallsOf, puffsOf } from '../../../src/makers/ground/isles/growth';

const thing = (mists: readonly Mist[], at = [0, 0, -500], key = 'a') => ({ at, axes: [[1, 0, 0], [0, 0, 1], [0, -1, 0]], entry: { key, kind: { mist: () => mists }, item: { data: null } } }) as unknown as Seen;
const HAZE = 'struct Haze { light: vec3f, soft: vec3f, sharp: vec3f }', forms = mistWgsl.slice(mistWgsl.indexOf('const MIST_FALL_STEPS'), mistWgsl.indexOf('// Depth of all mist')), met = mistWgsl.slice(mistWgsl.indexOf('fn mist_met('));
function run(m: Mist | null, points: number[][], main: string): Float32Array {
  const rows = mistRows(m ? mistsOf([thing([m])]) : [], () => 1, 100), out = new Float32Array(points.length * 4), at = new Float32Array(points.flatMap(p => [...p, 0].slice(0, 4)));
  new WgslExec(new WgslParser().parse(`struct AirData { mist: vec4f, mists: array<vec4f, ${MOST_MIST * 6}>, store: array<u32> }
${HAZE}
@group(0) @binding(0) var<storage, read> air: AirData;
@group(0) @binding(1) var<storage, read> at: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;
${forms}
${met}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { ${main} }`)).dispatchWorkgroups('main', [points.length, 1, 1], { 0: { 0: rows, 1: at, 2: out } });
  return out;
}
/** Loss at points of the body's own axes. */
const loss = (m: Mist, points: number[][]): number[] => { const o = run(m, points, 'out[id.x] = vec4f(mist_loss(mist_body(0u), at[id.x].xyz, 4u));'); return points.map((_, i) => o[4 * i]!); };
const big = isles(HOLM, -6000, -6000, 6000, 6000, 12)[0]!, falls = fallsOf(HOLM, big, [2, 1]), puffs = puffsOf(big, 9, [2, 1]);

it('a large piece has five falls from its rim and cloud round it, a splinter neither', () => {
  expect(falls.length).toBe(5); expect(puffs.length).toBe(13);
  for (const f of falls) if (f.is === 'fall') { expect(f.at[2]).toBeGreaterThan(200); expect(f.high).toBeLessThan(f.at[2]); expect(Math.hypot(...f.out)).toBeCloseTo(1, 6); }
  expect(puffsOf({ ...big, R: 20 }, 9, [2, 1])).toEqual([]);
});
it('a fall is dense at its lip, thins to mist, and ends inside the box that is walked', () => {
  const f = falls[0]!; if (f.is !== 'fall') throw new Error();
  // The way out is followed first, then the body is cut across there: at the lip it is a sheet a hand thick.
  const across = (h: number) => {
    const reach = 4 + 0.5 * h, line = Array.from({ length: 1200 }, (_, i) => [(i / 1199 - 0.2) * 2 * reach, 0.13 * f.half, -h]), a = loss(f, line), x = line[a.indexOf(Math.max(...a))]![0]!, w = 0.4 + 0.12 * h, wide = f.half + 0.25 * h;
    const l = loss(f, Array.from({ length: 1600 }, (_, i) => [x + ((i % 40) / 39 - 0.5) * 2 * w, (Math.floor(i / 40) / 39 - 0.5) * 2 * wide, -h]));
    return { most: Math.max(...l), wide: 2 * wide * l.filter(v => v > 1e-3).length / 1600 };
  };
  const near = across(4), mid = across(0.3 * f.high), foot = across(0.97 * f.high);
  console.log('m across', (2 * f.half).toFixed(1), 'falls', f.high.toFixed(0), 'm; loss a metre at 4 m', near.most.toFixed(2), 'a third down', mid.most.toFixed(3), 'at the foot', foot.most.toFixed(5));
  expect(near.most).toBeGreaterThan(5 * mid.most); expect(mid.most).toBeGreaterThan(0.001); expect(foot.most).toBeLessThan(mid.most);
  expect(Math.max(...loss(f, [[0, 0, 1], [0, 0, -f.high - 1], [300, 300, -20]]))).toBe(0);
}, 60000);
it('a puff has body in its middle and none at its skin', () => {
  const p = puffs[0]!; if (p.is !== 'puff') throw new Error();
  const inner = loss(p, Array.from({ length: 200 }, (_, i) => p.half.map((h, k) => 0.5 * h * (((i * [0.618, 0.755, 0.57][k]!) % 1) - 0.5)))), skin = loss(p, [[p.half[0], 0, 0], [0, p.half[1] * 1.01, 0], [0, 0, -p.half[2]]]);
  expect(inner.reduce((a, x) => a + x, 0) / 200).toBeGreaterThan(0.2 * p.loss); expect(Math.max(...inner)).toBeLessThanOrEqual(p.loss * 1.0001); expect(Math.max(...skin)).toBe(0);
});
it('keeps the largest, near first, and fades the last of a full list', () => {
  const many = Array.from({ length: 90 }, (_, i) => thing([puffs[0]!], [0, 0, -3000 * 1.02 ** i], `k${i}`)), list = mistsOf(many);
  expect(list.length).toBe(MOST_MIST); for (let i = 1; i < list.length; i++) expect(Math.hypot(...list[i]!.mid)).toBeGreaterThanOrEqual(Math.hypot(...list[i - 1]!.mid));
  expect(list[0]!.held).toBe(1); expect(list[MOST_MIST - 1]!.held).toBeLessThan(0.1); expect(mistRows(list, () => 1, 0).length).toBe(MIST_FLOATS); expect(mistsOf([])).toEqual([]);
});
it('the march takes a body in once, where it comes to it, and not when a cloud or a rock stands before it', () => {
  // One body at 3 km that lets half through; marches of ten steps that end at 2 and at 5 km.
  const o = run(null, [[2], [5]].map(e => [e[0]!, 0, 0]), `mist_hits = 1u; mist_list[0] = MistHit(vec3f(0.25), 0.5, 3.0);
    var h = Haze(vec3f(1.0), vec3f(0.8), vec3f(0.8)); var t = 0.0; for (var i = 1u; i <= 10u; i++) { let n = at[id.x].x * f32(i) / 10.0; h = mist_met(h, t, n); t = n; } out[id.x] = vec4f(h.light.x, h.soft.x, h.sharp.x, 0.0);`);
  [1, 0.8, 0.8].forEach((x, i) => expect(o[i]).toBeCloseTo(x, 6)); [1 + 0.8 * 0.25, 0.4, 0.4].forEach((x, i) => expect(o[4 + i]).toBeCloseTo(x, 6));
});
it('a world without mist pays comparisons only: every use of the list stands behind one', () => {
  const t = bodyTraceCode([livingPart, mistPart]), uses = [...t.matchAll(/\b(mist_depth|mist_met|mist_walk|mist_body)\(/g)].map(m => t.slice(t.lastIndexOf('\n', m.index) + 1, t.indexOf('\n', m.index)).trim()).filter(l => !l.startsWith('fn '));
  for (const l of uses.filter(x => /mist_depth|mist_met/.test(x))) expect(l).toMatch(/if \((air\.mist\.x > 0\.0|mist_hits > 0u)/);
  for (const f of ['mist_gather', 'life_mist']) expect(new RegExp(`fn ${f}\\([^{]*\\{\\s*mist_hits = 0u;\\s*if \\(air\\.mist\\.x < 1\\.0[^\\n]*return; \\}`).test(t), f).toBe(true);
  // The mirror in water, the way out of the sea and the ray of the eye ask for theirs in one place, a turn each.
  expect(t.match(/\blife_mist\(/g)!.length).toBe(2);
});
it('a scene that has seen no mist compiles none of its forms, and is walked by all the same', () => {
  const t = bodyTraceCode([livingPart]), m = bodyTraceCode([livingPart, mistPart]);
  expect(t).toContain('-> MistHit { return MistHit(vec3f(0.0), 1.0, 0.0); }'); expect(t).toMatch(/fn mist_depth\([^{]*\{ return 0\.0; \}/); expect(m).not.toContain('{ return MistHit(vec3f(0.0), 1.0, 0.0); }');
  // Without mist the list is not even gathered; with it, an empty walk leaves a body out: nothing of the light or the share changes.
  expect(t).toMatch(/fn mist_gather\([^{]*\{\s*mist_hits = 0u;\s*\}/); expect(m).toContain('if (one.left >= 0.9999 && all(one.light <= vec3f(0.0))) { continue; }');
  expect(inlined(t, 'body_trace').calls.has('mist_look')).toBe(false); expect(inlined(m, 'body_trace').calls.get('mist_look')).toBeGreaterThan(0);
});
it('low fog takes from a ray what the old plant maker took: full below its level, thinning over it', () => {
  // draw/main.rs `fogged`, its `col`: from height z0 over the level, climbing dz a metre, l metres.
  const old = (h: number, z0: number, dz: number, l: number) => { if (Math.abs(dz) < 1e-4) return l * Math.exp(-Math.max(z0, 0) / h); const z1 = z0 + dz * l, a = Math.min(z0, z1), b = Math.max(z0, z1); return (Math.max(Math.min(b, 0) - Math.min(a, 0), 0) + h * (Math.exp(-Math.max(a, 0) / h) - Math.exp(-Math.max(b, 0) / h))) / Math.abs(dz); };
  const rays = [[1, 0, 900], [1, -0.05, 60], [1, 0.2, 400], [-0.5, 0.03, 300], [0.2, -0.001, 1500], [-1, 0, 50]];
  for (const [loss, falls] of [[0.004, 1], [0.022, 9], [0.0022, 40]] as const) {
    const m: Mist = { is: 'low', at: [0, 0, 0], half: [4000, 4000, Math.max(12, 6 * falls)], loss, falls };
    const o = run(m, rays, 'let m = mist_body(0u); let r = at[id.x].xyz; let w = vec3f(sqrt(1.0 - r.y * r.y), 0.0, r.y); let dt = r.z / 16.0; var s = 0.0; for (var i = 0u; i < 16u; i++) { s += dt * mist_low_mean(m, vec3f(0.0, 0.0, r.x) + w * ((f32(i) + 0.5) * dt), w, dt); } out[id.x] = vec4f(s, mist_span(m, vec3f(0.0, 0.0, r.x), w), 0.0);');
    rays.forEach(([z0, dz, l], i) => { const want = loss * old(falls, z0!, dz!, l!); expect(Math.abs(o[4 * i]! - want), `${falls} ${i}`).toBeLessThan(0.004 * want + 1e-5); expect(o[4 * i + 1]).toBe(0); });
  }
  // The round edge is soft, and what is left above its box is next to nothing.
  const m: Mist = { is: 'low', at: [0, 0, 0], half: [4000, 4000, 12], loss: 0.004, falls: 1 }, [mid, edge, top] = loss(m, [[0, 0, -1], [3999, 0, -1], [0, 0, 12]]); expect(mid).toBeCloseTo(0.004, 6); expect(edge).toBeLessThan(1e-6); expect(top).toBeLessThan(1e-7);
});
it('mist that comes after the first picture of a place comes in softly, and is whole at once after a cut', () => {
  const m: Mist = { is: 'low', at: [0, 0, 0], half: [40, 40, 12], loss: 0.004, falls: 1 }, rows = mistRows(mistsOf([thing([m])]), () => 0.5, 0), last = 4 + 24 - 1;
  expect(rows[last]).toBe(0.5); expect(mistAt(rows, 1)).toBe(rows); expect(mistAt(rows, 0)[last]).toBe(0); expect(mistAt(rows, 0.5)[last]).toBeCloseTo(0.25, 6); expect(rows[last]).toBe(0.5);
  let was = 0; for (let x = 0; x <= 1; x += 0.02) { const now = mistAt(rows, x)[last]!; expect(now).toBeGreaterThanOrEqual(was); expect(now - was).toBeLessThan(0.02); was = now; }
  // Every form is scaled by it: losses in the walk and in the shade, and what is no loss a metre where the walk ends.
  expect(mistWgsl).toMatch(/m\.there < 1\.0 && m\.sort == 8u[^\n]*one\.left = mix\(1\.0, one\.left, m\.there\)/); expect(mistWgsl).toContain('depth += dt * m.there * mist_loss(');
});
it('the fade begins at nothing once the trace has mist, ends whole within two seconds, and never jumps', () => {
  expect(mistNext(0.7, false, 0.016)).toBe(0);
  for (const dt of [0.008, 0.016, 0.05, 3]) {
    let x = 0, t = 0, n = 0, shown = 0;
    while (x < 1) { const next = mistNext(x, true, dt), now = next * next * (3 - 2 * next); expect(next).toBeGreaterThan(x); expect(now - shown).toBeLessThan(0.14); shown = now; x = next; t += Math.min(dt, 0.1); expect(++n).toBeLessThan(400); }
    expect(x).toBe(1); expect(shown).toBe(1); expect(t).toBeLessThan(2); expect(mistNext(x, true, dt)).toBe(1);
  }
  expect(mistNext(0.3, true, Infinity)).toBe(1);
});
