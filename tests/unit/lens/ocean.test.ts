/** The ocean world in fast flight and the sky beyond a wormhole against the old studies' own programs (tools/lens/truth_ocean.py): the shaders' own text on the processor. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LENS_PLACES } from '../../../src/photometric/lens/places';
import { passAxes, passOwn, passWay } from '../../../src/photometric/lens/pass';
import passesWgsl from '../../../src/shaders/photometric/lens/passes.wgsl?raw';
import stationWgsl from '../../../src/shaders/photometric/lens/station.wgsl?raw';
import oceanWgsl from '../../../src/shaders/photometric/lens/ocean.wgsl?raw';
import otherWgsl from '../../../src/shaders/photometric/lens/other-sky.wgsl?raw';
import { able, runNative } from '../made/native';

type V3 = [number, number, number];
interface Case { name: string; beta: V3; eye: V3; sun: V3; look: V3; across: number; pixel: number; ways: number[][]; seen: number[][] }
const old = JSON.parse(readFileSync(new URL('./ocean.json', import.meta.url), 'utf8')) as { um: number[]; cases: Case[]; haze: number[][] };
const HEAT = `fn heat(T: f32) -> vec3f { let um = S.um.xyz; let x = 14387.769 / (um * T); return 3.9728917e-4 / (um * um * um) / (exp(min(x, vec3f(80.0))) - 1.0); }`;
const CODE = `@group(0) @binding(0) var<uniform> S: Station;\n@group(0) @binding(1) var<storage, read> ways: array<vec4f>;\n@group(0) @binding(2) var<storage, read_write> told: array<vec4f>;
${HEAT}\n${passesWgsl}\n${stationWgsl}\n${oceanWgsl}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let w = ways[id.x]; let l = ocean_light(S, S.eye, w.xyz, S.back.w, w.w); told[id.x] = vec4f(l.light, l.clear); }`
  // native.ts lays a three in 16 bytes: here the first row goes over whole
  .replace('eye: vec3f, light: f32', 'eye_light: vec4f').replace(/\bS\.eye\b/g, 'S.eye_light.xyz').replace(/\bS\.light\b/g, 'S.eye_light.w');
const near = (a: readonly number[], b: readonly number[], to: number) => expect(Math.hypot(...a.map((x, i) => x - b[i]!))).toBeLessThan(to);
it('the eye stands and looks as in the old pictures', () => { for (const c of old.cases) {
  const p = LENS_PLACES.find(x => x.id === `flight-ocean-${c.name}`); if (!p) { expect(c.name).toBe('none'); continue; } const b = p.bent; if (b.kind !== 'flight' || !b.pass) throw new Error(p.id); const own = (v: V3) => passOwn('ocean', v, b.pass!.way), way = passWay(b.beta, b.pass.eye);
  near(own(b.pass.eye), c.eye, 1e-6); near(own(b.pass.sun).map(x => x / Math.hypot(...b.pass!.sun)), c.sun, 1e-6); near(own(passAxes(b.beta).map(a => a[0] * way[0] + a[1] * way[1] + a[2] * way[2]) as V3), c.look, 2e-6); expect(b.pass.across!).toBeCloseTo(c.across, 1); expect(Math.hypot(...b.beta)).toBeCloseTo(Math.hypot(...c.beta), 5);
} });
describe.skipIf(!able)('on the processor', () => {
  for (const c of old.cases) it(`ocean world, ${c.name}`, () => {
    const S = Float32Array.from([...c.eye, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, c.pixel, ...c.sun, 0, ...old.um, 0]), told = runNative(CODE, [S, Float32Array.from(c.ways.flat()), new Float32Array(4 * c.ways.length)], c.ways.length), off: number[] = [], top = [0, 1, 2].map(k => Math.max(...c.seen.map(s => s[k]!))); let met = 0, clear = 0;
    c.seen.forEach((s, i) => { clear = Math.max(clear, Math.abs(told[4 * i + 3]! - s[3]!)); if (s[3]! > .999) return; met++; for (let k = 0; k < 3; k++) off.push(Math.abs(told[4 * i + k]! - s[k]!) / Math.max(s[k]!, .01 * top[k]!)); }); off.sort((a, b) => a - b); const at = (q: number) => off[Math.min(off.length - 1, Math.floor(q * off.length))]!;
    console.log(c.name, 'rays that meet it', met, 'light off, middle', at(.5).toExponential(1), '95 %', at(.95).toExponential(1), 'most', at(1).toExponential(1), 'let through', clear.toExponential(1)); expect(met).toBeGreaterThan(60); expect(at(.5)).toBeLessThan(.01); expect(at(.95)).toBeLessThan(.05); expect(clear).toBeLessThan(.02);
  }, 120000);
  it('the haze beyond a wormhole', () => {
    const told = runNative(`${otherWgsl}\n@group(0) @binding(0) var<storage, read> ways: array<vec4f>;\n@group(0) @binding(1) var<storage, read_write> told: array<vec4f>;\n@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { told[id.x] = vec4f(other_sky(ways[id.x].xyz), 0.0); }`, [Float32Array.from(old.haze.flatMap(h => [h[0]!, h[1]!, h[2]!, 0])), new Float32Array(4 * old.haze.length)], old.haze.length);
    let most = 0; old.haze.forEach((h, i) => { for (let k = 0; k < 3; k++) most = Math.max(most, Math.abs(told[4 * i + k]! / h[3 + k]! - 1)); }); console.log('haze, most off', most.toExponential(1)); expect(most).toBeLessThan(2e-3);
  });
});
