// Stored flow: a solved volume kept in a library texture and placed in a scene as a
// box with its own frame (VtPrimKind.FLOW). A general primitive: whatever a solver
// made (a jet, a remnant, a nebula, a disc) is three emission channels and one of
// dust, log-coded in 8 bits. The march (dust-volume-march.wgsl) reads it inside its
// own steps, on the same ray and into the same sums as every other medium.
//
// Spliced into the march only for scenes that hold a stored flow
// (engine/volume/flow-wgsl.ts): without one the march compiles as if this
// file did not exist. Host: engine/volume/flow.ts.
//
// A box is far smaller than the rounding of a galaxy's coordinates, so the host works
// out the ray's frame in double precision, relative to the box, once per frame.

const VT_PRIM_FLOW: u32 = 6u;
const VT_FLOW_MAX: u32 = 32u;
const FL_HITS: u32 = 4u;
// Step in cells of the level read. Beyond about 2 the thin fronts start to miss.
const FL_STEP: f32 = 1.5;
// Share of the march's half-resolution footprint that one read filters. Half: a still
// view averages sixteen points over the footprint, so the read itself stays sharper.
const FL_FOOT: f32 = 0.5;
// A flow this many texels long or shorter is read over its whole footprint and in steps half
// as long: a moving view has one sample a texel, and its light must not depend on where that
// falls. It reads the middle of each step: too few steps to average a random place.
// From twice this length on, the values above hold.
const FL_SMALL: f32 = 75.0;
// The block map serves levels up to this one. A coarser read reaches past a block.
const FL_MAP_LEVEL: f32 = 2.0;
const FL_BLOCK: f32 = 8.0;
const FL_MAX_STEPS: u32 = 1024u;

struct VtFlow {
  c0: vec4f,    // box point (cells) on the optical axis at axial t = w
  bx: vec4f,    // cells per world unit along view x; w box cells in x
  by: vec4f,    // view y; w box cells in y
  bz: vec4f,    // view z; w box cells in z
  at: vec4f,    // first texel in the library; w coarsest level
  light: vec4f, // x first of the three line packets, y 1 / (world volume of a cell), 0 = not drawn, z own dust: tau_V of a cell at full scale, w world size of a cell
  code: vec4f,  // xyz share of a packet's light in a cell at full scale, w decades of the code
}
@group(1) @binding(27) var<uniform> vt_flows: array<VtFlow, VT_FLOW_MAX>;
@group(1) @binding(28) var t_flow: texture_3d<f32>;
// Blocks of 8 cells: 0 a read there can meet something, k: none can within k - 1 blocks on
// every side. Low four bits for reads of levels 0 and 1, high four for level 2.
@group(1) @binding(29) var t_flow_map: texture_3d<u32>;
@group(1) @binding(30) var s_flow: sampler;

// The ray through its box: cells at t are o + d (t - tc).
struct FlRay { o: vec3f, tc: f32, d: vec3f, rate: f32 }
struct FlHit { f: u32, t0: f32, t1: f32, ray: FlRay }
struct FlStep { end: f32, tau: f32, light: Light }

var<private> fl_d: vec2f;  // view-space slope of the ray (its direction is (fl_d, -1))
var<private> fl_n: u32;
var<private> fl_h: array<FlHit, 4>;
var<private> fl_k: u32;    // reads so far on this ray

