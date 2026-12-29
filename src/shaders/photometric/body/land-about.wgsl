// What a place on the ground has of the sky, and of the light that the land about it sends on. The land is looked at six ways round, at distances
// that grow, each on ground averaged as widely: up to its edge a way shows land, over it sky. Land gives what falls on it there: of a sun only where that sun
// reaches it, so shade gives nothing on, and in the colour it has there. Light that goes about between walls is summed whole. Follows on land.wgsl.
// COUNTS a pixel, at most: 60 heights of one level; and for each way that shows land one look at its colour (2 reads) and for each sun two places asked, of a sun view, or without one by 4 heights each.
const ABOUT_WAYS = 6u;
const ABOUT_LOOKS = 10u;
const ABOUT_FIRST = 1.0e-3;    // km; the next is ABOUT_GROWS times as far, the last 512 m
const ABOUT_GROWS = 2.0;
const ABOUT_SUNS = 2u;         // land gives on the light of the first two alone
// near: 0 where the picture is too coarse for any of it, and nothing was looked at. sun: for one unit of a sun's light on a face turned to it; back: for one unit of light that falls on all of it.
struct About { near: f32, sky: f32, sun: array<vec3f, ABOUT_SUNS>, back: vec3f }

// Light on a face from a wedge of heights t0 to t1 one way round, for one unit of radiance and of angle round: a, b its normal's part up and along that way.
fn about_wedge(a: f32, b: f32, t0: f32, t1: f32) -> f32 {
  let s0 = sin(t0); let s1 = sin(t1);
  return 0.5 * (a * (s1 * s1 - s0 * s0) + b * (t1 - t0 + s1 * cos(t1) - s0 * cos(t0)));
}
// Share sent back in the bands, of one level's page: as land_lie has it, without the rest that it reads.
fn land_colour(off: vec3f, level: f32) -> vec3f {
  let s = page_spot(face_spot(off), u32(level));
  let share = read_page(land_share, s, s.node);
  let names = pages.heads[s.page].names;
  if ((names & 255u) == LAND_PAINTED) { let c = share.rgb * share.rgb; return c.r * lands.paint[0].rgb + c.g * lands.paint[1].rgb + c.b * lands.paint[2].rgb; }
  let fifth = read_page(land_state, s, s.node).w;
  let rest = max(1.0 - fifth - dot(share, vec4f(1.0)), 0.0);
  let last = (pages.heads[s.page].name >> 16u) & 255u;
  var o = fifth * lands.bodies[ground].soils[last].sent;
  var second = select(0.0, fifth, last == 1u) + rest * pages.heads[s.page].rest[0].y;   // of the second soil, sandstone
  for (var k = 0u; k < 4u; k++) {
    if (share[k] <= 0.0) { continue; }
    let soil = ((names >> (8u * k)) & 255u) - 1u;
    o += share[k] * lands.bodies[ground].soils[soil].sent;
    if (soil == 1u) { second += share[k]; }
  }
  if (rest > 0.004) { for (var k = 0u; k < 8u; k++) { o += rest * pages.heads[s.page].rest[k / 4u][k % 4u] * lands.bodies[ground].soils[k].sent; } }
  // #place about_sent
  return o;
}
// Does sun k (unit, ground axes) reach the land at this place, h high, looked at `wide` km across? 0 to 1.
const ABOUT_FINE = 0.15;       // a look that far off is on ground averaged over this part of it
fn about_lit(body: u32, k: u32, off: vec3f, h: f32, sun: vec3f, wide: f32) -> f32 {
  // #place about_sun
  let R = lands.bodies[ground].radius;
  let p = lands.bodies[ground].under + off;
  let up = dot(p, sun);
  var open = 1.0;
  var s = wide;
  for (var i = 0u; i < 4u; i++) {
    let over = h + 0.1 * wide + s * up + 0.5 * s * s / R;
    if (over > lands.bodies[ground].top) { break; }
    let q = off + (sun - p * up) * (s / R);
    open = min(open, smoothstep(0.15 * s, -0.15 * s, land_h(q, floor(land_level(ABOUT_FINE * s, face_spot(q).front))) - over));
    if (open <= 0.0) { return 0.0; }
    s *= 3.0;
  }
  return open;
}
// Width of the ground's texels where a ray met it, km.
fn land_texel(hit: LandHit) -> f32 { let front = face_spot(hit.off).front; return lands.bodies[ground].radius * front * sqrt(front) / (32.0 * exp2(hit.level)); }
// p: unit, off, h: the place; n: its normal; suns: the ways to them; all on the ground's axes. texel: km across which the picture sees the ground there.
fn land_about(body: u32, p: vec3f, off: vec3f, h: f32, n: vec3f, suns: array<vec3f, ABOUT_SUNS>, texel: f32) -> About {
  var o = About(0.0, 0.5 * (1.0 + dot(n, p)), array<vec3f, ABOUT_SUNS>(vec3f(0.0), vec3f(0.0)), vec3f(0.0));
  let last = ABOUT_FIRST * pow(ABOUT_GROWS, f32(ABOUT_LOOKS - 1u));
  o.near = smoothstep(0.5, 2.0, last / texel);
  if (o.near <= 0.0) { return o; }
  let front = face_spot(off).front;
  // Fixed to the ground, not to the eye.
  let e1 = normalize(cross(p, vec3f(0.36, 0.48, 0.8)));
  let e2 = cross(p, e1);
  let a = dot(n, p);
  var sky = 0.0;
  for (var i = 0u; i < ABOUT_WAYS; i++) {
    let round = 6.2831853 * (f32(i) + 0.5) / f32(ABOUT_WAYS);
    let way = cos(round) * e1 + sin(round) * e2;
    let b = dot(n, way);
    let foot = atan2(-b, a);
    var top = foot;
    var D = ABOUT_FIRST;
    var before = vec2f(0.0, h);
    var most = vec2f(0.0);     // the piece that gives most: its share, how far
    // Of each sun: what falls on all pieces, and the two that have most of it: how much, how far, how high.
    var falls = vec2f(0.0);
    var one: array<vec3f, ABOUT_SUNS>;
    var two: array<vec3f, ABOUT_SUNS>;
    for (var j = 0u; j < ABOUT_LOOKS; j++) {
      let there = smoothstep(0.5, 2.0, D / texel);
      if (there > 0.0) {
        let angle = D / lands.bodies[ground].radius;
        let c = 2.0 * sin(0.5 * angle) * sin(0.5 * angle);
        let q = land_h(off - p * c + way * sin(angle), floor(land_level(0.2 * D, front)));
        let t = atan2((q - h) - (lands.bodies[ground].radius + q) * c, (lands.bodies[ground].radius + q) * sin(angle));
        if (t > top) {
          let part = there * about_wedge(a, b, top, t);
          let lean = normalize(p - way * ((q - before.y) / (D - before.x)));
          for (var k = 0u; k < min(view.sources, ABOUT_SUNS); k++) {
            let here = vec3f(part * max(dot(lean, suns[k]), 0.0), 0.5 * (D + before.x), 0.5 * (q + before.y));
            falls[k] += here.x;
            if (here.x > one[k].x) { two[k] = one[k]; one[k] = here; } else if (here.x > two[k].x) { two[k] = here; }
          }
          if (part > most.x) { most = vec2f(part, 0.5 * (D + before.x)); }
          top = mix(top, t, there);
        }
        before = vec2f(D, q);
      }
      D *= ABOUT_GROWS;
    }
    let all = about_wedge(a, b, foot, 1.5707963);
    let open = about_wedge(a, b, top, 1.5707963);
    sky += open;
    if (all - open < 0.004 || most.x <= 0.0) { continue; }
    let place = off + way * (most.y / lands.bodies[ground].radius);
    // No ground gives on all it gets: a painted one may say so, and light that goes about for ever has no sum (about_light).
    let sent = clamp(land_colour(place, floor(land_level(max(0.2 * most.y, texel), front))), vec3f(0.0), vec3f(0.97)) * (2.0 / f32(ABOUT_WAYS));
    o.back += (all - open) * sent;
    for (var k = 0u; k < min(view.sources, ABOUT_SUNS); k++) {
      if (falls[k] <= 0.002) { continue; }
      var lit = 0.0;
      // Asked in one place: a compiler makes a function anew wherever it is called.
      for (var q = 0u; q < 2u; q++) {
        let piece = select(two[k], one[k], q == 0u);
        if (piece.x > 0.0) { lit += piece.x * about_lit(body, k, off + way * (piece.y / lands.bodies[ground].radius), piece.z, suns[k], max(ABOUT_FINE * piece.y, texel)); }
      }
      o.sun[k] += falls[k] * lit / (one[k].x + two[k].x) * sent;
    }
  }
  o.sky = mix(o.sky, clamp(sky * 2.0 / f32(ABOUT_WAYS), 0.0, 1.0), o.near);
  return o;
}
// What the land gives on, of beams on a face turned to each sun and of the whole sky: what falls on it, and what it throws on itself.
fn about_light(o: About, one: vec3f, two: vec3f, sky: vec3f) -> vec3f {
  return o.near * (o.sun[0] * one + o.sun[1] * two + o.back * o.sky * sky) / (vec3f(1.0) - o.back);
}

