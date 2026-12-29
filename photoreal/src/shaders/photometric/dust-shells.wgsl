// Pages inside a galaxy (photometric/volume/shells.ts): depth shells, stored
// by direction for one camera. The split kernels march each shell with nothing
// in front of it (dust-volume-march.wgsl, u_acc.range), `pack_main` averages
// and packs it, `cover` marks the rays of a frame the page does not hold, and
// `draw_frame` draws a frame: the near part marched now, then the shells behind it,
// each at its own parallax and dimmed by all that is in front.
//
// A texel of a shell holds the light it adds (rgb9e5ufloat), -ln of the mean light it lets through over the mean kappa
// (r16float: precise for clear and for opaque dust alike) and four inverse distances (rgba8unorm): of the middle of its dust, of its light (the lowest bit says that this is a nebula's own),
// for a nebula and the dust before it part as the eye moves, and of a seventh and six sevenths of its dust: a star is dimmed by what lies before it. None is writable from compute, so they go through a buffer.
const SH_LIGHT: f32 = 1e-3; // store scale of the light
struct SceneCam { r0: vec4f, r1: vec4f, r2: vec4f }  // rotation rows, w = cx, cy, focal. A quick copy fills only the store's first 2 cx by 2 cy pixels.
struct Shell {
  cam: SceneCam,          // the camera it was marched for
  eye: vec4f,             // the frame's eye from its own, w inner radius (the last shell runs to infinity)
}
struct ShellU {
  now: SceneCam,
  k_ext: vec4f,           // w source area (flux_cfg.y)
  size: vec4u,            // the frame's half-resolution size, shells, shells stored at full size: the farthest
  first: vec4u,           // x the first shell read (what is nearer is marched), y two bits a shell: which of its three layers is read, z the same for the copies fading out, w their weight (f32)
  rows: vec4u,            // pack: first row, rows, shell, words of one row of the buffer; draw: 1 for the cubic, depths tried for concentrated light, shells with three copies
  shells: array<Shell, 32>, // the copies read, then from 16 those fading out
}
@group(0) @binding(0) var<uniform> sh: ShellU;
@group(0) @binding(1) var in_a: texture_2d<f32>;   // knots, column and light, as the march writes them
@group(0) @binding(2) var in_b: texture_2d<f32>;
@group(0) @binding(3) var in_t: texture_2d<f32>;
@group(0) @binding(4) var in_d: texture_2d<f32>;
@group(0) @binding(5) var<storage, read_write> out_words: array<u32>;

fn sh_kv() -> f32 { return max((sh.k_ext.x + sh.k_ext.y + sh.k_ext.z) / 3.0, 1e-12); }
fn sh_dir(c: SceneCam, h: vec2f) -> vec3f {
  let a = (2.0 * h + 1.0 - vec2f(c.r0.w, c.r1.w)) / c.r2.w;
  return c.r0.xyz * a.x + c.r1.xyz * a.y - c.r2.xyz;
}
fn sh_exit(o: vec3f, d: vec3f, R: f32) -> f32 {
  let a = dot(d, d); let b = dot(o, d);
  return max((sqrt(max(b * b - a * (dot(o, o) - R * R), 0.0)) - b) / a, 0.0);
}
fn sh_rgb9e5(c: vec3f) -> u32 {
  let v = clamp(c, vec3f(0.0), vec3f(65408.0));
  let m = max(v.x, max(v.y, v.z));
  var e = max(-16.0, floor(log2(max(m, 1e-20)))) + 16.0;
  if (floor(m / exp2(e - 24.0) + 0.5) >= 512.0) { e += 1.0; }
  let q = vec3u(v / exp2(e - 24.0) + 0.5);
  return q.x | (q.y << 9u) | (q.z << 18u) | (u32(e) << 27u);
}

