import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import source from '../../src/shaders/photometric/stellar-field.wgsl?raw';
import { MILKY_WAY, MILKY_WAY_KPC_PER_UNIT as KPC, MILKY_WAY_STRUCTURE as P } from '../../src/photometric/milky-way';
import { barShare } from '../../src/photometric/physics/stellar-bar';

const fn = (name: string) => source.match(new RegExp(`fn ${name}\\((.*\\}\\n|[\\s\\S]*?\\n\\}\\n)`))![0];
const vec = (...v: number[]) => `vec4f(${v.map(x => x.toFixed(8)).join(',')})`;
/** Light at the points, kpc from the centre, x along the bar: bulge and bar, each of unit light, per kpc^3. */
function light(points: number[][], dz = 0): Float32Array {
  const code = `struct Clip { bulge: vec4f, bar: vec4f, disc: vec4f, spheroid: vec4f, halo: vec4f }
var<private> clips: array<Clip,1> = array<Clip,1>(Clip(${vec(P.bulgeSize!, P.bulgeFlat!, 1, 1)}, ${vec(1, 0, P.barLen!, P.barLen! * .37)}, ${vec(0, 0, 0, P.thick!)}, ${vec(0, 0, 0, 0)}, ${vec(0, 0, 0, 0)}));
var<private> stellar_sys: u32 = 0u;
const SECH2: f32 = 1.4426950;
const LENS_AREA: f32 = ${/const LENS_AREA: f32 = ([\d.]+);/.exec(source)![1]};
fn al_bar(p: vec3f, dz: f32) -> f32 { return 0.; }
${['accepted_look', 'al_placed', 'lens_axis', 'bar_part', 'sheet', 'bulge_scale', 'bulge_density', 'bar_density'].map(fn).join('\n')}
@group(0) @binding(0) var<storage, read_write> at: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let p = at[gid.x].xyz;
  at[gid.x] = vec4f(bulge_density(p, 0., ${dz.toFixed(6)}), bar_density(p, ${Math.max(dz, 1e-4).toFixed(6)}), 0., 0.);
}`;
  const data = new Float32Array(points.flatMap(p => [p[0]! / KPC, p[1]! / KPC, p[2]! / KPC, 0]));
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', points.length, { 0: [data] });
  return data.map(x => x / KPC ** 3);
}

it('holds the light of the bulge and the bar, also in samples as tall as the bulge', () => {
  for (const dz of [0, .3]) {
    const points: number[][] = [], step = [.25, .25, dz || .15] as const, w: number[] = [];
    for (let x = .125; x < 6; x += .25) for (let y = .125; y < 4; y += .25) for (let z = step[2] / 2; z < 3.6; z += step[2]) { points.push([x, y, z]); w.push(8 * .25 * .25 * step[2]); }
    const l = light(points, dz / KPC);
    const sum = (c: number) => w.reduce((s, v, i) => s + v * l[4 * i + c]!, 0);
    console.log(`dz ${dz}: bulge ${sum(0).toFixed(3)}, bar ${sum(1).toFixed(3)}`);
    expect(Math.abs(sum(0) - 1)).toBeLessThan(.04);
    expect(Math.abs(sum(1) - 1)).toBeLessThan(.04);
  }
});

it('shows no dark gap over the centre of the Milky Way, like the published model of its bar', () => {
  // Sormani+2022, all barred parts, seen from the side: light at 0, .5, 1 and 1.5 kpc along the bar over that at the centre.
  const model: Record<string, number[]> = { .2: [1, .758, .441, .262], .4: [1, .887, .606, .367], .7: [1, 1.006, .853, .560], 1: [1, 1.016, .950, .708], 1.5: [1, .999, .930, .771] };
  const bulge = MILKY_WAY.bulgeMassMsun / MILKY_WAY.stellarMassMsun, bar = (1 - bulge) * barShare(P.bar!, bulge, P.barFraction), along = [0, .5, 1, 1.5];
  for (const [z, want] of Object.entries(model)) {
    const points = along.flatMap(x => Array.from({ length: 50 }, (_, i) => [x, .05 + .1 * i, +z])), l = light(points);
    const at = along.map((_, k) => { let s = 0; for (let i = 0; i < 50; i++) s += bulge * l[4 * (50 * k + i)]! + bar * l[4 * (50 * k + i) + 1]!; return s; });
    console.log(`z ${z}: ${at.map(a => (a / at[0]!).toFixed(3)).join(' ')} model ${want.join(' ')}`);
    want.forEach((m, k) => expect(Math.abs(at[k]! / at[0]! - m)).toBeLessThan(.1));
  }
});
