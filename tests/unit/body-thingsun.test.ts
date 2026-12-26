// Shadows of things on ground, water, mist and air (src/photometric/body/thingsun.ts): each light is dimmed once, by the trace or by the join, never by both. The shader's own text is
// run by the wgsl_reflect interpreter under a plate drawn here, with the look into the depth picture put in by hand.
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import thingsWgsl from '../../src/engine/light/things.wgsl?raw';
import viewWgsl from '../../src/engine/light/view.wgsl?raw';
import joinWgsl from '../../src/engine/surface/join.wgsl?raw';
import { SQUARES, middle, noView, sunAxes, viewWords } from '../../src/engine/light/view';
import { bodyTraceCode } from '../../src/photometric/body/pass';
import { livingPart } from '../../src/photometric/body/living/compose';
import { mistPart } from '../../src/photometric/body/mist-part';
import { closePart } from '../../src/photometric/body/land/close';
import { thingSunPart, thingSunRows } from '../../src/photometric/body/thingsun';
import { host, later, stage } from './engine/stage';
import { template } from '../../src/kinds/template/index';

const fn = (code: string, name: string) => { const i = code.indexOf(`fn ${name}(`); expect(i, name).toBeGreaterThan(-1); return code.slice(i, code.indexOf('\n}\n', i)); };
const calls = (text: string, what: string) => text.split(what).length - 1;

describe('the shadow of things in the trace', () => {
  it('is no word of it where there are no things', () => {
    for (const code of [bodyTraceCode(), bodyTraceCode([livingPart, closePart])]) for (const w of ['view_share', 'sun_depth', 'sun_near', 'thing_sun', 'binding(32)', 'binding(33)']) expect(code).not.toContain(w);
  });
  it('dims each direct light once: on ground, on a living world\'s ground and water, in air and in mist', () => {
    const code = bodyTraceCode([livingPart, closePart, thingSunPart, mistPart]);
    expect(calls(code, 'view_share(')).toBe(3);   // it, and two that ask
    expect(calls(fn(code, 'land_light'), 'view_share(')).toBe(1); expect(calls(fn(code, 'falls'), 'view_share(')).toBe(1);
    for (const f of ['life_land', 'life_sea', 'water_light']) expect(calls(fn(code, f), 'view_share('), f).toBe(0);
    expect(calls(fn(code, 'air_on'), 'thing_sun_along(')).toBe(1); expect(calls(fn(code, 'life_air'), 'thing_sun_along(')).toBe(1);
    expect(calls(fn(code, 'mist_walk'), 'view_open(')).toBe(1); expect(fn(code, 'mist_walk')).toContain('beams[sun_view.src] = thing_sun_beams[sun_view.src] *');
    // The sky's light is added before, whole.
    const g = fn(code, 'land_light'); expect(g.indexOf('above += sky')).toBeLessThan(g.indexOf('beam *= view_share'));
  });
  it('leaves the ground to the join only while the trace does not ask', async () => {
    const s = stage(6), t = host(s), world = s.scene.spheres[2]!; world.land ??= {} as never;
    t.things.put(s.cell, template, [s.ball(1)]); t.write(); await later(); t.write(); await later(); t.write();
    // Word 26 is `most.z` of the sun view (engine/light/view.ts).
    const bare = () => t.h.sun.words[26]; expect(new Uint32Array(t.h.sun.words.buffer)[3]).toBe(0);
    expect(bare()).toBe(world.air ? 0 : 1); t.body.shaded = true; t.write(); expect(bare()).toBe(0);
    expect(fn(joinWgsl, 'ground_keeps')).toMatch(/^fn ground_keeps\(p: vec3f\) -> f32 \{\n  if \(sun_view\.most\.z < 0\.5\) \{ return 1\.0; \}/);
  });
});

/** Shares of the sun along rays, a plate `high` m above z = 0 over all x < 0, the sun straight above. Rays: from, to; all at y = 0. */
function along(rays: [from: number[], to: number[]][], high: number, words?: Float32Array<ArrayBuffer>, src = 0): number[] {
  const a = sunAxes([0, 0, 1]), eye = [0, 0, 0] as const, rows = thingSunRows(words ?? viewWords(0, .0047, a, SQUARES.map(w => middle(eye, a, w)), eye, v => v, 0, false)), out = new Float32Array(rays.length);
  const code = `${thingsWgsl}\n${viewWgsl.slice(viewWgsl.indexOf('fn view_open('))}`.replace(/@group\(0\) @binding\(3[23]\).*\n/g, '').replace(/textureSampleCompareLevel\(sun_depth, sun_near, (.*), i32\(k\), depth\)/, 'plate($1, k, depth)').replaceAll('0xffffffffu', '0xffff00u').replaceAll('table_texel(view.things, ', 'row_at(');
  expect(code).not.toMatch(/\((sun_depth|sun_near)/);
  new WgslExec(new WgslParser().parse(`@group(0) @binding(0) var<storage, read> rows: array<vec4f>;
@group(0) @binding(1) var<storage, read> rays: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;
fn row_at(i: u32) -> vec4f { return rows[i]; }
${code}
fn plate(place: vec2f, k: u32, depth: f32) -> f32 {
  let s = sun_view.squares[k]; let l = (place * 2.0 - 1.0) * s.w + s.xy;
  let x = l.x * sun_view.x.x + l.y * sun_view.y.x;
  return select(0.0, 1.0, depth >= select(0.0, 0.5 + 0.5 * (${high.toFixed(4)} - s.z) / sun_view.deep, x < 0.0));
}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  thing_sun_read(id.xy);
  let from0 = rays[2u * id.x].xyz; let to0 = rays[2u * id.x + 1u].xyz;
  out[id.x] = thing_sun_along(${src}u, from0, normalize(to0 - from0), 0.0, length(to0 - from0));
}`)).dispatchWorkgroups('main', [rays.length, 1, 1], { 0: { 0: rows, 1: new Float32Array(rays.flatMap(r => r.flatMap(p => [...p, 0]))), 2: out } });
  return [...out];
}
describe('the air under a thing', () => {
  it('is dark below it, light above and beside it, and counts by its length', () => {
    const [below, over, beside, half, far] = along([[[-9, 0, 1], [-3, 0, 1]], [[-9, 0, 9], [-3, 0, 9]], [[3, 0, 1], [9, 0, 1]], [[-8, 0, 1], [8, 0, 1]], [[-3, 0, 1], [-14483, 0, 1]]], 5);
    expect([below, over, beside]).toEqual([0, 1, 1]); expect(half).toBeCloseTo(.5, 6); expect(far).toBeGreaterThan(.9); expect(far).toBeLessThan(.97);
  });
  it('is light without a view, and for another sun', () => { const ray: [number[], number[]][] = [[[-9, 0, 1], [-3, 0, 1]]]; expect(along(ray, 5, noView())).toEqual([1]); expect(along(ray, 5, undefined, 1)).toEqual([1]); });
});
