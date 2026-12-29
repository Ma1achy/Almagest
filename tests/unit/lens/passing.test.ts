/** The ringed planet, its moon and the star of the fast passes against the relativity study's own program (tools/lens/truth_passing.py): where the eye stands and looks, and the light, the shader's own text on the processor. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bentScene, LENS_PLACES, readBent } from '../../../src/photometric/lens/places';
import { passAxes, passEye, PASSING_MOON, passOwn, passTurn, passWay, turnedBack } from '../../../src/photometric/lens/pass';
import { fedHole } from '../../../src/photometric/body/scene';
import { begun } from '../../../src/photometric/lens/scene';
import passesWgsl from '../../../src/shaders/photometric/lens/passes.wgsl?raw';
import stationWgsl from '../../../src/shaders/photometric/lens/station.wgsl?raw';
import passingWgsl from '../../../src/shaders/photometric/lens/passing.wgsl?raw';
import { able, runNative } from '../made/native';

type V3 = [number, number, number];
interface Case { name: string; v: number; tau: number | null; eye: V3; look: V3; own: V3; sun: V3; pixel: number; ways: number[][]; seen: number[][] }
const old = JSON.parse(readFileSync(new URL('./passing.json', import.meta.url), 'utf8')) as { um: number[]; light: number; cases: Case[]; clocks: Record<string, number[]> };
const CODE = `@group(0) @binding(0) var<uniform> S: Station;\n@group(0) @binding(1) var<storage, read> ways: array<vec4f>;\n@group(0) @binding(2) var<storage, read_write> told: array<vec4f>;
fn heat(T: f32) -> vec3f { let um = S.um.xyz; let x = 14387.769 / (um * T); return 3.9728917e-4 / (um * um * um) / (exp(min(x, vec3f(80.0))) - 1.0); }
${passesWgsl}\n${stationWgsl}\n${passingWgsl}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let w = ways[id.x]; let l = passing_light(S, S.eye, w.xyz, S.back.w, w.w); told[id.x] = vec4f(l.light, l.clear); }`
  // native.ts lays a three in 16 bytes: here the first row goes over whole
  .replace('eye: vec3f, light: f32', 'eye_light: vec4f').replace(/\bS\.eye\b/g, 'S.eye_light.xyz').replace(/\bS\.light\b/g, 'S.eye_light.w');
const near = (a: readonly number[], b: readonly number[], to: number) => expect(Math.hypot(...a.map((x, i) => x - b[i]!))).toBeLessThan(to), pass = (id: string) => { const b = LENS_PLACES.find(p => p.id === id)!.bent; if (b.kind !== 'flight' || !b.pass) throw new Error(id); return { beta: b.beta, pass: b.pass }; };
describe('where the eye stands', () => {
  it('on the axes of the planet and in the old pictures', () => {
    near(turnedBack([1, 2, 3]), [2, -1, 3], 1e-12);
    for (const c of old.cases) { const what = c.name === 'star' ? 'star' : 'planet' as const, on: V3 = what === 'planet' ? turnedBack(c.eye) : c.eye; near(passOwn(what, on), c.own, 1e-9); }
    const m = old.cases.find(c => c.name === 'moon')!; near(pass('flight-past-moon-0.5').pass.eye, turnedBack(m.eye), 1e-9); near(pass('flight-past-planet-near').pass.eye, turnedBack(old.cases[0]!.eye), 1e-9);
  });
  it('looks where the old camera did', () => {
    for (const [id, c] of [['flight-past-planet-near', old.cases[0]!], ['flight-past-moon-0.5', old.cases[2]!]] as const) { const { beta, pass: p } = pass(id), way = passWay(beta, p.eye, p.to), l = passAxes(beta).map(a => a[0] * way[0] + a[1] * way[1] + a[2] * way[2]); near(l, turnedBack(c.look), 1e-9); }
    near(PASSING_MOON, [-3.0118, .1, -.7462], .5);
  });
  it('goes by with the clock and holds the thing in view', () => {
    const { beta, pass: p } = pass('flight-past-planet-whole'), start = p.eye, later = passEye(beta, p, 9.08 * 6e7 / 299792458); expect(Math.abs(later[0])).toBeLessThan(.01); expect(start[0]).toBeCloseTo(old.clocks['0.9']![0]! * .9 / Math.sqrt(.19), 1);
    const a = passWay(beta, start), b = passWay(beta, later); near(passTurn(a, b)(a), b, 1e-12); const b0 = { kind: 'flight', beta, pass: p } as const, on = begun(b0, 7n); expect(on.kind === 'flight' && on.pass!.at).toBe('7'); expect(readBent(on)).toEqual(on); const st = LENS_PLACES.find(x => x.id === 'flight-past-station-0.9')!.bent; expect(begun(st, 7n)).toBe(st);
    expect(bentScene(fedHole(), on, 7n).look!.fwd).toEqual(a);
  });
});
describe.skipIf(!able)('the light', () => { for (const c of old.cases) it(`${c.name} at ${c.v}`, () => {
  const S = Float32Array.from([...c.own, old.light, 1, 0, 0, 1, 0, 1, 0, Number(c.name === 'star'), 0, 0, 1, c.pixel, ...c.sun, 0, ...old.um, 0]), told = runNative(CODE, [S, Float32Array.from(c.ways.flat()), new Float32Array(4 * c.ways.length)], c.ways.length); let met = 0, clear = 0; const off: number[] = [];
  const top = Math.max(...c.seen.map(s => s[1]!)); c.seen.forEach((s, i) => { clear = Math.max(clear, Math.abs(told[4 * i + 3]! - s[3]!)); if (s[3]! > .999) return; met++; for (let k = 0; k < 3; k++) off.push(Math.abs(told[4 * i + k]! - s[k]!) / Math.max(s[k]!, .01 * top)); }); off.sort((a, b) => a - b);
  console.log(c.name, c.v, 'rays that meet it', met, 'light off, middle', off[off.length >> 1]!.toExponential(1), '95 %', off[Math.floor(.95 * off.length)]!.toExponential(1), 'most', off.at(-1)!.toExponential(1), 'let through', clear.toExponential(1));
  expect(met).toBeGreaterThan(60); expect(off[off.length >> 1]).toBeLessThan(.002); expect(off[Math.floor(.95 * off.length)]).toBeLessThan(.02); expect(clear).toBeLessThan(.02);
}); });
