// A magnetic star like the Sun in the body trace (src/photometric/body/sun.ts puts this in, behind star-sun.wgsl). What cloud/stars-look-3 (look.cpp, `photosphere`) does with that surface.
const SUN_SURFACES = 14u;
const SUN_ANGLES = 12u;
const SUN_PX = 6.0;                                // a star with a smaller radius, pixels, stays an even disc
// Its rows are among the shared tables (tables.wgsl), in the layer `view.sun`: SunRows of sun.ts. Axes on the view axes (w: row of its ball, 1/T of the hottest surface, step of 1/T); SunRow; height of the
// granules over the lanes, radii; the light, ln by surface and angle over the mean of the star's even disc; the poles, place in radii and G R^2 with its sign.
const SUN_LIGHT = 9u;
const SUN_FIRST = 177u;
const SUN_FLARES = 1713u;                          // four of two rows, as StarFlare of star.wgsl; then the light of their gas over the star's, and how many burn
const SUN_LINE = 1722u;                            // LineRow; share of each channel that shows the line, and the largest; light of the disc's middle; prominences, three rows each
var<private> sun: SunRow;
var<private> sun_line: LineRow;
fn sun_row(i: u32) -> vec4f { return table_texel(view.sun, i); }
fn sun_load() {
  let m = sun_row(3u);
  let a = sun_row(4u);
  let c = sun_row(5u);
  let e = sun_row(6u);
  sun.m = m.xyz; sun.rss = m.w; sun.mm = a.x; sun.gran = a.y; sun.gran_rms = a.z; sun.gran_life = a.w; sun.super_ = c.x; sun.t0 = c.y; sun.tu = c.z; sun.tp = c.w;
  sun.bpeak = e.x; sun.qnet = e.y; sun.t = e.z; sun.seed = e.w; sun.poles = sun_row(7u).x;
}

