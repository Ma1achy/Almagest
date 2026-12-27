/** Haze and water of the makers' places (src/kinds/made-thing/veil.wgsl) beside their law summed on paper (src/makers/made/core, trace.rs `Murk`), and the black box that stands behind open water. */
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import veil from '../../../../src/kinds/made-thing/veil.wgsl?raw';
import { type Murk, TRIANGLE, aboutScene } from '../../../../src/makers/made/core';
import { PICTURES } from '../../../../src/makers/made/pictures';
import { ROUND, bandOf, fixedOf, madeItems, roundWords } from '../../../../src/makers/made/things';

const NAMES = ['UP', 'TOP', 'REACH', 'G', 'SEA', 'SCATTER', 'LOSS', 'DAY', 'FADE'], AT = [0, 3, 4, 5, 6, 7, 10, 13, 16];
/** Along rays of a cosine to straight up and a length, the light that comes to the eye before a surface that gives `behind`. One sun of light `sun` stands at `way`. */
function seen(m: Murk, eyeZ: number, rays: readonly (readonly [rise: number, far: number])[], behind: number, sun = 0, way = [0, 0, 1]): number[][] {
  const pool = new Float32Array(20); pool.set([...m.up, m.topM, m.reachM, m.g], 0); new Uint32Array(pool.buffer)[6] = Number(m.sea); pool.set([...m.scatter, ...m.loss, ...m.day, ...m.fade], 7); const out = new Float32Array(4 * rays.length);
  new WgslExec(new WgslParser().parse(`${NAMES.map((n, i) => `const VEIL_${n} = ${AT[i]}u;`).join('\n')}
struct Head { at: vec3f, x: vec3f, y: vec3f, z: vec3f, row: u32, body: u32 } struct Matter { n: vec3f } struct Skin { sent: vec3f } struct Ball { dir: vec3f, dist: f32 } struct BodyPoint { body: u32, normal: vec3f, edge: f32, rise: f32 } struct Lit { dir: vec3f, light: vec3f } struct LampHere { way: vec3f, light: vec3f } struct View { sources: u32 }
const view = View(1u); const balls = array<Ball, 1>(Ball(vec3f(0.0, 0.0, -1.0), 6000.0));
@group(0) @binding(0) var<storage, read> pool: array<u32>;
@group(0) @binding(1) var<storage, read> rays: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;
fn matter_skin(m: Matter) -> Skin { return Skin(vec3f(0.0)); }
fn light_at(p: BodyPoint, k: u32) -> Lit { return Lit(vec3f(${way.map(x => x.toFixed(6)).join(',')}), vec3f(${sun.toFixed(4)})); }
fn view_share(p: vec3f, n: vec3f, k: u32) -> f32 { return 1.0; }
fn lamp_count() -> u32 { return 0u; } fn lamp_at(i: u32, p: vec3f) -> LampHere { return LampHere(vec3f(0.0), vec3f(0.0)); }
${veil}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let r = rays[id.x]; let d = vec3f(sqrt(1.0 - r.x * r.x), 0.0, r.x);
  let it = Head(vec3f(0.0, 0.0, -r.z), vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, 1.0), 0u, 0u); out[id.x] = vec4f(made_thing_veil(it, Matter(vec3f(0.0, 0.0, 1.0)), vec3f(r.w), d * r.y, d, r.y), 0.0); }`)).dispatchWorkgroups('main', [rays.length, 1, 1], { 0: { 0: new Uint32Array(pool.buffer), 1: new Float32Array(rays.flatMap(([a, b]) => [a, b, eyeZ, behind])), 2: out } });
  return rays.map((_, i) => [...out.subarray(4 * i, 4 * i + 3)]);
}
const summed = (m: Murk, eyeZ: number, rise: number, far: number, behind: number, sun: number, along: number) => [0, 1, 2].map(c => {
  const s = m.scatter[c]! + m.loss[c]!, end = Math.min(far, m.reachM), ph = (1 - m.g ** 2) / (4 * Math.PI * (1 + m.g ** 2 - 2 * m.g * along) ** 1.5); let l = behind * Math.exp(-s * end); const n = 4000;
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n * end; l += Math.exp(-s * t) * m.scatter[c]! * (m.day[c]! * Math.exp(-m.fade[c]! * (m.topM - eyeZ - t * rise)) / (4 * Math.PI) * (1 + 0.9 * rise) + (m.sea ? 0 : sun * ph)) * end / n; }
  return l;
});
const lineOf = (name: string) => PICTURES.find(p => p[0] === name)![1];

