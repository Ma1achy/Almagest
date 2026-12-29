import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import airWgsl from '../../../src/engine/body/shaders/air.wgsl?raw';
import waterWgsl from '../../../src/kinds/planet/living/shaders/sea.wgsl?raw';
import { soaks } from '../../../src/kinds/planet/living/gas';
import { KINDS } from '../../../src/kinds/index';
import { lightCode } from '../../../src/engine/surface/pipes';
import { livingPart } from '../../../src/kinds/planet/living/compose';
import { bodyTraceCode } from '../../../src/engine/body/pass';
import { keyOf } from '../../../src/kinds/planet/living/relief';
import { WORLDS } from '../../../src/kinds/planet/living/record';
import { DEPTHS, HEIGHTS, INDEX, KEPT, SOURCES, STEEPEST, UPS, WATER_ROWS, byGrains, byMolecules, byShore, depthAt, mirror, onLevel, optics, pigment, pure, solve, seaIn, sentUp, waterOf, waterSteps, type Water } from '../../../src/kinds/planet/living/water';

const SEA: Water = { chl: 0.12, cdom: 0, silt: 0, chalk: 0 };
it('takes light as measured waters do', () => {
  // Solonenko and Mobley 2015 at 450, 500 and 550 nm, clear ocean and coast, as the old maker was held to them.
  for (const [w, list, most] of [[{ ...SEA, chl: 0.05 }, [[450, 0.0205], [500, 0.0275], [550, 0.062]], 1.35], [{ ...SEA, chl: 1.6, cdom: 0.06 }, [[450, 0.13], [500, 0.072], [550, 0.079]], 1.6]] as const) for (const [nm, a] of list) { const v = pure(nm) + pigment(nm, w.chl) + w.cdom * Math.exp(-0.014 * (nm - 440)); expect(v / a).toBeGreaterThan(0.6); expect(v / a).toBeLessThan(most); }
  expect(optics(SEA, 0.65).takes).toBeGreaterThan(8 * optics(SEA, 0.45).takes); expect(optics(SEA, 2).takes).toBeGreaterThan(1000); expect(pure(949) / pure(951)).toBeCloseTo(1, 1);
});
it('turns light whole', () => {
  let g = 0, m = 0; const n = 40000; for (let i = 0; i < n; i++) { const c = -1 + 2 * (i + 0.5) / n; g += byGrains(c) * 4 * Math.PI / n; m += byMolecules(c) * 4 * Math.PI / n; }
  expect(Math.abs(g + KEPT - 1)).toBeLessThan(0.03); expect(m).toBeCloseTo(1, 2); expect(mirror(1, 1.34)).toBeCloseTo((0.34 / 2.34) ** 2, 6); expect(mirror(0.5, 1 / 1.34)).toBe(1);
});
it('light falls off near the measured rate, and nothing is made', () => {
  const o = optics({ ...SEA, chl: 0.08 }, 0.4563), l = solve(o, 1, () => 0.05, 80, 0), k_ = o.takes + o.molecules + o.grains * (1 - KEPT), at = (m: number) => { const x = Math.sqrt(m / 80) * (DEPTHS - 1), i = Math.floor(x), f = x - i; return Math.exp(Math.log(onLevel(l, i, true)) * (1 - f) + Math.log(onLevel(l, i + 1, true)) * f) + Math.exp(-k_ * m); }, kd = Math.log(at(10) / at(40)) / 30;
  // Of the clearest seas, high sun, at 450 nm: .022 to .034 a metre.
  console.log('Kd', kd.toFixed(4), 'rounds', l.rounds); expect(kd).toBeGreaterThan(0.016); expect(kd).toBeLessThan(0.045); expect(kd).toBeGreaterThan(o.takes * 0.98);
  const p = { ...optics({ ...SEA, chl: 0.3 }, 0.53), takes: 0 }, q = solve(p, 1, () => 0, 20, 0), kp = p.molecules + p.grains * (1 - KEPT), net = (k: number) => onLevel(q, k, true) - onLevel(q, k, false) + Math.exp(-kp * depthAt(k, 20));
  expect(net(4) / net(14)).toBeCloseTo(1, 1); expect(onLevel(solve(o, 1, () => 0, 4, 0.5), 12, false)).toBeGreaterThan(5 * onLevel(solve(o, 1, () => 0, 4, 0), 12, false));
});
it('a world\'s sea follows from its own record, and coasts are greener and browner', () => {
  const open = waterOf(WORLDS.wet), dead = waterOf({ ...WORLDS.wet, gases: {} }), shore = byShore(open, 5, 0), mouth = byShore(open, 5, 1), clearest = (w: Water) => { let best = 0, least = 9; for (let um = 0.4; um < 0.7; um += 0.01) { const { takes, grains } = optics(w, um), k = takes + 0.05 * grains; if (k < least) { least = k; best = um; } } return best; };
  console.log('open', JSON.stringify(open), 'clearest at', [open, shore, mouth].map(w => clearest(w).toFixed(2)).join(' ')); expect(open.chl).toBeGreaterThan(0.05); expect(open.chl).toBeLessThan(0.5); expect(dead.chl).toBeLessThan(0.02);
  expect(clearest(open)).toBeLessThan(0.5); expect(clearest(shore)).toBeGreaterThan(clearest(open)); expect(clearest(mouth)).toBeGreaterThan(0.54);
});
it('converges without exhausting the scattering rounds as the sun moves', () => {
  for (let i = 0; i < 24; i++) {
    let rays = 0;
    const result = solve(optics(SEA, 0.45 + 0.01 * (i % 10)), 0.6 + 0.01 * i, () => { rays++; return 0.1; }, 200, 0.2);
    expect(rays).toBe((result.rounds + 1) * UPS / 2);
    // source: maximum rounds observed for these 24 wavelengths and sun angles.
    expect(result.rounds).toBeLessThanOrEqual(16);
  }
});