fn sun_angle(m: u32) -> f32 { if (m == 0u) { return 0.02; } if (m == 1u) { return 0.06; } return 0.1 * f32(m - 1u); }
fn sun_table(kelvin: f32, mu: f32) -> vec3f {
  let u = clamp((1.0 / kelvin - sun_row(1u).w) / sun_row(2u).w, 0.0, f32(SUN_SURFACES) - 1.0001);
  let i = u32(u);
  let fu = u - f32(i);
  var j = 0u;
  if (mu >= 0.1) { j = min(u32(mu * 10.0) + 1u, SUN_ANGLES - 2u); } else if (mu >= 0.06) { j = 1u; }
  let a = sun_angle(j);
  let fm = clamp((mu - a) / (sun_angle(j + 1u) - a), 0.0, 1.0);
  let k = SUN_LIGHT + i * SUN_ANGLES + j;
  return exp(mix(mix(sun_row(k).rgb, sun_row(k + SUN_ANGLES).rgb, fu), mix(sun_row(k + 1u).rgb, sun_row(k + SUN_ANGLES + 1u).rgb, fu), fm));
}
fn sun_own(v: vec3f) -> vec3f { return vec3f(dot(v, sun_row(0u).xyz), dot(v, sun_row(1u).xyz), dot(v, sun_row(2u).xyz)); }
fn sun_here(b: Ball) -> bool { return sun_row(0u).w == f32(b.id) && b.radius * view.focal > SUN_PX * max(b.dist - b.radius, 1e-6); }
// How much of a place burns: two ragged ribbons beside a line, which move apart as the flare dies down. As star_burning of star.wgsl.
fn sun_burning(n: vec3f, foot: f32) -> f32 {
  var all_of = 0.0;
  for (var i = 0u; i < min(u32(sun_row(SUN_FLARES + 8u).w), 4u); i++) {
    let at = sun_row(SUN_FLARES + 2u * i);
    let way = sun_row(SUN_FLARES + 2u * i + 1u);
    let q = (n - at.xyz) / at.w;
    if (dot(q, q) > 2.0) { continue; }
    let along = dot(q, way.xyz);
    let across = dot(q, cross(at.xyz, way.xyz)) + 0.05 * sn_noise(vec3f(along * 3.0, f32(i), 0.5), 40u);
    let ribbon = 1.0 - smoothstep(0.03, 0.03 + max(0.05, foot / at.w), abs(abs(across) - 0.16 - 0.24 * (1.0 - way.w)));
    all_of = max(all_of, ribbon * (1.0 - smoothstep(0.7, 1.0, abs(along))) * way.w);
  }
  return all_of;
}
fn sun_light(b: Ball, normal: vec3f, mu: f32) -> vec3f {
  sun_load();
  let high = sun_row(8u).x;
  let ray = b.dir * b.dist + normal * b.radius;
  var n = normalize(sun_own(normal));
  let foot = length(ray) / (view.focal * b.radius);
  var wall = 0.0;
  if (foot < 0.3 * sun.gran && mu < 0.92 && high > 0.0) {
    // Hills and lanes: where the ray meets the relief. Backwards from the surface, whose place is known best.
    let d = normalize(sun_own(ray));
    let span = sqrt(mu * mu + high * (2.0 + high)) - mu;
    let at = n;
    var before = 1.0;
    for (var i = 0; i <= 14; i++) {
      let s = span * (1.0 - f32(i) / 14.0);
      let over = s * (s + 2.0 * mu);
      let alt = over / ((1.0 + sqrt(1.0 + over)) * high);
      n = normalize(at - d * s);
      let hill = sn_granules(n, foot).y;
      if (alt <= hill) { wall = clamp((before - alt) * 3.0, 0.0, 1.0) * (1.0 - alt); break; }
      before = alt;
    }
  }
  let here = sun_surface(n, foot / sqrt(max(mu, 0.08)));
  let quiet = b.glow * (1.0 - b.albedo / 3.0) * sun_table(sun_kelvin(here, mu, wall), max(mu, 0.02));
  let burning = sun_burning(n, foot);
  if (burning <= 0.0) { return quiet; }
  return mix(quiet, b.glow * (1.0 - b.albedo * (1.0 - mu)) * sun_row(SUN_FLARES + 8u).rgb, burning);
}
fn sun_prom(i: u32) -> Prominence {
  let a = sun_row(SUN_LINE + 3u + 3u * i);
  let c = sun_row(SUN_LINE + 4u + 3u * i);
  let e = sun_row(SUN_LINE + 5u + 3u * i);
  return Prominence(a.xyz, a.w, c.xyz, c.w, e.x, e.y, e.z, 0.0);
}
// The Sun through a narrow filter on the red hydrogen line; channels without one show the surface. w: 1 on the disc. m: cross product of the ray and the way to the middle, which holds in the narrowest field.
fn sun_in_line(b: Ball, d: vec3f, m: vec3f, sin_t: f32, cos_t: f32, pixel: f32) -> vec4f {
  sun_load();
  let l = sun_row(SUN_LINE);
  sun_line = LineRow(l.x, l.y, l.z, l.w);
  let share = sun_row(SUN_LINE + 1u).rgb;
  let away = b.dist / b.radius;
  let way = sun_own(d);
  let offset = sun_own(cross(b.dir, m) * cos_t - b.dir * sin_t * sin_t) * away;
  // From no farther than a few radii: from the eye, places would be off by more than a jet is high.
  let back = min(away * cos_t, 3.0);
  // What a pixel covers grows with the true way to the surface, not with the shortened one.
  let half = sqrt(max(1.0 - sin_t * sin_t * away * away, 0.0));
  let seen = hydrogen_ray(offset - way * back, way, 0.5, pixel * (away * cos_t - half) / max(back - half, 1e-6));
  var light = b.glow * (1.0 - b.albedo / 3.0) * sun_row(SUN_LINE + 2u).rgb * seen.x * share;
  if (seen.y > 0.5 && any(share < vec3f(1.0))) {
    let p = sin_t * away;
    let mu = sqrt(max(1.0 - p * p, 0.0));
    let normal = normalize(cross(b.dir, m) * (cos_t * away) - b.dir * (sin_t * sin_t * away) - d * mu);
    light += (vec3f(1.0) - share) * sun_light(b, normal, mu);
  }
  return vec4f(light, seen.y);
}