struct Packed { light: u32, column: f32, depths: vec4f }
// Rows of one marched shell. Light and transmittance are averaged over the 3 x 3 tent a moving frame is drawn through,
// so the light of a block is kept.
fn sh_pack(c: vec2i, dims: vec2u, half_size: bool) -> Packed {
  let kv = sh_kv();
  var E = vec3f(0.0); var T = 0.0; var m = vec4f(0.0); var l = vec2f(0.0); var all_light = 0.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let q = clamp(c + vec2i(i, j), vec2i(0), vec2i(dims) - 1);
    let w = f32(2 - abs(i)) * f32(2 - abs(j)) / 16.0;
    let t = textureLoad(in_t, q, 0);
    let tr = exp(-kv * t.x);
    E += w * t.yzw; T += w * tr;
    // Depths are averaged as inverse distances, as parallax goes. The middle is the half-way point of the column, not its mean: of two
    // clouds the larger then keeps its place, where the mean puts neither in its own.
    if (t.x > 0.0) {
      let a = 1.0 / max(textureLoad(in_a, q, 0), vec4f(1e-9)); let b = 1.0 / max(textureLoad(in_b, q, 0), vec4f(1e-9));
      m += w * (1.0 - tr) * vec4f(0.5 * (a.w + b.x), a.y, b.z, 1.0);
    }
  } }
  // A nebula is one thing and moves as one: its distance is asked of the texels around, four to each side.
  for (var j = -2; j <= 2; j++) { for (var i = -2; i <= 2; i++) {
    let g = textureLoad(in_d, clamp(c + 2 * vec2i(i, j), vec2i(0), vec2i(dims) - 1), 0);
    let v = f32(3 - abs(i)) * f32(3 - abs(j));
    if (g.y > 0.0) { l += v * g.y * vec2f(1.0 / max(g.x, 1e-9), 1.0); }
    all_light += v * g.z;
  } }
  var cam = sh.shells[sh.rows.z].cam;
  if (half_size) { cam.r0.w *= 0.5; cam.r1.w *= 0.5; cam.r2.w *= 0.5; }
  let dl = length(sh_dir(cam, vec2f(c)));
  let R = sh.shells[sh.rows.z].eye.w;
  let light = E * dl * dl * dl / max(sh.k_ext.w, 1e-30) * SH_LIGHT;
  // Where its dust is. Light spread through the shell is seen by the dust that cuts it; a compact source has a distance of its own.
  // One or the other: a distance between the two is nobody's, and the search for it (sh_find) finds the nebula where it is not.
  let dust = select(vec3f(0.7 * dl / R), m.xyz / m.w, m.w > 0.0); // no dust: about the middle of the shell
  let glow = l.y > 0.03 * all_light;
  let place = clamp(R / dl * vec4f(dust.x, select(dust.x, l.x / max(l.y, 1e-30), glow), dust.yz), vec4f(0.0), vec4f(1.0));
  return Packed(sh_rgb9e5(light), -log(max(T, 1e-30)) / kv, vec4f(place.x, (2.0 * round(127.0 * place.y) + select(0.0, 1.0, glow)) / 255.0, place.zw));
}
// Two texels at a time: their columns share a word.
@compute @workgroup_size(4, 8)
fn pack_main(@builtin(global_invocation_id) id: vec3u) {
  let half_size = sh.rows.z < sh.size.z - sh.size.w;
  let dims = select(sh.size.xy, (sh.size.xy + 1u) / 2u, vec2<bool>(half_size));
  if (2u * id.x >= dims.x || id.y >= sh.rows.y) { return; }
  let c = vec2i(vec2u(2u * id.x, sh.rows.x + id.y));
  let a = sh_pack(c, dims, half_size); let b = sh_pack(c + vec2i(1, 0), dims, half_size);
  let row = sh.rows.w; let all = sh.rows.y * row;
  let at = id.y * row + 2u * id.x; let pair = id.y * row / 2u + id.x;
  out_words[at] = a.light; out_words[at + 1u] = b.light;
  out_words[all + pair] = pack2x16float(vec2f(a.column, b.column));
  let far = all + all / 2u + at;
  out_words[far] = pack4x8unorm(a.depths); out_words[far + 1u] = pack4x8unorm(b.depths);
}

@group(1) @binding(0) var t_light: texture_2d_array<f32>;
@group(1) @binding(1) var t_dust: texture_2d_array<f32>;
@group(1) @binding(2) var t_depth: texture_2d_array<f32>;
@group(1) @binding(3) var t_light2: texture_2d_array<f32>; // the shells stored at half size
@group(1) @binding(4) var t_dust2: texture_2d_array<f32>;
@group(1) @binding(5) var t_depth2: texture_2d_array<f32>;
@group(1) @binding(6) var s_shell: sampler;
@group(1) @binding(7) var out_a: texture_storage_2d<rgba16float, write>;
@group(1) @binding(8) var out_b: texture_storage_2d<rgba16float, write>;
@group(1) @binding(9) var out_t: texture_storage_2d<rgba32float, write>;
@group(1) @binding(10) var fill_a: texture_2d<f32>;
@group(1) @binding(11) var fill_b: texture_2d<f32>;
@group(1) @binding(12) var fill_t: texture_2d<f32>;

