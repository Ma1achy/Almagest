// A closed-form column must equal the marched one wherever the tree cuts the ray. The
// sheets' vertical integral is exact, but the maps vary along a slanted step:
// reading them at the middle of the step, away from a thin sheet it crosses,
// drew every node face as a straight dark line or a step in the outer disc.
import { describe, expect, test } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { buildFixture } from './vt-fixture';
import { samplerSource } from './vt-sampler-source';
import march from '../../src/shaders/photometric/dust-volume-march.wgsl?raw';

const fx = buildFixture();
const at = fx.twin.atlas;
const source = samplerSource([at.c0.dims, at.c1.dims, at.c2.dims, at.l0.dims, at.l1.dims])
  // A flat exponential disc (scale 0.4) out to the map's edge.
  .replace(/fn vt_gas_texel\(layer: u32, lod: i32, i: vec2i\) -> vec4f \{[\s\S]*?\n\}/, `fn vt_gas_texel(layer: u32, lod: i32, i: vec2i) -> vec4f {
  let n = max(1.0, floor(64.0 / exp2(f32(lod))));
  let r = 0.01 * exp((f32(i.x) + 0.5) / n * log(400.0));
  if (layer % 2u == 0u) { return vec4f(1.0, 0.6, 0.9, 0.25) * exp(-r / 0.4); }
  return vec4f(0.0, 0.0, exp(-r / 0.4), 0.2 * exp(-r / 0.4));
}`);

const JITTERS = 16;
/** Mean over the jitter of the summed column of the pieces between `cuts` (local ray, slanted through the sheet). */
function columns(call: string, rays: { o: number[]; d: number[] }[], cutSets: number[][]): number[][] {
  // No prims, and one brick value: only the disc and its maps vary.
  const nodes = fx.twin.nodes.slice(), prims = fx.prims.slice();
  const sum = (cuts: number[], out: number) => cuts.slice(1).map((b, i) => `t0[${out + i}] = ${cuts[i]!.toFixed(6)}; t1[${out + i}] = ${b.toFixed(6)};`).join('\n');
  const result = new Float32Array(rays.length * cutSets.length).fill(NaN);
  let body = '';
  rays.forEach((r, i) => cutSets.forEach((cuts, c) => {
    body += `{
    var t0: array<f32, 32>; var t1: array<f32, 32>;
    ${sum(cuts, 0)}
    result[${i * cutSets.length + c}] = total(vec3f(${r.o.map(x => x.toFixed(6))}), vec3f(${r.d.map(x => x.toFixed(6))}), &t0, &t1, ${cuts.length - 1}u);
  }\n`;
  }));
  const code = `${source}
@group(0) @binding(0) var<storage, read_write> result: array<f32>;
fn total(ol: vec3f, dl: vec3f, t0: ptr<function, array<f32, 32>>, t1: ptr<function, array<f32, 32>>, n: u32) -> f32 {
  var ray: VtRay;
  ray.o = vt_systems[0].view_from_local * vec4f(ol, 1.0);
  ray.d = vt_systems[0].view_from_local * vec4f(dl, 0.0);
  ray.t0 = 0.0; ray.t1 = 1.0; ray.fp0 = 0.001; ray.fp_rate = 0.0;
  vt_load(0u);
  var tau = 0.0;
  for (var i = 0u; i < n; i++) {
    let ta = (*t0)[i];
    let tb = (*t1)[i];
    var s: VtSpan;
    s.t0 = ta; s.t1 = tb; s.n = 1u;
    s.node[0] = vt_root_node(0u, ol + dl * (0.5 * (ta + tb)));
    for (var j = 0u; j < ${JITTERS}u; j++) {
      ray.jitter = (f32(j) + 0.5) / ${JITTERS}.0;
      ${call}
    }
  }
  return tau / ${JITTERS}.0;
}
@compute @workgroup_size(1) fn main() { ${body} }`;
  for (let n = 0; n < fx.tree.count; n++) nodes[n * (nodes.length / fx.tree.count) + 8] = 0;  // VtNode.prims
  const frame = new Uint32Array(12);
  new Float32Array(frame.buffer).set(fx.twin.frame.pix, 4);
  frame[10] = 1;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, {
    0: [result],
    1: [fx.twin.systems.slice(), nodes, prims, fx.tables.slice(), new Float32Array(4), new Float32Array(4 * 1029), frame,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, new Uint32Array(4),
      undefined, new Float32Array(4 * 770), new Float32Array(4), fx.twin.dustIr!.slice()],
    // No halo dust: its bricks are a separate field.
    2: [at.c0.data.slice(), new Float32Array(at.c1.data.length), at.c2.data.slice(), at.l0.data.slice(), at.l1.data.slice()],
  });
  return rays.map((_, i) => [...result.slice(i * cutSets.length, (i + 1) * cutSets.length)]);
}

