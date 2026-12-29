// The dark growth from close by: a layer of black cells that hangs over the granules (star-life/near.h `mat_density`; life.cpp `mat_near`). The column at each place is a stored square (mat-near-bake.wgsl); the march gives it height, clumps and gaps.
// The rows below the square hold its numbers: middle, w: half width; its two sides, w: places a side, radius in Mm; two slots of keys, how far from one to the other, how far the close view has taken over.
@group(0) @binding(21) var hole_seen: texture_2d<u32>;
const NEAR_LOW = 0.5; const NEAR_HIGH = 1.55; const NEAR_DEEP = 1.25;   // Mm; the study's column, a quarter deeper than from afar
var<private> near_rows: array<vec4f, 4>;
fn near_row(i: u32) -> vec4f { let y = u32(textureDimensions(hole_seen).x); return bitcast<vec4f>(vec4u(textureLoad(hole_seen, vec2u(4u * i, y), 0).x, textureLoad(hole_seen, vec2u(4u * i + 1u, y), 0).x, textureLoad(hole_seen, vec2u(4u * i + 2u, y), 0).x, textureLoad(hole_seen, vec2u(4u * i + 3u, y), 0).x)); }
// Where a direction falls on the square, 0 to 1 each way; z: 1 well inside, 0 at its border and beyond.
fn near_where(n: vec3f) -> vec3f { let z = dot(n, near_rows[0].xyz); if (z <= 0.0) { return vec3f(0.0); } let p = vec2f(dot(n, near_rows[1].xyz), dot(n, near_rows[2].xyz)) / z / near_rows[0].w * 0.5 + 0.5; let border = min(min(p.x, p.y), min(1.0 - p.x, 1.0 - p.y)); return vec3f(p, smoothstep(0.0, 0.06, border)); }
fn near_field(p: vec2f) -> f32 {
  let N = near_rows[1].w; let q = clamp(p * N - 0.5, vec2f(0.0), vec2f(N - 1.01)); let i = vec2u(q); let f = q - floor(q); var o = vec4f(0.0); let a = 10u * u32(near_rows[3].x); let b = 10u * u32(near_rows[3].y);
  for (var k = 0u; k < 4u; k++) { let v = textureLoad(hole_seen, i + vec2u(k & 1u, k >> 1u), 0).x; o[k] = mix(f32((v >> a) & 1023u), f32((v >> b) & 1023u), near_rows[3].z); }
  return mix(mix(o.x, o.y, f.x), mix(o.z, o.w, f.x), f.y) * (5.0 / 1023.0) - 2.5;
}
// Light taken for a Mm at height h (Mm) over n. Thick mats stand higher; the underside is torn by granules pushing from below, the top trails off.
fn near_density(q: vec3f, h: f32, px: f32, tau: f32, own: u32) -> f32 {
  let H = NEAR_HIGH - NEAR_LOW; let deep = 0.30 + 0.70 * (1.0 - exp(-0.8 * tau)); let u = (h - NEAR_LOW) / (H * deep) + 0.20 * sn_fbm(q * 0.30, own + 1u, 3u, 0.6) + 0.07 * sn_noise(q * 0.9, own + 4u); if (u < 0.0 || u > 1.35) { return 0.0; }
  let shape = smoothstep(0.0, 0.16, u) * sn_smooth(1.35, 0.35, u); let a = sn_fbm(q * 0.42, own + 7u, 3u, 0.62); var b = 0.0; if (px < 1.2) { b = sn_fbm(q * 2.6, own + 11u, 3u, 0.66) * sn_smooth(1.2, 0.25, px); } var c = 0.0; if (px < 0.10) { c = sn_noise(q * 21.0, own + 15u) * sn_smooth(0.1, 0.03, px); }
  return shape * exp(0.16 * a + 0.26 * b + 0.24 * c - 0.06) * smoothstep(-1.25, -0.35, 0.30 * a + 0.34 * b + 0.6 * tau - 0.30 * u) * tau / (H * deep) * 1.12;
}
// x: share of the light let through; y: light the cells throw back (2 % of what falls on them) over the star's own; z: how much of the growth is seen this way, the rest is left to the far view.
fn near_mat(off: vec3f, d: vec3f, on: bool, away: f32, pixel: f32) -> vec3f {
  if (textureDimensions(hole_seen).x < 8u) { return vec3f(1.0, 0.0, 0.0); } for (var i = 0u; i < 4u; i++) { near_rows[i] = near_row(i); } let shown = near_rows[3].w; if (shown <= 0.0) { return vec3f(1.0, 0.0, 0.0); }
  let head = table_texel(mat_first(), 0u); let mm = near_rows[2].w; let low = dot(off, off); let top = 1.0 + NEAR_HIGH * 1.35 / mm; let foot = 1.0 + NEAR_LOW * 0.8 / mm; if (low >= top * top) { return vec3f(1.0, 0.0, 0.0); }
  // From the ray's nearest point: in through the top, out at the layer's foot, or past the edge of the star out at the far top.
  let half = sqrt(top * top - low); let eye = -sqrt(max(away * away - low, 0.0)); let from_ = max(-half, eye); let to = select(half, -sqrt(max(foot * foot - low, 0.0)), low < foot * foot); if (to <= from_) { return vec3f(1.0, 0.0, 0.0); }
  let o = sun_own(off); let w = sun_own(d); let share = near_where(normalize(o + w * select(-sqrt(max(1.0 - low, 0.0)), 0.0, !on))).z * shown; if (share <= 0.0) { return vec3f(1.0, 0.0, 0.0); }
  let steps = clamp(i32((to - from_) * mm / 0.09), 24, 72); let ds = (to - from_) / f32(steps); var T = 1.0; var back = 0.0; let own = 5u;
  for (var i = 0; i < steps; i++) {
    let t = from_ + (f32(i) + 0.5) * ds; let p = o + w * t; let R = length(p); let here = near_where(p / R); if (here.z <= 0.0) { continue; }
    let tau = mat_depth(near_field(here.xy), head.y, head.z) * NEAR_DEEP * here.z; if (tau < 0.004) { continue; }
    let h = (R - 1.0) * mm; let k = near_density(p * mm, h, (t - eye) * pixel * mm, tau, own); if (k <= 0.0) { continue; }
    let a = 1.0 - exp(-k * ds * mm); back += T * a * 0.01 * exp(-0.55 * tau * clamp((h - NEAR_LOW) / (NEAR_HIGH - NEAR_LOW), 0.0, 1.0)); T *= 1.0 - a; if (T < 0.004) { T = 0.0; break; }
  }
  return vec3f(mix(1.0, T, shown), back * shown, share);
}
