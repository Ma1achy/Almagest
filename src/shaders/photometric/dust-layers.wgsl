// Temporal average of the volume march, one depth layer at a time.
//
// The march's noise sits in the dust column. Averaging colour over noisy
// columns brightens (the mean of an exponential is not the exponential of the
// mean), so each layer's optical depth is averaged, and its own light, and
// the picture is composed front to back from the averages:
//   E = sum over layers of exp(-k * tau in front) * phi(k * tau) * source,
// phi(x) = (1 - e^-x) / x: a layer's light as if mixed evenly with its dust.
// Layers move apart when the camera moves, so each one follows its own depth.
// The history is looked up between texels by a sharp cubic. Taking the nearest sample instead makes detail crawl in motion.

// #import ./picture-motion.wgsl
// #import ./dust-knots.wgsl
struct View {
  motion: RcMotion,                // full-resolution pixels; depths count from its origins
  edge: vec4f,                     // where layers 1..3 begin, along the ray from the eye; the picture's light over that of the words
  k: vec4f,                        // extinction per tau_V in the three bands; frame number
  opt: vec4f,                      // longest history; slip allowed (texels); blur; 1 with a history
  rays: vec4f,                     // one texel in so many is marched; blocks across; blocks; -
}
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var in_a: texture_2d<f32>;
@group(0) @binding(2) var in_b: texture_2d<f32>;
@group(0) @binding(3) var in_t: texture_2d<f32>;
@group(0) @binding(4) var in_l: texture_2d<u32>;
// History, one array layer per depth layer: x = tau (f16), then the count (6
// bits); y = its light.
@group(0) @binding(5) var old: texture_2d_array<u32>;
@group(0) @binding(8) var in_z: texture_2d_array<f32>;
@group(0) @binding(9) var s_lin: sampler;
@group(0) @binding(10) var next: texture_storage_2d_array<rg32uint, write>;
@group(0) @binding(13) var out_z: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(14) var out_a: texture_storage_2d<rgba32float, write>;
@group(0) @binding(15) var out_b: texture_storage_2d<rgba32float, write>;
@group(0) @binding(17) var in_g: texture_2d_array<f32>;
@group(0) @binding(18) var out_g: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(19) var in_m: texture_2d_array<f32>;
@group(0) @binding(20) var in_w: texture_2d_array<f32>;
@group(0) @binding(21) var out_m: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(16) var out_c: texture_storage_2d<rgba32float, write>;

// What each block of 32 x 8 texels wants of the next frame's rays (dust-layers-rays.wgsl).
@group(0) @binding(22) var<storage, read_write> score: array<atomic<u32>>;
@group(0) @binding(23) var old_c: texture_2d<f32>;
@group(0) @binding(24) var next_c: texture_storage_2d<rgba32float, write>;
@group(0) @binding(25) var in_c: texture_2d<f32>;