it('is as thick, and as bright, as the makers had it: the sea round the base and the haze of the garden wheel', () => {
  const sea = aboutScene(lineOf('sea')).murk!, haze = aboutScene(lineOf('wheel-3-day')).murk!; expect(sea.sea).toBe(true); expect(haze.sea).toBe(false); expect(haze.scatter[0]).toBeGreaterThan(5e-5);
  for (const [m, z, sun, rays] of [[sea, 2, 0, [[0, 5], [0.1, 25], [-0.2, 60], [0.3, 40]]], [haze, 0, 133, [[0, 60], [0.2, 700], [-0.4, 1400]]]] as const) {
    const got = seen(m, z, rays, 7, sun, [0.6, 0, 0.8]); rays.forEach(([r, far], i) => { const want = summed(m, z, r, far, 7, sun, 0.6 * Math.sqrt(1 - r * r) + 0.8 * r); want.forEach((x, c) => expect(Math.abs(got[i]![c]! / x - 1), `${m.sea} ray ${i} ${c}`).toBeLessThan(0.06)); });
  }
});
it('leaves the light alone where there is none', () => { const none = { ...aboutScene(lineOf('sea')).murk!, scatter: [0, 0, 0] as [number, number, number] }; expect(seen(none, 0, [[0, 50]], 3)[0]).toEqual([3, 3, 3]); });
it('stands before a black box where the sea goes on, and nowhere else', () => {
  const items = madeItems(lineOf('sea'), { frame: 'f', offset: [0, 0, 0], turn: [1, 0, 0, 0] as never }), box = items.filter(i => i.data.run.shape === ROUND); expect(box).toHaveLength(1);
  const { run, murk } = box[0]!.data, w = roundWords(run.low, run.high), f = new Float32Array(w.buffer), eye = aboutScene(lineOf('sea')).eye; expect(w.length).toBe(12 * TRIANGLE);
  let sides = 0; for (let t = 0; t < 12; t++) { const p = [0, 1, 2].map(c => [...f.subarray(t * TRIANGLE + 3 * c, t * TRIANGLE + 3 * c + 3)]), u = p[1]!.map((x, i) => x - p[0]![i]!), v = p[2]!.map((x, i) => x - p[0]![i]!); sides += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2; }
  const wide = run.high[0] - run.low[0]; expect(sides / (6 * wide * wide)).toBeCloseTo(1, 4); expect(wide / 2).toBeGreaterThan(murk!.reachM); eye.forEach((x, i) => expect((run.low[i]! + run.high[i]!) / 2).toBeCloseTo(x, 6));
  expect(madeItems(lineOf('wheel-3-day'), { frame: 'f', offset: [0, 0, 0], turn: [1, 0, 0, 0] as never }).some(i => i.data.run.shape === ROUND)).toBe(false);
  const bands = { channels: [[[0.61, 1]], [[0.55, 1]], [[0.465, 1]]] as [number, number][][], z: 0 }, b = bandOf(box[0]!.data, bands as never) as Record<string, number[]>; murk!.scatter.forEach((x, c) => expect(b.veil_scatter![c]).toBeCloseTo(x, 6)); expect(fixedOf(box[0]!.data).veil_sea).toBe(1);
  expect((bandOf(box[0]!.data, { channels: [[[10, 1]], [[11, 1]], [[12, 1]]], z: 0 } as never) as Record<string, number[]>).veil_scatter).toEqual([0, 0, 0, 0]);
}, 120_000);