// Slanted 32 degrees, as the triple view, crossing the sheet at several radii.
const rays = [0.5, 1, 1.6, 2.2].map(x => ({ o: [x - 0.5, 0.1, 0.8], d: [1, 0, -1.6] }));
const even = Array.from({ length: 33 }, (_, i) => i / 32);
/** The marched step's sample: a share of the density at one jittered point. */
const marched = (field: string) => `world_direction = ray.d; var pc: VtPageCache; pc.level_ok = 0x7FFFFFFF;
      tau += vt_sample_dense1(0u, s.node[0], ray.o + ray.d * mix(ta, tb, ray.jitter), 0.001, VT_DUST | VT_NEB, pc).${field} * length(ray.d) * (tb - ta);`;
// One step; faces at the sheet, just off it, and far from it.
const cutSets = [[0, 1], [0, 0.5, 1], [0, 0.47, 1], [0, 0.2, 1], [0, 0.45, 0.8, 1]];

describe('closed-form columns do not see node faces', () => {
  const block = `vt_block_column_dense(s, ray, ta, tb, false${/want_neb/.test(source) ? ', false).x' : ')'}`;
  test.each([
    ['kd', 0.03, 'let c = vt_sheet_column(s, ray, ta, tb); tau += c.x + c.y + c.z + c.w;', `tau += ${block};`,
      `tau += vt_sheet_column_dense1(0u, s.node[0], ray.o, ray.d, ray.fp0, ray.fp_rate, ta, tb${/fn vt_sheet_column_dense1\([^)]*jitter/.test(source) ? ', ray.jitter' : ''});`],
    // The gas's own light over the same steps (the march's thin steps left it out).
    ['neb.x', 0.03, `tau += 0.0 * ${block} + vt_col.hii;`],
    // Thicker than the layer its reading point is drawn from.
    ['neb.y', 0.05, `tau += 0.0 * ${block} + vt_col.dig;`],
  ] as [string, number, ...string[]][])('%s of a step is what marching it gives', (field, tolerance, ...calls) => {
    const truth = columns(marched(field), rays, [even]);
    for (const call of calls) columns(call, rays, cutSets).forEach((cut, i) => cut.forEach((c, k) => {
      expect(truth[i]![0]).toBeGreaterThan(0);
      expect(Math.abs(c / truth[i]![0]! - 1), `${call} ray ${i} cuts ${cutSets[k]}: ${c} against ${truth[i]![0]}`).toBeLessThan(tolerance);
    }));
  });
  test('no piece of a visible disc is taken for bare halo', () => {
    // The bound under which the march's certified steps skip the disc.
    const skip = Number(/const DV_NO_DISC: f32 = ([\d.e-]+);/.exec(march)?.[1] ?? /tau_disc \* d_scale < ([\d.e-]+)/.exec(march)![1]);
    // A faint outer disc (column 1e-4) cut by a face at height z: what is left of it.
    const h = 0.03, rate = 1.813799364 / h, share = (z: number) => 1 / (1 + Math.exp(rate * z));
    for (let z = -0.3; z <= 0.3; z += 0.005) {
      const kept = [share(z), 1 - share(z)].map(x => 1e-4 * x).filter(c => c >= skip).reduce((a, c) => a + c, 0);
      expect(kept / 1e-4, `face at ${z}`).toBeGreaterThan(0.999);
    }
  });
});
