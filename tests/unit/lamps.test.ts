import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import lampsWgsl from '../../src/engine/body/shaders/lamps.wgsl?raw';
import { EACH, lampTable } from '../../src/engine/body/lamps';
import { burning, gathered, luminance, perLumen, shining, type Shining, type Lamp } from '../../src/engine/body/lamp';
import type { V3 } from '../../src/core/sunlight';

const bands = { channels: [.61, .547, .462].map(x => [[x, 1] as [number, number]]), z: 0 }, dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
let s = 3; const rnd = () => (s = s * 48271 % 2147483647) / 2147483647;
const town = (n: number): Shining[] => Array.from({ length: n }, () => ({ at: [rnd() * 2 - 1, rnd() * 2 - 1, -1.5 + .01 * rnd()] as V3, light: [2, 1.4, .6].map(x => x * (.5 + rnd())) as V3, radius: 1e-4 }));
/** What a face gets from every lamp, one by one. */
const all = (l: readonly Shining[], q: V3, n: V3): V3 => { const o: V3 = [0, 0, 0]; for (const x of l) { const t = x.at.map((v, i) => v - q[i]!) as V3, d2 = dot(t, t) + x.radius ** 2, h = dot(t, n), m = h >= 0 ? Math.hypot(h, x.radius) : Math.max(0, x.radius + h); for (let c = 0; c < 3; c++) o[c]! += x.light[c]! * m / d2 ** 1.5; } return o; };

describe('lamps on the ground', () => {
  it('have the light of their lumens, warm ones red and the sun\'s heat white', () => {
    // A black body of 5772 K: 1.9e9 cd/m2 (the Sun's mean disc, about 1.9e9). Of 2042 K, freezing platinum: 6.0e5, the old candela.
    expect(luminance(5772) / 1.9e9).toBeGreaterThan(.93); expect(luminance(5772) / 1.9e9).toBeLessThan(1.07); expect(luminance(2042) / 6e5).toBeGreaterThan(.93); expect(luminance(2042) / 6e5).toBeLessThan(1.07);
    const warm = perLumen(2200, bands), cool = perLumen(5772, bands); expect(warm[0] / warm[2]).toBeGreaterThan(4 * cool[0] / cool[2]); expect(warm[1] / cool[1]).toBeGreaterThan(.7); expect(warm[1] / cool[1]).toBeLessThan(1.25);
  });
  it('are added up into groups that keep all their light', () => {
    const t = town(5000), g = gathered(t, 1e-4), sum = (l: Shining[], c: number) => l.reduce((a, x) => a + x.light[c]!, 0); expect(g.length).toBeLessThanOrEqual(256);
    for (let c = 0; c < 3; c++) expect(sum(g, c) / sum(t, c)).toBeCloseTo(1, 9);
    // From over the town a group lights the ground as its lamps do, on the mean.
    let a = 0, b = 0; for (let i = 0; i < 200; i++) { const q: V3 = [rnd() * 2 - 1, rnd() * 2 - 1, -1.52]; a += all(t, q, [0, 0, 1])[1]; b += all(g, q, [0, 0, 1])[1]; } expect(Math.abs(b / a - 1)).toBeLessThan(.25);
  });
  it('are read by the shader as every lamp asked one by one', () => {
    for (const [n, most] of [[6, .001], [200, .12]] as const) {
      const lamps = town(n), t = lampTable(lamps, [1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1.52], 2), m = 160, asked = new Float32Array(8 * m), got = new Float32Array(4 * m), places = Array.from({ length: m }, () => ({ q: [rnd() * 2 - 1, rnd() * 2 - 1, -1.52] as V3, n: [0, 0, 1] as V3 })); places.forEach((p, i) => { asked.set(p.q, 8 * i); asked.set(p.n, 8 * i + 4); });
const text = lampsWgsl.replace('table_texel(view.towns, i)', 'lamp_table[i]');
      new WgslExec(new WgslParser().parse(`@group(0) @binding(0) var<storage, read> spare: array<vec4f>; struct Lit { dir: vec3f, width: f32, light: vec3f, share: vec3f, whole: vec3f }\n@group(0) @binding(1) var<storage, read> lamp_table: array<vec4f>;\n${text}\n@group(0) @binding(2) var<storage, read> asked: array<vec4f>; @group(0) @binding(3) var<storage, read_write> got: array<vec4f>;
        @compute @workgroup_size(1) fn main() { for (var i = 0u; i < ${m}u; i++) { got[i] = vec4f(towns_on(2u, asked[2u * i].xyz, asked[2u * i + 1u].xyz, vec3f(0.0, 0.0, 1.0)), 0.0); } }`)).dispatchWorkgroups('main', 1, { 0: [new Float32Array(4), t.texels, asked, got] });
      let off = 0, whole = 0; places.forEach((p, i) => { const e = all(lamps, p.q, p.n); for (let c = 0; c < 3; c++) { off += Math.abs(got[4 * i + c]! - e[c]!); whole += e[c]!; } }); expect(got.some(x => x > 0)).toBe(true); expect(off / whole, `${n} lamps: shader ${got.slice(0, 3)} one by one ${all(lamps, places[0]!.q, places[0]!.n)}`).toBeLessThan(most); expect(n <= EACH || off > 0).toBe(true);
    }
  });
  it('burn when it is dark there', () => {
    expect(burning(20)).toBe(0); expect(burning(-8)).toBe(1); expect(burning(-1)).toBeGreaterThan(.2); expect(burning(-1)).toBeLessThan(.8);
    const lamps: Lamp[] = [{ at: [6e6, 0, 0], lumens: 5000, kelvin: 2700, radiusM: .1 }, { at: [0, 6e6, 0], lumens: 5000, kelvin: 2700, radiusM: .1 }], same = (v: V3) => v;
    expect(shining(lamps, same, [2e4, 2e4, 0], [[1, 0, 0]], bands, 1e-3)).toHaveLength(1); expect(shining(lamps, same, [6001, 0, 0], [[-1, 0, 0]], bands, 1e-3)).toHaveLength(1);
  });
});
