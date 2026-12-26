/** Lamps under water (kinds/planet/living/shaders/sea.wgsl, engine/body/shaders/mist.wgsl) by the wgsl_reflect interpreter, against `lamp` of makers/alien-seas/core/planet-ocean/src/dive/trace.rs (cloud/alien-seas-2 289eefed4) written out here. */
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import mistWgsl from '../../../src/engine/body/shaders/mist.wgsl?raw';
import waterWgsl from '../../../src/kinds/planet/living/shaders/sea.wgsl?raw';
import { coneOf } from '../../../src/engine/surface/lamps';
import { KEPT, WATER_ROWS, waterSteps, type Water } from '../../../src/kinds/planet/living/water';

type V3 = readonly [number, number, number];
const SEA: Water = { chl: 0.004, cdom: 0, silt: 0, chalk: 0 }, smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const unit = (v: readonly number[]): V3 => { const l = Math.hypot(...v); return [v[0]! / l, v[1]! / l, v[2]! / l]; }, dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const LAMPS = [{ p: [-1.6, 1.3, -1.2] as V3, to: unit([0.10, -0.05, -1]), hot: 0.42, edge: 0.90, power: 34 }, { p: [2.4, 0.9, -2.2] as V3, to: unit([-0.12, -0.10, -1]), hot: 0.40, edge: 0.85, power: 22 }, { p: [1, -1, -4] as V3, to: null, hot: 0, edge: 0, power: 5 }];
/** Of the old maker, 550 nm: its light on a face turned to it. */
function old(l: typeof LAMPS[number], p: V3, keeps: number): number {
  const q = [l.p[0] - p[0], l.p[1] - p[1], l.p[2] - p[2]] as const, r2 = q[0] ** 2 + q[1] ** 2 + q[2] ** 2, r = Math.sqrt(r2), w = unit(q);
  if (!l.to) return l.power / r2 * Math.exp(-keeps * r);
  const a = Math.acos(-dot(w, l.to)), ring = 1 + 0.10 * Math.sin(a * 34) * Math.exp(-a * 5);
  return l.power / r2 * (0.85 * Math.exp(-((a / l.hot) ** 2)) + 0.15) * smooth(l.edge, l.edge * 0.72, a) * ring * Math.exp(-keeps * r);
}
const steps = waterSteps(SEA, (c, f) => f([0.61, 0.55, 0.465][c]!), [0.1, 0.1, 0.1]); let done = steps.next(); while (!done.done) done = steps.next();
const water = done.value as Float32Array, keeps = water[1]! + water[5]! + water[9]! * (1 - KEPT);
const lamps = new Float32Array(LAMPS.flatMap(l => [...l.p, 0.03, l.power, l.power, l.power, l.to ? coneOf(l.to, l.hot, l.edge) : 0]));
function ask(points: readonly (readonly number[])[]): Float32Array {
  const own = (t: string, a: string, b: string) => { const i = t.indexOf(a), j = t.indexOf(b, i); expect(i, a).toBeGreaterThan(-1); expect(j, b).toBeGreaterThan(i); return t.slice(i, j); }, out = new Float32Array(4 * points.length);
  new WgslExec(new WgslParser().parse(`struct AirData { mist: vec4f, lamps: array<vec4f, 8>, water: array<vec4f, ${WATER_ROWS}> }
@group(0) @binding(0) var<storage, read> air: AirData;
@group(0) @binding(1) var<storage, read> at: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;
struct LampHere { way: vec3f, light: vec3f }
fn lamp_count() -> u32 { return u32(air.mist.z); }
fn lamps_in_air() -> u32 { return lamp_count(); }
${own(mistWgsl, '// What a lamp that points somewhere', 'fn lamp_at(')}
${own(waterWgsl, 'const WATER_STEPS', '// The light just under the surface')}
${own(waterWgsl, 'fn deep_keeps()', 'struct DeepWay')}
${own(waterWgsl, '// Small lamps in the water', '// Water between the eye')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let p = at[id.x]; if (p.w < 0.0) { out[id.x] = vec4f(deep_lamps_way(normalize(p.xyz), -p.w), 0.0); } else { let l = deep_lamp_at(u32(p.w), p.xyz); out[id.x] = vec4f(l.light, dot(l.way, l.way)); } }`)).dispatchWorkgroups('main', points.length, { 0: { 0: new Float32Array([0, 0, LAMPS.length, 0, ...lamps, ...new Float32Array(32 - lamps.length), ...water]), 1: new Float32Array(points.flat()), 2: out } });
  return out;
}
it('a cone shines ahead as the old lamp did, and one without a cone all round', () => {
  const pts = [[0, 0, -6], [1, 1, -9], [-3, 2, -7], [4, -2, -8], [0.5, -2, -3]].flatMap(p => LAMPS.map((_, i) => [...p, i])), out = ask(pts);
  pts.forEach((p, k) => { const l = LAMPS[p[3]!]!, was = old(l, [p[0]!, p[1]!, p[2]!], keeps), now = out[4 * k + 1]!; expect(out[4 * k + 3]).toBeCloseTo(1, 4); expect(Math.abs(now - was), `${p}: ${now}, then ${was}`).toBeLessThan(0.05 * l.power / ((l.p[2] - p[2]!) ** 2 + 1) + 1e-9); });
});
it('behind a cone it is dark', () => { const out = ask([[-1.6, 1.3, 2, 0]]); expect(out[1]).toBe(0); });
it('the water before the eye shines by its lamps as a fine march of the old law has it', () => {
  const ways = [[0, 0, -1], [0.2, 0.1, -1], [-0.3, 0, -1]], end = 12, out = ask(ways.map(w => [...w, -end]));
  const mol = water[5]!, grains = water[9]!, phase = (c: number) => { const x = Math.min(62.999, Math.sqrt(Math.acos(Math.min(1, Math.max(-1, c))) / Math.PI) * 63), i = Math.floor(x); return mol * 0.06225 * (1 + 0.835 * c * c) + grains * (water[16 + i]! + (water[17 + i]! - water[16 + i]!) * (x - i)); };
  ways.forEach((w, k) => {
    const d = unit(w), n = 6000; let s = 0;
    for (let i = 0; i < n; i++) { const t = end * (i + 0.5) / n, p: V3 = [d[0] * t, d[1] * t, d[2] * t]; for (const l of LAMPS) { const q = unit([l.p[0] - p[0], l.p[1] - p[1], l.p[2] - p[2]]); s += old(l, p, keeps) * phase(dot(q, d)) * Math.exp(-keeps * t) * end / n; } }
    const now = out[4 * k + 1]! / s; expect(now, `${w}: ${now} of the march`).toBeGreaterThan(0.85); expect(now, `${w}`).toBeLessThan(1.18);
  });
});
