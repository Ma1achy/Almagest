import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import glow from '../../src/shaders/photometric/volume/sample/glow.wgsl?raw';
import frame from '../../src/shaders/photometric/volume/vt-traverse.wgsl?raw';
import types from '../../src/shaders/photometric/volume/sample/types.wgsl?raw';
import cull from '../../src/shaders/photometric/tile-cull-count.wgsl?raw';
import { universeFrame } from '../../src/core/frames';
import { findScenario } from '../../src/photometric/presets';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, Word } from '../../src/photometric/types';
import { hiiScene } from '../../src/photometric/volume/hii-gpu';
import { vtVoxel } from '../../src/photometric/volume/lattice';
import { HiiRows, VtFrameRows } from '../../src/photometric/volume/layout';
import { placedFrame } from '../../src/photometric/volume/origin';
import { regionSums, sumRecord, type VtPrimSource } from '../../src/photometric/volume/prims';
import { FAMILY_REGION, pointShare, regionRecords, regionWeights } from '../../src/photometric/volume/regions-as-points';

const fn = (src: string, name: string) => { const i = src.indexOf(`fn ${name}(`); return src.slice(i, src.indexOf('\n}', i) + 2); };
const sizes = (p: VtPrimSource) => [p.rows![1]![2]!, ...p.rows![2]!];
/** What the march keeps, as vt_in_march; px: pixels a unit of length covers there. */
const kept = (p: VtPrimSource, px: number) => sizes(p).reduce((s, r) => s + (1 - pointShare(r * px)) / 4, 0);
const milkyWay = (more = {}) => generateProceduralSplats({ ...findScenario('milky_way')!.params, ...more }).structureCtx;

it('takes over from the march between half a pixel and one, in the shader as here', () => {
  const radii = [.4, 1, 1.2, 1.5, 1.9, 2.2, 2.5, 4], fp = 2 / 3;   // three pixels a unit
  const code = `const VT_FRAME_STEPS = 0u;\nvar<private> vt_tables: array<vec4f, 1> = array<vec4f, 1>(vec4f(0.0, 0.0, 1.0, 0.0));
@group(0) @binding(0) var<storage, read_write> out: array<f32>;\n${fn(glow, 'vt_in_march')}
@compute @workgroup_size(1) fn main() {\n${radii.map((r, i) => `out[${i}] = vt_in_march(vec4f(${(r / 3).toFixed(6)}), ${fp.toFixed(6)});`).join('\n')}\n}`;
  const out = new Float32Array(radii.length);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [out] });
  radii.forEach((r, i) => expect(out[i]).toBeCloseTo(1 - pointShare(r), 4));
  expect(pointShare(1)).toBe(1); expect(pointShare(2.3)).toBe(0);
  expect(VtFrameRows.float('steps', 'points')).toBe(4 * VtFrameRows.at.steps + 2);
});

it('gives a point its galaxy\'s colours in the filter layer asked for', () => {
  const galaxy = 2, table = 3, share = [.5, .25, .125, 2], amp = 1.75, tables = 1;   // the test's band tables are one row long
  const lut = new Float32Array(4 * (16 * tables + 1 + 64)), row = 4 * (16 * tables + 1 + 16 * galaxy + 4 * table);
  const colour = Array.from({ length: 16 }, (_, i) => i + 1); lut.set(colour, row);
  const code = `const BAND_LUT_TOTAL_VEC4S = ${tables}u;\n@group(0) @binding(0) var<storage, read_write> out: array<f32>;\n@group(0) @binding(1) var<storage, read> band_lut: array<vec4f>;
fn softplus_f32(x: f32) -> f32 { return x; }\n${fn(cull, 'region_flux')}
@compute @workgroup_size(1) fn main() { let f = region_flux(${galaxy}u, ${table}u, ${amp}, vec4f(${share.join()})); out[0] = f.x; out[1] = f.y; out[2] = f.z; }`;
  const out = new Float32Array(3);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [out, lut] });
  for (let c = 0; c < 3; c++) expect(out[c]).toBeCloseTo(amp * (share[0]! * colour[c]! + colour[4 + c]! + share[1]! * colour[8 + c]! + share[2]! * colour[4 * c + 3]! + share[3]! * colour[12 + c]!), 4);
});

it.each(['showcase', 'today'] as const)('loses and doubles no light of the Milky Way\'s regions as %s makes them, whichever node the march reads', regionMaker => {
  const scene = hiiScene([{ ctx: milkyWay({ regionMaker }), kept: 1 }], 0), lights = scene.lights.map(l => l.light), all = lights.reduce((s, r) => s + r.light[1], 0);
  expect(lights).toHaveLength(scene.prims[0]!.length);
  let most = 0, seen = 0, together = 0;
  for (let level = 0; level < 14; level++) for (const wider of [1, 1.4, 1.9]) {
    // A node is read where two pixels cover half its voxel to a whole one.
    const px = 4 / (vtVoxel(level) * wider), { sums, kept: whole } = regionSums(lights, level, false);
    const points = lights.reduce((s, r) => s + r.light[1] * pointShare(r.radius * px), 0);
    const march = sums.reduce((s, p) => s + p.params![3]! * kept(p, px), 0) + [...whole].reduce((s, r) => s + r.light[1] * kept(sumRecord([r], 0), px), 0);
    together = Math.max(together, lights.length - sums.length - whole.size);
    most = Math.max(most, Math.abs((points + march) / all - 1));
    if (points > .05 * all && points < .95 * all) seen++;
  }
  console.log('most light lost or doubled', most, 'views in between', seen, 'regions', lights.length, 'most merged', together);
  expect(seen).toBeGreaterThan(3);
  expect(most).toBeLessThan(.01);
}, 120000);

