// What a place has of the sky and of the light that the land about it sends on (kinds/planet/land/shaders/land-about.wgsl), against many rays. The shader's own text runs in the wgsl_reflect interpreter on
// land given by a formula; the truth walks the same land in small steps, every ray up to eight bounces, and knows the exact sun.
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import aboutWgsl from '../../src/kinds/planet/land/shaders/land-about.wgsl?raw';

type V = [number, number, number];
const R = 6371, SUN = 3, SKY = 0.6;   // km; light on a face turned to the sun, and of the sky on level ground
interface Land { h: (x: number, y: number) => number; wgsl: string; sent: V; at: [number, number][]; sun: [heightDeg: number, roundDeg: number] }
const ramp = (x: number) => Math.min(Math.max(x, 0), 1), smooth = (x: number) => { const t = ramp(x); return t * t * (3 - 2 * t); };
const LANDS: Record<string, Land> = {
  // 14 m deep, 5 m wide at the floor, walls of 72 degrees at the steepest, that wind; the sun comes in over one wall.
  'slot canyon': { h: (x, y) => 14 * smooth((Math.abs(x + 1.5 * Math.sin(y / 9)) - 2.5) / 7), wgsl: '14.0 * smoothstep(0.0, 1.0, (abs(x + 1.5 * sin(y / 9.0)) - 2.5) / 7.0)', sent: [.5, .28, .14], sun: [50, 10],
    at: [[0, 0], [1.5, 3], [-4, 0], [-6, 0], [-7.5, 5], [4, 0], [6, 0], [7.5, -6], [0, 20], [-5, 25], [5, 30], [20, 0]] },
  'cliff over a plain': { h: x => 60 * smooth(x / 30), wgsl: '60.0 * smoothstep(0.0, 1.0, x / 30.0)', sent: [.4, .33, .25], sun: [35, 180], at: [[-60, 0], [-20, 0], [-5, 0], [0, 0], [6, 0], [12, 0], [15, 0], [20, 0], [27, 0], [40, 0]] },
  // The same with the sun behind it: its face and its foot lie in its shadow, and little comes back from the plain near by.
  'cliff in its own shade': { h: x => 60 * smooth(x / 30), wgsl: '60.0 * smoothstep(0.0, 1.0, x / 30.0)', sent: [.4, .33, .25], sun: [35, 0], at: [[-20, 0], [-5, 0], [0, 0], [6, 0], [12, 0], [15, 0], [20, 0], [27, 0]] },
  'hills': { h: (x, y) => 40 * Math.sin(x / 60) * Math.cos(y / 45), wgsl: '40.0 * sin(x / 60.0) * cos(y / 45.0)', sent: [.25, .25, .2], sun: [20, 30], at: Array.from({ length: 12 }, (_, i) => [i * 37 % 200, i * 53 % 170] as [number, number]) },
};
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a: V): V => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
const normal = (l: Land, x: number, y: number): V => { const e = .02; return unit([(l.h(x - e, y) - l.h(x + e, y)) / (2 * e), (l.h(x, y - e) - l.h(x, y + e)) / (2 * e), 1]); };
const sunOf = (l: Land): V => { const [e, a] = l.sun.map(q => q * Math.PI / 180) as [number, number]; return [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)]; };