fn fl_ray(i: u32) -> FlRay {
  let f = vt_flows[i];
  let side = f.bx.xyz * fl_d.x + f.by.xyz * fl_d.y;
  let d = side - f.bz.xyz;
  return FlRay(f.c0.xyz + side * (f.c0.w + obs.screen_cfg.z), f.c0.w, d, length(d));
}
// Entry and exit t of the box.
fn fl_slab(i: u32, r: FlRay) -> vec2f {
  let f = vt_flows[i];
  let hi = vec3f(f.bx.w, f.by.w, f.bz.w);
  let inv = 1.0 / select(r.d, vec3f(1e-30), abs(r.d) < vec3f(1e-30));
  let a = -r.o * inv;
  let b = (hi - r.o) * inv;
  let lo = min(a, b);
  let up = max(a, b);
  return r.tc + vec2f(max(lo.x, max(lo.y, lo.z)), min(up.x, min(up.y, up.z)));
}
fn fl_crosses(i: u32, t0: f32, t1: f32) -> bool {
  if (vt_flows[i].light.y <= 0.0) { return false; }
  let s = fl_slab(i, fl_ray(i));
  return s.y > s.x && s.y > t0 && s.x < t1;
}

// The stored flows a span crosses.
fn fl_span(s: VtSpan) {
  fl_n = 0u;
  // (fl_k runs on over the spans of a ray.)
  for (var k = 0u; k < s.n; k++) {
    let pr = vt_prim_range(s.node[k]);
    for (var i = 0u; i < pr.y; i++) {
      let q = vt_prims_buf[pr.x + i];
      let kind = q.kind_flags & 0xFFu;
      // source: layout.ts VtPrimKind.GROUP
      if (kind == 10u) {
        if ((u32(q.params.w) & (1u << VT_PRIM_FLOW)) == 0u) { i += u32(q.params.z); }
        continue;
      }
      if (kind != VT_PRIM_FLOW) { continue; }
      let f = u32(q.params.x);
      if (vt_flows[f].light.y <= 0.0) { continue; }
      let r = fl_ray(f);
      let b = fl_slab(f, r);
      let t0 = max(b.x, s.t0);
      let t1 = min(b.y, s.t1);
      if (t1 <= t0) { continue; }
      if (fl_n == FL_HITS) { atomicAdd(&vt_stats.overlap_drop, 1u); continue; }
      fl_h[fl_n] = FlHit(f, t0, t1, r);
      fl_n += 1u;
    }
  }
}

// The code is the logarithm of the value over its full scale; 0 is nothing.
fn fl_decode(c: vec4f, decades: f32) -> vec4f {
  return select(vec4f(0.0), exp2((c - 1.0) * decades * 3.3219281), c > vec4f(0.0));
}

// Close up, where a cell covers more than a texel of the march, a linear read draws the lattice of
// the cells. Moving each read by up to half a cell, evenly over the ray's reads and the picture's
// samples, averages to the smooth quadratic filter (the linear one spread over a box): eight
// reads' worth for one. Along the R3 sequence, started from the pixel's own blue noise.
fn fl_soften(texel: f32, cell: f32, jitter: f32) -> vec3f {
  let amount = clamp(2.0 - 2.0 * texel / cell, 0.0, 1.0);
  fl_k += 1u;
  if (amount <= 0.0) { return vec3f(0.0); }
  let start = vec3f(jitter, fract(jitter * 113.7), fract(jitter * 271.3));
  return amount * (fract(start + f32(fl_k) * vec3f(0.8191725, 0.6710436, 0.5497005)) - 0.5);
}

