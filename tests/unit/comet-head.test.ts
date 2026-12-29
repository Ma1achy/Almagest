/** The dust of the old comet's head (cloud/planet-air), from the shader's own text, against the light that the old program itself met along rays. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { ThrownRows, comaRows } from '../../src/photometric/body/thrown';
import { OLD_DUST, cometHead } from '../../src/photometric/body/comet';
import type { Bands } from '../../src/photometric/body/frame';
import type { V3 } from '../../src/photometric/body/light';
import thrownWgsl from '../../src/shaders/photometric/body/thrown.wgsl?raw';

const old = JSON.parse(readFileSync(new URL('../fixtures/land-makers/comet-head.json', import.meta.url), 'utf8')) as { radiusM: number; starRad: number; um: number[]; rays: { ray: number[]; once: number[]; all: number[] }[] };
const deg = Math.PI / 180, dir = (el: number, az: number): V3 => [Math.cos(el * deg) * Math.cos(az * deg), Math.cos(el * deg) * Math.sin(az * deg), Math.sin(el * deg)];

it('sends as much light along each ray as the old program, where the light is sent on once', () => {
  const bands: Bands = { channels: old.um.map(um => [[um, 1]]), z: 0 }, rows = new Float32Array(4 * ThrownRows.rows), { plumes, order } = comaRows(OLD_DUST, bands, false); rows.set(plumes, ThrownRows.float('plumes')); rows.set(order, ThrownRows.float('order'));
  // Rays that end on the nucleus have its own light in them: they are not asked.
  const R = old.radiusM, free = old.rays.filter(({ ray: [z, el] }) => el! > -90 + Math.asin(R / (R + z!)) / deg + .02), given = free.flatMap(({ ray: [z, el, az, sun] }) => [0, 0, 1 + z! / R, 0, ...dir(el!, az!), 0, ...dir(sun!, 0), 0]), out = new Float32Array(4 * free.length);
  const at = thrownWgsl.indexOf('const COMA_STEPS'), code = thrownWgsl.slice(at, thrownWgsl.indexOf('// What the eye sees is before the nucleus', at));
  new WgslExec(new WgslParser().parse(`${ThrownRows.wgsl()}
@group(0) @binding(0) var<storage, read> given: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@group(0) @binding(2) var<storage, read> rows: array<vec4f>;
struct Body { under: vec3f, radius: f32, top: f32 }
struct Bodies { bodies: array<Body, 1> }
@group(0) @binding(3) var<storage, read> lands: Bodies;
var<private> ground: u32;
fn land_h(off: vec3f, level: f32) -> f32 { return 0.0; }
fn thrown_row(i: u32) -> vec4f { return rows[i]; }
struct ThrownHaze { light: vec3f, through: vec3f }
${code}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let h = coma_along(given[3u * id.x].xyz, given[3u * id.x + 1u].xyz, 1e9, given[3u * id.x + 2u].xyz, vec3f(1.0), ${old.starRad.toFixed(6)}, 0.5);
  out[id.x] = vec4f(h.light, h.through.y);
}`)).dispatchWorkgroups('main', [free.length, 1, 1], { 0: { 0: new Float32Array(given), 1: out, 2: rows, 3: new Float32Array(8) } });
  // Rays through the nucleus' shadow the old program had only roughly: it read what is lit from a stored table of 96 heights and 256 angles, which blurs the shadow's edge. Those are asked against a fine sum of the same law.
  const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!, fine = free.map((_, i) => {
    const E = given.slice(12 * i, 12 * i + 3), X = given.slice(12 * i + 4, 12 * i + 7), S = given.slice(12 * i + 8, 12 * i + 11), mid = -dot(E, X), q = Math.hypot(...E.map((x, k) => x + mid * X[k]!)), a = Math.atan2(-mid, q), b = Math.atan2(Math.sqrt(OLD_DUST.reach ** 2 - q * q), q), n = 8000, k0 = plumes[3]!, lost = plumes[5]!; let sum = 0, all = 0, dark = 0;
    for (let j = 0; j < n; j++) { const f = a + (j + .5) * (b - a) / n, s = mid + q * Math.tan(f), P = E.map((x, k) => x + s * X[k]!), r = Math.hypot(...P), c = dot(P, S), off = Math.sqrt(Math.max(r * r - c * c, 0)), before = k0 * Math.acos(Math.max(-1, Math.min(1, c / r))) / Math.max(off, 1e-6), step = k0 * (b - a) / n / q, lit = !(c < 0 && off < 1); if (lit) sum += Math.exp(-lost * (all + step / 2 + before)) * step; else dark++; all += step; }
    const angle = Math.sqrt(Math.acos(Math.max(-1, Math.min(1, dot(X, S)))) / Math.PI) * 63, j = Math.min(62, Math.floor(angle)); return { dark: dark / n, light: sum * plumes[1]! * (order[4 * j + 1]! + (angle - j) * (order[4 * j + 5]! - order[4 * j + 1]!)) / (4 * Math.PI) };
  }), off = free.map((r, i) => fine[i]!.dark > 0 ? 0 : Math.max(...r.once.map((v, c) => Math.abs(out[4 * i + c]! / v - 1)))), offFine = fine.map((f, i) => Math.abs(out[4 * i + 1]! / f.light - 1));
  console.log(free.map((r, i) => `${r.ray.join(' ')}: ${[0, 1, 2].map(c => (out[4 * i + c]! / r.once[c]!).toFixed(3)).join(' ')} of the old, ${(out[4 * i + 1]! / fine[i]!.light).toFixed(3)} of the fine sum, ${(100 * fine[i]!.dark).toFixed(0)} % in shadow; all of it ${(r.all[1]! / r.once[1]!).toFixed(3)}, past it ${out[4 * i + 3]!.toFixed(3)}`).join('\n'));
  expect(free.length).toBeGreaterThan(9); expect(off.filter(x => x > 0).length).toBeGreaterThan(6); expect(Math.max(...off)).toBeLessThan(.05); expect(Math.max(...offFine)).toBeLessThan(.05);
}, 60000);
it('stands where the old picture was taken', () => {
  const s = cometHead(), w = s.spheres[1]!, sun = s.spheres[0]!, from = s.look!.eye.map((x, i) => x - w.position[i]!), l = Math.hypot(...from), to = sun.position.map((x, i) => x - s.look!.eye[i]!), n = Math.hypot(...to), up = from.map(x => x / l);
  expect(l - w.radiusM).toBeCloseTo(26e3, 0); expect(Math.asin(to.reduce((a, x, i) => a + x * up[i]!, 0) / n) / deg).toBeCloseTo(-25, 3); expect(Math.asin(s.look!.fwd.reduce((a, x, i) => a + x * up[i]!, 0)) / deg).toBeCloseTo(-86, 6); expect(s.look!.fov).toBeCloseTo(36, 0);
});
