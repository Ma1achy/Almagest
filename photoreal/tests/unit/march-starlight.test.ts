// The dense march's starlight must not depend on where a ray enters its node.
// Near a sheet the steps shrink. A star point that served two steps whatever
// their lengths, and steps sized from the jittered sample, were off by an amount
// that repeats with the entry height: tilted, evenly spaced dark lines along the
// node faces, right across the galaxies, which averaging frames keeps.
import { expect, test } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import march from '../../src/shaders/photometric/dust-volume-march.wgsl?raw';
import { samplerSource } from './vt-sampler-source';
import { buildFixture } from './vt-fixture';

const loops = {
  live: [march.slice(march.indexOf('fn ks_walk1('), march.indexOf('fn ks_dense1(')), 'let fade'],
  page: [march.slice(march.indexOf('fn m_march('), march.indexOf('fn main(')), 'let inv_dlen'],
} as const;

test.each(['live', 'page'] as const)('a marched step of the %s march sums the starlight it covers, at any entry height', which => {
  const [dense, after] = loops[which];
  const between = (a: string, b: string) => dense.slice(dense.indexOf(a), dense.indexOf(b, dense.indexOf(a)));
  // The loop's own state and star lines, with the dust left out.
  const state = between('var star = KsStar', after);
  // (The test interpreter keeps no bool in a struct.)
  const body = between('var add = l_zero();', 'if (kd > 0.0 && (dust_on').replaceAll('g.stars_on', 'true');
  const own = march.slice(march.indexOf('struct KsStar'), march.indexOf('\n}\n', march.indexOf('fn ks_starlight')) + 3);
  const N = 24, J = 16;
  const code = `
alias Light = vec3f;
fn l_zero() -> Light { return vec3f(0.0); }
const KS_STAR_STEPS: u32 = 2u;
struct KsGeom { eye: vec3f, dir: vec3f, d_len: f32, jit_x: f32 }
struct Acc { cfg: vec4f }
struct Sample { neb: vec3f }
fn dv_gas_light(neb: vec3f) -> Light { return l_zero(); }
fn m_glow(hits: ptr<function, f32>, t: f32) -> Light { return l_zero(); }
fn sg_until(t1: f32) -> f32 { return t1; }
var<private> u_acc: Acc;
fn sech2(z: f32, h: f32) -> f32 { let e = exp(-2.0 * abs(z) / h); return 2.0 * e / (h * (1.0 + e) * (1.0 + e)); }
fn star_emis(p: vec3f, fp: f32) -> Light { return vec3f(0.05 + 0.2 * sech2(p.z, 0.075) + 0.05 * sech2(p.z, 0.028)); }
fn ks_gas_share(a: Light, b: Light) -> f32 { return 0.0; }
${own}
@group(0) @binding(0) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1) fn main() {
  var ms: Sample;
  let fp = 0.0;
  for (var i = 0u; i < ${N}u; i++) {
    var sum = 0.0;
    for (var k = 0u; k < ${J}u; k++) {
      let entry = 0.3 + 0.2 * f32(i) / ${N}.0;
      var g: KsGeom;
      g.eye = vec3f(0.0, 0.0, entry); g.dir = vec3f(0.53, 0.0, -0.848); g.d_len = 1.0; g.jit_x = (f32(k) + 0.5) / ${J}.0;
      let s_t1 = (entry + 0.5) / 0.848;
      let t_end = s_t1;
      let stars_on = true;
      var mhits = 0.0;
      var t = 0.0;
      var gas = 0.0;
      var vert = 0.35 * 0.5 * entry / 0.848;
      ${state}
      while (t < s_t1 - 1e-6) {
        let step_t = min(0.045, vert);
        let plan = step_t;
        let dt = min(plan, s_t1 - t);
        let step_w = dt * g.d_len;
        ${body}
        sum += add.x;
        t += dt;
        vert = 0.35 * max(0.03, 0.5 * abs(entry - 0.848 * t)) / 0.848;
      }
    }
    result[i] = sum / ${J}.0;
  }
}`;
  const result = new Float32Array(N).fill(NaN);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [result] });
  const cdf = (z: number, h: number) => 0.5 * Math.tanh(z / h);
  for (let i = 0; i < N; i++) {
    const a = 0.3 + 0.2 * i / N;
    const exact = (0.05 * (a + 0.5) + [[0.2, 0.075], [0.05, 0.028]].reduce((s, [w, h]) => s + w! * (cdf(a, h!) + cdf(0.5, h!)), 0)) / 0.848;
    expect(Math.abs(result[i]! / exact - 1), `entry ${a}: ${result[i]} against ${exact}`).toBeLessThan(1e-3);
  }
}, 60000);

test('the next step is sized where this one ends, whatever the jitter', () => {
  const fx = buildFixture(), at = fx.twin.atlas;
  // One step seen by samples at four jitters; the same end each time.
  const ahead = samplerSource([at.c0.dims]).includes('vt_ahead');
  const code = `${samplerSource([at.c0.dims, at.c1.dims, at.c2.dims])}
@group(0) @binding(0) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1) fn main() {
  let o = vt_systems[0].view_from_local * vec4f(1.0, 0.4, 0.5, 1.0);
  world_direction = vt_systems[0].view_from_local * vec4f(0.05, 0.0, -0.85, 0.0);
  var pc: VtPageCache;
  pc.level_ok = 0x7FFFFFFF;
  for (var k = 0u; k < 4u; k++) {
    let tm = 0.1 * (f32(k) + 0.5) / 4.0;
    ${ahead ? 'vt_ahead = 0.1 - tm;' : ''}
    let ms = vt_sample_dense1(0u, vt_root_node(0u, vec3f(1.0, 0.4, 0.45)), o + world_direction * tm, 0.001, VT_DUST, pc);
    result[k] = max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x);
  }
}`;
  const result = new Float32Array(4).fill(NaN);
  const frame = new Uint32Array(12);
  new Float32Array(frame.buffer).set(fx.twin.frame.pix, 4);
  frame[10] = 1;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, {
    0: [result],
    1: [fx.twin.systems.slice(), fx.twin.nodes.slice(), fx.prims.slice(), fx.tables.slice(), new Float32Array(4), new Float32Array(4 * 1029), frame,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, new Uint32Array(4),
      undefined, new Float32Array(4 * 770), new Float32Array(4), fx.twin.dustIr!.slice()],
    2: [at.c0.data.slice(), at.c1.data.slice(), at.c2.data.slice()],
  });
  expect(result[0]).toBeGreaterThan(0.1);
  // The sheet's gentle warp leaves a little; sized from the sample it varied by 4%.
  for (const x of result) expect(Math.abs(x / result[0]! - 1)).toBeLessThan(0.005);
});
