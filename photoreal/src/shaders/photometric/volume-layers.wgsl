// Temporal average of the volume march, one depth layer at a time.
//
// The march's noise sits in the dust column. Averaging colour over noisy
// columns brightens (the mean of an exponential is not the exponential of the
// mean), so each layer's optical depth is averaged, and its own light, and
// the picture is composed front to back from the averages:
//   E = sum over layers of exp(-k * tau in front) * phi(k * tau) * source,
// phi(x) = (1 - e^-x) / x: a layer's light as if mixed evenly with its dust.
// Layers move apart when the camera moves, so each one follows its own depth.
// The history is never resampled: a texel takes the nearest stored sample and
// remembers how far off its centre that sample sits.

struct View {
  // Depths are u, from the axial origin (now.w beyond the eye), so a distant
  // eye keeps its precision: (x z, y z, u) here to the previous camera's.
  m0: vec4f, m1: vec4f, m2: vec4f,
  now: vec4f, past: vec4f,         // cx, cy, focal (full-resolution pixels), axial depth origin
  edge: vec4f,                     // where layers 1..3 begin; light scale of the march
  k: vec4f,                        // extinction per tau_V in the three bands; frame number
  opt: vec4f,                      // longest history; shear allowed (texels); blur; 1 with a history
}
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var in_a: texture_2d<f32>;
@group(0) @binding(2) var in_b: texture_2d<f32>;
@group(0) @binding(3) var in_t: texture_2d<f32>;
@group(0) @binding(4) var in_l: texture_2d<u32>;
// History, one array layer per depth layer: x = tau (f16), then the count (6
// bits) and offset (5 + 5) of its sample; y = its light.
@group(0) @binding(5) var old: texture_2d_array<u32>;
@group(0) @binding(8) var in_z: texture_2d_array<f32>;
@group(0) @binding(9) var s_lin: sampler;
@group(0) @binding(10) var next: texture_storage_2d_array<rg32uint, write>;
@group(0) @binding(13) var out_z: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(14) var out_a: texture_storage_2d<rgba32float, write>;
@group(0) @binding(15) var out_b: texture_storage_2d<rgba32float, write>;
@group(0) @binding(17) var in_g: texture_2d_array<f32>;
@group(0) @binding(18) var out_g: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(16) var out_c: texture_storage_2d<rgba32float, write>;

const UNSEEN: u32 = 0xffffffffu;
// Share of a layer's depth its edges may cross within the history.
const AHEAD = 0.15;
// Share of the change seen by fresh looks that the history takes on each frame.
const FOLLOW = 0.3;

fn hash(p: vec2i, salt: u32) -> u32 {
  var h = (u32(p.x) * 1597334677u) ^ (u32(p.y) * 3812015801u) ^ ((u32(view.k.w) * 8u + salt) * 2798796415u);
  h = (h ^ (h >> 15u)) * 2246822519u;
  h = (h ^ (h >> 13u)) * 3266489917u;
  return h ^ (h >> 16u);
}
fn count(w: u32) -> u32 { return (w >> 16u) & 63u; }
fn unpack_light(w: u32) -> vec3f {
  return vec3f(vec3u(w, w >> 9u, w >> 18u) & vec3u(511u)) * exp2(f32(w >> 27u) - 23.0);
}
// The march's l_pack, rounding up or down at random so a long mean does not drift.
fn pack_light(c: vec3f, r: vec3f) -> u32 {
  let m = max(c.x, max(c.y, c.z));
  if (!(m >= 5.9604645e-8)) { return 0u; }
  // The top 1/512 of an octave goes to the next one, or rounding up would clip.
  let e = clamp(i32(floor(log2(m * 1.002))), -15, 15);
  let q = min(vec3u(c * exp2(f32(8 - e)) + r), vec3u(511u));
  return q.x | (q.y << 9u) | (q.z << 18u) | (min(u32(e + 15), 30u) << 27u);
}

