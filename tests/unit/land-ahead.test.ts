// A still lake below hills (kinds/planet/land/shaders/land-about.wgsl, land_ahead): where rays off the water meet land, against the same rays walked in steps of a metre. The shader's own text runs in the wgsl_reflect interpreter.
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import aboutWgsl from '../../src/kinds/planet/land/shaders/land-about.wgsl?raw';

const R = 6371;
/** Hills of up to 500 m about a basin, m; the lake lies at 0. */
const land = (x: number, y: number) => { const r = Math.hypot(x, y), a = Math.atan2(y, x), rise = Math.min(Math.max((r - 300) / 1500, 0), 1); return -8 + 8 * Math.min(r / 300, 1) + rise * rise * (3 - 2 * rise) * (320 + 140 * Math.sin(3 * a + r / 900) + 40 * Math.sin(11 * a + r / 150)); };
const LAND = `fn formula(x: f32, y: f32) -> f32 { let r = length(vec2f(x, y)); let a = atan2(y, x); let rise = clamp((r - 300.0) / 1500.0, 0.0, 1.0);
  return -8.0 + 8.0 * min(r / 300.0, 1.0) + rise * rise * (3.0 - 2.0 * rise) * (320.0 + 140.0 * sin(3.0 * a + r / 900.0) + 40.0 * sin(11.0 * a + r / 150.0)); }`;
/** m along the ground to where the ray is under the land; 0: never. */
const walked = (x: number, y: number, round: number, slope: number) => { for (let D = 2; D < 12000; D += 1) if (D * slope + D * D / (2 * R * 1e3) < land(x + D * Math.cos(round), y + D * Math.sin(round))) return D; return 0; };

describe('a lake below hills', () => {
  it('mirrors the hills that stand there, and the sky over them', () => {
    const rays: [number, number, number, number][] = []; for (let i = 0; i < 24; i++) for (let j = 0; j < 14; j++) rays.push([(i * 37) % 180 - 90, (i * 61) % 180 - 90, i * .2618, Math.tan((1 + 1.6 * j) * Math.PI / 180)]);
    const out = new Float32Array(4 * rays.length), code = aboutWgsl.slice(aboutWgsl.indexOf('const AHEAD_STEPS'));
    new WgslExec(new WgslParser().parse(`struct Body { under: vec3f, radius: f32, top: f32 }
struct Lands { bodies: array<Body, 1> }
struct FaceSpot { front: f32 }
var<private> lands: Lands;
var<private> ground: u32;
@group(0) @binding(0) var<storage, read> given: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
fn face_spot(off: vec3f) -> FaceSpot { return FaceSpot(1.0); }
fn land_level(width: f32, front: f32) -> f32 { return clamp(log2(${R}.0 / (32.0 * max(width, 1e-9))), 0.0, 25.0); }
${LAND}
fn land_h(off: vec3f, level: f32) -> f32 {
  let w = 1000.0 * ${R}.0 / (32.0 * exp2(level)); let x = off.x * ${R}000.0; let y = off.y * ${R}000.0; var s = 0.0;
  for (var i = -1; i < 2; i++) { for (var j = -1; j < 2; j++) { s += formula(x + f32(i) * w / 3.0, y + f32(j) * w / 3.0); } }
  return s / 9000.0;
}
${code}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  lands.bodies[0].under = vec3f(0.0, 0.0, 1.0); lands.bodies[0].radius = ${R}.0; lands.bodies[0].top = 9.0; ground = 0u;
  let g = given[id.x]; let m = land_ahead(vec3f(0.0, 0.0, 1.0), vec3f(g.x, g.y, 0.0) / ${R}000.0, 0.0, normalize(vec3f(cos(g.z), sin(g.z), g.w)));
  out[id.x] = vec4f(m.share, m.far * 1000.0, m.h * 1000.0, 0.0);
}`)).dispatchWorkgroups('main', [rays.length, 1, 1], { 0: { 0: new Float32Array(rays.flat()), 1: out } });
    let both = 0, none = 0, missed = 0, extra = 0, off = 0, soft = 0; const edge: number[] = [];
    rays.forEach(([x, y, a, s], i) => {
      const D = walked(x, y, a, s), share = out[4 * i]!, far = out[4 * i + 1]! / Math.hypot(1, s);
      if (share > .01 && share < .99) soft++;
      if (D && share > .5) { both++; off += Math.abs(far - D) / D; return; }
      if (!D && share <= .5) { none++; return; }
      // On the wrong side: how far off is the true edge, as an angle?
      if (D) missed++; else extra++;
      let k = 1; while (k < 60 && !!walked(x, y, a, Math.max(s + (D ? 1 : -1) * k * .002, .001)) === !!D) k++;
      edge.push(k * .002 * 180 / Math.PI);
    });
    console.log(`${both} rays meet land in both, ${none} neither; missed ${missed}, too many ${extra}, soft ${soft}; distance off by ${(100 * off / both).toFixed(1)} %; edge off by at most ${Math.max(0, ...edge).toFixed(2)} degrees`);
    expect(both).toBeGreaterThan(60); expect(none).toBeGreaterThan(60); expect((missed + extra) / rays.length).toBeLessThan(.05); expect(off / both).toBeLessThan(.08); expect(Math.max(0, ...edge)).toBeLessThan(1);
  }, 120000);
});