it('puts a point where its region is, with its light, in a galaxy that is turned and scaled', () => {
  const scene = hiiScene([{ ctx: milkyWay(), kept: 1 }], 0), frame = { ...universeFrame('scene'), unitPc: 1000 };
  const place = { centre: [3, -2, 1] as [number, number, number], scale: .5, rotation: [0, -1, 0, 1, 0, 0, 0, 0, 1] };
  const { records, places, count } = regionRecords({ of: scene, frame, frames: [placedFrame(frame, place as never, 'a')] }), words = new Uint32Array(records.buffer);
  expect(count).toBe(scene.lights.length);
  scene.lights.slice(0, 20).forEach(({ light: r }, i) => {
    const o = i * STRIDE, p = [0, 1, 2].map(k => records[o + Word.pos + k]! + records[o + Word.quat + k]! - place.centre[k]!);
    expect(Math.hypot(...p)).toBeCloseTo(.5 * Math.hypot(...r.at), 9);
    expect(p[2]).toBeCloseTo(.5 * r.at[2], 9);
    expect(places[4 * i + 3]).toBeCloseTo(.5 * r.radius, 12);
    expect(Math.log1p(Math.exp(records[o + Word.log_amp]!)) / r.light[1]).toBeCloseTo(1, 4);
    expect(words[o + Word.meta]! >>> 23 & 7).toBe(FAMILY_REGION);
  });
  const w = new Float32Array(count + 2), eye: [number, number, number] = [3, -2, 1e4];
  regionWeights(places, count, eye, 1000, w, 2);
  expect(Math.min(...w.subarray(2))).toBe(1);
}, 120000);