// The near part through the 3 x 3 tent of dust-volume-spatial.wgsl, but with its mean transmittance, not its mean column:
// all the light behind it is seen through it, and most of that through the gaps in a ragged cloud.
// Its group's texels and the ring around them, read once.
var<workgroup> na: array<vec4f, 100>;
var<workgroup> nb: array<vec4f, 100>;
var<workgroup> nt: array<vec4f, 100>;
@compute @workgroup_size(8, 8)
fn near_main(@builtin(workgroup_id) wid: vec3u, @builtin(local_invocation_id) lid: vec3u, @builtin(local_invocation_index) li: u32) {
  let base = vec2i(wid.xy) * 8 - 1; let kv = sh_kv();
  for (var n = li; n < 100u; n += 64u) {
    let q = clamp(base + vec2i(vec2u(n % 10u, n / 10u)), vec2i(0), vec2i(sh.size.xy) - 1);
    na[n] = textureLoad(in_a, q, 0); nb[n] = textureLoad(in_b, q, 0); nt[n] = textureLoad(in_t, q, 0);
  }
  workgroupBarrier();
  let c = wid.xy * 8u + lid.xy;
  if (any(c >= sh.size.xy)) { return; }
  var E = vec3f(0.0); var T = 0.0; var m = 0.0; var a = vec4f(0.0); var b = vec4f(0.0);
  for (var j = 0u; j < 3u; j++) { for (var i = 0u; i < 3u; i++) {
    let q = 10u * (lid.y + j) + lid.x + i;
    let w = f32((1u + (i & 1u)) * (1u + (j & 1u))) / 16.0; let t = nt[q];
    E += w * t.yzw; T += w * exp(-kv * t.x);
    m += w * t.x; a += w * t.x * na[q]; b += w * t.x * nb[q];
  } }
  let inv = 1.0 / max(m, 1e-30);
  textureStore(out_a, c, a * inv); textureStore(out_b, c, b * inv);
  textureStore(out_t, c, vec4f(-log(max(T, 1e-30)) / kv, E));
}

// Below, j counts copies: shell j, or shell j - 16 as it is fading out.
// Position in shell j, 0 to 1, of a direction from its eye; z <= 0 behind it.
fn sh_uv(j: u32, p: vec3f) -> vec3f {
  let z = -dot(p, sh.shells[j].cam.r2.xyz);
  let a = vec2f(sh.shells[j].cam.r0.w, sh.shells[j].cam.r1.w) + sh.shells[j].cam.r2.w * vec2f(dot(p, sh.shells[j].cam.r0.xyz), dot(p, sh.shells[j].cam.r1.xyz)) / max(z, 1e-9);
  return vec3f(0.5 * a / vec2f(sh.size.xy), z);
}
fn sh_front(j: u32, d: vec3f) -> f32 { return sh_exit(sh.shells[j].eye.xyz, d, sh.shells[j].eye.w); }
fn sh_covered(d: vec3f, copies: u32) -> bool {
  let e = 2.0 / vec2f(sh.size.xy);
  for (var j = copies + sh.first.x; j < copies + sh.size.z; j++) {
    // The image of a ray is a line: its ends decide.
    let u = sh_uv(j, sh.shells[j].eye.xyz + d * sh_front(j, d)); let v = sh_uv(j, d);
    let end = vec2f(sh.shells[j].cam.r0.w, sh.shells[j].cam.r1.w) / vec2f(sh.size.xy) - e;
    if (min(u.z, v.z) <= 0.0 || any(min(u.xy, v.xy) < e) || any(max(u.xy, v.xy) > end)) { return false; }
  }
  return true;
}
@compute @workgroup_size(8, 8)
fn cover(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= sh.size.xy)) { return; }
  // One texel wider, for the tent.
  var ok = true;
  for (var i = 0u; i < 4u; i++) { ok = ok && sh_covered(sh_dir(sh.now, vec2f(id.xy) + 2.0 * vec2f(f32(i & 1u), f32(i >> 1u)) - 1.0), 0u); }
  textureStore(out_t, id.xy, vec4f(select(-1.0, 0.0, ok), 0.0, 0.0, 0.0));
}

