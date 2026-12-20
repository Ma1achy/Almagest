// VolumeSampler v1: the WGSL (run by the wgsl_reflect interpreter, with the
// atlas reads replaced by the same clamp-to-edge trilinear the twin uses)
// against the CPU twin along random rays through a tilted, scaled system
// with full, flat, inherited and missing bricks, prims and light bricks.
// GAMER is off here (its hash needs u32 wrap the interpreter lacks; the
// GAMER kernel itself has its own GPU parity spec, dust-gamer.spec.ts).
// Hardware filtering on a GPU quantises trilinear weights, so a device
// readback agrees only to the filter's precision; that is a separate test.
import { describe, expect, test } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import field from '../../src/shaders/photometric/dust-field.wgsl?raw';
import traverse from '../../src/shaders/photometric/volume/vt-traverse.wgsl?raw';
import neb from '../../src/shaders/photometric/volume/vt-neb.wgsl?raw';
import dustIr from '../../src/shaders/photometric/volume/dust-ir.wgsl?raw';
import sample from '../../src/shaders/photometric/volume/vt-sample.wgsl?raw';
import { VtTwin, VT_DUST, VT_GAMER, VT_LIGHT, VT_NEB, type VtRay, type VtSpan, type V3 } from '../../src/photometric/volume/sample-twin';
import { buildFixture, GAS_TEXEL_WGSL, lcg } from './vt-fixture';

const SPANS = 4, PER = 35;