// Mean depth of each layer's dust and its spread, from the tau quantiles of
// 16 rays in each 8 x 8 block. Array layer 0: depth, 1: spread.
@compute @workgroup_size(8, 8, 1)
fn depths(@builtin(global_invocation_id) g: vec3<u32>) {
  let dims = vec2i(textureDimensions(out_z).xy);
  let c = vec2i(g.xy);
  if (any(c >= dims)) { return; }
  let last = vec2i(textureDimensions(in_t)) - 1;
  let mid = 2.0 * (vec2f(c) * 8.0 + 4.0);
  let slant = length(vec3f((mid - view.now.xy) / view.now.z, 1.0));
  let e = view.edge.xyz / slant;
  // A little mass at a default depth stands in for a layer without dust.
  let s0 = view.now.w;
  let z0 = vec4f(0.6 * e.x, sqrt(e.x * e.y), sqrt(e.y * e.z), max(2.5 * e.z, s0)) - s0;
  var m = vec4f(1e-5);
  var s = m * z0;
  var q = s * z0;
  for (var i = 0; i < 16; i++) {
    let p = min(c * 8 + vec2i(i & 3, i >> 2) * 2 + 1 - ((c.x + c.y + i) & 1), last);
    let tau = dot(textureLoad(in_t, p, 0), vec4f(1.0));
    if (tau <= 0.0) { continue; }
    let a = textureLoad(in_a, p, 0);
    let b = textureLoad(in_b, p, 0);
    var lo = array(a, b);
    for (var j = 0; j < 7; j++) {
      let u = 0.5 * (lo[j >> 2][j & 3] + lo[(j + 1) >> 2][(j + 1) & 3]);
      let past_edge = vec4f(1.0, step(e, vec3f(u + s0)));
      let w = tau * (past_edge - vec4f(past_edge.yzw, 0.0));
      m += w; s += w * u; q += w * u * u;
    }
  }
  let z = s / m;
  textureStore(out_z, c, 0, z);
  textureStore(out_z, c, 1, sqrt(max(q / m - z * z, vec4f(0.0))));
}

fn phi(x: vec3f) -> vec3f { return select((1.0 - exp(-min(x, vec3f(60.0)))) / max(x, vec3f(1e-4)), 1.0 - 0.5 * x, x < vec3f(1e-3)); }
// Where the content of texel p at depth u sat in the previous frame, and how much deeper.
fn before(p: vec2f, u: f32) -> vec3f {
  let x = vec4f((2.0 * p + 1.0 - view.now.xy) / view.now.z * (u + view.now.w), u, 1.0);
  let y = vec3f(dot(view.m0, x), dot(view.m1, x), dot(view.m2, x) + view.past.w);
  return select(vec3f(-1e6, -1e6, 0.0), vec3f(0.5 * (view.past.xy + view.past.z * y.xy / y.z) - 0.5, y.z - u - view.now.w), y.z > 0.0);
}

fn layer_depths() -> vec4f { return vec4f(view.edge.xyz, 4.0) - vec4f(0.0, view.edge.xyz); }

