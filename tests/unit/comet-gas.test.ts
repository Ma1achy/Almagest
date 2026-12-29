/** What leaves a comet, from where, and how it bends (body/coma.ts), its shader's reading of that, and which comets of a generated system get a head. */
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { TALL, WIDE, comaMaps, comaOf, givingOf, iceGives, openIce, patches, sunlit, turnsBack } from '../../src/photometric/body/coma';
import { formOf } from '../../src/photometric/body/land/small';
import type { V3 } from '../../src/photometric/body/light';
import { outward, placed, systemFrame } from '../../src/photometric/body/system';
import { ThrownRows, type Coma } from '../../src/photometric/body/thrown';
import { sceneFrame } from '../../src/photometric/scene/frames';
import { moment, steps } from '../../src/universe/clock';
import { makeSystem } from '../../src/universe/systems/make';
import { places, turnOf } from '../../src/universe/systems/orbit';
import thrownWgsl from '../../src/shaders/photometric/body/thrown.wgsl?raw';

const R = 2500, form = formOf({ seed: 777, massKg: 4.19 * R ** 3 * 500, radiusM: R, dayS: 2e4, ageGyr: 4, from: 'comet', icy: true }), sun: V3 = [.8, .6, 0], S0 = 1361;
const area = (j: number) => Math.cos(Math.PI * ((j + .5) / TALL - .5)), mean = (m: Float64Array, w: (k: number) => number = () => 1) => { let a = 0, b = 0; m.forEach((x, k) => { const q = area(Math.floor(k / WIDE)) * w(k); a += q * x; b += q; }); return a / b; };