export function samplerSource(dims: V3[]): string {
  const strip = (s: string) => s.replace(/^\/\/\s*#import.*$/gm, '');
  let code = [field, traverse, neb, dustIr, sample].map(strip).join('\n');
  code = code.replace(/atomic<u32>/g, 'u32').replace(/atomicAdd\(&vt_stats\.(\w+), 1u\);/g, 'vt_stats.$1 += 1u;');
  code = code.replace(/^@group\(1\) @binding\(\d+\) var (t_\w+|s_vt): [^;]+;$/gm, '');
  code = code.replace(/fn dust_tile\(uvw: vec3f, lod: f32\) -> vec4f \{[\s\S]*?\n\}/, 'fn dust_tile(uvw: vec3f, lod: f32) -> vec4f { return vec4f(0.0); }');
  const dimsFn = `fn vt_atlas_dims(i: u32) -> vec3u {\n  switch i {\n${dims.map((d, i) => `    case ${i}u: { return vec3u(${d.join('u, ')}u); }`).join('\n')}\n    default: { return vec3u(1u); }\n  }\n}`;
  code = code.replace(/fn vt_atlas_dims\(i: u32\) -> vec3u \{[\s\S]*?\n\}/, dimsFn);
  code = code.replace(/fn vt_atlas\(i: u32, uvw: vec3f\) -> vec4f \{[\s\S]*?\n\}\n/, `
@group(2) @binding(0) var<storage, read> a_c0: array<vec4f>;
@group(2) @binding(1) var<storage, read> a_c1: array<vec4f>;
@group(2) @binding(2) var<storage, read> a_c2: array<vec4f>;
@group(2) @binding(3) var<storage, read> a_l0: array<vec4f>;
@group(2) @binding(4) var<storage, read> a_l1: array<vec4f>;
fn vt_atl_fetch(i: u32, k: u32) -> vec4f {
  switch i {
    case 0u: { return a_c0[k]; }
    case 1u: { return a_c1[k]; }
    case 2u: { return a_c2[k]; }
    case 3u: { return a_l0[k]; }
    default: { return a_l1[k]; }
  }
}
fn vt_atlas(i: u32, uvw: vec3f) -> vec4f {
  let d = vec3i(vt_atlas_dims(i));
  let c = uvw * vec3f(d) - 0.5;
  let i0 = vec3i(floor(c));
  let f = c - floor(c);
  var r = vec4f(0.0);
  for (var k = 0u; k < 8u; k++) {
    let o = vec3i(i32(k & 1u), i32((k >> 1u) & 1u), i32((k >> 2u) & 1u));
    let w = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1) * select(1.0 - f.z, f.z, o.z == 1);
    let q = clamp(i0 + o, vec3i(0), d - 1);
    r += w * vt_atl_fetch(i, u32(q.x + d.x * (q.y + d.y * q.z)));
  }
  return r;
}
`);
  code = code.replace(/fn vt_gas_sample\(layer: u32, u: f32, v: f32, lod: f32\) -> vec4f \{[^\n]*\}\nfn vt_gas_levels\(\) -> u32 \{[^\n]*\}/, GAS_TEXEL_WGSL);
  if (!code.includes('0.004 * sin(0.3 * y)')) throw Error('gas texel substitution failed');
  return code;
}

describe('VolumeSampler v1 twin', () => {
  test('parallel axes never truncate a node exit, including on either face', () => {
    const { twin: data } = buildFixture();
    const twin = new VtTwin(data);
    const calls: string[] = [], expected: number[] = [];
    const e = VtTwin.edge(twin.level(1)), lo = twin.boxLo(1);
    for (let axis = 0; axis < 3; axis++) {
      for (const parallel of [0, -0, 1e-32, -1e-32]) {
        for (const sign of [-1, 1]) {
          const o = lo.map((x, i) => x + e * (i === axis ? 0.25 : i === (axis + 1) % 3 ? 0 : 1)) as V3;
          const d: V3 = [parallel, parallel, parallel];
          d[axis] = sign;
          const t = twin.exit(1, o, d);
          expect(t).toBeCloseTo(e * (sign > 0 ? 0.75 : 0.25), 7);
          calls.push(`result[${calls.length}u] = vt_exit(vt_nodes[1], vec3f(${o}), vec3f(${d}));`);
          expected.push(t);
        }
      }
    }
    const result = new Float32Array(expected.length).fill(NaN);
    const code = `${traverse.replace(/atomic<u32>/g, 'u32')}
@group(0) @binding(0) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1) fn main() { ${calls.join('\n')} }`;
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, {
      0: [result], 1: [data.systems.slice(), data.nodes.slice()],
    });
    expected.forEach((t, i) => expect(result[i]).toBeCloseTo(t, 5));
  });

  test('WGSL and the CPU twin agree on spans, samples, columns, emission and prims', () => {
    const fx = buildFixture();
    const at = fx.twin.atlas;
    const dims = [at.c0.dims, at.c1.dims, at.c2.dims, at.l0.dims, at.l1.dims];
    const rnd = lcg(5);
    const rays: VtRay[] = Array.from({ length: 20 }, () => {
      const d = [rnd() - 0.5, rnd() - 0.5, 0.4 * (rnd() - 0.5)];
      const l = Math.hypot(...d);
      return { o: [3 * (rnd() - 0.5), 3 * (rnd() - 0.5), 0.3 * (rnd() - 0.5)] as V3, d: d.map(x => x / l) as V3,
        t0: 0, t1: 5, fp0: 2e-4 + 2e-3 * rnd(), fpRate: 2e-3 * rnd(), jitter: 0.5 };
    });
    const mask = VT_DUST | VT_NEB | VT_LIGHT | VT_GAMER;
    // Spans from the twin's cursor (vt_begin/vt_next are checked on the GPU and against brute force).
    const twin = new VtTwin(fx.twin);
    const spans: { r: VtRay; s: VtSpan }[] = [];
    rays.forEach(r => {
      const c = twin.vtBegin(r);
      for (let j = 0; j < SPANS; j++) { const s = twin.vtNext(c, false); if (s.n === 0) break; spans.push({ r, s }); }
    });
    {
      // One span through the centre of the unfilled brick: a content miss on both sides.
      const { lo, edge } = fx.tree.box(fx.missNode);
      const l = lo.map(x => x + 0.5 * edge);
      const sys = fx.twin.systems;
      // view_from_local (floats 16..31) applied to the local centre.
      const v = [0, 1, 2].map(r => sys[16 + r]! * l[0]! + sys[20 + r]! * l[1]! + sys[24 + r]! * l[2]! + sys[28 + r]!);
      const r: VtRay = { o: v as V3, d: [0, 0, 1], t0: -1e-3, t1: 1e-3, fp0: 1e-6, fpRate: 0, jitter: 0.5 };
      spans.push({ r, s: { t0: -1e-3, t1: 1e-3, n: 1, sys: [0], node: [fx.missNode], kappaMax: 0, kappaMin: 0, emisMax: 0, stepDust: 0, stepStar: 0, level: 0, prims: [0, 4] } });
    }
    twin.nebHii = [1, 0.2, 0];
    twin.nebDig = [0, 0.3, 1];
    const missBefore = twin.stats.contentMiss;
    const body = spans.map(({ r, s }, i) => `
  {
    var ray: VtRay;
    ray.o = vec3f(${r.o.join(', ')}); ray.d = vec3f(${r.d.join(', ')}); ray.t0 = ${r.t0.toFixed(1)}; ray.t1 = ${r.t1.toFixed(1)};
    ray.fp0 = ${r.fp0}; ray.fp_rate = ${r.fpRate}; ray.jitter = 0.5;
    var s: VtSpan;
    s.t0 = ${s.t0}; s.t1 = ${s.t1}; s.n = ${s.n}u; s.sys[0] = ${s.sys[0]}u; s.node[0] = ${s.node[0]}u;
    let b = ${i}u * ${PER}u;
    let tm = 0.5 * (s.t0 + s.t1);
    let p = ray.o + ray.d * tm;
    let fp = ray.fp0 + ray.fp_rate * tm;
    let x = ${i % 2 ? `vt_sample_page(s, p, fp, ${mask}u, vt_nodes[s.node[0]], true)` : `vt_sample(s, p, fp, ${mask}u)`};
    let k3 = vt_kappa3(x);
    let col = vt_sheet_column(s, ray, s.t0, s.t1);
    let e3 = vt_emit3(x, ray.d, fp, ${mask}u);
    var h: VtPrimHits;
    let nh = vt_prims(s, ray, &h);
    result[b] = s.t0; result[b + 1u] = s.t1; result[b + 2u] = f32(s.node[0]); result[b + 3u] = vt_level(fp * vt_local_per_world(0u), 0u);
    result[b + 4u] = x.kappa.x; result[b + 5u] = x.kappa.y; result[b + 6u] = x.kappa.z; result[b + 7u] = x.kappa.w;
    result[b + 8u] = x.kappa_clumped; result[b + 9u] = x.kappa_halo;
    result[b + 10u] = x.neb.x; result[b + 11u] = x.neb.y; result[b + 12u] = x.neb.z; result[b + 13u] = x.neb.w;
    for (var g = 0u; g < 8u; g++) { result[b + 14u + g] = x.shadow[g / 4u][g % 4u]; }
    result[b + 22u] = k3.x; result[b + 23u] = k3.y; result[b + 24u] = k3.z;
    result[b + 25u] = col.x; result[b + 26u] = col.y; result[b + 27u] = col.z; result[b + 28u] = col.w;
    result[b + 29u] = e3.x; result[b + 30u] = e3.y; result[b + 31u] = e3.z;
    result[b + 32u] = f32(nh); result[b + 33u] = select(0.0, h.hit[0].tau_v, nh > 0u);
    result[b + 34u] = select(-1.0, f32(h.hit[0].prim), nh > 0u);
  }`).join('\n');
    const code = `${samplerSource(dims)}
@group(0) @binding(0) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1) fn main() {
  neb_hii = vec3f(1, 0.2, 0);
  neb_dig = vec3f(0, 0.3, 1);
  ${body}
}`;
    const result = new Float32Array(spans.length * PER).fill(NaN);
    const frame = new Uint32Array(12);
    new Float32Array(frame.buffer).set(fx.twin.frame.pix, 4);
    frame[10] = fx.twin.frame.systems;
    const stats = new Uint32Array(4);
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, {
      0: [result],
      1: [fx.twin.systems.slice(), fx.twin.nodes.slice(), fx.prims.slice(), fx.tables.slice(), new Float32Array(4), new Float32Array(4 * 1029), frame,
        undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, stats,
        undefined, new Float32Array(4 * 770), new Float32Array(4), fx.twin.dustIr!.slice()],
      2: [at.c0.data.slice(), at.c1.data.slice(), at.c2.data.slice(), at.l0.data.slice(), at.l1.data.slice()],
    });
    let compared = 0;
    spans.forEach(({ r, s }, i) => {
      const b = i * PER;
      const tm = 0.5 * (s.t0 + s.t1), p = r.o.map((o, k) => o + r.d[k]! * tm) as V3, fp = r.fp0 + r.fpRate * tm;
      const x = twin.vtSample(s, p, fp, mask);
      const hits = twin.vtPrims(s, r);
      const expected = [s.t0, s.t1, s.node[0]!, twin.vtLevel(fp * twin.localPerWorld(0), 0), ...x.kappa, x.kappaClumped, x.kappaHalo, ...x.neb, ...x.shadow,
        ...twin.vtKappa3(x), ...twin.vtSheetColumn(s, r, s.t0, s.t1), ...twin.vtEmit3(x, r.d, fp, mask), hits.length, hits[0]?.tauV ?? 0, hits[0]?.prim ?? -1];
      expected.forEach((e, k) => {
        const g = result[b + k]!;
        expect(Math.abs(g - e), `span ${i} field ${k}: wgsl ${g} twin ${e}`).toBeLessThanOrEqual(1e-4 * Math.abs(e) + 1e-6);
        compared++;
      });
    });
    const spansN = spans.length;
    expect(spansN).toBeGreaterThan(40);
    expect(compared).toBeGreaterThan(40 * PER);
    // The fixture holds one unfilled brick: both sides count its reads as content misses.
    expect(stats[0]).toBe(twin.stats.contentMiss - missBefore);
    expect(stats[0]).toBeGreaterThan(0);
  });
});

test('the light cache restores a constant sheet at the receiver after interpolation', () => {
  const c: V3 = [0, 0, 0], h = 0.01;
  const column = (p: V3) => VtTwin.shadowColumn(p, c, h, true);
  expect(column(c)).toBe(0);
  expect(column([0, 0, 1])).toBeCloseTo(0.5, 7);
  expect(column([0.1, 0, 0])).toBeCloseTo(0.1 * 0.906899682 / (2 * h), 7);
  const ends: V3[] = [[0.1, 0, -0.03], [0.1, 0, 0.03]];
  const tau = (p: V3) => {
    const r = Math.hypot(...p);
    let sum = 0;
    for (let i = 0; i < 1024; i++) sum += VtTwin.sech2(p[2] * (i + 0.5) / 1024, h);
    return 0.7 * r * sum / 1024;
  };
  const residual = ends.reduce((a, p) => a + 0.5 * tau(p) / column(p), 0);
  const mid: V3 = [0.1, 0, 0];
  expect(residual * column(mid)).toBeCloseTo(tau(mid), 6);
  expect(VtTwin.shadowColumn(mid, c, h, false)).toBeCloseTo(0.1, 7);
});