// Flying ahead, dust and light cross from each layer into the next, and a
// layer looked at rarely would remember them in the wrong one. Over each
// 32 x 32 texels: fresh over remembered light (array layer 0) and dust (1),
// and the noise of one look at the dust, as a relative variance (2).
@compute @workgroup_size(1, 1, 1)
fn gains(@builtin(global_invocation_id) g: vec3<u32>) {
  let dims = vec2i(textureDimensions(in_t));
  var fresh = array(vec4f(0.0), vec4f(0.0));
  var kept = array(vec4f(0.0), vec4f(0.0));
  var off = vec4f(0.0);
  var all = vec4f(0.0);
  // Four texels in each 16 x 2 tile, which sees or skips a layer whole.
  for (var i = 0; i < 128; i++) {
    let p = vec2i(g.xy) * 32 + vec2i((i & 7) * 4 + ((i >> 3) & 3), (i >> 3) * 2 + (i & 1));
    if (view.opt.w == 0.0 || any(p >= dims)) { continue; }
    let w = textureLoad(in_l, p, 0);
    let t = textureLoad(in_t, p, 0);
    let z = textureLoad(in_z, p / 8, 0, 0);
    for (var l = 0; l < 4; l++) {
      if (w[l] == UNSEEN) { continue; }
      let q = vec2i(round(before(vec2f(p), z[l]).xy));
      if (any(q < vec2i(0)) || any(q >= dims)) { continue; }
      let h = textureLoad(old, q, l, 0).xy;
      if (count(h.x) == 0u) { continue; }
      fresh[0][l] += dot(unpack_light(w[l]), vec3f(1.0));
      kept[0][l] += dot(unpack_light(h.y), vec3f(1.0));
      fresh[1][l] += t[l];
      let was = unpack2x16float(h.x).x;
      kept[1][l] += was;
      off[l] += (t[l] - was) * (t[l] - was);
      all[l] += was * was;
    }
  }
  for (var j = 0; j < 2; j++) {
    textureStore(out_g, g.xy, j, select(clamp(fresh[j] / max(kept[j], vec4f(1e-9)), vec4f(0.5), vec4f(2.0)), vec4f(1.0), kept[j] < vec4f(1e-6)));
  }
  textureStore(out_g, g.xy, 2, select(min(off / max(all, vec4f(1e-9)), vec4f(1.0)), vec4f(1.0), all < vec4f(1e-9)));
}

@compute @workgroup_size(8, 8, 1)
fn accumulate(@builtin(global_invocation_id) g: vec3<u32>) {
  let dims = vec2i(textureDimensions(in_t));
  let p = vec2i(g.xy);
  if (any(p >= dims)) { return; }
  let t = textureLoad(in_t, p, 0);
  let w = textureLoad(in_l, p, 0);
  let uv = (vec2f(p) + 0.5) / (8.0 * vec2f(textureDimensions(in_z).xy));
  let z = textureSampleLevel(in_z, s_lin, uv, 0, 0.0);
  let sp = textureSampleLevel(in_z, s_lin, uv, 1, 0.0);
  let deep = layer_depths();
  let guv = (vec2f(p) + 0.5) / (32.0 * vec2f(textureDimensions(in_g).xy));
  let gl = textureSampleLevel(in_g, s_lin, guv, 0, 0.0);
  let gt = textureSampleLevel(in_g, s_lin, guv, 1, 0.0);
  for (var l = 0u; l < 4u; l++) {
    let seen = w[l] != UNSEEN;
    var n = 0.0;
    var off = vec2f(0.0);
    var past = vec2u(0u);
    var follow = 0.0;
    if (view.opt.w > 0.0) {
      let spot = before(vec2f(p), z[l]);
      let a = spot.xy;
      let far = before(vec2f(p), z[l] + max(sp[l], 1e-6)).xy;
      // The nearest texel, then the one its sample's offset points to.
      var q = vec2i(round(a));
      var best = 2.25;
      for (var i = 0; i < 2; i++) {
        if (any(q < vec2i(0)) || any(q >= dims)) { break; }
        let h = textureLoad(old, q, l, 0).xy;
        let d = vec2f(q) + vec2f(vec2u(h.x >> 22u, h.x >> 27u) & vec2u(31u)) / 15.0 - 1.0 - a;
        let r = dot(d, d);
        if (count(h.x) != 0u && r < best) { best = r; off = d; past = h; n = f32(count(h.x)); }
        let hop = vec2i(round(d));
        if (all(hop == vec2i(0))) { break; }
        q -= hop;
      }
      if (n == 0.0 && !seen) {
        // Come into view between two looks: borrow the nearest until this layer's next one.
        q = select(p, clamp(vec2i(round(a)), vec2i(0), dims - 1), a.x > -1e5);
        past = textureLoad(old, q, l, 0).xy;
        n = min(f32(count(past.x)), 1.0);
      }
      let had = n > 0.0;
      // A layer sheared by more than that a frame starts again wherever it is seen.
      n = min(n, view.opt.y / max(length(far - a), 1e-3));
      // Flying ahead moves the layer's edges over dust and light. The history
      // fades a share every frame, seen or not, or that light would count twice.
      n *= clamp(1.0 - abs(spot.z) / (AHEAD * deep[l]), 0.0, 1.0);
      follow = FOLLOW * min(100.0 * abs(spot.z) / deep[l], 1.0);
      if (!seen && had) { n = max(n, 1.0); }
    }
    var share = 1.0;
    var tau = t[l];
    var c = vec3f(0.0);
    if (seen) { c = unpack_light(w[l]); }
    if (n > 0.0) {
      share = select(0.0, 1.0 / min(n + 1.0, view.opt.x), seen);
      tau = mix(unpack2x16float(past.x).x * mix(1.0, gt[l], follow), tau, share);
      c = mix(unpack_light(past.y) * mix(1.0, gl[l], follow), c, share);
      off *= 1.0 - share;
    }
    let h = hash(p, l);
    let r = vec4f(vec4u(h, h >> 8u, h >> 16u, h >> 24u) & vec4u(255u)) / 256.0;
    // Half a float's low bits also round at random.
    let t16 = pack2x16float(vec2f(bitcast<f32>((bitcast<u32>(clamp(tau, 0.0, 6e4)) + (h & 8191u)) & 0xffffe000u), 0.0));
    let held = min(u32(floor(select(n, min(n + 1.0, view.opt.x), seen) + 0.999 * r.w)), u32(view.opt.x));
    let o = vec2u(clamp((off + 1.0) * 15.0 + r.wx, vec2f(0.0), vec2f(30.0)));
    textureStore(next, p, l, vec4u(t16 | (held << 16u) | (o.x << 22u) | (o.y << 27u), pack_light(c, r.xyz), 0u, 0u));
  }
}