// Where a ray that leaves a place on the ground, or on water, meets land again: for mirrors, whose rays do not begin at the eye (land_hit is for those). By steps that grow with the distance, on
// ground averaged as widely, and then closer by halves. COUNTS: at most 72 heights of one level, and 5 more where land is met.
const AHEAD_STEPS = 72u;
const AHEAD_FIRST = 2.0e-3;   // km
const AHEAD_GROWS = 1.13;     // the last step is 12 km off
// share: of the ray that is stopped, soft at an edge as wide as a step sees; off, h: the place; far: km along the ray.
struct LandAhead { share: f32, off: vec3f, h: f32, far: f32, level: f32 }
fn land_ahead(p: vec3f, off: vec3f, h: f32, ray: vec3f) -> LandAhead {
  var o = LandAhead();
  let R = lands.bodies[ground].radius;
  let up = dot(ray, p);
  let level_ = ray - p * up;
  let run = max(length(level_), 1e-4);
  let way = level_ / run;
  let front = face_spot(off).front;
  var before = 0.0;
  var over = 1.0;       // how far the ray passed over the land at the nearest, by how wide a step sees
  var D = AHEAD_FIRST;
  for (var i = 0u; i < AHEAD_STEPS; i++) {
    // The ray's height where the ground lies D from here.
    let high = h + D * up / run + 0.5 * D * D / R;
    if (high > lands.bodies[ground].top) { break; }
    let wide = 0.5 * (AHEAD_GROWS - 1.0) * D;
    let level = floor(land_level(wide, front));
    let q = off - p * (0.5 * (D / R) * (D / R)) + way * (D / R);
    let gap = high - land_h(q, level);
    if (gap <= 0.0) {
      var low = before;
      var end = D;
      for (var k = 0u; k < 5u; k++) {
        let m = 0.5 * (low + end);
        if (h + m * up / run + 0.5 * m * m / R - land_h(off - p * (0.5 * (m / R) * (m / R)) + way * (m / R), level) <= 0.0) { end = m; } else { low = m; }
      }
      o.share = 1.0;
      o.off = off - p * (0.5 * (end / R) * (end / R)) + way * (end / R);
      o.h = h + end * up / run + 0.5 * end * end / R;
      o.far = end / run;
      o.level = level;
      return o;
    }
    // It may only graze: then a part of it is stopped there.
    let near = gap / (0.25 * wide + 1e-9);
    if (near < over && i > 4u) { over = near; o.off = q; o.h = high - gap; o.far = D / run; o.level = level; o.share = 1.0 - smoothstep(0.0, 1.0, near); }
    before = D;
    D *= AHEAD_GROWS;
  }
  return o;
}