/** The shader's own functions on the solver's table, by the wgsl_reflect interpreter. */
it('the shader reads back what was solved, and the surface from below is a bright circle in a mirror', () => {
  const steps = waterSteps(SEA, (_, f) => f([0.62, 0.54, 0.45][_]!), [0.1, 0.1, 0.1]); let r = steps.next(); while (!r.done) r = steps.next();
  const table = r.value as Float32Array, text = waterWgsl.slice(waterWgsl.indexOf('const WATER_STEPS'), waterWgsl.indexOf('// The light just under the surface')), pts = [[0, 0.3, -0.7], [3, 5, -0.2], [HEIGHTS, 9.5, 0.6], [HEIGHTS, 0, 0.1]], out = new Float32Array(pts.length * 8);
  expect(table.length).toBe(4 * WATER_ROWS); expect(Number(/water: array<vec4f, (\d+)>/.exec(airWgsl)![1])).toBe(WATER_ROWS); expect(Number(/W_LEVEL = (\d+)u/.exec(waterWgsl)![1])).toBe(WATER_ROWS - 2 * SOURCES * DEPTHS); expect(Number(/W_STEEP = ([\d.]+)/.exec(waterWgsl)![1])).toBeCloseTo(STEEPEST, 4);
  new WgslExec(new WgslParser().parse(`struct AirData { water: array<vec4f, ${WATER_ROWS}> }
@group(0) @binding(0) var<storage, read> air: AirData;
@group(0) @binding(1) var<storage, read> at: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;
${text}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let p = at[id.x]; out[2u * id.x] = vec4f(deep_read(u32(p.x), 0u, p.y, p.z), deep_mirror(0.9, 1.0 / WATER_N)); out[2u * id.x + 1u] = vec4f(deep_level(u32(p.x), p.y, true), deep_grains(cos(0.5))); }`)).dispatchWorkgroups('main', [pts.length, 1, 1], { 0: { 0: table, 1: new Float32Array(pts.flatMap(p => [...p, 0])), 2: out } });
  const deepest = table[7]!;
  pts.forEach(([s, layer, slope], i) => {
    const l = solve(optics(SEA, 0.45), s! < HEIGHTS ? STEEPEST + (1 - STEEPEST) * s! / (HEIGHTS - 1) : 0, s! < HEIGHTS ? () => 0 : c => (1 - mirror(c, 1 / INDEX)) * INDEX ** 2, deepest, 0.1), u = Math.min(Math.max((slope! + 1) / 2 * UPS - 0.5, 0), UPS - 1.001), a = Math.floor(u), k = Math.floor(layer!), v = (kk: number) => l.along[kk * UPS + a]! * (1 - u + a) + l.along[kk * UPS + a + 1]! * (u - a), f = layer! - k;
    expect(out[8 * i + 2]! / (v(k) * (1 - f) + v(k + 1) * f)).toBeCloseTo(1, 3); expect(out[8 * i + 6]! / (onLevel(l, k, true) * (1 - f) + onLevel(l, k + 1, true) * f)).toBeCloseTo(1, 3);
    expect(out[8 * i + 3]).toBeCloseTo(mirror(0.9, 1 / INDEX), 4); expect(out[8 * i + 7]! / byGrains(Math.cos(0.5))).toBeCloseTo(1, 1);
  });
  // The deep blue: at 60 m nearly all that is left is blue; light from above far outweighs light from below.
  const lit = (c: number, k: number, up: boolean) => table[4 * (WATER_ROWS - 2 * SOURCES * DEPTHS + 2 * (HEIGHTS * DEPTHS + k) + (up ? 0 : 1)) + c]!, k = Math.round(Math.sqrt(60 / deepest) * (DEPTHS - 1));
  expect(lit(2, k, true)).toBeGreaterThan(50 * lit(0, k, true)); expect(lit(2, k, true)).toBeGreaterThan(5 * lit(2, k, false)); expect(table.every(Number.isFinite)).toBe(true);
});
it('an eye over the waves pays one comparison a ray', () => {
  const t = bodyTraceCode([livingPart]); expect(t).toMatch(/if \(living\.eye\.y > 0\.0 && deep_eye\(normalize\(eye\)\)\) \{ turns\[TURN_DEEP\] = true; dive = deep_dive\(/); expect(t.match(/deep_dive\(/g)!.length).toBe(2); expect(t.match(/deep_eye\(/g)!.length).toBe(2);
});
it('is one water from above and from inside, and keeps the look of the sea that was accepted', () => {
  // The old formula of the sea from above, at 620, 550 and 450 nm: share sent back.
  const band = (c: number, f: (um: number) => number) => f([0.62, 0.55, 0.45][c]!), o = seaIn(waterOf(WORLDS.wet), band), now = o.map(sentUp), was = [0.62, 0.55, 0.45].map(um => { const a = soaks(um) + 0.022 * Math.exp(-(((um - 0.44) / 0.07) ** 2)) + 0.008, s = 0.0019 * (0.5 / um) ** 4.3 + 0.0012 * (0.55 / um); return 0.33 * s / (a + s); });
  console.log('sent back, red green blue: was', was.map(x => x.toFixed(4)).join(' '), 'now', now.map(x => x.toFixed(4)).join(' ')); now.forEach((x, i) => { expect(x / was[i]!).toBeGreaterThan(0.6); expect(x / was[i]!).toBeLessThan(2.6); });
  // Dark open sea: two to four hundredths in blue at most, and bluer than green than red.
  expect(now[2]).toBeGreaterThan(now[1]!); expect(now[1]).toBeGreaterThan(now[0]!); expect(now[2]).toBeLessThan(0.08);
  expect(sentUp(seaIn(waterOf(WORLDS.wet), (_, f) => f(11))[0]!)).toBeLessThan(1e-4);
});
it('things ask the same table and march as the ground', () => { const l = lightCode(KINDS[0]!); for (const f of ['deep_way(', 'item_deep(', 'deep_on_level(']) expect(l.split(f).length).toBeGreaterThan(2); expect(l).toContain('if (item_wet(it.body, h))'); });
it('has the water that a place names, from above and from inside, and leaves every other sea as it was', () => {
  const open = waterOf(WORLDS.wet), own = { ...WORLDS.wet, sea: { chl: 2, chalk: 0.2 } }, w = waterOf(own); expect(w).toEqual({ ...open, chl: 2, chalk: 0.2 }); expect(waterOf({ ...WORLDS.wet, sea: {} })).toEqual(open);
  // Richer and paler water: less far to see in blue, and it sends more green back beside its blue.
  const band = (c: number, f: (um: number) => number) => f([0.61, 0.55, 0.465][c]!), a = seaIn(open, band), b = seaIn(w, band); expect(b[2]!.takes).toBeGreaterThan(2 * a[2]!.takes); expect(b[1]!.grains).toBeGreaterThan(a[1]!.grains + 0.19);
  expect(sentUp(b[1]!) / sentUp(b[2]!)).toBeGreaterThan(1.5 * sentUp(a[1]!) / sentUp(a[2]!));
  // The table for an eye under it is of the same water, and the globe with its lands and weather is not made anew for it.
  const steps = waterSteps(w, band, [0.1, 0.1, 0.1]); let r = steps.next(); while (!r.done) r = steps.next(); const table = r.value as Float32Array; for (let c = 0; c < 3; c++) expect(table[c]).toBeCloseTo(b[c]!.takes, 5);
  expect(keyOf(own, 6.4e6)).toBe(keyOf(WORLDS.wet, 6.4e6));
});
