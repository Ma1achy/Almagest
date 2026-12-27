// The surface of a star in the body trace (src/kinds/star/index.ts puts this in, and explains it). Directions on the star's own axes; lengths in
// its radii. All patterns are shares of light over the mean surface's; the light of a share comes from the temperature it has.
const STARS = 2u;
const STAR_SPOTS = 1536u;
const STAR_FLARES = 4u;
// Threads follow the field of every pole, as in the study: equal to it to 0.0001. False: of the up to 256 that count most here, within 0.03 close up and equal from afar. Not yet timed on a card.
const STAR_ALL = false;
const STAR_HEATS = 32u;
const STAR_PX = 6.0;                             // a star with a smaller radius, pixels, stays an even disc
struct StarFlare { at: vec4f, along: vec4f }     // direction and half length; the ribbons' way and the share still burning
struct Star {
  x: vec4f, y: vec4f, z: vec4f,                  // its axes on the view axes; w: row of its ball, number of spots, number of flares
  grain: f32, boil: f32, quiet: f32, seed: f32,  // width of a granule; spread of their light; quiet surface over the mean; seed
  clock: vec4f,                                  // the cells' clock: share of a turn, whole turns; radius of a usual spot; ln of a flare's temperature over the star's
  dark: vec4f,                                   // light of umbra and penumbra over the quiet surface; most that faculae add; width of a thread, a seventh of a granule
  hot: vec4f,                                    // light of the hot gas at its foot, for a column of a radius; how fast it thins, radii
  spot: array<vec4f, STAR_SPOTS>,                // magnetic poles under the spots: place, strength over the peak field times depth squared, with its sign
  flare: array<StarFlare, STAR_FLARES>,
  heat: array<vec4f, STAR_HEATS>,                // ln of the light at T over that at the star's own, evenly in ln T
}
@group(0) @binding(19) var<uniform> stars: array<Star, STARS>;

fn star_of(ball: u32) -> u32 {
  for (var k = 0u; k < STARS; k++) { if (stars[k].x.w == f32(ball)) { return k; } }
  return STARS;
}
fn star_hash(p: vec3i, seed: u32) -> u32 {
  var h = (u32(p.x) * 0x8da6b343u) ^ (u32(p.y) * 0xd8163841u) ^ (u32(p.z) * 0xcb1ab31fu) ^ (seed * 0x9e3779b1u);
  h ^= h >> 15u;
  h *= 0x2c1b3c6du;
  h ^= h >> 12u;
  h *= 0x297a2d39u;
  return h ^ (h >> 15u);
}
fn star_01(h: u32) -> f32 { return f32(h >> 8u) / 16777216.0; }
// Gradient noise: mean 0, spread 1.
fn star_noise(p: vec3f, seed: u32) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var s = 0.0;
  for (var k = 0u; k < 8u; k++) {
    let o = vec3f(f32(k & 1u), f32((k >> 1u) & 1u), f32(k >> 2u));
    let h = star_hash(vec3i(i + o), seed);
    let g = vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) * (2.0 / 1023.0) - 1.0;
    let w = mix(1.0 - u, u, o);
    s += w.x * w.y * w.z * dot(g, f - o);
  }
  return 5.2 * s;
}
fn star_noise3(p: vec3f, seed: u32) -> vec3f {
  return vec3f(star_noise(p, seed), star_noise(p + vec3f(31.7, 5.1, 0.0), seed + 7u), star_noise(p + vec3f(0.0, 47.3, 11.9), seed + 13u));
}
// Four octaves, spread 1.
fn star_rough(p0: vec3f, seed: u32, gain: f32) -> f32 {
  var p = p0;
  var a = 1.0;
  var t = 0.0;
  var n = 0.0;
  for (var o = 0u; o < 4u; o++) {
    t += a * star_noise(p, seed + 101u * o);
    n += a * a;
    p = p * 2.03 + vec3f(17.1, 5.3, 9.7);
    a *= gain;
  }
  return t / sqrt(n);
}

