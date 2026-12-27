// Night vision (engine/camera/senses/night/palette.ts): the picture's light as single electrons, and the phosphor or the screen that shows them. Entry points share one set of bindings.
struct Night {
  size: vec2f, shrink: f32, packs: f32,
  frees: vec3f, read: f32,         // electrons a picture from 1 nMgy; noise at reading, electrons
  field: vec4f,                    // middle and half width of the round picture, radius of the halo, pixels
  tint: vec3f, most: f32,          // light of the phosphor; the highest gain, levels an electron
  picture: u32, cell: f32, halo: f32, camcorder: f32,
  arcsec2: f32, stop: f32, key: f32, spare: f32,
}
@group(0) @binding(0) var<uniform> night: Night;
@group(0) @binding(1) var<storage, read> flux: array<vec4f>;
@group(0) @binding(2) var<storage, read> metered: array<f32>;
@group(0) @binding(3) var coarse_out: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var coarse: texture_2d<f32>;
@group(0) @binding(5) var smooth_: sampler;

fn unpacked(w: u32) -> vec3f {
  let scale = bitcast<f32>((((w >> 24u) & 127u) + 69u) << 23u);
  return vec3f(f32((w >> 16u) & 255u), 0.5 * f32(((w >> 8u) & 255u) | (((w >> 31u) & 1u) << 8u)), f32(w & 255u)) * scale;
}
// Electrons that the light of a pixel frees in one picture.
fn freed(p: vec2u) -> f32 {
  let i = p.y * u32(night.size.x) + p.x;
  if (night.packs > 0.5) { return dot(unpacked(bitcast<u32>(flux[i >> 2u][i & 3u])), night.frees); }
  return dot(max(flux[i].xyz, vec3f(0.0)), night.frees);
}
@compute @workgroup_size(8, 8) fn night_shrink(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(coarse_out))) { return; }
  let k = u32(night.shrink);
  let last = vec2u(night.size) - 1u;
  var sum = 0.0;
  for (var y = 0u; y < k; y++) { for (var x = 0u; x < k; x++) { sum += freed(min(id.xy * k + vec2u(x, y), last)); } }
  textureStore(coarse_out, id.xy, vec4f(min(sum / f32(k * k), 6e4), 0.0, 0.0, 0.0));
}

fn shown(x: f32) -> f32 { return 1.0 - exp(-max(x, 0.0)); }
// The gain that brings the mean of what the tube shows to its key, no higher than it goes. A channel that is full counts as full and no more, so a lamp pulls the gain down without blinding the rest.
// From the bins of the light meter's last reading, moved by how far the exposure has followed it.
fn gain_now() -> f32 {
  let follows = select(1.0, metered[6] / metered[14], metered[14] > 0.0 && metered[6] > 0.0);
  let one = night.arcsec2 * night.cell * night.cell * (night.frees.x + night.frees.y + night.frees.z) * follows;
  var all = 1e-9;
  for (var i = 0u; i < 64u; i++) { all += metered[80u + i]; }
  var lo = -60.0;
  var hi = log2(night.most);
  for (var n = 0; n < 22; n++) {
    let mid = 0.5 * (lo + hi);
    var sum = 0.0;
    for (var i = 1u; i < 64u; i++) { sum += metered[80u + i] * shown(exp2(mid + (f32(i) - 0.5) * night.stop - 14.0) * one); }
    if (sum > night.key * all) { hi = mid; } else { lo = mid; }
  }
  return exp2(hi);
}

struct Seen { @builtin(position) at: vec4f, @location(0) @interpolate(flat) gain: f32 }
@vertex fn night_full(@builtin(vertex_index) k: u32) -> Seen {
  return Seen(vec4f(f32((k << 1u) & 2u) * 2.0 - 1.0, 1.0 - f32(k & 2u) * 2.0, 0.0, 1.0), gain_now());
}

// Two even numbers from 0 to 1 for a place and a picture (Jarzynski and Olano 2020, pcg3d).
fn chance(p: vec2u, n: u32) -> vec2f {
  var v = vec3u(p, n) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return (vec2f(v.xy >> vec2u(8u)) + 0.5) / 16777216.0;
}
fn bell(u: vec2f) -> f32 { return sqrt(-2.0 * log(u.x)) * cos(6.2831853 * u.y); }
// How many come where `mean` are due: counted one by one while they are few.
fn counted(mean: f32, u: vec2f) -> f32 {
  if (mean > 24.0) { return max(round(mean + sqrt(mean) * bell(u)), 0.0); }
  var p = exp(-mean);
  var sum = p;
  var n = 0.0;
  while (u.x > sum && n < 64.0) { n += 1.0; p *= mean / n; sum += p; }
  return n;
}
fn srgb_of(x: vec3f) -> vec3f { let v = saturate(x); return select(1.055 * pow(v, vec3f(1.0 / 2.4)) - 0.055, 12.92 * v, v < vec3f(0.0031308)); }

@fragment fn night_tone(v: Seen) -> @location(0) vec4f {
  let cell = vec2u(v.at.xy / night.cell);
  let one = night.cell * night.cell;
  if (night.camcorder > 0.5) {
    let due = textureLoad(coarse, min(cell, textureDimensions(coarse) - 1u), 0).x * one;
    let n = counted(due, chance(cell, night.picture)) + night.read * bell(chance(cell + 8192u, night.picture));
    return vec4f(srgb_of(night.tint * (0.02 + 0.98 * shown(n * v.gain))), 1.0);
  }
  let r = length(v.at.xy - night.field.xy) / night.field.z;
  if (r >= 1.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  // Electrons that the plate throws back fall in an even disc about where they struck.
  var back = 0.0;
  var parts = 0.0;
  for (var y = -3; y <= 3; y++) { for (var x = -3; x <= 3; x++) {
    let o = vec2f(f32(x), f32(y)) / 3.5;
    let w = 1.0 - smoothstep(0.86, 1.0, length(o));
    if (w <= 0.0) { continue; }
    back += w * textureSampleLevel(coarse, smooth_, (v.at.xy + o * night.field.w) / (night.shrink * vec2f(textureDimensions(coarse))), 0.0).x;
    parts += w;
  } }
  let own = freed(min(vec2u((vec2f(cell) + 0.5) * night.cell), vec2u(night.size) - 1u));
  let due = mix(own, back / parts, night.halo) * one * (1.0 - 0.3 * r * r);
  // The eye and the phosphor hold the last three pictures.
  let n = 0.5 * counted(due, chance(cell, night.picture)) + 0.3 * counted(due, chance(cell, night.picture - 1u)) + 0.2 * counted(due, chance(cell, night.picture - 2u));
  return vec4f(srgb_of(night.tint * shown(n * v.gain) * (1.0 - smoothstep(0.975, 1.0, r))), 1.0);
}