// Half-size stores round an odd size up.
fn sh_uv2(uv: vec2f) -> vec2f { return uv * 0.5 * vec2f(sh.size.xy) / vec2f((sh.size.xy + 1u) / 2u); }
fn sh_half(j: u32) -> bool { return (j & 15u) < sh.size.z - sh.size.w; }
// The nearest rows.z shells keep three copies, the others two.
fn sh_layer(j: u32) -> i32 {
  let k = j & 15u; let half = sh_half(j);
  let far = sh.size.z - sh.size.w; let i = select(k - far, k, half); let three = select(sh.rows.z - min(sh.rows.z, far), sh.rows.z, half);
  return i32(2u * i + min(i, three) + ((select(sh.first.y, sh.first.z, j >= 16u) >> (2u * k)) & 3u));
}
fn sh_dust(j: u32, uv: vec2f) -> f32 {
  if (sh_half(j)) { return textureSampleLevel(t_dust2, s_shell, sh_uv2(uv), sh_layer(j), 0.0).x; }
  return textureSampleLevel(t_dust, s_shell, uv, sh_layer(j), 0.0).x;
}
// Inverse distances, 1 at the shell's inner radius: the middle of the dust, the light, the dust's first and last seventh.
fn sh_depth(j: u32, uv: vec2f) -> vec4f {
  if (sh_half(j)) { return textureSampleLevel(t_depth2, s_shell, sh_uv2(uv), sh_layer(j), 0.0); }
  return textureSampleLevel(t_depth, s_shell, uv, sh_layer(j), 0.0);
}
fn sh_light(j: u32, uv: vec2f) -> vec3f {
  if (sh_half(j)) { return textureSampleLevel(t_light2, s_shell, sh_uv2(uv), sh_layer(j), 0.0).xyz; }
  return textureSampleLevel(t_light, s_shell, uv, sh_layer(j), 0.0).xyz;
}

// A copy's texels at `uv` through the Catmull-Rom cubic, in five filtered reads: a bilinear read of a picture that has moved by
// part of a texel blurs it.
struct Taps { uv: array<vec2f, 5>, w: array<f32, 5> }
fn sh_taps(j: u32, uv: vec2f) -> Taps {
  let size = vec2f(sh.size.xy) * select(1.0, 0.5, sh_half(j));
  let p = uv * size - 0.5; let c = floor(p); let f = p - c;
  let a = f * (-0.5 + f * (1.0 - 0.5 * f)); let z = f * f * (0.5 * f - 0.5);
  let b = 1.0 + f * f * (1.5 * f - 2.5); let m = 1.0 - a - z;
  let mid = (c + 0.5 + (m - b) / m) / size; let lo = (c - 0.5) / size; let hi = (c + 2.5) / size;
  var w = array<f32, 5>(m.x * m.y, a.x * m.y, z.x * m.y, m.x * a.y, m.x * z.y);
  let n = 1.0 / (w[0] + w[1] + w[2] + w[3] + w[4]);
  for (var i = 0; i < 5; i++) { w[i] *= n; }
  return Taps(array<vec2f, 5>(mid, vec2f(lo.x, mid.y), vec2f(hi.x, mid.y), vec2f(mid.x, lo.y), vec2f(mid.x, hi.y)), w);
}