let state = 11; const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
/** Where a ray from p meets the land; null: it leaves. */
function meets(l: Land, p: V, d: V): V | null {
  let t = .02; for (let i = 0; i < 900; i++) { const z = p[2] + d[2] * t, gap = z - l.h(p[0] + d[0] * t, p[1] + d[1] * t); if (gap < 0) return [p[0] + d[0] * t, p[1] + d[1] * t, z - gap]; if (z > 61 || t > 900) return null; t += Math.max(.04, gap * .25, t * .004); }
  return null;
}
function truth(l: Land, x: number, y: number, rays: number): { sky: number; light: V } {
  const sun = sunOf(l); let sky = 0; const light: V = [0, 0, 0];
  for (let r = 0; r < rays; r++) {
    let p: V = [x, y, l.h(x, y)], n = normal(l, x, y); const kept: V = [1, 1, 1];
    for (let b = 0; b < 8; b++) {
      // Off the face by its cosine.
      const u = b ? random() : (r + random()) / rays, a = 6.2831853 * random(), s = Math.sqrt(u), t1 = unit(Math.abs(n[0]) < .9 ? [0, n[2], -n[1]] : [-n[2], 0, n[0]]), t2: V = [n[1] * t1[2] - n[2] * t1[1], n[2] * t1[0] - n[0] * t1[2], n[0] * t1[1] - n[1] * t1[0]], z = Math.sqrt(1 - u);
      const d: V = [0, 1, 2].map(k => t1[k]! * s * Math.cos(a) + t2[k]! * s * Math.sin(a) + n[k]! * z) as V, hit = meets(l, [p[0] + n[0] * .01, p[1] + n[1] * .01, p[2] + n[2] * .01], d);
      if (!hit) { if (d[2] > 0) { if (b) for (let c = 0; c < 3; c++) light[c]! += kept[c]! * SKY / rays; else sky += 1 / rays; } break; }
      p = hit; n = normal(l, p[0], p[1]); const c0 = dot(n, sun), lit = c0 > 0 && !meets(l, [p[0] + n[0] * .02, p[1] + n[1] * .02, p[2] + n[2] * .02], sun) ? c0 * SUN : 0;
      for (let c = 0; c < 3; c++) { kept[c]! *= l.sent[c]!; light[c]! += kept[c]! * lit / rays; }
    }
  }
  return { sky, light };
}
const f = (x: number) => Number.isInteger(x) ? x.toFixed(1) : String(x);
function ours(l: Land, texelM = .05): { sky: number; light: V }[] {
  const given = new Float32Array(8 * l.at.length), out = new Float32Array(4 * l.at.length), cut = (s: string, name: string) => { const i = s.indexOf(`fn ${name}(`), one = s.slice(i, i + 200).split('\n')[0]!.endsWith('}'); return s.slice(0, i) + s.slice(s.indexOf(one ? '\n' : '\n}\n', i) + (one ? 1 : 3)); };
  l.at.forEach(([x, y], i) => { given.set([x, y, l.h(x, y), 0, ...normal(l, x, y), 0], 8 * i); });
  const code = cut(cut(aboutWgsl, 'land_colour'), 'land_texel').replace(/[ \t]*\/\/ #place \w+\n/g, '');
  new WgslExec(new WgslParser().parse(`struct Body { under: vec3f, radius: f32, top: f32, levels: u32 }
struct Lands { bodies: array<Body, 1> }
struct View { sources: u32 }
struct FaceSpot { front: f32 }
var<private> lands: Lands;
var<private> view: View;
var<private> ground: u32;
@group(0) @binding(0) var<storage, read> given: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
fn face_spot(off: vec3f) -> FaceSpot { return FaceSpot(1.0); }
fn land_level(width: f32, front: f32) -> f32 { return clamp(log2(${R}.0 / (32.0 * max(width, 1e-9))), 0.0, 25.0); }
fn formula(x: f32, y: f32) -> f32 { return ${l.wgsl}; }
// A page of this level: heights averaged over a texel.
fn land_h(off: vec3f, level: f32) -> f32 {
  let w = 1000.0 * ${R}.0 / (32.0 * exp2(level)); let x = off.x * ${R}000.0; let y = off.y * ${R}000.0; var s = 0.0;
  for (var i = -1; i < 2; i++) { for (var j = -1; j < 2; j++) { s += formula(x + f32(i) * w / 3.0, y + f32(j) * w / 3.0); } }
  return s / 9000.0;
}
fn land_colour(off: vec3f, level: f32) -> vec3f { return vec3f(${l.sent.map(f).join(', ')}); }
${code}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  lands.bodies[0].under = vec3f(0.0, 0.0, 1.0); lands.bodies[0].radius = ${R}.0; lands.bodies[0].top = 0.061; view.sources = 1u; ground = 0u;
  let g = given[2u * id.x]; let n = given[2u * id.x + 1u].xyz; let s = vec3f(${sunOf(l).map(f).join(', ')});
  let a = land_about(0u, vec3f(0.0, 0.0, 1.0), vec3f(g.x, g.y, 0.0) / ${R}000.0, g.z / 1000.0, n, array<vec3f, 2>(s, vec3f(0.0, 0.0, -1.0)), ${f(texelM / 1000)});
  out[id.x] = vec4f(about_light(a, vec3f(${f(SUN)}), vec3f(0.0), vec3f(${f(SKY)})), a.sky);
}`)).dispatchWorkgroups('main', [l.at.length, 1, 1], { 0: { 0: given, 1: out } });
  return l.at.map((_, i) => ({ light: [...out.subarray(4 * i, 4 * i + 3)] as V, sky: out[4 * i + 3]! }));
}

describe('the land about a place', () => {
  for (const [name, l] of Object.entries(LANDS)) it(`${name}: the sky it leaves and the light it gives on, against 3000 rays`, () => {
    const got = ours(l), halves = l.at.map(([x, y]) => [truth(l, x, y, 1500), truth(l, x, y, 1500)] as const), want = halves.map(([a, b]) => ({ sky: (a.sky + b.sky) / 2, light: a.light.map((v, c) => (v + b.light[c]!) / 2) as V })), lum = (c: V) => (c[0] + c[1] + c[2]) / 3;
    const rows = l.at.map(([x, y], i) => { const g = got[i]!, w = want[i]!, tilt = .5 * (1 + normal(l, x, y)[2]); return { x, y, tilt, sky: g.sky, skyTrue: w.sky, light: lum(g.light), lightTrue: lum(w.light) }; });
    console.log(name + '\n' + rows.map(r => `${r.x},${r.y}: sky before ${r.tilt.toFixed(2)} now ${r.sky.toFixed(2)} true ${r.skyTrue.toFixed(2)} | from the land before 0 now ${r.light.toFixed(3)} true ${r.lightTrue.toFixed(3)}`).join('\n'));
    const mean = (of: (r: typeof rows[0]) => number) => rows.reduce((a, r) => a + of(r), 0) / rows.length, all = (s: number, q: number) => s * SKY + q;
    const now = mean(r => Math.abs(all(r.sky, r.light) - all(r.skyTrue, r.lightTrue))), before = mean(r => Math.abs(all(r.tilt, 0) - all(r.skyTrue, r.lightTrue))), whole = mean(r => all(r.skyTrue, r.lightTrue));
    console.log(`${name}: mean error of all soft light ${(100 * now / whole).toFixed(1)} %, before ${(100 * before / whole).toFixed(1)} %; mean ${(100 * (mean(r => all(r.sky, r.light)) / whole - 1)).toFixed(1)} %`);
    // What the rays themselves scatter: half of what two halves of them differ by.
    const scatter = halves.reduce((a, [p, q]) => a + Math.abs(all(p.sky, lum(p.light)) - all(q.sky, lum(q.light))) / 2, 0) / halves.length; console.log(`the rays scatter by ${(100 * scatter / whole).toFixed(2)} %`);
    expect(now).toBeLessThan(before + scatter); expect(now / whole).toBeLessThan(.2);
  }, 240000);
  it('is the tilt alone where the picture is too coarse to see any of it', () => {
    ours(LANDS['hills']!, 2000).forEach((g, i) => { const [x, y] = LANDS['hills']!.at[i]!; expect(g.sky).toBeCloseTo(.5 * (1 + normal(LANDS['hills']!, x, y)[2]), 5); expect(Math.max(...g.light)).toBe(0); });
  });
});
