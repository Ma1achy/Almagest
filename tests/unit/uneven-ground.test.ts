/** Ground that is no ball's (land.wgsl land_uneven): two balls that overlap, seen from a middle in their neck, against the exact answer for two balls. */
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import landWgsl from '../../src/shaders/photometric/body/land.wgsl?raw';
import { CELLS, STORE, direction, nodeAt } from '../../src/photometric/body/land/cube';
import { bounds, type Page } from '../../src/photometric/body/land/pack';
import { LandStore } from '../../src/photometric/body/land/store';
import type { PageJob } from '../../src/photometric/body/land/worker';
import { oldWorld } from '../../src/photometric/body/land/made';
import { endsOf, unevenOf } from '../../src/photometric/body/land/relief';
import { flightFrames } from '../../src/photometric/scene/frames';
import { MILKY_WAY_KPC_PER_UNIT } from '../../src/photometric/milky-way';
import { convertVector } from '../../src/core/frames';
import { defaultCamera } from '../../src/core/camera';
import { systemFrames } from '../../src/photometric/body/scene';
import { landScene, LAND_VIEWS } from '../../src/photometric/body/land/views';
import type { V3 } from '../../src/photometric/body/light';
import { cross, place, sphere, unit } from '../body/poses';
import { DrawnGround, LIMITS, named } from '../body/trace-twin';

/** A graphics card that keeps nothing. */
const card = () => {
  Object.assign(globalThis, { GPUTextureUsage: { TEXTURE_BINDING: 4, COPY_DST: 2 }, GPUBufferUsage: { STORAGE: 128, COPY_DST: 8 } });
  const none = () => {};
  return { createTexture: ({ size: [width, height, depthOrArrayLayers] }: { size: number[] }) => ({ width, height, depthOrArrayLayers, destroy: none }), createBuffer: ({ size }: { size: number }) => ({ size, destroy: none }), createSampler: none,
    createCommandEncoder: () => ({ copyTextureToTexture: none, finish: none }), queue: { writeTexture: none, writeBuffer: none, submit: none } } as unknown as GPUDevice;
};
const MADE = 'mineral-asteroid-s' as const, R = oldWorld(MADE).R, dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Middles and radii in R: the origin lies in both, close to the edge of each. */
const BALLS = [{ at: [-.62, .05, 0] as V3, r: .72 }, { at: [.48, -.03, .04] as V3, r: .56 }];
/** Where a ray meets the outside of the two, or Infinity. */
const meets = (o: V3, d: V3) => { let near = Infinity; for (const q of BALLS) { const v = o.map((x, i) => x - q.at[i]!) as V3, b = dot(v, d), e = b * b - dot(v, v) + q.r * q.r; if (e > 0 && -b - Math.sqrt(e) > 1e-9) near = Math.min(near, -b - Math.sqrt(e)); } return near; };
const far = (d: V3) => Math.max(...BALLS.map(q => { const b = dot(q.at, d); return b + Math.sqrt(b * b - dot(q.at, q.at) + q.r * q.r); }));

it('knows which ground is no ball', () => {
  expect(unevenOf({ made: MADE }, R)).toBe(true); expect(endsOf({ made: MADE }).top / R).toBeCloseTo(1.1, 5);
  for (const m of [undefined, 'mars', 'moon', 'mineral-moon'] as const) expect(unevenOf({ made: m }, m ? oldWorld(m).R : 3.4e6), String(m)).toBe(false);
});