// The dust along the ray in pieces of even column: two for the near part, two for every shell.
var<private> kn_tau: array<f32, 34>;
var<private> kn_lo: array<f32, 34>;
var<private> kn_hi: array<f32, 34>;
// Dust x with its middle at `mid`, a seventh before `a` and a seventh past `b`.
fn kn_set(i: u32, x: f32, a: f32, mid: f32, b: f32, s0: f32, s1: f32) {
  kn_tau[i] = 0.5 * x; kn_tau[i + 1u] = 0.5 * x;
  kn_lo[i] = clamp(mid - 1.4 * max(mid - a, 0.0), s0, s1); kn_hi[i] = mid;
  kn_lo[i + 1u] = mid; kn_hi[i + 1u] = clamp(mid + 1.4 * max(b - mid, 0.0), s0, s1);
}
var<private> sh_total: f32; // column of the copies read, for the depths below
// How far along the frame's ray it is as far from the copy's eye as `place` says, which is 1 at the shell's inner radius.
fn sh_along(j: u32, d: vec3f, place: f32) -> f32 { return sh_exit(sh.shells[j].eye.xyz, d, sh.shells[j].eye.w / place); }
fn sh_at(j: u32, d: vec3f, s: f32) -> vec2f { return sh_uv(j, sh.shells[j].eye.xyz + d * s).xy; }
// Of one texel the distance of its light, and 1 where that is a nebula's own: between a nebula and what lies round it a filtered read
// finds every distance there is not. That it is a nebula has to be told: dust may lie just as far.
fn sh_texel(j: u32, uv: vec2f) -> vec2f {
  let size = select(sh.size.xy, (sh.size.xy + 1u) / 2u, vec2<bool>(sh_half(j)));
  let c = vec2i(clamp(select(uv, sh_uv2(uv), sh_half(j)) * vec2f(size), vec2f(0.0), vec2f(size) - 1.0));
  var y = 0.0;
  if (sh_half(j)) { y = textureLoad(t_depth2, c, sh_layer(j), 0).y; } else { y = textureLoad(t_depth, c, sh_layer(j), 0).y; }
  let b = u32(round(255.0 * y));
  return vec2f(f32(b >> 1u) / 127.0, f32(b & 1u));
}
struct Found { dust: vec2f, light: vec2f, s: f32, place: vec4f }
fn sh_refine(j: u32, d: vec3f, s0: f32, s1: f32, start: f32) -> Found {
  var f = Found(sh_at(j, d, start), vec2f(0.0), start, vec4f(0.0));
  // Look up the distance stored where the content would be, twice.
  for (var it = 0; it < 2; it++) {
    let p = sh_depth(j, f.dust);
    if (p.x > 0.0) { f.place = p; f.s = clamp(sh_along(j, d, p.x), s0, s1); f.dust = sh_at(j, d, f.s); }
  }
  f.light = f.dust;
  return f;
}
// Where the dust and the light seen along the ray are stored. Distances through the shell are tried from the nearest on.
// Dust: the first at which the ray passes through what is stored, taken as one surface without gaps, for a near cloud hides what lies behind it.
// Following stored distances from one guess instead, a ray next to the cloud's edge may end on either side of it, and draws the edge twice
// or leaves a crack in it. What came out from behind the edge was not stored: there the surface joins both sides, and the texels between them are drawn wide.
// Light lies where its dust does, but a nebula has a distance of its own: one is kept that the texel found there, a whole one, confirms.
fn sh_find(j: u32, d: vec3f, s0: f32, s1: f32) -> Found {
  let c = sh.shells[j]; let tries = min(sh.rows.y, 8u);
  let least = max(c.eye.w / max(s1 * length(d), 1e-9), 0.15);
  // Texels a change of 1 in inverse distance moves the content by, at most.
  let far = length(c.eye.xyz) / c.eye.w * 0.5 * c.cam.r2.w * select(1.0, 0.5, sh_half(j));
  if (tries == 0u || far * (1.0 - least) < 1.0) { return sh_refine(j, d, s0, s1, 2.0 * s0 * s1 / max(s0 + s1, 1e-9)); }
  let gap = far * (1.0 - least) / f32(tries);
  var at: array<vec4f, 8>; // where each distance is stored, the distance, whether that texel is clear of nebulae
  var hit = vec2f(1e9, 0.0); var ends = vec2f(1.0, least); var gaps = vec2f(-1e-3, -1.0); // the ray before and past the surface, and how far
  for (var i = 0u; i < tries; i++) {
    let v = mix(1.0, least, (f32(i) + 0.5) / f32(tries));
    let u = sh_at(j, d, clamp(sh_along(j, d, v), s0, s1)); let q = sh_texel(j, u);
    at[i] = vec4f(u, v, 1.0 - q.y);
    if (q.y > 0.0) { let e = far * abs(q.x - v); if (e < hit.x) { hit = vec2f(e, q.x); } }
    if (gaps.y < 0.0) {
      let past = sh_depth(j, u).x - v;
      if (past >= 0.0) { ends.y = v; gaps.y = past; } else { ends.x = v; gaps.x = past; }
    }
  }
  var f: Found;
  if (gaps.y >= 0.0) {
    for (var k = 0; k < 4; k++) {
      // Straight between the two at first, then by halves, as at an edge it leaps.
      let v = mix(ends.x, ends.y, select(0.5, gaps.x / min(gaps.x - gaps.y, -1e-9), k < 2));
      f.s = clamp(sh_along(j, d, v), s0, s1); f.dust = sh_at(j, d, f.s); f.place = sh_depth(j, f.dust);
      let past = f.place.x - v;
      if (far * abs(past) < 0.25) { break; }
      if (past >= 0.0) { ends.y = v; gaps.y = past; } else { ends.x = v; gaps.x = past; }
    }
    f.light = f.dust;
  } else { f = sh_refine(j, d, s0, s1, clamp(sh_along(j, d, least), s0, s1)); }
  var beside = vec3f(0.0);
  if (hit.x < gap) {
    let u = sh_at(j, d, clamp(sh_along(j, d, hit.y), s0, s1)); let q = sh_texel(j, u);
    if (q.y > 0.0 && far * abs(q.x - hit.y) < 3.0) { f.light = u; return f; }
    beside = vec3f(u, 1.0 - q.y); // where the nebula would be seen there is none: the ray goes by it
  }
  // Behind the dust seen here a nebula is stored that has moved on: the nearest clear texel stands in, and where none is the darkest.
  if (sh_texel(j, f.dust).y > 0.0) {
    var best = 1e9;
    if (beside.z > 0.0) { f.light = beside.xy; best = abs(hit.y - f.place.x); }
    for (var i = 0u; i < tries; i++) { let e = abs(at[i].z - f.place.x); if (at[i].w > 0.0 && e < best) { best = e; f.light = at[i].xy; } }
    if (best > 1e8) { for (var i = 0u; i < tries; i++) { let e = dot(sh_light(j, at[i].xy), vec3f(1.0)); if (i == 0u || e < best) { best = e; f.light = at[i].xy; } } }
  }
  return f;
}
// What the frame's near plane would cut fades in behind it (ks_open of the march); the mean over the stretch from a to b, m its middle, all times rows.w.
fn sh_open(a: f32, m: f32, b: f32) -> f32 { return dot(smoothstep(vec3f(1.0), vec3f(2.0), vec3f(a, m, b)), vec3f(1.0 / 3.0)); }
// Column and light of the near part and the shells behind it, from one set of copies.
fn sh_behind(d: vec3f, dl2: f32, near: vec4f, copies: u32) -> vec4f {
  let k = sh.k_ext.xyz;
  let unit = sh.k_ext.w / (SH_LIGHT * dl2 * sqrt(dl2));
  var E = near.yzw;
  var tr = exp(-k * near.x);
  var total = near.x;
  let first = copies + sh.first.x;
  let n = copies + sh.size.z;
  var s0 = sh_front(first, d);
  for (var j = first; j < n; j++) {
    // The join belongs to the shell behind: this one was marched up to it.
    var s1 = s0 + 14.0 * sh.shells[j].eye.w; // the last runs to infinity: its content is looked for up to here
    if (j + 1u < n) { s1 = max(sh_front(j + 1u, d), s0); }
    let f = sh_find(j, d, s0, s1); let uv = f.dust; let uv_light = f.light; let place = f.place; let s = f.s;
    var x = 0.0; var light = vec3f(0.0);
    if (sh.rows.x == 0u) { x = sh_dust(j, uv); light = sh_light(j, uv_light); }
    else {
      let q = sh_taps(j, uv); let ql = sh_taps(j, uv_light);
      for (var i = 0; i < 5; i++) { x += q.w[i] * sh_dust(j, q.uv[i]); light += ql.w[i] * sh_light(j, ql.uv[i]); }
    }
    x = max(x, 0.0); light = max(light, vec3f(0.0));
    let open = bitcast<f32>(sh.rows.w) * sqrt(dl2);
    if (open > 0.0 && s0 * open < 2.0) {
      x *= sh_open(open * clamp(sh_along(j, d, max(place.z, 1e-3)), s0, s1), open * s, open * clamp(sh_along(j, d, max(place.w, 1e-3)), s0, s1));
      let glow = sh_texel(j, uv_light).x; let sl = open * select(s, clamp(sh_along(j, d, glow), s0, s1), glow > 0.0);
      light *= sh_open(sl, sl, sl);
    }
    E += tr * light * unit;
    tr *= exp(-k * x);
    // The middle as stored, not where the search stopped: it stops once the texel is right, and that says little of the distance when the eye has hardly moved.
    if (copies == 0u) { kn_set(2u * j + 2u, x, sh_along(j, d, max(place.z, 1e-3)), clamp(sh_along(j, d, max(place.x, 1e-3)), s0, s1), sh_along(j, d, max(place.w, 1e-3)), s0, s1); }
    total += x;
    s0 = s1;
  }
  if (copies == 0u) { sh_total = total; }
  return vec4f(total, E);
}
@compute @workgroup_size(8, 8)
fn draw_frame(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= sh.size.xy)) { return; }
  let d = sh_dir(sh.now, vec2f(id.xy));
  let dl2 = dot(d, d);
  let near = textureLoad(in_t, id.xy, 0);
  let na = textureLoad(in_a, id.xy, 0); let nb = textureLoad(in_b, id.xy, 0);
  kn_set(0u, near.x, na.y, 0.5 * (na.w + nb.x), nb.z, na.x, max(nb.w, na.x));
  var seen: vec4f;
  if (sh_covered(d, 0u)) {
    seen = sh_behind(d, dl2, near, 0u);
    let old = bitcast<f32>(sh.first.w);
    if (old > 0.0 && sh_covered(d, 16u)) {
      let x = sh_behind(d, dl2, near, 16u);
      let kv = sh_kv();
      seen = vec4f(-log(max(mix(exp(-kv * seen.x), exp(-kv * x.x), old), 1e-30)) / kv, mix(seen.yzw, x.yzw, old));
    }
  } else {
    // What lies behind the near part was marched for this ray alone.
    let kv = sh_kv();
    var E = vec3f(0.0); var T = 0.0; var m = 1e-30; var ends = vec3f(0.0);
    for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
      let q = clamp(vec2i(id.xy) + vec2i(i, j), vec2i(0), vec2i(sh.size.xy) - 1);
      let w = f32(2 - abs(i)) * f32(2 - abs(j)) / 16.0; let x = textureLoad(fill_t, q, 0);
      E += w * x.yzw; T += w * exp(-kv * x.x); m += w * x.x; let fa = textureLoad(fill_a, q, 0); let fb = textureLoad(fill_b, q, 0); ends += w * x.x * vec3f(fa.y, 0.5 * (fa.w + fb.x), fb.z);
    } }
    let x = -log(max(T, 1e-30)) / kv; ends /= m;
    kn_set(2u * sh.size.z, x, ends.x, ends.y, ends.z, 0.0, 1e9);
    sh_total = near.x + x;
    seen = vec4f(sh_total, near.yzw + exp(-sh.k_ext.xyz * near.x) * E);
  }
  let total = sh_total;
  let n = sh.size.z;
  let first = sh.first.x;
  // Depths at even steps of the column, for the light of stars in the dust.
  var a = vec4f(0.0); var b = vec4f(0.0);
  if (total > 0.0) {
    var acc = 0.0; var q = 0u; var last = 0.0;
    for (var j = 0u; j < 2u * n + 2u && q < 8u; j++) {
      if (j > 1u && j < 2u * first + 2u) { continue; }
      let t = kn_tau[j];
      if (t <= 0.0) { continue; }
      while (q < 8u && total * f32(q) / 7.0 <= acc + t) {
        let v = mix(kn_lo[j], kn_hi[j], clamp((total * f32(q) / 7.0 - acc) / t, 0.0, 1.0));
        if (q < 4u) { a[q] = v; } else { b[q - 4u] = v; }
        q += 1u;
      }
      acc += t; last = kn_hi[j];
    }
    while (q < 8u) { if (q < 4u) { a[q] = last; } else { b[q - 4u] = last; } q += 1u; }
  }
  textureStore(out_a, id.xy, a);
  textureStore(out_b, id.xy, b);
  textureStore(out_t, id.xy, seen);
}
