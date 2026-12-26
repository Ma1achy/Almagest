import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import common from '../../../src/shaders/photometric/planet/common.wgsl?raw';
import resolve from '../../../src/shaders/photometric/planet/cloud-resolve.wgsl?raw';
import world from '../../../src/shaders/photometric/body/living/world.wgsl?raw';

/** The text of one function of a shader, its parameters named for it alone: the interpreter lets a parameter overwrite a variable of the caller that has its name. */
const take = (code: string, name: string) => {
  const from = code.indexOf(`fn ${name}(`); expect(from, name).toBeGreaterThanOrEqual(0); const to = code.indexOf('\n}', from), line = code.indexOf('\n', from), one = code.slice(from, line).trimEnd().endsWith('}');
  let f = one ? code.slice(from, line) : code.slice(from, to + 2); for (const [, p] of /\(([^)]*)\)/.exec(f)![1]!.matchAll(/(\w+)\s*:/g)) f = f.replace(new RegExp(`(?<![.\\w])${p}\\b`, 'g'), `${name}_${p}`); return f;
};
const R = 6371, ALT = 14000, D = R + ALT, RIM = Math.asin(R / D), PIXEL = RIM / 186, TEXEL = 2 * PIXEL;
/** Where a ray `a` from the ball's middle comes to height h: 0, it passes over. */
const hit = (a: number, h: number) => { const q = (R + h) ** 2 - (D * Math.sin(a)) ** 2; return q > 0 ? D * Math.cos(a) - Math.sqrt(q) : 0; };
const way = (a: number) => [Math.sin(a), 0, -Math.cos(a)];
/** Runs a call with P.eye over the ball's top, as the general clouds have it. */
const run = (lines: string, input: number[]) => {
  const exec = new WgslExec(new WgslParser().parse(`struct Eye { eye: vec4f } struct Ball { dist: f32, radius: f32 }
@group(0) @binding(0) var<storage, read_write> io: array<f32>; var<private> P: Eye; var<private> wide_: f32;
${take(common, 'height_of')}\n${take(common, 'meet')}\n${take(resolve, 'on_own')}
@compute @workgroup_size(1) fn main() { P.eye = vec4f(0.0, 0.0, ${ALT}.0, ${R}.0); ${lines} }`)), f = new Float32Array(input); exec.dispatchWorkgroups('main', 1, { 0: { 0: f } }); return f[0]!;
};
const own = (a: number, ray: number, far: number) => { const d = way(a), r = way(ray); return run('io[0] = on_own(vec3f(io[0], io[1], io[2]), vec3f(io[3], io[4], io[5]), io[6]);', [...d, ...r, far]); };