const struct = (src: string, name: string) => src.match(new RegExp(`struct ${name}\\b[^}]*\\}`))![0];
it('keeps a region\'s light and its centre at every step while the camera nears and it goes from point to march', () => {
  // The march's own code on a field of rays round one region of 20 pc, the unit here, off the middle of its pixel; the point is where the region is.
  const [cx, cy] = [.31, -.17], steps = 24, widths = Array.from({ length: steps }, (_, i) => .4 * (1.2 / .4) ** (i / (steps - 1))), half = 5, jitters = [[.25, .25], [.75, .25], [.25, .75], [.75, .75]] as const;
  const first = VtFrameRows.rows, line = 3, stars = 2, rows = new Float32Array(4 * (first + HiiRows.rows));
  VtFrameRows.writeSome({ steps: { least: 0, hydrogen: 0, points: 1 }, regions: { first, seats: 1, list: 0, shares: 0 } }, rows);
  HiiRows.writeSome({ front: { radius: 20, used: 1, absorbed: 1, widest: 20 }, map: { x: 0, y: 0, size: 0, core: 1 }, light: { peak: 0, tau: 0, line, stars } }, rows, first);
  const constants = [...frame.matchAll(/^const (?:VT_FRAME_\w+|HII_\w+)\s*(?::\s*\w+)?\s*=[^;]*;/gm)].map(m => m[0]).join('\n');
  const code = `${constants}
const VT_GLOW_HII: u32 = 0x80000000u;\nconst VT_GLOW_SUM: u32 = 0xC0000000u;\nconst VT_GLOW_YOUNG: u32 = 0xFFFFFFFDu;\nconst VT_SHARED: u32 = 5u;\nconst VT_YOUNG_PC: f32 = 1.0;
struct VtPrim { centre: vec3f, kind_flags: u32, rows: mat3x3f, params: vec4f, params2: vec4f }
${struct(types, 'VtRay')}\n${struct(types, 'VtSpan')}\n${struct(glow, 'VtMarchGlow')}\nstruct VtMarchHits { glows: u32, glow: array<VtMarchGlow, 16> }\nstruct HiiSeat { row: u32, share: f32 }
@group(0) @binding(0) var<storage, read_write> out: array<f32>;\n@group(0) @binding(1) var<storage, read> vt_tables: array<vec4f>;\n@group(0) @binding(2) var<storage, read> px: array<f32>;
fn vt_gauss_cdf(d: f32, h: f32) -> f32 { return 0.0; }\nfn vt_hii_seat(q: VtPrim) -> HiiSeat { return HiiSeat(${first}u, 1.0); }
${fn(glow, 'vt_glow_add')}\n${fn(glow, 'vt_in_march')}
${fn(glow, 'vt_hii_glow').replace(/  if \(seat\.row == 0u\).*\n/, '').replace(/(if \(cloud\.x <= 0\.0[^\n]*\n)[\s\S]*$/, '$1}')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = ${2 * half}u; let fp = px[id.z]; let jit = vec2f(f32(id.x % 2u), f32(id.x / 2u)) * 0.5 + 0.25;
  var q: VtPrim; q.params = vec4f(0.0, 20.0, 9.0, 0.0); q.rows = mat3x3f(vec3f(0.0), vec3f(0.0, 0.0, 1.0), vec3f(1.0));
  var s: VtSpan; s.t0 = -1000.0; s.t1 = 1000.0; var ray: VtRay; ray.fp0 = fp; ray.fp_rate = 0.0;
  var lines = 0.0; var young = 0.0; var at = vec2f(0.0);
  for (var i = 0u; i < n * n; i++) {
    let p = (vec2f(f32(i % n), f32(i / n)) - ${half}.0 + jit) * fp; var hits: VtMarchHits; hits.glows = 0u;
    vt_hii_glow(&hits, s, 0u, q, 0u, vec3f(p - vec2f(${cx}, ${cy}) * fp, 0.0), vec3f(0.0, 0.0, 1.0), ray, 1.0);
    for (var k = 0u; k < hits.glows; k++) { let v = hits.glow[k].val * fp * fp; if (hits.glow[k].tag == VT_GLOW_YOUNG) { young += v; } else { lines += v; at += v * p / fp; } }
  }
  let o = 4u * (4u * id.z + id.x); out[o] = lines; out[o + 1u] = young; out[o + 2u] = at.x; out[o + 3u] = at.y;
}`;
  const out = new Float32Array(16 * steps), fps = Float32Array.from(widths, w => 2 * Math.sqrt(.2) / w);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [jitters.length, 1, steps], { 0: [out, rows, fps] });
  let before: number[] | null = null, off = 0, jump = 0, away = 0;
  widths.forEach((w, i) => {
    const sum = [0, 1, 2, 3].map(k => jitters.reduce((a, _, j) => a + out[4 * (4 * i + j) + k]!, 0) / jitters.length), point = pointShare(w / Math.sqrt(.2));
    const now = [sum[0]! / line + point, sum[1]! / stars + point, (sum[2]! / line + point * cx), (sum[3]! / line + point * cy)];
    off = Math.max(off, Math.abs(now[0]! - 1), Math.abs(now[1]! - 1)); away = Math.max(away, 2 * Math.hypot(now[2]! - cx, now[3]! - cy));
    if (before) jump = Math.max(jump, Math.abs(now[0]! - before[0]!), Math.abs(now[1]! - before[1]!));
    before = now;
  });
  console.log('light off by at most', off, 'from one step to the next', jump, 'centre away, pixels', away);
  expect(pointShare(widths[0]! / Math.sqrt(.2))).toBe(1); expect(pointShare(widths.at(-1)! / Math.sqrt(.2))).toBe(0);
  expect(off).toBeLessThan(.01); expect(jump).toBeLessThan(.005); expect(away).toBeLessThan(.05);
}, 120000);

it('keeps the centre of regions that share a node while some are points and the rest is their sum', () => {
  const lights = hiiScene([{ ctx: milkyWay({ regionMaker: 'today' }), kept: 1 }], 0).lights.map(l => l.light);
  let worst = 0, step = 0, off = 0, mixed = 0; const last = new Map<object, number[]>();
  for (let level = 2; level < 12; level++) {
   const { kept: whole } = regionSums(lights, level, false);
   last.clear();
   for (let k = 0; k < 24; k++) {
    // Nearer and nearer: the node is read while two pixels cover half its voxel to a whole one.
    const px = 4 / (vtVoxel(level) * 2 ** (1 - k / 24)), cell = vtVoxel(level) / 2, groups = new Map<string, typeof lights>();
    for (const r of lights) if (!whole.has(r) && !(r.radius > 3 * cell)) { const key = r.at.map(x => Math.floor(x / cell)).join(), g = groups.get(key); if (g) g.push(r); else groups.set(key, [r]); }
    for (const g of groups.values()) if (g.length > 1) {
      const sum = sumRecord(g, 0), all = sum.params![3]!, rest = kept(sum, px), points = g.map(r => r.light[1] * pointShare(r.radius * px) / all);
      const at = [0, 1].map(a => g.reduce((s, r, i) => s + (r.at[a]! - sum.centre[a]!) * points[i]!, 0) * px), light = rest + points.reduce((a, b) => a + b, 0);
      const was = last.get(g[0]!); if (was) step = Math.max(step, Math.hypot(at[0]! - was[0]!, at[1]! - was[1]!)); last.set(g[0]!, at);
      worst = Math.max(worst, Math.hypot(...at)); off = Math.max(off, Math.abs(light - 1)); if (rest > .05 && rest < .95) mixed++;
    }
   }
  }
  console.log('centre away at most, pixels', worst, 'moved in one step', step, 'light of one group off by', off, 'groups that were part points', mixed);
  expect(mixed).toBeGreaterThan(5); expect(worst).toBeLessThan(.5); expect(step).toBeLessThan(.15); expect(off).toBeLessThan(.05);
}, 120000);