it('gives off what ice in sunlight does', () => {
  // At the Earth's distance ice square to the sun stands near 200 K and loses some 1e22 molecules a square metre and second; beyond three times that its loss falls off a cliff.
  const at = (au: number) => iceGives(.96 * S0 / au ** 2), n = at(1).kg / 2.9915e-26; expect(at(1).kelvin).toBeGreaterThan(190); expect(at(1).kelvin).toBeLessThan(215); expect(n).toBeGreaterThan(5e21); expect(n).toBeLessThan(3e22);
  const fall = (a: number, b: number) => Math.log(at(a).kg / at(b).kg) / Math.log(b / a); expect(fall(.5, 1)).toBeGreaterThan(1.9); expect(fall(.5, 1)).toBeLessThan(2.4); expect(fall(4, 5)).toBeGreaterThan(5);
  expect(comaOf(777, form, R, 2e4, -1, S0)!.dust).toBeGreaterThan(.3); expect(comaOf(777, form, R, 2e4, -1, S0 / 900)).toBeNull();
  // Light turns the dust back some ten thousand kilometres out, nearer the star sooner.
  expect(turnsBack(S0, R) * R / 1e6).toBeGreaterThan(5); expect(turnsBack(S0, R) * R / 1e6).toBeLessThan(50); expect(turnsBack(4 * S0, R) / turnsBack(S0, R)).toBeCloseTo(.25, 9);
});
it('has as much open ice as its seed says, and gives from where the sun is', () => {
  for (const seed of [31, 777, 40205]) { const share = openIce(seed), p = patches({ seed, share }); expect(Math.abs(mean(p.near) / share - 1)).toBeLessThan(.25); expect(Math.abs(mean(p.far) / mean(p.near) - 1)).toBeLessThan(.03); }
  const side = (k: number) => { const la = Math.PI * ((Math.floor(k / WIDE) + .5) / TALL - .5), lo = 2 * Math.PI * (k % WIDE + .5) / WIDE; return Math.cos(la) * (Math.cos(lo) * sun[0] + Math.sin(lo) * sun[1]); }, l = sunlit({ form, watts: S0 }, sun);
  expect(mean(l.near, k => Number(side(k) > .3)) / mean(l.near, k => Number(side(k) < -.5))).toBeGreaterThan(8);
  const from = performance.now(); sunlit({ form, watts: S0 }, [0, 1, 0]); console.log(`lit anew in ${(performance.now() - from).toFixed(0)} ms`);
});
it('is read by the shader as it is made', () => {
  const g = givingOf(777, form, R, 2e4, 1, S0), data = new Float32Array(4 * 2701 * 3), rows = new Float32Array(4 * ThrownRows.rows); comaMaps(patches(g), sunlit(g, sun), data); g.turn = .3; rows.set([1, g.turn, 1], ThrownRows.float('plumes') + 8);
  const asked: number[] = [], want: number[] = [], pick = (i: number, j: number, c: number) => data[4 * (j * WIDE + (i % WIDE + WIDE) % WIDE) + c]!;
  // At the middles of the maps' places; and one radius farther out, where what flies left ground .3 further on.
  for (const [i, j] of [[3, 24], [95, 10], [0, 30], [50, 40], [17, 20]] as const) for (const r of [1, 2]) { const la = Math.PI * ((j + .5) / TALL - .5), lo = 2 * Math.PI * (i + .5) / WIDE; asked.push(r * Math.cos(la) * Math.cos(lo), r * Math.cos(la) * Math.sin(lo), r * Math.sin(la), 0);
    const far = 1 - 1 / r, x = i + .3 * (r - 1) / (2 * Math.PI) * WIDE, a = Math.floor(x), t = x - a, ice = (c: number) => pick(a, j, c) * (1 - t) + pick(a + 1, j, c) * t; want.push((ice(0) * (1 - far) + ice(1) * far) * (pick(i, j, 2) * (1 - far) + pick(i, j, 3) * far)); }
  const at = thrownWgsl.indexOf('const COMA_WIDE'), code = thrownWgsl.slice(at, thrownWgsl.indexOf('// From the eye at E', at)).replaceAll('textureNumLayers(ball_warm) - THROWN_LAYERS', '0u'), out = new Float32Array(want.length);
  new WgslExec(new WgslParser().parse(`${ThrownRows.wgsl()}
@group(0) @binding(0) var<storage, read> asked: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> out: array<f32>;
@group(0) @binding(2) var<storage, read> rows: array<vec4f>;
@group(0) @binding(3) var<storage, read> maps: array<vec4f>;
fn thrown_row(i: u32) -> vec4f { return rows[i]; }
fn table_texel(first: u32, i: u32) -> vec4f { return maps[first * 2701u + i]; }
${code}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { out[id.x] = coma_flies(asked[id.x].xyz); }`)).dispatchWorkgroups('main', [want.length, 1, 1], { 0: { 0: new Float32Array(asked), 1: out, 2: rows, 3: data } });
  want.forEach((w, k) => expect(Math.abs(out[k]! - w)).toBeLessThan(2e-3 + .01 * w)); expect(Math.max(...want)).toBeGreaterThan(.05);
}, 60000);
it('gives the comet one is at a head near its star, none far out, and bends its fans the right way', () => {
  let near = 0, bare = 0;
  for (let seed = 1; seed < 30; seed++) {
    const s = makeSystem({ seed, mass: 1, age: 4.6, metals: 0 }), frame = systemFrame(s, sceneFrame(3), [1, 2, .1]), go = outward(s), all = s.bodies.filter(b => b.kind === 'comet'); if (!all.length) continue;
    for (const b of all) for (const phase of [0, .5]) {
      b.orbit!.phase = phase; const mid = go(places(s, 0n).get(b.id)!), star = go(places(s, 0n).get(b.about!) ?? [0, 0, 0]), au = Math.hypot(...mid.map((x, i) => x - star[i]!)) / 1.495978707e11, spheres = placed(s, frame, 0n, [mid[0] + 8 * b.radius, mid[1], mid[2]], 16).spheres, me = spheres.find(x => x.id === b.id)!, thrown = me.thrown as Coma | undefined;
      expect(spheres.filter(x => x.thrown).length).toBeLessThan(2); if (au < 2) { near++; expect(thrown?.giving, `${seed} ${b.id} at ${au}`).toBeDefined(); expect(thrown!.dust).toBeLessThan(200); } if (au > 12) { bare++; expect(thrown).toBeUndefined(); }
      if (!thrown?.giving) continue;
      // What left the ground a while ago stands still in space, over ground that has turned on: it came from where the shader looks.
      const axes = (t: number) => { const [x, y, z] = turnOf(s, b, moment(steps(t))).map(go) as [V3, V3, V3]; return [x, y.map(v => -v) as V3, z]; }, over = (d: V3, a: V3[]) => Math.atan2(d.reduce((q, v, i) => q + v * a[1]![i]!, 0), d.reduce((q, v, i) => q + v * a[0]![i]!, 0)), dt = b.radius / 80, d = axes(0)[0]!, moved = over(d, axes(-dt)) - over(d, axes(0));
      expect(Math.sin(moved) / Math.sin(thrown.giving.turn)).toBeCloseTo(1, 1);
    }
  }
  console.log(`${near} near their star with a head, ${bare} far out and bare`); expect(near).toBeGreaterThan(3); expect(bare).toBeGreaterThan(3);
}, 120000);