// One step from a, at most to e: as long as the finest flow there allows, across
// empty blocks in one go. fp: the march's footprint (world).
fn fl_step(a: f32, e: f32, fp: f32, d_len: f32, jitter: f32, lit: bool) -> FlStep {
  var end = e;
  var inside = 0u;
  var lod: array<f32, 4>;
  var at: array<f32, 4>;  // where in the step to read
  for (var i = 0u; i < fl_n; i++) {
    let h = fl_h[i];
    if (a >= h.t1) { continue; }
    if (a < h.t0) { end = min(end, h.t0); continue; }
    end = min(end, h.t1);
    let f = vt_flows[h.f];
    let small = clamp(2.0 - f.bx.w * f.light.w / max(fp * FL_SMALL, 1e-30), 0.0, 1.0);
    lod[i] = clamp(log2(max(fp * mix(FL_FOOT, 1.25, small) / f.light.w, 1.0)), 0.0, f.at.w);
    at[i] = mix(jitter, 0.5, small);
    if (lod[i] <= FL_MAP_LEVEL) {
      let q = h.ray.o + h.ray.d * (a - h.ray.tc);
      let last = vec3i(vec3f(f.bx.w, f.by.w, f.bz.w) / FL_BLOCK) - 1;
      let b = clamp(vec3i(floor(q / FL_BLOCK)), vec3i(0), last);
      let m = textureLoad(t_flow_map, vec3i(f.at.xyz / FL_BLOCK) + b, 0).x;
      let k = i32(select(m >> 4u, m & 15u, lod[i] <= 1.0));
      if (k > 0) {
        let face = select(vec3f(b - (k - 1)), vec3f(b + k), h.ray.d > vec3f(0.0)) * FL_BLOCK;
        let run = select((face - q) / h.ray.d, vec3f(1e30), abs(h.ray.d) < vec3f(1e-20));
        end = min(end, a + max(min(run.x, min(run.y, run.z)), 0.0) + 0.02 / h.ray.rate);
        continue;
      }
    }
    end = min(end, a + FL_STEP * (1.0 - 0.5 * small) * exp2(lod[i]) / h.ray.rate * u_acc.cfg.y);
    inside |= 1u << i;
  }
  var done = FlStep(min(max(end, a + abs(a) * 2.4e-7), e), 0.0, l_zero());
  let dt = done.end - a;
  for (var i = 0u; i < fl_n; i++) {
    if ((inside & (1u << i)) == 0u) { continue; }
    let h = fl_h[i];
    let f = vt_flows[h.f];
    let q = h.ray.o + h.ray.d * (a + at[i] * dt - h.ray.tc) + fl_soften(fp, f.light.w, jitter);
    let c = textureSampleLevel(t_flow, s_flow, (f.at.xyz + q) / vec3f(textureDimensions(t_flow)), lod[i]);
    let v = fl_decode(c, f.code.w);
    done.tau += v.w * f.light.z * dt * h.ray.rate;
    if (lit) {
      let j = v.xyz * f.code.xyz * (f.light.y * dt * d_len);
      let tag = u32(f.light.x);
      done.light += l_cluster(tag) * j.x + l_cluster(tag + 1u) * j.y + l_cluster(tag + 2u) * j.z;
    }
  }
  return done;
}

// The interval [a, b] of the march with its stored flows: dust `dtau` and light `add`
// of everything else spread evenly along it. True where the ray ends.
fn fl_run(tile_wg: u32, li: u32, a: f32, b: f32, dtau: f32, add: Light, g: KsGeom, dust_on: f32) -> bool {
  var t = a;
  for (var i = 0u; i < FL_MAX_STEPS && t < b; i++) {
    let s = fl_step(t, b, max(g.fp0 + g.fp_rate * t, 0.0), g.d_len, g.jit_x, g.stars_on);
    let part = (s.end - t) / (b - a);
    ks_interval(tile_wg, li, t, s.end, dtau * part + s.tau * dust_on, add * part + s.light);
    t = s.end;
    if (g.k_term * m_tau > g.term_tau) { return true; }
  }
  return false;
}
// The same for the undivided march (m_march).
fn fl_run_m(a: f32, b: f32, dtau: f32, add: Light, fp: f32, d_len: f32, stars_on: bool, dust_on: f32, k_term: f32, term_tau: f32) -> bool {
  var t = a;
  for (var i = 0u; i < FL_MAX_STEPS && t < b; i++) {
    let s = fl_step(t, b, fp, d_len, m_jit, stars_on);
    let part = (s.end - t) / (b - a);
    m_interval(t, s.end, dtau * part + s.tau * dust_on, add * part + s.light, 0.5 * (t + s.end), true, 1.0);
    t = s.end;
    if (k_term * m_tau > term_tau) { return true; }
  }
  return false;
}