// Cells of rising gas (cloud/stars-look-3, base.h). Each has a clock of its own: it is born, swells, is squeezed out and replaced. wall: how far the wall is,
// from: the way to its middle, own: its number, age: 0 to 1. Unequal sizes make the walls curve.
struct StarCell { wall: f32, far: f32, own: f32, age: f32 }
fn star_cells(p: vec3f, seed: u32, k: u32) -> StarCell {
  let i = vec3i(floor(p));
  var near = 9.0;
  var next = 9.0;
  var c: StarCell;
  for (var j = 0; j < 27; j++) {
    let at = i + vec3i(j % 3, (j / 3) % 3, j / 9) - 1;
    let u = stars[k].clock.x + star_01(star_hash(at, seed));
    let turn = floor(u);
    let age = u - turn;
    let h = star_hash(at, seed + 31u + (u32(stars[k].clock.y) + u32(turn)) * 977u);
    let h2 = (h * 0x9e3779b1u) ^ (h >> 13u);
    let q = vec3f(at) + vec3f(star_01(h), star_01(h * 0x2c1b3c6du), star_01(h2 * 0x297a2d39u)) - p;
    let r = 0.42 * pow(max(sin(3.14159265 * age), 0.0), 0.6) * (0.45 + 0.75 * star_01(h2));
    let d = length(q) - r + 0.30;
    if (d < near) { next = near; near = d; c.own = star_01(h2 * 0x8da6b343u); c.age = age; c.far = length(q); } else if (d < next) { next = d; }
  }
  c.wall = max(next - near, 0.0);
  return c;
}
fn star_sq(x: f32) -> f32 { return x * x; }
// Granules after a real frame of the Sun: even bright hills, thin dark lanes that open and close, brighter rims, a few old ones splitting. Mean 0, spread 1.
fn star_grains(n: vec3f, k: u32, foot: f32) -> f32 {
  let wide = stars[k].grain;
  let fade = exp(-star_sq(foot / (0.5 * wide)));
  if (fade < 0.02 || stars[k].boil <= 0.0) { return 0.0; }
  let s = u32(stars[k].seed) + 11u;
  let p = n / wide;
  let w = 0.16 * star_noise3(p * 0.5, s + 1u);
  var q = p + w + 0.055 * star_noise3(p * 1.7 + w, s + 2u);
  if (foot < 0.12 * wide) { q += 0.012 * star_noise3(p * 6.1, s + 3u); }
  let c = star_cells(q * 0.80, s + 4u, k);
  let lane = 0.115 + 0.13 * star_sq(0.5 + 0.5 * clamp(star_noise(p * 0.8, s + 5u), -1.0, 1.0));
  let up = 1.0 - exp(-star_sq(c.wall / lane));
  let old = smoothstep(0.60, 0.85, c.age) * f32(c.own > 0.5) * exp(-star_sq(c.far / 0.13)) * 0.45;
  let v = up * (0.78 + 0.24 * c.own - old + 0.10 * star_noise(p * 2.3 + w * 3.0, s + 6u) + 0.07 * exp(-star_sq((c.wall - 1.6 * lane) / (0.7 * lane)))) + (1.0 - up) * (0.16 + 0.10 * star_noise(p * 1.6, s + 8u));
  return fade * (v - 0.5989) / 0.3122;
}
// The few huge cells of a giant: upwellings with broad soft lanes, smaller cells riding inside. No outlines: every edge is bent and wide.
fn star_huge(n: vec3f, k: u32) -> f32 {
  let f = 1.0 / stars[k].grain;
  let s = u32(stars[k].seed) + 60u;
  let w0 = 0.22 * star_noise3(n * (f * 0.9), s + 1u) + 0.10 * star_noise3(n * (f * 2.6), s + 2u);
  let p1 = n * f + 0.6 * w0;
  let a = star_cells((p1 + 0.16 * star_noise3(p1 * 1.7, s)) * 0.8, s + 9u, k);
  let p2 = (n * f + 0.6 * w0) * 2.9;
  let b = star_cells((p2 + 0.20 * star_noise3(p2 * 1.7, s + 40u)) * 0.8, s + 49u, k);
  let A = 1.0 - exp(-star_sq(a.wall / 0.36));
  let B = 1.0 - exp(-star_sq(b.wall / 0.36));
  let rough = star_rough(n * (4.2 * f) + w0 * 3.0, s + 4u, 0.58);
  let v = (0.22 + 0.78 * A) * (0.62 + 0.75 * a.own) * (0.62 + 0.38 * B * (0.55 + 0.9 * b.own)) * 0.95 - 0.05 * exp(-star_sq(a.wall / 0.05));
  return 1.7 * (v - 0.46) + 0.30 * star_noise(n * (0.5 * f), s + 3u) + 0.10 * rough * (0.4 + A);
}

