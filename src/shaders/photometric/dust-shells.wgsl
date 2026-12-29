// Pages inside a galaxy (photometric/volume/shells.ts): depth shells, stored
// by direction for one camera. The split kernels march each shell with nothing
// in front of it (dust-volume-march.wgsl, u_acc.range), `pack_main` averages
// and packs it, `cover` marks the rays of a frame the page does not hold, and
// `tile_main` sums up its tiles for the search, and `draw_frame` draws a frame: the near part marched now, then the shells behind it,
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
  size: vec4u,            // the frame's half-resolution size, shells
  first: vec4u,           // x the first shell read (what is nearer is marched), y a bit a shell: which of its two layers is read, z 1: the shells hold every ray
  rows: vec4u,            // pack: first row, rows, shell, words of one row of the buffer; tiles: first row, rows, layer, rows of the copy; draw: 1 for the cubic, depths tried for concentrated light
  layer: vec4f,           // the host disc's normal, and how far above its plane the frame's eye is
  tall: vec4f,            // rms heights of its dust and of its stars; 0: copies are drawn as they are
  shells: array<Shell, 8>,
}
@group(0) @binding(0) var<uniform> sh: ShellU;
@group(0) @binding(1) var in_a: texture_2d<f32>;   // knots, column and light, as the march writes them
@group(0) @binding(2) var in_b: texture_2d<f32>;
@group(0) @binding(3) var in_t: texture_2d<f32>;
@group(0) @binding(4) var in_d: texture_2d<f32>;
@group(0) @binding(5) var<storage, read_write> out_words: array<u32>;

// #import ./dust-knots.wgsl
// Of a column's eight knots the value where `part` of it lies in front.
fn sh_knot(a: vec4f, b: vec4f, total: f32, part: f32) -> f32 {
  var k = array<f32, 8>(a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w);
  let ratio = dv_knot_ratio(total); let goal = part * total;
  for (var q = 1u; q < 7u; q++) {
    let hi = dv_knot(ratio, q);
    if (hi >= goal) { let lo = dv_knot(ratio, q - 1u); return mix(k[q - 1u], k[q], clamp((goal - lo) / max(hi - lo, 1e-12), 0.0, 1.0)); }
  }
  let lo = dv_knot(ratio, 6u);
  return mix(k[6], k[7], clamp((goal - lo) / max(total - lo, 1e-12), 0.0, 1.0));
}
// Its middle, first and last seventh.
fn sh_places(a: vec4f, b: vec4f, total: f32) -> vec3f { return vec3f(sh_knot(a, b, total, 0.5), sh_knot(a, b, total, 1.0 / 7.0), sh_knot(a, b, total, 6.0 / 7.0)); }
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
override SH_TENT: f32 = 2.0; // the middle ray's weight across, against 1 for each of its neighbours
fn sh_pack(c: vec2i, dims: vec2u) -> Packed {
  let kv = sh_kv();
  var E = vec3f(0.0); var T = 0.0; var m = vec4f(0.0); var l = vec2f(0.0); var all_light = 0.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let q = clamp(c + vec2i(i, j), vec2i(0), vec2i(dims) - 1);
    let w = select(1.0, SH_TENT, i == 0) * select(1.0, SH_TENT, j == 0) / ((SH_TENT + 2.0) * (SH_TENT + 2.0));
    let t = textureLoad(in_t, q, 0);
    let tr = exp(-kv * t.x);
    E += w * t.yzw; T += w * tr;
    // Depths are averaged as inverse distances, as parallax goes. The middle is the half-way point of the column, not its mean: of two
    // clouds the larger then keeps its place, where the mean puts neither in its own.
    if (t.x > 0.0) {
      let a = 1.0 / max(textureLoad(in_a, q, 0), vec4f(1e-9)); let b = 1.0 / max(textureLoad(in_b, q, 0), vec4f(1e-9));
      m += w * (1.0 - tr) * vec4f(sh_places(a, b, t.x), 1.0);
    }
  } }
  // A nebula is one thing and moves as one: its distance is asked of the texels around, four to each side.
  for (var j = -2; j <= 2; j++) { for (var i = -2; i <= 2; i++) {
    let g = textureLoad(in_d, clamp(c + 2 * vec2i(i, j), vec2i(0), vec2i(dims) - 1), 0);
    let v = f32(3 - abs(i)) * f32(3 - abs(j));
    if (g.y > 0.0) { l += v * g.y * vec2f(1.0 / max(g.x, 1e-9), 1.0); }
    all_light += v * g.z;
  } }
  let dl = length(sh_dir(sh.shells[sh.rows.z].cam, vec2f(c)));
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
  let dims = sh.size.xy;
  if (2u * id.x >= dims.x || id.y >= sh.rows.y) { return; }
  let c = vec2i(vec2u(2u * id.x, sh.rows.x + id.y));
  let a = sh_pack(c, dims); let b = sh_pack(c + vec2i(1, 0), dims);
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
@group(1) @binding(3) var t_tiles: texture_2d_array<u32>;
@group(1) @binding(4) var out_tiles: texture_storage_2d_array<r32uint, write>;
@group(1) @binding(6) var s_shell: sampler;
@group(1) @binding(7) var out_a: texture_storage_2d<rgba32float, write>;
@group(1) @binding(8) var out_b: texture_storage_2d<rgba32float, write>;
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