// Short histories lean on their neighbours: a Gaussian of 21 taps
// (sigma 1.2) weighted by count. Each group reads its 12 x 12 texels once.
struct Texel { t: vec4f, n: vec4f, l: mat3x4f } // l: one column a band, one row a layer
// The 21 taps' steps in `near` and their weights.
const TAP_AT = array<u32, 21>(
  4294967271u, 4294967272u, 4294967273u, 4294967282u, 4294967283u, 4294967284u, 4294967285u,
  4294967286u, 4294967294u, 4294967295u, 0u, 1u, 2u, 10u,
  11u, 12u, 13u, 14u, 23u, 24u, 25u);
const TAP_W = array<f32, 21>(
  0.1762, 0.2494, 0.1762, 0.1762, 0.4994, 0.7066, 0.4994,
  0.1762, 0.2494, 0.7066, 1.0000, 0.7066, 0.2494, 0.1762,
  0.4994, 0.7066, 0.4994, 0.1762, 0.1762, 0.2494, 0.1762);
var<workgroup> near: array<Texel, 144>;
@compute @workgroup_size(8, 8, 1)
fn resolve(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_id) id: vec3u, @builtin(local_invocation_index) li: u32) {
  let dims = vec2i(textureDimensions(in_t));
  let first = vec2i(wg.xy * 8u) - 2;
  for (var i = li; i < 144u; i += 64u) {
    let q = clamp(first + vec2i(vec2u(i % 12u, i / 12u)), vec2i(0), dims - 1);
    var x: Texel;
    for (var l = 0; l < 4; l++) {
      let h = textureLoad(old, q, l, 0).xy;
      let c = unpack_light(h.y);
      x.t[l] = unpack2x16float(h.x).x;
      x.n[l] = f32(count(h.x));
      x.l[0][l] = c.x; x.l[1][l] = c.y; x.l[2][l] = c.z;
    }
    near[i] = x;
  }
  workgroupBarrier();
  let p = first + 2 + vec2i(id.xy);
  if (any(p >= dims)) { return; }
  let mid = (id.y + 2u) * 12u + id.x + 2u;
  let own = near[mid];
  var tau0 = own.t;
  var ws = vec4f(1e-6);
  var ts = ws * tau0;
  var qs = ts * tau0;
  var cs = mat3x4f(ws * own.l[0], ws * own.l[1], ws * own.l[2]);
  for (var j = 0; j < 21; j++) {
    let at = mid + TAP_AT[j];
    let n = near[at].n * TAP_W[j];
    ws += n;
    ts += n * near[at].t;
    qs += n * near[at].t * near[at].t;
    cs += mat3x4f(n * near[at].l[0], n * near[at].l[1], n * near[at].l[2]);
  }
  // Lean as far as noise explains how much the neighbours differ; the rest is
  // detail. The texel itself does not count, or a stray one would save itself.
  let mean = ts / ws;
  let wr = max(ws - own.n, vec4f(1e-6));
  let mr = (ts - own.n * own.t) / wr;
  let spread = max((qs - own.n * own.t * own.t) / wr - mr * mr, vec4f(1e-12));
  let guv = (vec2f(p) + 0.5) / (32.0 * vec2f(textureDimensions(in_g).xy));
  let noise = textureSampleLevel(in_g, s_lin, guv, 2, 0.0) * mean * mean / max(own.n, vec4f(1.0));
  let lean = clamp(view.opt.z * noise / spread, vec4f(0.0), vec4f(1.0));
  tau0 = mix(tau0, mean, lean);
  var light = vec3f(0.0);
  var front = 0.0;
  for (var l = 0; l < 4; l++) {
    light += exp(-view.k.xyz * front) * phi(view.k.xyz * tau0[l]) * mix(vec3f(own.l[0][l], own.l[1][l], own.l[2][l]), vec3f(cs[0][l], cs[1][l], cs[2][l]) / ws[l], lean[l]);
    front += tau0[l];
  }
  textureStore(out_c, p, vec4f(front, light / view.edge.w));
  // The eight depths at which the column reaches 0/7 to 7/7 of its total: each
  // layer's dust spread evenly about its mean depth, inside the layer.
  let uv = (vec2f(p) + 0.5) / (8.0 * vec2f(textureDimensions(in_z).xy));
  let z = textureSampleLevel(in_z, s_lin, uv, 0, 0.0);
  let sp = 1.7320508 * textureSampleLevel(in_z, s_lin, uv, 1, 0.0);
  let slant = length(vec3f((2.0 * vec2f(p) + 1.0 - view.now.xy) / view.now.z, 1.0));
  let e = view.edge.xyz / slant - view.now.w;
  let lo = clamp(z - sp, vec4f(-view.now.w, e), vec4f(e, 1e30));
  let hi = clamp(z + sp, lo, vec4f(e, 1e30));
  let tau = max(tau0, vec4f(1e-9));
  let c = vec4f(tau.x, tau.x + tau.y, tau.x + tau.y + tau.z, front + 4e-9);
  var ka = vec4f(0.0);
  var kb = vec4f(0.0);
  for (var i = 0; i < 8; i++) {
    let goal = f32(i) / 7.0 * c.w;
    let l = dot(select(vec3i(0), vec3i(1), vec3f(goal) > c.xyz), vec3i(1));
    let d = mix(lo[l], hi[l], clamp((goal - c[l] + tau[l]) / tau[l], 0.0, 1.0));
    if (i < 4) { ka[i] = d; } else { kb[i - 4] = d; }
  }
  textureStore(out_a, p, ka);
  textureStore(out_b, p, kb);
}