// The field of the poles buried under the spots, over its peak. Only the poles gathered by star_share for this pixel count.
// source: STAR_SPOTS membership bits per lane of the trace's 8 by 8 group
var<workgroup> star_near: array<u32, 3072>;
var<private> star_lane: u32;
var<private> star_nears: u32;
fn star_field(k: u32, p: vec3f) -> vec3f {
  var b = vec3f(0.0);
  let count = select(star_nears, min(u32(stars[k].y.w), STAR_SPOTS), STAR_ALL);
  var word = 0u;
  var bits = 0u;
  for (var i = 0u; i < count; i++) {
    var at = i;
    if (!STAR_ALL) {
      while (bits == 0u) {
        bits = star_near[word * 64u + star_lane];
        word++;
      }
      at = (word - 1u) * 32u + firstTrailingBit(bits);
      bits &= bits - 1u;
    }
    let s = stars[k].spot[at];
    let d = p - s.xyz;
    let r2 = dot(d, d);
    b += d * (s.w / (r2 * sqrt(r2)));
  }
  return b;
}
// Threads combed along the level part of the field: noise averaged along its lines. Spread about 1.
fn star_comb(n: vec3f, k: u32, w: f32, extent: f32, seed: u32) -> f32 {
  let steps = i32(clamp(extent / (w * 0.75), 3.0, 22.0));
  let ds = extent / f32(steps);
  var sum = 0.0;
  var weight = 0.0;
  for (var side = 0; side < 2; side++) {
    let way = select(-1.0, 1.0, side == 0);
    var p = n;
    var d = star_field(k, p);
    d = normalize(d - p * dot(d, p)) * way;
    for (var i = side; i <= steps; i++) {
      let g = 1.0 - star_sq(f32(i) / f32(steps + 1));
      sum += g * star_noise(p / w, seed);
      weight += g * g;
      if (i % 3 == 2) {
        let b = star_field(k, p);
        let e = normalize(b - p * dot(b, p)) * way;
        if (dot(e, d) < -0.3) { break; }
        d = e;
      }
      p = normalize(p + d * ds);
    }
  }
  return 0.82 * sum / sqrt(weight);
}