it('lays a cloud met by another ray of the pixel at its own height, before the ground, up to the edge of the ball', () => {
  for (const inside of [0.3, 0.7, 1.2, 2, 3, 5, 10, 25, 60]) for (const off of [-0.5, -0.2, 0.1, 0.5]) for (const h of [0.5, 2, 8]) {
    const a = RIM - inside * PIXEL, ray = a + off * TEXEL, met = hit(ray, h); if (!met) continue;
    const got = own(a, ray, met), true_ = hit(a, h), ground = hit(a, 0);
    expect(Math.abs(got - true_), `${inside} px in, ray ${off}, ${h} km`).toBeLessThan(0.1 * (ground - true_)); expect(got).toBeLessThan(ground);
  }
});
it('without it such a cloud lay kilometres under the ground, or far above it', () => {
  const low = [0.7, 2, 3].map(i => { const a = RIM - i * PIXEL, met = hit(a - 0.5 * TEXEL, 2); return Math.hypot(D - met * Math.cos(a), met * Math.sin(a)) - R; }); expect(Math.max(...low.map(Math.abs))).toBeGreaterThan(5);
});
it('a ray that passes over the cloud has it where it is lowest; an eye under the cloud has it above', () => {
  const a = RIM + 3 * PIXEL, ray = RIM - 0.5 * PIXEL; expect(own(a, ray, hit(ray, 2)) / (D * Math.cos(a))).toBeCloseTo(1, 5);
  const up = run('P.eye.z = 0.01; io[0] = on_own(normalize(vec3f(1.0, 0.0, 0.21)), normalize(vec3f(1.0, 0.0, 0.2)), 10.0);', [0]), s = 0.2 / Math.hypot(1, 0.2), h = Math.sqrt((R + 0.01) ** 2 + 100 + 20 * (R + 0.01) * s) - R, t = 0.21 / Math.hypot(1, 0.21), b = (R + 0.01) * t;
  expect(up).toBeCloseTo(-b + Math.sqrt(b * b + (R + h) ** 2 - (R + 0.01) ** 2), 2);
});
it('counts a ray by the cloud on it: one that ends at the ground does not move the cloud', () => {
  const line = /let a = max\(1\.0 - fresh\.a, 0\.0\);[^\n]*?(if \(age < 0\.5[^\n]*?\} else \{[^}]*\})/.exec(resolve)!; expect(line).toBeTruthy(); expect(resolve).not.toContain('place = mix(place');
  const next = (place: number, kept: number, age: number, fp: number, fresh: number) => { const a = Math.max(1 - fresh, 0), b = age * Math.max(1 - kept, 0); return age < .5 || a + b < 1e-4 ? fp : (place * b + fp * a) / (a + b); };
  expect(next(100, .2, 5, 900, 1)).toBe(100); expect(next(100, .5, 1, 200, .5)).toBe(150);
});
it('from far off a cloud lies on ground that is higher than it, just before it; near by, or far under it, the ground hides it', () => {
  const line = take(world, 'puff_place'), place = (t: number, tall: number, far: number, ground: number) => { const x = new WgslExec(new WgslParser().parse(`@group(0) @binding(0) var<storage, read_write> io: array<f32>; var<private> puff_places: array<f32, 4>; var<private> puff_tall: array<f32, 4>;\n${line}\n@compute @workgroup_size(1) fn main() { puff_places[1] = io[0]; puff_tall[1] = io[1]; io[0] = puff_place(1u, io[2], io[3]); }`)), f = new Float32Array([t, tall, far, ground]); x.dispatchWorkgroups('main', 1, { 0: { 0: f } }); return f[0]!; };
  expect(place(900, 9, 1000, 4)).toBe(900); const on = place(1003, 9, 1000, 4); expect(on).toBeLessThan(1000); expect(on).toBeGreaterThan(999.9);
  expect(place(1003, 1.01, 1000, 4)).toBe(1003); expect(world).toMatch(/puff_tall\[i\] = length\(eye \+ way \* place\) - b\.radius \+ min\(0\.1 \* place/);
});

it('keeps distant cloud behind nearby land even when both are above sea level', () => {
  const across = /puff_across = [^;]+;/.exec(world)![0];
  const depth = /let t = [^;]+;/.exec(world.slice(world.indexOf('fn puffs_before(')))![0];
  const place = (cloudKm: number, groundKm: number, focalPx: number) => {
    const exec = new WgslExec(new WgslParser().parse(`
struct View { size: vec2f, focal: f32 }
struct Ball { radius: f32 }
@group(0) @binding(0) var<storage, read_write> io: array<f32>;
${world.slice(world.indexOf('struct Puffs'), world.indexOf('fn puff_place('))}
${take(world, 'puff_place')}
@compute @workgroup_size(1) fn main() {
  let b = Ball(6200.0);
  let eye = vec3f(0.0, 6200.67, 0.0);
  let d = vec3f(0.0, 0.0, -1.0);
  let view = View(vec2f(756, 506), io[2]);
  let across = view.size * 0.5;
  ${across}
  let i = 0u;
  puff_places[i] = io[0];
  puff_tall[i] = 2.0;
  let far = io[1];
  let ground = 0.668;
  ${depth}
  io[0] = t;
}`));
    const input = new Float32Array([cloudKm, groundKm, focalPx]);
    exec.dispatchWorkgroups('main', 1, { 0: { 0: input } });
    return input[0]!;
  };
  expect(place(30, .1, 700)).toBe(30);
  expect(place(.05, .1, 700)).toBeCloseTo(.05, 6);
  expect(place(1003, 1000, 400)).toBeLessThan(1000);
  expect(place(1003, 1000, 800)).toBe(1003);
});