it('meets a body of two lobes where it is, from far and near, and never sees through its neck', () => {
  const scene = landScene(LAND_VIEWS.find(v => v.made === MADE)!), k = MILKY_WAY_KPC_PER_UNIT, frames = flightFrames(k, systemFrames(scene)), W = sphere(scene, 'world'), pages = new Map<string, Page>();
  const make = ({ face, level, i, j }: PageJob): Page => {
    const n = STORE * STORE, h = new Float64Array(n);
    for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) h[y * STORE + x] = R * (far(direction(face, nodeAt(level, i * CELLS + x - 1), nodeAt(level, j * CELLS + y - 1))) - 1);
    const p: Page = { height: new Float32Array(2 * n), share: new Uint8Array(4 * n), state: new Uint8Array(4 * n), cover: new Uint8Array(4 * n), horizon: new Int8Array(0), ...bounds(R, face, level, i, j, (x, y) => h[(y + 1) * STORE + x + 1]!), names: [0, 1, 2, 3, 4], rest: new Float32Array(8) };
    for (let q = 0; q < n; q++) p.height[2 * q] = h[q]! - p.midM;
    pages.set(named({ ball: 0, face, level, i, j }), p); return p;
  };
  const ground = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/world`)!.ground, focal = 945 / 2 / Math.tan(Math.PI / 6), out: string[] = [];
  for (const [name, from, to] of [['from far off', [.4, -4.2, .7], [-.1, 0, 0]], ['along its length', [4.5, .3, .4], [0, 0, 0]], ['low over the neck', [-.05, -.75, .35], [-.05, .1, .02]], ['from one lobe to the other', [-.3, -.75, .1], [.5, -.3, .1]]] as [string, V3, V3][]) {
    pages.clear();
    const look = unit(to.map((x, i) => x - from[i]!) as V3), side = unit(cross(look, [0, 0, 1])), up = cross(side, look), on = (v: V3) => unit(convertVector(v, ground, scene.frame) as V3), eyeM = W.position.map((x, q) => x + (convertVector(from, ground, scene.frame) as V3)[q]! / Math.hypot(...(convertVector(from, ground, scene.frame) as V3)) * Math.hypot(...from) * R) as V3;
    const cam = Object.assign(defaultCamera(1512, 945), place(scene, k, eyeM, on(look), on(up), 60)), store = new LandStore(card(), [W], () => {}, { layers: 4, make });
    for (let turn = 0; turn < 4; turn++) store.update(scene, cam, frames, Infinity);
    const drawn = new DrawnGround(store, pages, R / 1e3, endsOf({ made: MADE }).top / 1e3, 1 / focal, store.made.texelPx, store.made.deepest), eye = from.map(x => x * R / 1e3) as V3;
    let on_ = 0, off = 0, worst = 0, through = 0, ghost = 0, edge = 0, steps = 0, spent = 0;
    // From far off the rays lie closer, so that as many meet it.
    const apart = .0165 * Math.min(1, 2.2 / Math.hypot(...from));
    for (let y = -22; y <= 22; y++) for (let x = -34; x <= 34; x++) {
      const d = unit(look.map((v, i) => v + apart * (x * side[i]! + y * up[i]!)) as V3), t = meets(from, d) * R / 1e3, h = drawn.hit(eye, d); steps = Math.max(steps, h.steps); spent += Number(h.steps >= LIMITS.steps);
      // Within some pixels of an outline the drawn edge may lie a little beside the true one.
      const near = [[2, 0], [-2, 0], [0, 2], [0, -2]].some(([a, b]) => { const q = unit(d.map((v, i) => v + (a! * side[i]! + b! * up[i]!) / focal) as V3), u = meets(from, q) * R / 1e3; return Number.isFinite(u) !== Number.isFinite(t) || Math.abs(u - t) > 40 * u / focal; });
      if (near) { edge++; continue; }
      if (t < Infinity) { on_++; if (h.cover < .99) through++; else worst = Math.max(worst, Math.abs(h.far - t) / (t / focal)); } else { off++; if (h.cover > .01) ghost++; }
    }
    store.destroy(); out.push(`${name}: ${pages.size} pages, ${on_} on ground, ${off} on sky, ${edge} at an edge; through ${through}, ghosts ${ghost}, off by at most ${worst.toFixed(1)} px along the ray, steps ${steps}, spent ${spent}`);
    expect.soft(on_, name).toBeGreaterThan(300); expect.soft([through, ghost, spent], name).toEqual([0, 0, 0]); expect.soft(worst, name).toBeLessThan(20);
  }
  console.log(out.join('\n'));
}, 200000);

it('finds what hides the sun anywhere on such a body, by the shader\'s own text', () => {
  const cut = (from: string, to: string, more = 0) => { const a = landWgsl.indexOf(from); return landWgsl.slice(a, landWgsl.indexOf(to, a) + more); }, n = 600, given = new Float32Array(8 * n), out = new Float32Array(4 * n);
  let s = 7; const u = () => (s = (s * 48271) % 2147483647) / 2147483647, dir = (): V3 => { const z = 2 * u() - 1, a = 2 * Math.PI * u(), r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; };
  const want: { p: V3; sun: V3; lit: boolean; square: number }[] = [];
  for (let i = 0; i < n; i++) {
    const p = dir(), sun = dir(), at = p.map(x => x * far(p)) as V3, ball = BALLS.reduce((a, q) => Math.abs(Math.hypot(...at.map((x, k) => x - q.at[k]!)) - q.r) < Math.abs(Math.hypot(...at.map((x, k) => x - a.at[k]!)) - a.r) ? q : a), normal = unit(at.map((x, k) => x - ball.at[k]!) as V3);
    given.set([...p, 0, ...sun, 0], 8 * i); want.push({ p, sun, lit: dot(normal, sun) > 0 && meets(at.map((x, k) => x + 1e-6 * normal[k]!) as V3, sun) === Infinity, square: dot(normal, sun) });
  }
  const code = `
struct Body { radius: f32, top: f32 }
struct Bodies { bodies: array<Body, 1> }
var<private> ground: u32;
struct Spot { front: f32 }
@group(0) @binding(0) var<storage, read> given: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@group(0) @binding(2) var<storage, read> lands: Bodies;
var<private> under: vec3f;
fn lobe(d: vec3f, at: vec3f, r: f32) -> f32 { let b = dot(at, d); return b + sqrt(b * b - dot(at, at) + r * r); }
fn land_h(off: vec3f, level: f32) -> f32 { let d = normalize(under + off); return ${(R / 1e3).toFixed(3)} * (max(${BALLS.map(q => `lobe(d, vec3f(${q.at.map(x => x.toFixed(4)).join(', ')}), ${q.r})`).join(', ')}) - 1.0); }
fn face_spot(off: vec3f) -> Spot { return Spot(1.0); }
fn land_level(width: f32, front: f32) -> f32 { return 9.0; }
${cut('fn land_uneven()', '// How much wider')}
${cut('const EDGE_GROWS', '\n}\n// ', 2)}`;
  const text = `${code}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = given[2u * id.x].xyz; let sun = given[2u * id.x + 1u].xyz; under = p;
  let h = land_h(vec3f(0.0), 9.0);
  let R = lands.bodies[0].radius;
  // The slope as land_lie gives it: along the ground as wide as it is there.
  var a = normalize(cross(p, select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(p.z) < 0.9))); let b = cross(p, a); let e = 0.001;
  let s = (a * (land_h(a * e, 9.0) - land_h(-a * e, 9.0)) + b * (land_h(b * e, 9.0) - land_h(-b * e, 9.0))) / (2.0 * e * (R + h));
  out[id.x] = vec4f(land_edge(p, vec3f(0.0), h, sun, s, 9.0), dot(p, sun), 0.0, 0.0);
}`;
  new WgslExec(new WgslParser().parse(text)).dispatchWorkgroups('main', [n, 1, 1], { 0: { 0: given, 1: out, 2: new Float32Array([R / 1e3, 1.1 * R / 1e3]) } });
  let dark = 0, thrown = 0; const wrong: string[] = [];
  want.forEach((w, i) => { const above = Math.asin(out[4 * i + 1]!) - Math.asin(Math.max(-1, Math.min(1, out[4 * i]!))); if (!w.lit) { dark++; if (w.square > 0.03) thrown++; } if ((above > 0) !== w.lit && Math.abs(above) > .03) wrong.push(`${i}: ${w.lit ? 'lit' : 'dark'}, sun ${above.toFixed(3)} rad over the edge, faces it by ${w.square.toFixed(2)}`); });
  console.log(`${n} places, ${dark} dark, ${thrown} of them only by the other lobe; wrong ${wrong.length}`, wrong.slice(0, 6)); expect(thrown).toBeGreaterThan(20); expect(wrong).toEqual([]);
}, 120000);