// Share of light at a place, over the mean surface's, as spots, faculae and cells make it. mu: cosine to the eye.
fn star_share(k: u32, n: vec3f, foot: f32, mu: f32) -> f32 {
  let seed = u32(stars[k].seed);
  let dark = stars[k].dark;
  // The strongest poles here; the rest add too little to see.
  var b = vec3f(0.0);
  star_nears = 0u;
  for (var i = 0u; i < min(u32(stars[k].y.w), STAR_SPOTS); i++) {
    let s = stars[k].spot[i];
    let d = n - s.xyz;
    let r2 = dot(d, d);
    let f = s.w / (r2 * sqrt(r2));
    b += d * f;
    let slot = (i / 32u) * 64u + star_lane;
    if (i % 32u == 0u) { star_near[slot] = 0u; }
    if (abs(f) * sqrt(r2) > 0.0004 && star_nears < 256u) {
      star_near[slot] |= 1u << (i % 32u);
      star_nears++;
    }
  }
  let up = abs(dot(b, n));
  var light = 1.0;
  var penumbra = 0.0;
  var plage = 0.0;
  if (up > 0.012) {
    let width = dark.w;
    let lobe = max(0.3 * stars[k].clock.z, 12.0 * width);   // broad lobes of the outline
    let lump = star_rough(n / lobe, seed + 31u, 0.6);
    plage = smoothstep(0.012, 0.10, up) * clamp(0.45 + 0.55 * lump, 0.0, 1.0);
    if (up > 0.10) {
      // Threads too fine to see leave a soft edge.
      let seen = 1.0 - smoothstep(width, 2.4 * width, foot);
      let far = 1.0 - seen;
      var f1 = 0.0;
      var f2 = 0.0;
      if (seen > 0.01 && star_nears > 0u) {
        let w = max(width, 0.85 * foot);
        f1 = seen * star_comb(n, k, w, w * 11.0, seed + 33u);
        f2 = seen * star_comb(n, k, w * 2.4, w * 22.0, seed + 34u);
      }
      let threads = 0.72 * f1 + 0.5 * f2;
      penumbra = smoothstep(0.17 - 0.08 * far, 0.27 + 0.16 * far, up * (1.0 + 0.18 * lump) + 0.005 * f1 + 0.010 * f2);
      // Bridges of light across the dark, and dots in it.
      let q = n * (0.62 / lobe);
      let r0 = max(0.0, 1.0 - abs(star_noise(q, seed + 36u)));
      let r1 = max(0.0, 1.0 - abs(star_noise(q * 2.07 + vec3f(3.1, 11.3, 7.7), seed + 167u)));
      let bridge = seen * (r0 * r0 * r0 + 0.5 * r1 * r1 * r1 * min(1.0, 1.6 * r0 * r0 * r0 + 0.15)) / 1.5;
      let umbra = smoothstep(0.54 - 0.14 * far, 0.72 + 0.10 * far, up * (1.0 + 0.15 * lump * (1.0 - 0.85 * far)) - 0.25 * smoothstep(0.6, 0.88, bridge) + 0.028 * f1 + 0.024 * f2);
      let dots = seen * max(0.0, star_noise(n * (0.5 / width), seed + 37u) - 1.2);
      let half_dark = dark.y * max(1.0 + 0.15 * clamp(threads, -1.6, 1.6), 0.4);
      let core = dark.x * (1.0 + 0.5 * dots + 0.2 * lump * seen);
      light = mix(mix(1.0, half_dark, penumbra), max(core, 0.02), umbra);
    }
    plage *= 1.0 - penumbra;
  }
  var cells = 0.0;
  // On giants soft uneven brightness lies over the cells, and the slackest have nothing else.
  let soft = smoothstep(0.02, 0.06, stars[k].grain) * 0.25 + 0.75 * smoothstep(0.1, 0.3, stars[k].grain);
  if (soft < 1.0) { cells = (1.0 - soft) * star_grains(n, k, foot); }
  if (soft > 0.0) { cells += soft * star_huge(n, k) * mix(2.2, 1.0, soft); }
  // Small tubes of field in the lanes round spots shine where one looks into their walls, toward the edge of the disc.
  let bright = dark.z * plage * (0.12 + pow(max(1.0 - mu, 0.0), 1.5)) * clamp(1.0 - 0.3 * cells, 0.3, 1.6);
  return max(stars[k].quiet * max(1.0 + stars[k].boil * cells * (1.0 - penumbra), 0.25) * (1.0 + bright) * light, 0.02);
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
    let across = dot(q, cross(at.xyz, way.xyz)) + 0.05 * star_noise(vec3f(along * 3.0, f32(i), 0.5), 40u);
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

// The gas above the surface: starlight scattered by its electrons (Baumbach's law for the Sun, a millionth of the disc at the edge) and its own glow, in
// rays and streamers near the belts of spots. d: the ray; sin_t: of its angle from the star's middle.
fn star_corona(b: Ball, k: u32, d: vec3f, sin_t: f32, cos_t: f32) -> vec3f {
  let p = b.dist * sin_t / b.radius;
  if (p > 8.0) { return vec3f(0.0); }
  // Its nearest point to the middle, or where the ray meets the surface.
  let way = d * (b.dist * (cos_t - select(0.0, sqrt(max(1.0 - p * p, 0.0)) * b.radius / b.dist, p < 1.0))) - b.dir * b.dist;
  let v = way / max(length(way), 1e-9);
  let u = vec3f(dot(v, stars[k].x.xyz), dot(v, stars[k].y.xyz), dot(v, stars[k].z.xyz));
  let seed = u32(stars[k].seed) + 90u;
  let rays = exp(0.75 * star_noise(u * 3.1, seed) + 0.55 * star_noise(u * 9.0, seed + 1u) + 0.3 * star_noise(u * 27.0, seed + 2u) - 0.48);
  let belt = 0.35 + 1.3 * exp(-star_sq(u.z / 0.55));
  let q = max(p, 1.0);
  let q2 = 1.0 / (q * q);
  let seen = select(1.0, 0.5, p < 1.0);
  let white = 1e-6 * seen * (0.0532 * q2 / sqrt(q) + 1.425 * q2 * q2 * q2 / q + 2.565 * q2 * q2 * q2 * q2 * q2 * q2 * q2 * q2 / q);
  let thin = stars[k].hot.w;
  // Length of the way through a shell that thins by e in `thin`.
  let column = select(sqrt(6.2831853 * p * thin) * exp(-(p - 1.0) / thin), thin / max(sqrt(max(1.0 - p * p, 0.0)), sqrt(0.6366 * thin)), p < 1.0);
  return (b.glow * white + stars[k].hot.rgb * column) * rays * belt;
}