// Position in shell j, 0 to 1, of a direction from its eye; z <= 0 behind it.
fn sh_uv(j: u32, p: vec3f) -> vec3f {
  let z = -dot(p, sh.shells[j].cam.r2.xyz);
  let a = vec2f(sh.shells[j].cam.r0.w, sh.shells[j].cam.r1.w) + sh.shells[j].cam.r2.w * vec2f(dot(p, sh.shells[j].cam.r0.xyz), dot(p, sh.shells[j].cam.r1.xyz)) / max(z, 1e-9);
  return vec3f(0.5 * a / vec2f(sh.size.xy), z);
}
fn sh_front(j: u32, d: vec3f) -> f32 { return sh_exit(sh.shells[j].eye.xyz, d, sh.shells[j].eye.w); }
fn sh_covered(d: vec3f) -> bool {
  if (sh.first.z == 1u) { return true; }
  let e = 2.0 / vec2f(sh.size.xy);
  for (var j = sh.first.x; j < sh.size.z; j++) {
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
  for (var i = 0u; i < 4u; i++) { ok = ok && sh_covered(sh_dir(sh.now, vec2f(id.xy) + 2.0 * vec2f(f32(i & 1u), f32(i >> 1u)) - 1.0)); }
  textureStore(out_t, id.xy, vec4f(select(-1.0, 0.0, ok), 0.0, 0.0, 0.0));
}

fn sh_layer(j: u32) -> i32 { return i32(2u * j + ((sh.first.y >> j) & 1u)); }
fn sh_dust(j: u32, uv: vec2f) -> f32 { return textureSampleLevel(t_dust, s_shell, uv, sh_layer(j), 0.0).x; }
// Inverse distances, 1 at the shell's inner radius: the middle of the dust, the light, the dust's first and last seventh.
fn sh_depth(j: u32, uv: vec2f) -> vec4f { return textureSampleLevel(t_depth, s_shell, uv, sh_layer(j), 0.0); }
fn sh_light(j: u32, uv: vec2f) -> vec3f { return textureSampleLevel(t_light, s_shell, uv, sh_layer(j), 0.0).xyz; }

// What a tile of 8 x 8 texels of a copy holds, so that most rays need no search. Low half: the least and most distance (inverse, 8 bits each) of its dust and
// the texels a filtered read adds; high half, flags: there is dust, the cubic would show nothing a filtered read does not, there is a nebula.
const TL_DUST: u32 = 1u; const TL_PLAIN: u32 = 2u; const TL_NEB: u32 = 4u;
const TL_SHOWS: f32 = 0.002; // share of the light that may change
var<workgroup> tl: array<vec4f, 144>; // light of the three bands less what the dust takes of it, dust
@compute @workgroup_size(8, 8)
fn tile_main(@builtin(workgroup_id) id: vec3u, @builtin(local_invocation_index) li: u32) {
  let layer = i32(sh.rows.z); let c = vec2u(id.x, sh.rows.x + id.y); let base = vec2i(c * 8u) - 2;
  let last = vec2i(vec2u(sh.size.x, sh.rows.w)) - 1;
  for (var n = li; n < 144u; n += 64u) {
    let q = clamp(base + vec2i(vec2u(n % 12u, n / 12u)), vec2i(0), last); tl[n] = vec4f(textureLoad(t_light, q, layer, 0).xyz, textureLoad(t_dust, q, layer, 0).x);
  }
  workgroupBarrier();
  if (li != 0u) { return; }
  let k = max(sh.k_ext.x, max(sh.k_ext.y, sh.k_ext.z));
  var d = vec2u(255u, 0u); var neb = false; var dust = false; var plain = true;
  for (var y = 1u; y < 11u; y++) { for (var x = 1u; x < 11u; x++) {
    let v = textureLoad(t_depth, clamp(base + vec2i(vec2u(x, y)), vec2i(0), last), layer, 0).xy; let z = u32(round(255.0 * v.x)); let b = u32(round(255.0 * v.y));
    d = vec2u(min(d.x, z), max(d.y, z));
    neb = neb || (b & 1u) == 1u;
  } }
  // Half-way between two texels the cubic is a sixteenth of (b + c - a - d) away from the straight line, and nowhere more, for each direction.
  for (var y = 0u; y < 12u; y++) { for (var x = 0u; x < 9u; x++) {
    let i = 12u * y + x; let j = 12u * x + y;
    let a = abs(tl[i + 1u] + tl[i + 2u] - tl[i] - tl[i + 3u]) / 16.0; let b = abs(tl[j + 12u] + tl[j + 24u] - tl[j] - tl[j + 36u]) / 16.0;
    plain = plain && all(a.xyz + b.xyz <= TL_SHOWS * (tl[i + 1u].xyz + tl[j + 12u].xyz)) && k * max(a.w, b.w) <= 0.5 * TL_SHOWS;
    dust = dust || tl[i].w > 0.0 || tl[i + 3u].w > 0.0;
  } }
  textureStore(out_tiles, c, layer, vec4u(d.x | (d.y << 8u) | ((select(0u, TL_DUST, dust) | select(0u, TL_PLAIN, plain) | select(0u, TL_NEB, neb)) << 16u), 0u, 0u, 0u));
}

// A copy's texels at `uv` through the Catmull-Rom cubic, in five filtered reads: a bilinear read of a picture that has moved by
// part of a texel blurs it.
struct Taps { uv: array<vec2f, 5>, w: array<f32, 5> }
fn sh_taps(j: u32, uv: vec2f) -> Taps {
  let size = vec2f(sh.size.xy);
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
var<private> kn_tau: array<f32, 18>;
var<private> kn_lo: array<f32, 18>;
var<private> kn_hi: array<f32, 18>;
// Dust x with its middle at `mid`, a seventh before `a` and a seventh past `b`.
fn kn_set(i: u32, x: f32, a: f32, mid: f32, b: f32, s0: f32, s1: f32) {
  kn_tau[i] = 0.5 * x; kn_tau[i + 1u] = 0.5 * x;
  kn_lo[i] = clamp(mid - 1.4 * max(mid - a, 0.0), s0, s1); kn_hi[i] = mid;
  kn_lo[i + 1u] = mid; kn_hi[i + 1u] = clamp(mid + 1.4 * max(b - mid, 0.0), s0, s1);
}
const SH_DARK: f32 = 1.0 / 1024.0; // share of the light behind that still counts
var<private> sh_total: f32; // column of the copies read, for the depths below
// How far along the frame's ray it is as far from the copy's eye as `place` says, which is 1 at the shell's inner radius.
fn sh_along(j: u32, d: vec3f, place: f32) -> f32 { return sh_exit(sh.shells[j].eye.xyz, d, sh.shells[j].eye.w / place); }
fn sh_at(j: u32, d: vec3f, s: f32) -> vec2f { return sh_uv(j, sh.shells[j].eye.xyz + d * s).xy; }
// Of one texel the distance of its light, and 1 where that is a nebula's own: between a nebula and what lies round it a filtered read
// finds every distance there is not. That it is a nebula has to be told: dust may lie just as far.
fn sh_texel(j: u32, uv: vec2f) -> vec2f {
  let c = vec2i(clamp(uv * vec2f(sh.size.xy), vec2f(0.0), vec2f(sh.size.xy) - 1.0));
  let y = textureLoad(t_depth, c, sh_layer(j), 0).y;
  let b = u32(round(255.0 * y));
  return vec2f(f32(b >> 1u) / 127.0, f32(b & 1u));
}
struct Found { dust: vec2f, light: vec2f, s: f32, place: vec4f, own: bool } // own: the light is a nebula's own
// Where on their way through a shell the rays of a group may meet its dust, from the tiles they pass: 48 lanes try a stretch of a shell each, twice.
// In a stretch where every distance stored is farther than its far end no ray meets the dust, and one where every distance is nearer than that end is the last.
var<workgroup> gr: array<vec4f, 8>;    // nearest and farthest inverse distance, least of all rays, texels the content moves by over a change of 1
var<workgroup> gf: array<u32, 8>;      // flags all tiles share (TL_), TL_NEB where one has a nebula
var<workgroup> gt: array<vec2f, 64>;   // of a stretch: least and most distance stored
var<workgroup> gq: array<u32, 64>;
const STRETCHES: u32 = 8u;
fn sh_least(j: u32, d: vec3f) -> f32 {
  let s0 = sh_front(j, d); var s1 = s0 + 14.0 * sh.shells[j].eye.w; if (j + 1u < sh.size.z) { s1 = max(sh_front(j + 1u, d), s0); }
  return max(sh.shells[j].eye.w / max(s1 * length(d), 1e-9), 0.15);
}
fn sh_group(corner: vec2u, li: u32) {
  let i = li % STRETCHES; let j = li / STRETCHES; let on = j >= sh.first.x && j < sh.size.z;
  var ds: array<vec3f, 4>; for (var c = 0u; c < 4u; c++) { ds[c] = sh_dir(sh.now, vec2f(corner + 7u * vec2u(c & 1u, c >> 1u))); }
  if (on && i == 0u) {
    let c = sh.shells[j];
    let least = min(min(sh_least(j, ds[0]), sh_least(j, ds[1])), min(sh_least(j, ds[2]), sh_least(j, ds[3])));
    gr[j] = vec4f(1.0, least, least, length(c.eye.xyz) / c.eye.w * 0.5 * c.cam.r2.w);
    gf[j] = TL_DUST | TL_PLAIN;
  }
  workgroupBarrier();
  for (var step = 0u; step < 2u; step++) {
    if (on) {
      let r = gr[j].xy; let v0 = mix(r.x, r.y, f32(i) / f32(STRETCHES)); let v1 = mix(r.x, r.y, f32(i + 1u) / f32(STRETCHES));
      var lo = vec2f(1e9); var hi = vec2f(-1e9);
      for (var c = 0u; c < 8u; c++) { let u = sh_at(j, ds[c & 3u], sh_along(j, ds[c & 3u], select(v0, v1, c > 3u))); lo = min(lo, u); hi = max(hi, u); }
      let size = vec2f(sh.size.xy); let most = vec2i((sh.size.xy + 7u) / 8u) - 1;
      let a = clamp(vec2i(floor((lo * size - 1.0) / 8.0)), vec2i(0), most); let b = clamp(vec2i(floor((hi * size + 1.0) / 8.0)), a, most);
      var z = vec2u(255u, 0u); var all_f = TL_PLAIN; var any_f = 0u; let layer = sh_layer(j);
      for (var y = a.y; y <= b.y; y++) { for (var x = a.x; x <= b.x; x++) {
        let w = textureLoad(t_tiles, vec2i(x, y), layer, 0).x; let t = vec2u(w & 0xFFFFu, w >> 16u);
        z = vec2u(min(z.x, t.x & 255u), max(z.y, t.x >> 8u)); any_f |= t.y; all_f &= t.y;
      } }
      gt[li] = vec2f(z) / 255.0; gq[li] = all_f | (any_f & (TL_DUST | TL_NEB));
    }
    workgroupBarrier();
    if (on && i == 0u) {
      let r = gr[j].xy; var near = r.y; var far = r.y; var met = false; var open = true; var f = TL_PLAIN; var neb = false; var z = vec2f(1.0, 0.0);
      for (var n = 0u; n < STRETCHES; n++) {
        let t = gt[li + n]; let end = mix(r.x, r.y, f32(n + 1u) / f32(STRETCHES));
        neb = neb || (gq[li + n] & TL_NEB) != 0u;
        f = (f & (gq[li + n] | TL_DUST)) | (gq[li + n] & TL_DUST);
        if (open && t.y >= end) { if (!met) { met = true; near = mix(r.x, r.y, f32(n) / f32(STRETCHES)); } if (t.x >= end) { far = end; open = false; } }
        if (met && (open || far == end)) { z = vec2f(min(z.x, t.x), max(z.y, t.y)); }
      }
      // The surface itself is no nearer than the nearest distance stored there and no farther than the farthest (rounded to 8 bits).
      if (met) { near = clamp(z.y + 0.002, far, near); far = clamp(z.x - 0.002, far, near); }
      gr[j] = vec4f(near, far, gr[j].zw);
      // Without a nebula only the last stretch is read.
      if (step == 0u) { gf[j] = f | select(0u, TL_NEB, neb); } else if ((gf[j] & TL_NEB) == 0u) { gf[j] = f; }
    }
    workgroupBarrier();
  }
}
// Where the dust and the light seen along the ray are stored.
// Dust: the first distance at which the ray passes through what is stored, taken as one surface without gaps, for a near cloud hides what lies behind it.
// Following stored distances from one guess instead, a ray next to the cloud's edge may end on either side of it, and draws the edge twice
// or leaves a crack in it. What came out from behind the edge was not stored: there the surface joins both sides, and the texels between them are drawn wide.
// Light lies where its dust does, but a nebula has a distance of its own: one is kept that the texel found there, a whole one, confirms.
fn sh_find(j: u32, d: vec3f, s0: f32, s1: f32) -> Found {
  let r = gr[j]; let far = r.w; var ends = r.xy; var gaps = vec2f(0.0); var f: Found;
  for (var k = 0; k < 5; k++) {
    // Half-way at first, then straight between two known gaps, then by halves, as at an edge the surface leaps.
    let v = select(0.5 * (ends.x + ends.y), mix(ends.x, ends.y, gaps.x / min(gaps.x - gaps.y, -1e-9)), k < 3 && gaps.x < 0.0 && gaps.y > 0.0);
    f.s = clamp(sh_along(j, d, v), s0, s1); f.dust = sh_at(j, d, f.s); f.place = sh_depth(j, f.dust);
    let past = f.place.x - v;
    if (far * min(abs(past), ends.x - ends.y) < 0.25) { break; }
    if (past >= 0.0) { ends.y = v; gaps.y = past; } else { ends.x = v; gaps.x = past; }
  }
  f.light = f.dust;
  if ((gf[j] & TL_NEB) == 0u) { return f; }
  let tries = min(sh.rows.y, 8u); let least = r.z; let gap = far * (1.0 - least) / f32(max(tries, 1u));
  if (tries == 0u || far * (1.0 - least) < 1.0) { return f; }
  var at: array<vec4f, 8>; // where each distance is stored, the distance, whether that texel is clear of nebulae
  var hit = vec2f(1e9, 0.0);
  for (var i = 0u; i < tries; i++) {
    let v = mix(1.0, least, (f32(i) + 0.5) / f32(tries));
    let u = sh_at(j, d, clamp(sh_along(j, d, v), s0, s1)); let q = sh_texel(j, u);
    at[i] = vec4f(u, v, 1.0 - q.y);
    if (q.y > 0.0) { let e = far * abs(q.x - v); if (e < hit.x) { hit = vec2f(e, q.x); } }
  }
  var beside = vec3f(0.0);
  if (hit.x < gap) {
    let u = sh_at(j, d, clamp(sh_along(j, d, hit.y), s0, s1)); let q = sh_texel(j, u);
    if (q.y > 0.0 && far * abs(q.x - hit.y) < 3.0) { f.light = u; f.own = true; return f; }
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
// Way through a flat layer of rms height h, each part of it counted by how dense the layer is there against its middle (sech^2, as the
// dust's is): of `len` from height z on, rising `up` for each length.
fn sh_slab(z: f32, up: f32, len: f32, h: f32) -> f32 {
  let k = 0.906899682 / h; let a = clamp(k * z, -40.0, 40.0); let b = clamp(k * (z + up * len), -40.0, 40.0);
  if (abs(b - a) < 0.02) { let c = cosh(0.5 * (a + b)); return len / (c * c); }
  return sinh(b - a) / (cosh(a) * cosh(b) * k * up); // tanh b - tanh a, exact also far above the layer
}
// One way through a layer against another. Where both are next to nothing, far from the layer, it is 1; and never more than twice or less than half.
fn sh_ratio(here: f32, there: f32, h: f32) -> f32 { return clamp((here + 0.02 * h) / (there + 0.02 * h), 0.5, 2.0); }
// A copy's ray to the place that is seen crosses the disc's layers at another slant than the frame's ray does: from farther behind it runs
// longer through them and is darker, from ahead shorter. So the mean light would drift as the eye moves and leap when a new copy is shown.
// How much longer the frame's way through the shell is, in the smooth layers of dust and of stars.
fn sh_slant(j: u32, d: vec3f, s0: f32, s1: f32, s: f32) -> vec2f {
  let c = sh.shells[j]; let n = sh.layer.xyz; let L = length(d);
  let to = c.eye.xyz + d * s; let u = to / max(length(to), 1e-12);
  var end = 15.0 * c.eye.w; if (j + 1u < sh.size.z) { end = max(sh_exit(sh.shells[j + 1u].eye.xyz - c.eye.xyz, u, sh.shells[j + 1u].eye.w), c.eye.w); }
  let z = sh.layer.w - dot(c.eye.xyz, n); let up = dot(u, n); let rise = dot(d, n) / L;
  var q = vec2f(1.0);
  for (var i = 0u; i < 2u; i++) {
    let here = sh_slab(sh.layer.w + rise * L * s0, rise, L * (s1 - s0), sh.tall[i]);
    let there = sh_slab(z + up * c.eye.w, up, end - c.eye.w, sh.tall[i]);
    q[i] = sh_ratio(here, there, sh.tall[i]);
  }
  return q;
}
// Share of a layer's light that its own dust, spread evenly through it, lets out.
fn sh_out(t: vec3f) -> vec3f { return select((1.0 - exp(-t)) / max(t, vec3f(1e-3)), 1.0 - 0.5 * t, t < vec3f(1e-3)); }
// Column and light of the near part and the shells behind it.
fn sh_behind(d: vec3f, dl2: f32, near: vec4f) -> vec4f {
  let k = sh.k_ext.xyz;
  let unit = sh.k_ext.w / (SH_LIGHT * dl2 * sqrt(dl2));
  var E = near.yzw;
  var tr = exp(-k * near.x);
  var total = near.x;
  var s0 = sh_front(sh.first.x, d);
  for (var j = sh.first.x; j < sh.size.z; j++) {
    // Dust this thick hides the rest.
    if (max(tr.x, max(tr.y, tr.z)) < SH_DARK) { break; }
    // The join belongs to the shell behind: this one was marched up to it.
    var s1 = s0 + 14.0 * sh.shells[j].eye.w; // the last runs to infinity: its content is looked for up to here
    if (j + 1u < sh.size.z) { s1 = max(sh_front(j + 1u, d), s0); }
    let f = sh_find(j, d, s0, s1); let dusty = (gf[j] & TL_DUST) != 0u;
    var x = 0.0; var light = vec3f(0.0);
    if (sh.rows.x == 0u || (gf[j] & TL_PLAIN) != 0u) { if (dusty) { x = sh_dust(j, f.dust); } light = sh_light(j, f.light); }
    else {
      if (dusty) { let q = sh_taps(j, f.dust); for (var i = 0; i < 5; i++) { x += q.w[i] * sh_dust(j, q.uv[i]); } }
      let q = sh_taps(j, f.light); for (var i = 0; i < 5; i++) { light += q.w[i] * sh_light(j, q.uv[i]); }
    }
    x = max(x, 0.0); light = max(light, vec3f(0.0));
    if (sh.tall.x > 0.0) {
      let q = sh_slant(j, d, s0, s1, f.s); let was = x; x *= q.x;
      if (!f.own) { light *= q.y * sh_out(k * x) / sh_out(k * was); }
    }
    E += tr * light * unit;
    tr *= exp(-k * x);
    // The middle as stored, not where the search stopped: it stops once the texel is right, and that says little of the distance when the eye has hardly moved.
    let mid = clamp(sh_along(j, d, max(f.place.x, 1e-3)), s0, s1);
    kn_set(2u * j + 2u, x, sh_along(j, d, max(f.place.z, 1e-3)), mid, sh_along(j, d, max(f.place.w, 1e-3)), s0, s1);
    total += x;
    s0 = s1;
  }
  sh_total = total;
  return vec4f(total, E);
}
@compute @workgroup_size(8, 8)
fn draw_frame(@builtin(global_invocation_id) id: vec3u, @builtin(workgroup_id) wid: vec3u, @builtin(local_invocation_index) li: u32) {
  sh_group(wid.xy * 8u, li);
  if (any(id.xy >= sh.size.xy)) { return; }
  let d = sh_dir(sh.now, vec2f(id.xy));
  let dl2 = dot(d, d);
  let near = textureLoad(in_t, id.xy, 0);
  let na = textureLoad(in_a, id.xy, 0); let nb = textureLoad(in_b, id.xy, 0);
  let live = sh_places(na, nb, near.x);
  kn_set(0u, near.x, live.y, live.x, live.z, na.x, max(nb.w, na.x));
  var seen: vec4f;
  if (sh_covered(d)) {
    seen = sh_behind(d, dl2, near);
  } else {
    // What lies behind the near part was marched for this ray alone.
    let kv = sh_kv();
    var E = vec3f(0.0); var T = 0.0; var m = 1e-30; var ends = vec3f(0.0);
    for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
      let q = clamp(vec2i(id.xy) + vec2i(i, j), vec2i(0), vec2i(sh.size.xy) - 1);
      let w = f32(2 - abs(i)) * f32(2 - abs(j)) / 16.0; let x = textureLoad(fill_t, q, 0);
      E += w * x.yzw; T += w * exp(-kv * x.x); m += w * x.x; let fa = textureLoad(fill_a, q, 0); let fb = textureLoad(fill_b, q, 0); ends += w * x.x * sh_places(fa, fb, x.x).yxz;
    } }
    let x = -log(max(T, 1e-30)) / kv; ends /= m;
    kn_set(2u * sh.size.z, x, ends.x, ends.y, ends.z, 0.0, 1e9);
    sh_total = near.x + x;
    seen = vec4f(sh_total, near.yzw + exp(-sh.k_ext.xyz * near.x) * E);
  }
  let total = sh_total;
  let n = sh.size.z;
  let first = sh.first.x;
  // Depths at the knots of the column (dv_knot), for the light of stars in the dust.
  var a = vec4f(0.0); var b = vec4f(0.0);
  if (total > 0.0) {
    var acc = 0.0; var q = 0u; var last = 0.0; let ratio = dv_knot_ratio(total);
    for (var j = 0u; j < 2u * n + 2u && q < 8u; j++) {
      if (j > 1u && j < 2u * first + 2u) { continue; }
      let t = kn_tau[j];
      if (t <= 0.0) { continue; }
      while (q < 8u && dv_knot(ratio, q) <= acc + t) {
        let v = mix(kn_lo[j], kn_hi[j], clamp((dv_knot(ratio, q) - acc) / t, 0.0, 1.0));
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
