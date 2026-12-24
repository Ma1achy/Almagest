// The surface of a star in the body trace (src/photometric/body/star.ts puts this in, and explains it). Directions on the star's own axes; lengths in
// its radii. All patterns are shares of light over the mean surface's; the light of a share comes from the temperature it has.
const STARS = 2u;
const STAR_SPOTS = 96u;
const STAR_FLARES = 4u;
const STAR_HEATS = 32u;
const STAR_PX = 6.0;                             // a star with a smaller radius, pixels, stays an even disc
struct StarFlare { at: vec4f, along: vec4f }     // direction and half length; the ribbons' way and the share still burning
struct Star {
  x: vec4f, y: vec4f, z: vec4f,                  // its axes on the view axes; w: row of its ball, number of spots, number of flares
  grain: f32, boil: f32, quiet: f32, seed: f32,  // width of a granule; spread of their light; quiet surface over the mean; seed
  clock: vec4f,                                  // three phases, turns; ln of a flare's temperature over the star's
  dark: vec4f,                                   // light of umbra and penumbra over the quiet surface; most that faculae add
  spot: array<vec4f, STAR_SPOTS>,                // direction, radius
  flare: array<StarFlare, STAR_FLARES>,
  heat: array<vec4f, STAR_HEATS>,                // ln of the light at T over that at the star's own, evenly in ln T
}
@group(0) @binding(19) var<uniform> stars: array<Star, STARS>;

fn star_of(ball: u32) -> u32 {
  for (var k = 0u; k < STARS; k++) { if (stars[k].x.w == f32(ball)) { return k; } }
  return STARS;
}
fn star_hash(p: vec3i, seed: u32) -> vec3f {
  var v = vec3u(p) * 1664525u + 1013904223u + vec3u(seed * 2654435u, seed * 40503u, seed * 1299709u);
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> vec3u(16u);
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return vec3f(v >> vec3u(8u)) / 16777216.0;
}
// Smooth noise, -1 to 1.
fn star_noise(p: vec3f, seed: u32) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3.0 - 2.0 * f);
  var s = 0.0;
  for (var k = 0u; k < 8u; k++) {
    let o = vec3f(f32(k & 1u), f32((k >> 1u) & 1u), f32(k >> 2u));
    let w = mix(1.0 - u, u, o);
    s += w.x * w.y * w.z * star_hash(vec3i(i + o), seed).x;
  }
  return 2.0 * s - 1.0;
}
// Granules: rounded cells between narrow dark lanes. Mean near 0, spread near 1. Every cell's middle moves on the three clocks, so cells are squeezed, lost and born.
fn star_grains(n: vec3f, k: u32, foot: f32) -> f32 {
  let wide = stars[k].grain;
  let fade = 1.0 - smoothstep(0.25, 0.7, foot / wide);
  if (fade <= 0.0 || stars[k].boil <= 0.0) { return 0.0; }
  var p = n / wide * 0.85;
  p += 0.24 * vec3f(star_noise(p * 0.7, 3u), star_noise(p.yzx * 0.7, 4u), star_noise(p.zxy * 0.7, 5u));
  if (foot < 0.12 * wide) { p += 0.09 * vec3f(star_noise(p * 2.6, 6u), star_noise(p.yzx * 2.6, 7u), star_noise(p.zxy * 2.6, 8u)); }
  let i = vec3i(floor(p));
  let seed = u32(stars[k].seed);
  var near = 9.0;
  var next = 9.0;
  var own = 0.0;
  for (var j = 0; j < 27; j++) {
    let c = i + vec3i(j % 3, (j / 3) % 3, j / 9) - 1;
    let h = star_hash(c, seed);
    let to = p - (vec3f(c) + 0.5 + 0.36 * sin(6.2831853 * (stars[k].clock.xyz + h)));
    let d = dot(to, to);
    if (d < near) { next = near; near = d; own = h.x; } else if (d < next) { next = d; }
  }
  let lane = (next - near) / (2.0 * max(sqrt(next), 0.3));   // about how far the wall between two cells is
  // Lanes open and close from place to place.
  let narrow = 0.13 + 0.07 * star_noise(p * 0.6, 9u);
  let up = 1.0 - exp(-lane * lane / (narrow * narrow));
  return fade * (up * (0.75 + 0.5 * own) - 0.62) / 0.30;
}

