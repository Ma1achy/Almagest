// The moving sea: tiles of waves, each a Fourier sum in its own range of sizes, read as three turned and shifted patches so that no repeat shows
// (docs of cloud/planet-ocean, field.ts). Metres, in a flat frame under the camera; the curve of the planet is added at the end.
struct SeaBand { L: f32, k0: f32, S: f32, quick: f32, up: f32, side: f32, swell: f32, seed: u32 }   // swell: direction, or -99 for wind waves
struct Sea {
  eye: vec4f,                    // height; pixel size rad; planet radius m; time
  f: vec4f, r: vec4f, u: vec4f,  // camera axes; w: width, height, columns, rows of the mesh
  star: vec4f,                   // toward the star; angular radius
  sun: vec4f, sky: vec4f,        // light on a level sea; w: mean share through cloud, refractive index
  water: vec4f, soak: vec4f, bubble: vec4f,   // reflectance of deep water; w: Hs. absorption per m; w: share of variance along the wind. with bubbles; w: depth
  foam: vec4f,                   // rms stretch, streaks 0..1, wind direction, on
  num: vec4f,                    // bands, tile side, wind levels, foam levels
  more: vec4f,                   // haze reach m, liquid g, surface tension, choppiness
  wind: array<vec4f, 4>,         // centre x, y, half width; in the first: bands that make foam
  froth: array<vec4f, 4>,        // the same for the foam maps
  band: array<SeaBand, 8>,
}
@group(0) @binding(0) var<uniform> W: Sea;
@group(0) @binding(1) var s_clamp: sampler;
@group(0) @binding(2) var s_tile: sampler;                    // repeating, anisotropic
@group(0) @binding(3) var t_wind: texture_2d_array<f32>;      // two layers a level: slow wind, gusty wind, film, -; direction x, y
@group(0) @binding(4) var<storage, read> tab: array<f32>;     // strength by wind of every band (161 each, halves of m/s), then the variance finer than all tiles
const PI = 3.14159265;
struct Wind { U: f32, G: f32, film: f32, dir: vec2f }
fn wind_at(x: vec2f) -> Wind {
  var a = vec4f(0.0); var b = vec2f(0.0); var left = 1.0; let n = u32(W.num.z);
  for (var q = 0u; q < n; q++) { let l = W.wind[q]; let p = (x - l.xy) / l.z; let e = max(abs(p.x), abs(p.y)); let last = q == n - 1u; if (e > 0.98 && !last) { continue; } let k = select(left * smoothstep(0.96, 0.75, e), left, last); if (k <= 0.0) { continue; }
    let uv = p * 0.5 + 0.5; a += k * textureSampleLevel(t_wind, s_clamp, uv, 2u * q, 0.0); b += k * textureSampleLevel(t_wind, s_clamp, uv, 2u * q + 1u, 0.0).xy; left -= k; if (left < 0.01) { break; } }
  return Wind(a.x, a.y, a.z, b);
}
fn table(row: u32, u: f32) -> f32 { let x = clamp(u * 2.0, 0.0, 159.999); let i = u32(x); let o = row * 161u + i; return mix(tab[o], tab[o + 1u], x - f32(i)); }
fn gain(i: u32, w: Wind) -> f32 { let b = W.band[i]; if (b.swell > -50.0) { return 1.0; } return table(i, mix(w.U, w.G, b.quick)) * (1.0 - 0.75 * w.film * b.quick); }
fn mixbits(x: i32, y: i32, z: u32, w: u32) -> u32 { var h = bitcast<u32>(x) * 0x8da6b343u + bitcast<u32>(y) * 0xd8163841u + z * 0xcb1ab31fu + w * 0x165667b1u; h = (h ^ (h >> 15u)) * 0x2c1b3c6du; h = (h ^ (h >> 12u)) * 0x297a2d39u; return h ^ (h >> 15u); }
/// Gradient noise of unit spread.
fn noise2(p: vec2f, s: u32) -> f32 { let c = floor(p); let f = p - c; let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); let i = vec2i(c); var v: array<f32, 4>; for (var k = 0; k < 4; k++) { let o = vec2i(k & 1, k >> 1); let h = mixbits(i.x + o.x, i.y + o.y, s, 11u); let a = f32(h & 1023u) * 0.0061359; v[k] = dot(vec2f(cos(a), sin(a)), f - vec2f(o)); } return 4.638 * mix(mix(v[0], v[1], w.x), mix(v[2], v[3], w.x), w.y); }
struct Tri { at: array<vec2f, 3>, w: vec3f, cell: array<vec2i, 3> }
/// Three corners of the triangle lattice around a place; weights whose squares sum to one keep the variance.
fn corners(S: f32, x: vec2f) -> Tri {
  let v = x.y / (S * 0.8660254); let u = x.x / S - 0.5 * v; let i = floor(vec2f(u, v)); let f = vec2f(u, v) - i; let up = f.x + f.y < 1.0; var t: Tri; let c = vec2i(i);
  if (up) { t.cell = array(c, c + vec2i(1, 0), c + vec2i(0, 1)); t.w = vec3f(1.0 - f.x - f.y, f.x, f.y); } else { t.cell = array(c + vec2i(1, 1), c + vec2i(0, 1), c + vec2i(1, 0)); t.w = vec3f(f.x + f.y - 1.0, 1.0 - f.x, 1.0 - f.y); }
  t.w = t.w * t.w * (3.0 - 2.0 * t.w); t.w /= length(t.w);
  for (var k = 0; k < 3; k++) { let q = vec2f(t.cell[k]); t.at[k] = x - vec2f((q.x + 0.5 * q.y) * S, q.y * S * 0.8660254); } return t;
}
