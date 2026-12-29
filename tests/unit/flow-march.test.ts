// The stored flow in the march (volume/flow.wgsl): shader joints and the integral along a ray.
import { WgslExec, WgslParser, WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { describe, expect, it } from 'vitest';
import { MARCH_WGSL as march } from '../../src/photometric/volume/march-wgsl';
import cull from '../../src/shaders/photometric/tile-cull-count.wgsl?raw';
import flow from '../../src/shaders/photometric/volume/flow.wgsl?raw';
import { VT_FLOW_BINDINGS } from '../../src/photometric/volume/bindings';
import { FLOW_FLOATS, FLOW_MAX } from '../../src/photometric/volume/flow';
import { withFlow } from '../../src/photometric/volume/flow-wgsl';
import { VtPrimKind } from '../../src/photometric/volume/layout';

describe('the shader joints', () => {
  it('leave nothing in a shader without a stored flow', () => {
    for (const code of [march, cull]) {
      expect(code.replace(/\/\/.*$/gm, '')).not.toMatch(/\bfl_|vt_flows|t_flow|FAMILY_LINES|VT_PRIM_FLOW/);
      const on = withFlow(code, flow);
      expect(on).not.toContain('// #flow ');
      expect(on.length).toBeGreaterThan(code.length - 200);
    }
    expect(() => withFlow('fn main() {}')).toThrow('markers');
  });
  it('declare the record and bindings the host fills', () => {
    const lib = new WgslReflect(flow.replace(/^@group\(1\) @binding\(27\).*$/m, '').replace(/^(struct FlStep[\s\S]*)$/m, ''));
    const s = lib.structs.find((x: { name: string }) => x.name === 'VtFlow')!;
    expect(s.size).toBe(4 * FLOW_FLOATS);
    expect(Number(/VT_FLOW_MAX: u32 = (\d+)u/.exec(flow)![1])).toBe(FLOW_MAX);
    expect(Number(/VT_PRIM_FLOW: u32 = (\d+)u/.exec(flow)![1])).toBe(VtPrimKind.FLOW);
    for (const [name, k] of [['vt_flows', 'flows'], ['t_flow', 'texture'], ['t_flow_map', 'map'], ['s_flow', 'sampler']] as const)
      expect(flow).toMatch(new RegExp(`@binding\\(${VT_FLOW_BINDINGS[k]}\\) var(<uniform>)? ${name}:`));
  });
});

describe('the march through a box', () => {
  // The shader's own functions, with the texture reads replaced by an analytic field.
  const run = (cells: number, fp: number, jitter: number, slope: [number, number], decades = 5) => {
    const stub = `
alias Light = vec3f;
struct Obs { screen_cfg: vec4f }
struct Acc { cfg: vec4f }
struct VtSpan { t0: f32, t1: f32, n: u32, node: array<u32, 4> }
struct VtPrim { kind_flags: u32, params: vec4f }
struct KsGeom { fp0: f32, fp_rate: f32, d_len: f32, jit_x: f32, k_term: f32, term_tau: f32, stars_on: bool }
@group(0) @binding(0) var<storage, read_write> result: array<f32>;
@group(0) @binding(1) var<storage, read> rec: array<vec4f>;
const VT_PRIM_BOX: u32 = 9u;
var<private> vt_prims_buf: array<VtPrim, 1>;
var<private> obs: Obs;
var<private> u_acc: Acc;
var<private> m_tau: f32;
var<private> m_jit: f32;
var<private> sum: vec3f;
var<private> steps: u32;
fn l_zero() -> vec3f { return vec3f(0.0); }
fn l_cluster(tag: u32) -> vec3f { return vec3f(f32(tag == 5u), f32(tag == 6u), f32(tag == 7u)); }
fn vt_prim_range(n: u32) -> vec2u { return vec2u(0u, 1u); }
fn ks_interval(p0: u32, p1: u32, p2: f32, p3: f32, p4: f32, p5: vec3f, p6: f32) { sum += p5; m_tau += p4; steps += 1u; }
fn m_interval(p2: f32, p3: f32, p4: f32, p5: vec3f, p6: f32, p7: bool, p8: f32) { sum += p5; m_tau += p4; }
fn map_at(p: vec3i) -> vec4u { let c = abs(vec3f(p) * 8.0 + 4.0 - 32.0); return vec4u(select(0u, 17u, max(c.x, max(c.y, c.z)) > 27.0)); }
fn field(uvw: vec3f) -> vec4f { let q = (uvw * 64.0 - 32.0) / 6.0; let v = 1.0 - 0.5 * dot(q, q) / (2.302585 * ${decades}.0); return max(vec4f(v, v, v, v), vec4f(0.0)); }
`;
    let code = flow.replace(new RegExp(`^@group\\(1\\) @binding\\(${VT_FLOW_BINDINGS.flows}\\).*$`, 'm'), 'var<private> vt_flows: array<VtFlow, 32>;').replace(/^@group\(1\).*$/gm, '')
      .replace(/atomicAdd\(&vt_stats\.overlap_drop, 1u\); /, '').replace(/textureLoad\(t_flow_map, ([^;]+), 0\)\.x/, 'map_at($1).x')
      .replace(/textureSampleLevel\(t_flow, s_flow, ([^;]+), lod\[i\]\)/, 'field($1)').replace('vec3f(textureDimensions(t_flow))', 'vec3f(64.0)');
    // The interpreter lets a callee's parameters overwrite the caller's: give the step its own names.
    code = code.replace(/fn fl_step\([\s\S]*?\n}\n/, f => f.replace(/\ba\b/g, 'step_a').replace(/\be\b/g, 'step_e').replace(/\bt\b/g, 'step_t').replace(/\bb\b/g, 'step_b').replace(/\bi\b/g, 'step_i').replace(/\bs\b/g, 'step_s').replace(/\bdt\b/g, 'step_dt'));
    code = code.replace(/g\.stars_on/g, 'true').replace('max(g.fp0 + g.fp_rate * t, 0.0)', `${fp}`);
    code = `${stub}${code}
@compute @workgroup_size(1) fn main() {
  u_acc.cfg = vec4f(0.0, 1.0, 0.0, 0.0);
  vt_prims_buf[0].kind_flags = ${VtPrimKind.FLOW}u;
  vt_flows[0].c0 = rec[0]; vt_flows[0].bx = rec[1]; vt_flows[0].by = rec[2]; vt_flows[0].bz = rec[3]; vt_flows[0].at = rec[4]; vt_flows[0].light = rec[5]; vt_flows[0].code = rec[6];
  fl_d = vec2f(${slope[0]}, ${slope[1]});
  var s: VtSpan; s.t0 = 0.0; s.t1 = 20.0; s.n = 1u;
  fl_span(s);
  result[0] = f32(fl_n);
  let g = KsGeom(${fp}, 0.0, ${Math.hypot(slope[0], slope[1], 1)}, ${jitter}, 1.0, 1e9, true);
  let ended = fl_run(0u, 0u, 0.0, 20.0, 0.5, vec3f(0.25), g, 1.0);
  result[1] = sum.x - 0.25; result[2] = sum.y - 0.25; result[3] = m_tau; result[4] = f32(steps);
}`;
    // The box stands 10 world units ahead, a cell is 1 / cells of a unit.
    const k = cells, rec = new Float32Array([32, 32, 32, 10, k, 0, 0, 64, 0, k, 0, 64, 0, 0, k, 64, 0, 0, 0, 2, 5, k ** 3, .01, 1 / k, 1, 2, 3, decades]), result = new Float32Array(8);
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [result, rec] });
    return result;
  };
  it('integrates the chord it should, keeps what else lies on the ray, and skips the empty rim', () => {
    // A Gaussian of 6 cells through its centre: sqrt(2 pi) 6 cells = 15.04, per world area (k^3 / k).
    const r = run(16, 1e-4, .5, [0, 0]), chord = Math.sqrt(2 * Math.PI) * 6 * 16 ** 2;
    expect(r[0]).toBe(1);
    expect(r[1]! / chord).toBeCloseTo(1, 2);
    expect(r[2]! / r[1]!).toBeCloseTo(2, 4);                            // the second line's share
    expect(r[3]!).toBeCloseTo(.5 + .01 * Math.sqrt(2 * Math.PI) * 6, 2); // other dust and its own
    expect(r[4]).toBeLessThan(48 / 1.5 + 8);
  });
  it('softens close-up reads without moving or losing light', () => {
    const sum = (fp: number) => { let s = 0; for (let j = 0; j < 8; j++) s += run(16, fp, (j + .5) / 8, [0, 0])[1]! / 8; return s; };
    // A cell is 1/16 of a unit: softened at a footprint of 1e-4, not at one cell. Spreading a Gaussian of 6 cells
    // by a box of one cell lowers its centre by 1 / (12 * 36): nothing else may change.
    expect(sum(1e-4) / sum(1 / 16)).toBeCloseTo(1, 2);
    expect(Math.abs(run(16, 1e-4, .3, [0, 0])[1]! / run(16, 1e-4, .7, [0, 0])[1]! - 1)).toBeLessThan(.03);
  });
  it('gives the same light for longer steps far away and for a slanted ray', () => {
    const near = run(16, 1e-4, .5, [0, 0])[1]!;
    expect(run(16, .3, .5, [0, 0])[1]! / near).toBeCloseTo(1, 1);
    expect(run(16, .3, .5, [0, 0])[4]!).toBeLessThan(run(16, 1e-4, .5, [0, 0])[4]! / 1.5);
    const s = .02, slant = run(16, 1e-4, .5, [s, 0])[1]!, miss = 10 * s * 16 / Math.hypot(1, s); // closest approach, cells
    expect(slant / near).toBeCloseTo(Math.exp(-.5 * (miss / 6) ** 2), 2);
    expect(run(16, 1e-4, .5, [.4, 0])[0]).toBe(0);
  });
});