// Share of light at a place, over the mean surface's, as spots, faculae and granules make it. mu: cosine to the eye.
fn star_share(k: u32, n: vec3f, foot: f32, mu: f32) -> f32 {
  let seed = u32(stars[k].seed);
  let dark = stars[k].dark;
  var umbra = 0.0;
  var penumbra = 0.0;
  var field = 0.0;
  var combed = 0.0;   // light and dark threads of the penumbra
  for (var i = 0u; i < min(u32(stars[k].y.w), STAR_SPOTS); i++) {
    let s = stars[k].spot[i];
    let q = (n - s.xyz) / s.w;
    let r2 = dot(q, q);
    if (r2 > 16.0) { continue; }
    let r = sqrt(r2);
    field += exp(-0.9 * r2) + 0.35 * exp(-0.22 * r2);
    if (r > 1.6) { continue; }
    // An uneven outline, and threads that run out from the middle.
    let round = 0.24 * star_noise(q * 1.7 + f32(i) * 7.1, seed + 20u) + 0.09 * star_noise(q * 4.3 + f32(i) * 3.3, seed + 21u);
    let fine = 1.0 - smoothstep(0.02, 0.09, foot / s.w);
    var thread = 0.0;
    if (fine > 0.0) { thread = fine * star_noise(q / max(r, 0.05) * 21.0 + r * 1.3 + f32(i) * 5.7, seed + 22u); }
    let soft = max(0.035, 0.7 * foot / s.w);
    let core = 1.0 - smoothstep(0.47 - soft, 0.55 + soft, r + 0.7 * round + 0.035 * thread);
    let skirt = max(core, 1.0 - smoothstep(0.96 - soft, 1.04 + soft, r + round + 0.03 * thread));
    if (skirt > penumbra) { combed = 0.30 * thread * (1.0 - core); }
    umbra = max(umbra, core);
    penumbra = max(penumbra, skirt);
  }
  let grains = 1.0 + stars[k].boil * star_grains(n, k, foot) * (1.0 - penumbra);
  // Small tubes of field round the spots shine where one looks into their walls, toward the edge of the disc.
  var bright = 0.0;
  if (field > 0.02 && dark.z > 0.0) {
    let lump = clamp(0.5 + 0.9 * star_noise(n / (stars[k].grain * 9.0 + 0.01), seed + 30u), 0.0, 1.0);
    bright = dark.z * min(field, 1.0) * lump * (0.12 + pow(max(1.0 - mu, 0.0), 1.5)) * (1.0 - penumbra);
  }
  return max(stars[k].quiet * grains * (1.0 + bright) * mix(1.0, mix(dark.y * (1.0 + combed), dark.x, umbra), penumbra), 0.02);
}
// Light of a temperature over that of the star's own; x: ln (T / its own), from ln 1/3 to ln 4.
fn star_heat(k: u32, x: f32) -> vec3f {
  let at = clamp((x + 1.0986123) / 2.4849066, 0.0, 1.0) * f32(STAR_HEATS - 1u);
  let i = min(u32(at), STAR_HEATS - 2u);
  return exp(mix(stars[k].heat[i].rgb, stars[k].heat[i + 1u].rgb, at - f32(i)));
}
// How much of a place burns: two ragged ribbons beside a line. They move apart as the flare dies down.
fn star_burning(k: u32, n: vec3f, foot: f32) -> f32 {
  var all_of = 0.0;
  for (var i = 0u; i < min(u32(stars[k].z.w), STAR_FLARES); i++) {
    let at = stars[k].flare[i].at;
    let way = stars[k].flare[i].along;
    let q = (n - at.xyz) / at.w;
    if (dot(q, q) > 2.0) { continue; }
    let along = dot(q, way.xyz);
    let across = dot(q, cross(at.xyz, way.xyz)) + 0.12 * star_noise(vec3f(along * 3.0, f32(i), 0.5), 40u);
    let ribbon = 1.0 - smoothstep(0.03, 0.03 + max(0.05, foot / at.w), abs(abs(across) - 0.16 - 0.24 * (1.0 - way.w)));
    all_of = max(all_of, ribbon * (1.0 - smoothstep(0.7, 1.0, abs(along))) * way.w);
  }
  return all_of;
}

fn star_light(b: Ball, k: u32, normal: vec3f, mu: f32) -> vec3f {
  let own = b.glow * (1.0 - b.albedo * (1.0 - mu));
  let pixel = max(b.dist - mu * b.radius, b.dist - b.radius) / (view.focal * b.radius);   // in radii, square to the way there
  if (pixel * STAR_PX > 1.0) { return own; }
  let foot = pixel / max(mu, 0.15);
  let n = vec3f(dot(normal, stars[k].x.xyz), dot(normal, stars[k].y.xyz), dot(normal, stars[k].z.xyz));
  let quiet = star_heat(k, 0.25 * log(star_share(k, n, foot, mu)));
  let burning = star_burning(k, n, foot);
  if (burning <= 0.0) { return own * quiet; }
  return own * mix(quiet, star_heat(k, stars[k].clock.w), burning);
}