const UNSEEN: u32 = 0xffffffffu;
// A texel that this frame's rays went through: p, or another of its 2 x 2; -1: none did.
fn marched(p: vec2i, dims: vec2i) -> vec2i {
  for (var i = 0; i < 4; i++) {
    let q = vec2i(p.x ^ (i & 1), p.y ^ (i >> 1u));
    if (all(q < dims) && textureLoad(in_l, q, 0).x != UNSEEN) { return q; }
  }
  return vec2i(-1);
}
// Share of a layer's depth its edges may cross within the history.
const AHEAD = 0.15;
// Share of the change seen by fresh looks that the history takes on each frame.
const FOLLOW = 0.3;
// Of the way from the 1 texel mean to the 1.7 texel one, for a single look.
const TIGHT = 0.3;
// Below this share of noise in the local variance, keep every texel as it is.
const DETAIL = 0.2;
// The same for the texel-to-texel part, where thin filaments show too.
const GRAIN = 0.7;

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
  let slant = length(vec3f((mid - view.motion.now.xy) / view.motion.now.z, 1.0));
  let e = view.edge.xyz / slant;
  // A little mass at a default depth stands in for a layer without dust.
  let s0 = view.motion.now.w;
  let z0 = vec4f(0.6 * e.x, sqrt(e.x * e.y), sqrt(e.y * e.z), max(2.5 * e.z, s0)) - s0;
  var m = vec4f(1e-5);
  var s = m * z0;
  var q = s * z0;
  for (var i = 0; i < 16; i++) {
    let p = marched(min(c * 8 + vec2i(i & 3, i >> 2) * 2 + 1 - ((c.x + c.y + i) & 1), last), last + 1);
    if (p.x < 0) { continue; }
    let tau = dot(textureLoad(in_t, p, 0), vec4f(1.0));
    if (tau <= 0.0) { continue; }
    let a = bitcast<vec4u>(textureLoad(in_a, p, 0));
    var lo = array(vec4f(unpack2x16float(a.x), unpack2x16float(a.y)), vec4f(unpack2x16float(a.z), unpack2x16float(a.w)));
    let ratio = dv_knot_ratio(tau);
    for (var j = 0; j < 7; j++) {
      let u = 0.5 * (lo[j >> 2][j & 3] + lo[(j + 1) >> 2][(j + 1) & 3]);
      let past_edge = vec4f(1.0, step(e, vec3f(u + s0)));
      let w = (dv_knot(ratio, u32(j) + 1u) - dv_knot(ratio, u32(j))) * (past_edge - vec4f(past_edge.yzw, 0.0));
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
  let y = rc_at_depth(view.motion, 2.0 * p + 1.0, u);
  let deeper = y.z + view.motion.past.w - u - view.motion.now.w;
  return select(vec3f(-1e6, -1e6, 0.0), vec3f(0.5 * y.xy - 0.5, deeper), y.x > -1e5);
}

fn layer_depths() -> vec4f { return vec4f(view.edge.xyz, 4.0) - vec4f(0.0, view.edge.xyz); }

// Flying ahead, dust and light cross from each layer into the next, and a
// layer looked at rarely would remember them in the wrong one. Over each
// 32 x 32 texels: fresh over remembered light (array layer 0) and dust (1),
// and the noise of one look at the dust, as a relative variance (2). Fresh
// against remembered dust also holds poor tracking, and fresh against the next
// texel also holds detail, so the noise is at most the smaller of the two.
@compute @workgroup_size(1, 1, 1)
fn gains(@builtin(global_invocation_id) g: vec3<u32>) {
  let dims = vec2i(textureDimensions(in_t));
  var fresh = array(vec4f(0.0), vec4f(0.0));
  var kept = array(vec4f(0.0), vec4f(0.0));
  var off = vec4f(0.0);
  var all = vec4f(0.0);
  var step = vec4f(0.0);
  var square = vec4f(0.0);
  // Four texels in each 16 x 2 tile, which sees or skips a layer whole.
  for (var i = 0; i < 128; i++) {
    let at = vec2i(g.xy) * 32 + vec2i((i & 7) * 4 + ((i >> 3) & 3), (i >> 3) * 2 + (i & 1));
    if (view.opt.w == 0.0 || any(at >= dims)) { continue; }
    let p = marched(at, dims);
    if (p.x < 0) { continue; }
    let w = textureLoad(in_l, p, 0);
    let t = textureLoad(in_t, p, 0);
    var by = min(vec2i(p.x ^ 1, p.y), dims - 1);
    // Rays two texels apart where not every texel has one: they differ by more than noise, and the noise is at most this.
    if (textureLoad(in_l, by, 0).x == UNSEEN) { by = vec2i(p.x ^ 2, p.y); }
    if (any(by >= dims) || textureLoad(in_l, by, 0).x == UNSEEN) { by = p; }
    let side = textureLoad(in_t, by, 0);
    let z = textureLoad(in_z, p / 8, 0, 0);
    for (var l = 0; l < 4; l++) {
      if (w[l] == UNSEEN) { continue; }
      step[l] += 0.5 * (t[l] - side[l]) * (t[l] - side[l]);
      square[l] += t[l] * t[l];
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
  let drift = select(off / max(all, vec4f(1e-9)), vec4f(1.0), all < vec4f(1e-9));
  textureStore(out_g, g.xy, 2, min(min(drift, step / max(square, vec4f(1e-9))), vec4f(1.0)));
}

// Cubic of Catmull and Rom (1974).
fn cubic(f: vec2f) -> array<vec2f, 4> {
  let g = f * f;
  let h = g * f;
  return array<vec2f, 4>(-0.5 * f + g - 0.5 * h, 1.0 - 2.5 * g + 1.5 * h, 0.5 * f + 2.0 * g - 1.5 * h, 0.5 * (h - g));
}
fn sharp(at: vec2f, dims: vec2i) -> vec3f {
  let j = vec2i(floor(at));
  let w = cubic(at - floor(at));
  var sum = vec3f(0.0);
  var lo = vec3f(1e30);
  var hi = vec3f(0.0);
  for (var i = 0; i < 16; i++) {
    let o = vec2i(i & 3, i >> 2u);
    let v = textureLoad(old_c, clamp(j + o - 1, vec2i(0), dims - 1), 0).xyz;
    sum += w[o.x].x * w[o.y].y * v;
    if (all(o > vec2i(0)) && all(o < vec2i(3))) { lo = min(lo, v); hi = max(hi, v); }
  }
  return clamp(sum, lo, hi);
}
struct Kept { is: vec4f, looks: f32 }
fn between(at: vec2f, l: u32, dims: vec2i) -> Kept {
  let j = vec2i(floor(at));
  let w = cubic(at - floor(at));
  var sum = vec4f(0.0);
  var ws = 0.0;
  var lo = vec4f(1e30);
  var hi = vec4f(0.0);
  var looks = 0.0;
  var all_k = 0.0;
  for (var i = 0; i < 16; i++) {
    let o = vec2i(i & 3, i >> 2u);
    let h = textureLoad(old, clamp(j + o - 1, vec2i(0), dims - 1), l, 0).xy;
    let n = f32(count(h.x));
    let k = w[o.x].x * w[o.y].y;
    if (n > 0.0) {
      let v = vec4f(unpack_light(h.y), unpack2x16float(h.x).x);
      sum += k * v;
      ws += k;
      if (all(o > vec2i(0)) && all(o < vec2i(3))) { lo = min(lo, v); hi = max(hi, v); }
    }
    if (k > 0.0) { looks += k * n; all_k += k; }
  }
  if (ws < 0.3) { return Kept(vec4f(0.0), 0.0); }
  return Kept(clamp(sum / ws, lo, max(lo, hi)), max(looks / all_k, 1.0));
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
  // The farthest layer has no far edge, and its near one may be far in front of its dust.
  let clear = (z.w + view.motion.now.w - view.edge.z) / max(sp.w, 1e-3);
  let crossed = vec4f(1.0, 1.0, 1.0, 1.0 - smoothstep(2.0, 4.0, clear)) / deep;
  let gl = textureSampleLevel(in_g, s_lin, guv, 0, 0.0);
  let gt = textureSampleLevel(in_g, s_lin, guv, 1, 0.0);
  for (var l = 0u; l < 4u; l++) {
    let seen = w[l] != UNSEEN;
    var n = 0.0;
    var was = vec4f(0.0);
    var follow = 0.0;
    if (view.opt.w > 0.0) {
      let spot = before(vec2f(p), z[l]);
      let a = spot.xy;
      let far = before(vec2f(p), z[l] + max(sp[l], 1e-6)).xy;
      if (all(a > vec2f(-0.5)) && all(a < vec2f(dims) - 0.5)) { let k = between(a, l, dims); was = k.is; n = k.looks; }
      if (n == 0.0 && !seen) {
        for (var i = 0; i < 8; i++) {
          let c = min(vec2i(p.x ^ (i & 1), p.y ^ (i >> 1u)), dims - 1);
          let look = textureLoad(in_l, c, 0)[l];
          if (look == UNSEEN) { continue; }
          was = vec4f(unpack_light(look), textureLoad(in_t, c, 0)[l]);
          n = 1.0;
          break;
        }
      }
      let had = n > 0.0;
      // A layer sheared by more than that a frame starts again wherever it is seen.
      let slip = view.opt.y / max(length(far - a), 1e-3);
      n = min(n, slip * slip / view.rays.x);
      // Flying ahead moves the layer's edges over dust and light. The history
      // fades a share every frame, seen or not, or that light would count twice.
      n *= clamp(1.0 - abs(spot.z) * crossed[l] / AHEAD, 0.0, 1.0);
      follow = FOLLOW * min(100.0 * abs(spot.z) * crossed[l], 1.0);
      if (!seen && had) { n = max(n, 1.0); }
    }
    var share = 1.0;
    var tau = t[l];
    var c = vec3f(0.0);
    if (seen) { c = unpack_light(w[l]); }
    if (n > 0.0) {
      share = select(0.0, 1.0 / min(n + 1.0, view.opt.x), seen);
      tau = mix(was.w * mix(1.0, gt[l], follow), tau, share);
      c = mix(was.xyz * mix(1.0, gl[l], follow), c, share);
    }
    let h = hash(p, l);
    let r = vec4f(vec4u(h, h >> 8u, h >> 16u, h >> 24u) & vec4u(255u)) / 256.0;
    // Half a float's low bits also round at random.
    let t16 = pack2x16float(vec2f(bitcast<f32>((bitcast<u32>(clamp(tau, 0.0, 6e4)) + (h & 8191u)) & 0xffffe000u), 0.0));
    let held = min(u32(floor(select(n, min(n + 1.0, view.opt.x), seen) + 0.999 * r.w)), u32(view.opt.x));
    textureStore(next, p, l, vec4u(t16 | (held << 16u), pack_light(c, r.xyz), 0u, 0u));
  }
}

// Neighbourhood means at half size, as gathered and softened. Array
// layers 0..3: each depth layer's source and tau; 4: root mean square tau;
// 5: what flips sign from texel to texel, which noise does and a filament hardly does.
@compute @workgroup_size(8, 8, 1)
fn shrink(@builtin(global_invocation_id) g: vec3<u32>) {
  if (any(g.xy >= textureDimensions(out_m))) { return; }
  let last = vec2i(textureDimensions(old)) - 1;
  var square = vec4f(0.0);
  var grain = vec4f(0.0);
  for (var l = 0; l < 4; l++) {
    var sum = vec4f(0.0);
    var n = 1e-6;
    for (var i = 0; i < 4; i++) {
      let h = textureLoad(old, min(vec2i(g.xy) * 2 + vec2i(i & 1, i >> 1), last), l, 0).xy;
      let w = f32(count(h.x));
      let t = unpack2x16float(h.x).x;
      sum += w * vec4f(unpack_light(h.y), t);
      square[l] += w * t * t;
      grain[l] += select(-0.5, 0.5, i == 0 || i == 3) * t;
      n += w;
    }
    square[l] = sqrt(square[l] / n);
    textureStore(out_m, g.xy, l, min(sum / n, vec4f(65000.0)));
  }
  textureStore(out_m, g.xy, 4, square);
  textureStore(out_m, g.xy, 5, abs(grain));
}
// A 3 x 3 tent over those.
@compute @workgroup_size(8, 8, 1)
fn soften(@builtin(global_invocation_id) g: vec3<u32>) {
  if (any(g.xy >= textureDimensions(out_m))) { return; }
  let size = vec2f(textureDimensions(in_m));
  let uv = (vec2f(g.xy) + 0.5) / size;
  let d = 0.5 / size;
  for (var l = 0; l < 6; l++) {
    textureStore(out_m, g.xy, l, 0.25 * (textureSampleLevel(in_m, s_lin, uv + d, l, 0.0) + textureSampleLevel(in_m, s_lin, uv - d, l, 0.0)
      + textureSampleLevel(in_m, s_lin, uv + vec2f(d.x, -d.y), l, 0.0) + textureSampleLevel(in_m, s_lin, uv - vec2f(d.x, -d.y), l, 0.0)));
  }
}

const KEPT = 8.0;
@compute @workgroup_size(8, 8, 1)
fn compact(@builtin(global_invocation_id) g: vec3<u32>) {
  let dims = vec2i(textureDimensions(in_b));
  let p = vec2i(g.xy);
  if (any(p >= dims)) { return; }
  var sum = vec3f(0.0);
  var ws = 0.0;
  var lo = vec3f(1e30);
  var hi = vec3f(0.0);
  var deep = vec2f(0.0);
  var ends = vec2f(1e30, -1e30);
  var looks = 0;
  for (var ring = 0; ring < 3; ring++) {
    if (ring == 2 && looks > 6) { break; }
    for (var i = 0; i < 25; i++) {
      let o = vec2i(i % 5, i / 5) - 2;
      if (max(abs(o.x), abs(o.y)) != ring) { continue; }
      let q = p + o;
      if (any(q < vec2i(0)) || any(q >= dims) || textureLoad(in_l, q, 0).x == UNSEEN) { continue; }
      let v = textureLoad(in_b, q, 0);
      let w = exp(-0.7 * f32(o.x * o.x + o.y * o.y));
      looks += 1;
      sum += w * v.xyz;
      ws += w;
      lo = min(lo, v.xyz);
      hi = max(hi, v.xyz);
      let e = w * lum(v.xyz);
      if (e > 0.0) { deep += e * vec2f(1.0, v.w); ends = vec2f(min(ends.x, v.w), max(ends.y, v.w)); }
    }
  }
  let near = sum / max(ws, 1e-20);
  let own = textureLoad(in_l, p, 0).x != UNSEEN;
  let least = 1e-6 - view.motion.now.w;
  let z = select(1.0 + least, deep.y / max(deep.x, 1e-38), deep.x > 0.0);
  let spot = before(vec2f(p), z);
  let at = spot.xy;
  var age = 0.0;
  var was = vec3f(0.0);
  if (view.opt.w > 0.0 && all(at > vec2f(-0.5)) && all(at < vec2f(dims) - 0.5)) {
    let kept = unpack2x16float(bitcast<u32>(textureLoad(old_c, clamp(vec2i(round(at)), vec2i(0), dims - 1), 0).w));
    age = kept.y;
    was = sharp(at, dims);
    var open = distance(before(vec2f(p), max(kept.x - spot.z, least)).xy, at);
    if (deep.x > 0.0) { open += 0.5 * distance(before(vec2f(p), ends.x).xy, before(vec2f(p), ends.y).xy); }
    if (looks > 0) {
      let held = clamp(was, lo - 0.25 * (hi - lo), hi + 0.25 * (hi - lo));
      let give = smoothstep(0.05, 0.5, open);
      let cut = lum(abs(held - was)) / max(lum(was) + lum(near), 1e-30);
      was = max(mix(was, held, give), vec3f(0.0));
      age *= 1.0 - cut * give;
    }
    let rests = distance(before(vec2f(p), 0.3 - view.motion.now.w).xy, vec2f(p)) + distance(before(vec2f(p), 30.0 - view.motion.now.w).xy, vec2f(p)) < 0.01;
    let small = select(0.0, smoothstep(0.5, 1.5, (lum(hi) - lum(near)) / max(lum(near), 1e-30)), looks > 6);
    age = min(age, select(min(1.0 / max(open, 1e-3), mix(KEPT, 3.0, small)), view.opt.x, rests));
  }
  var c = near;
  var w = 0.3 * max(0.0, 1.0 - 0.5 * age);
  if (own) { c = mix(near, textureLoad(in_b, p, 0).xyz, smoothstep(0.0, 3.0, age)); w = 1.0; }
  if (looks == 0) { w = 0.0; }
  let a = select(w / max(w + age, 1e-20), 1.0, age <= 0.0);
  textureStore(next_c, p, vec4f(mix(was, c, a), bitcast<f32>(pack2x16float(vec2f(clamp(z, -65000.0, 65000.0), min(age + w, 60.0))))));
}

fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.25, 0.5, 0.25)); }
// Rays go first to what was never seen, or too fast to be remembered, and to small bright things, which no history holds in motion: by their
// light, seen against what is round them and against the whole picture.
fn ask(p: vec2i, own: f32, mean: f32, looks: f32) {
  let blocks = u32(view.rays.z);
  let bright = max(bitcast<f32>(atomicLoad(&score[blocks])), 1e-30);
  if (all((p & vec2i(3)) == vec2i(0))) { atomicAdd(&score[blocks + 1u], u32(64.0 * clamp(own / bright, 0.0, 8.0))); }
  let small = smoothstep(0.5, 1.5, (own - mean) / (mean + 0.02 * bright));
  let want = max(0.9 * small, 0.6 * (1.0 - smoothstep(0.0, 2.0, looks))) * smoothstep(0.0, 0.02, max(own, mean) / bright);
  atomicMax(&score[u32(p.y / 8) * u32(view.rays.y) + u32(p.x / 32)], u32(1023.0 * clamp(want, 0.0, 1.0)));
}
@compute @workgroup_size(8, 8, 1)
fn resolve(@builtin(global_invocation_id) g: vec3<u32>) {
  let dims = vec2i(textureDimensions(old));
  let p = vec2i(g.xy);
  if (any(p >= dims)) { return; }
  let guv = (vec2f(p) + 0.5) / (32.0 * vec2f(textureDimensions(in_g).xy));
  let noise = textureSampleLevel(in_g, s_lin, guv, 2, 0.0);
  let uv = (vec2f(p) + 0.5) / (2.0 * vec2f(textureDimensions(in_m).xy));
  let rms0 = textureSampleLevel(in_m, s_lin, uv, 4, 0.0);
  let rms1 = textureSampleLevel(in_w, s_lin, uv, 4, 0.0);
  // The mean size of a normal deviate is sqrt(2 / pi) of its spread.
  let grain = 1.2533 * textureSampleLevel(in_w, s_lin, uv, 5, 0.0);
  var tau0 = vec4f(0.0);
  var source: array<vec3f, 4>;
  var around: array<vec4f, 4>;
  var seen_in = 32.0;
  for (var l = 0; l < 4; l++) {
    let h = textureLoad(old, p, l, 0).xy;
    let n = f32(count(h.x));
    let near = textureSampleLevel(in_m, s_lin, uv, l, 0.0);
    let wide = textureSampleLevel(in_w, s_lin, uv, l, 0.0);
    // One look at dust that moves too fast to average: blur little, or its
    // filaments smear. An average's noise is coarser, and takes more.
    let reach = clamp(TIGHT + (n - 1.0) / 3.0, TIGHT, 1.0);
    let m = mix(near, wide, reach);
    let rms = mix(rms0[l], rms1[l], reach);
    // Lean as far as noise explains how much the neighbours differ; the rest is detail.
    let spread = max(rms * rms - m.w * m.w, 1e-12);
    let share = max(noise[l] * m.w * m.w / (max(n, 1.0) * spread) - DETAIL, 3.0 * (grain[l] * grain[l] / spread - GRAIN));
    // A texel no ray has been to yet is what its neighbours are.
    let lean = select(clamp(share * view.opt.z, 0.0, 1.0), 1.0, n == 0.0);
    seen_in = min(seen_in, select(n, 32.0, max(near.w, lum(near.xyz)) < 1e-6));
    around[l] = wide;
    let own = mix(vec4f(unpack_light(h.y), unpack2x16float(h.x).x), m, lean);
    source[l] = own.xyz;
    tau0[l] = own.w;
  }
  var light = vec3f(0.0);
  var front = 0.0;
  var mean = vec3f(0.0);
  var before_it = 0.0;
  for (var l = 0; l < 4; l++) {
    light += exp(-view.k.xyz * front) * phi(view.k.xyz * tau0[l]) * source[l];
    front += tau0[l];
    mean += exp(-view.k.xyz * before_it) * phi(view.k.xyz * around[l].w) * around[l].xyz;
    before_it += around[l].w;
  }
  let glow = textureLoad(in_c, p, 0).xyz;
  light += glow;
  if (view.rays.x > 1.0) {
    var round_it = glow;
    for (var i = 0; i < 4; i++) { round_it += textureLoad(in_c, clamp(p + 3 * vec2i(select(0, 1 - i, i % 2 == 0), select(0, 2 - i, i % 2 == 1)), vec2i(0), dims - 1), 0).xyz; }
    ask(p, lum(light), lum(mean + 0.2 * round_it), seen_in);
  }
  // The words hold light a unit of source area on the axis: the picture's own scale and the slant of its rays come here, not into the history.
  let slope = length(vec3f((2.0 * vec2f(p) + 1.0 - view.motion.now.xy) / view.motion.now.z, 1.0));
  textureStore(out_c, p, vec4f(front, light * view.edge.w / (slope * slope * slope)));
  // The depths of the column's eight knots (dv_knot): each layer's dust spread
  // evenly about its mean depth, inside the layer.
  let zuv = (vec2f(p) + 0.5) / (8.0 * vec2f(textureDimensions(in_z).xy));
  let z = textureSampleLevel(in_z, s_lin, zuv, 0, 0.0);
  let sp = 1.7320508 * textureSampleLevel(in_z, s_lin, zuv, 1, 0.0);
  let slant = length(vec3f((2.0 * vec2f(p) + 1.0 - view.motion.now.xy) / view.motion.now.z, 1.0));
  let e = view.edge.xyz / slant - view.motion.now.w;
  let lo = clamp(z - sp, vec4f(-view.motion.now.w, e), vec4f(e, 1e30));
  let hi = clamp(z + sp, lo, vec4f(e, 1e30));
  let tau = max(tau0, vec4f(1e-9));
  let c = vec4f(tau.x, tau.x + tau.y, tau.x + tau.y + tau.z, front + 4e-9);
  var ka = vec4f(0.0);
  var kb = vec4f(0.0);
  let ratio = dv_knot_ratio(front);
  for (var i = 0; i < 8; i++) {
    let goal = min(dv_knot(ratio, u32(i)), c.w);
    let l = dot(select(vec3i(0), vec3i(1), vec3f(goal) > c.xyz), vec3i(1));
    let d = mix(lo[l], hi[l], clamp((goal - c[l] + tau[l]) / tau[l], 0.0, 1.0));
    if (i < 4) { ka[i] = d; } else { kb[i - 4] = d; }
  }
  textureStore(out_a, p, ka);
  textureStore(out_b, p, kb);
}
