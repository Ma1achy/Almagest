// Rings of any tilt, warp, oval shape and direction about one planet, which cross and shade one another: wide.rs of cloud/rings-ice-2. A ring is the surface p . n(a) = 0, where
// n(a) is the axis of the orbit of size a; its rows (src/photometric/body/rings/tilted.ts) lie among the tables, three texels each: axis, depth; colour, share of dust; half its
// thickness, eccentricity by cosine and sine of its long axis, strength of its bunches. Places are on the planet's axes, in its radii.
struct TiltRow { n: vec3f, tau: f32, colour: vec3f, dust: f32, more: vec4f }
fn tilt_axes(T: Tilt, v: vec3f) -> vec3f { return vec3f(dot(v, T.east), dot(v, cross(T.east, T.pole)), dot(v, T.pole)); }
fn tilt_end(T: Tilt) -> f32 { return T.a0 + T.da * f32(T.rows - 1u); }
fn tilt_row(T: Tilt, a: f32) -> TiltRow {
  let u = clamp((a - T.a0) / T.da, 0.0, f32(T.rows - 1u) - 1e-3);
  let at = T.first + 3u * u32(u);
  let f = fract(u);
  let one = mix(ring_texel(at), ring_texel(at + 3u), f);
  let two = mix(ring_texel(at + 1u), ring_texel(at + 4u), f);
  return TiltRow(one.xyz, one.w, two.xyz, two.w, mix(ring_texel(at + 2u), ring_texel(at + 5u), f));
}
fn tilt_axis(T: Tilt, a: f32) -> vec3f {
  let u = clamp((a - T.a0) / T.da, 0.0, f32(T.rows - 1u) - 1e-3);
  let at = T.first + 3u * u32(u);
  return normalize(mix(ring_texel(at).xyz, ring_texel(at + 3u).xyz, fract(u)));
}
fn tilt_high(T: Tilt, p: vec3f) -> f32 { return dot(p, tilt_axis(T, length(p))); }
// The angle round an axis.
fn tilt_turn(n: vec3f, p: vec3f) -> f32 {
  var u = vec3f(1.0, 0.0, 0.0);
  if (abs(n.z) <= 0.9999) { u = normalize(vec3f(-n.y, n.x, 0.0)); }
  return atan2(dot(p, cross(n, u)), dot(p, u));
}
// Noise of gradients, about -1 to 1.
fn tilt_hash(i: vec3i, s: u32) -> vec3f {
  let k = bitcast<vec3u>(i) * vec3u(0x8da6b343u, 0xd8163841u, 0xcb1ab31fu);
  var h = k.x ^ k.y ^ k.z ^ (s * 0x9e3779b1u);
  h = (h ^ (h >> 16u)) * 0x7feb352du;
  h = (h ^ (h >> 15u)) * 0x846ca68bu;
  h ^= h >> 16u;
  return (vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) - 511.5) / 511.5;
}
fn tilt_noise(p: vec3f, s: u32) -> f32 {
  let i = vec3i(floor(p));
  let f = p - floor(p);
  let e = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var o = 0.0;
  for (var c = 0u; c < 8u; c++) {
    let at = vec3u(c & 1u, (c >> 1u) & 1u, c >> 2u);
    let w = mix(1.0 - e, e, vec3f(at));
    o += w.x * w.y * w.z * dot(tilt_hash(i + vec3i(at), s), f - vec3f(at));
  }
  return 1.35 * o;
}
// Bunches drawn out by the shear since each was made: they trail, so their lean shows which way the ring runs.
fn tilt_bunch(T: Tilt, p: vec3f, n: vec3f, a: f32, much: f32, w: f32) -> f32 {
  if (much <= 0.0) { return 1.0; }
  let ph = tilt_turn(n, p) * T.way - T.spin;
  var s = 0.0;
  var size = 0.10;
  var part = 1.0;
  for (var l = 0u; l < 6u; l++) {
    if (size < w) { break; }
    let an = ph + (3.2 + 1.7 * f32(l)) * log(a) * 1.5;
    let m = max(0.9 * a / size / 5.0, 2.0);
    s += part * tilt_noise(vec3f(cos(an) * m, sin(an) * m, a / size), T.seed + l) * min(size / w - 1.0, 1.0);
    size *= 0.55;
    part *= 0.62;
  }
  return exp(much * s * 1.5 - 0.3 * much * much);
}
// Size of the orbit through a point, of an oval ring too; it may lie outside the ring.
fn tilt_orbit(T: Tilt, p: vec3f) -> f32 {
  let r = length(p);
  let g = tilt_row(T, r);
  if (g.more.y == 0.0 && g.more.z == 0.0) { return r; }
  let ph = tilt_turn(normalize(g.n), p);
  return r / (1.0 - (g.more.y * cos(ph) + g.more.z * sin(ph)));
}
fn tilt_on(T: Tilt, a: f32) -> bool { return a >= T.a0 && a < tilt_end(T); }
// The patch that a pixel covers on a face, as two ways square to one another. d: the ray's way; size: the pixel there.
struct TiltFoot { a: vec3f, b: vec3f }
fn tilt_foot(n: vec3f, d: vec3f, size: f32) -> TiltFoot {
  let c = cross(n, d);
  let l = length(c);
  var a = vec3f(1.0, 0.0, 0.0);
  if (l > 1e-4) { a = c / l; } else if (abs(n.x) > 0.9) { a = vec3f(0.0, 1.0, 0.0); }
  a = normalize(a - dot(a, n) * n);
  return TiltFoot(a * size, cross(n, a) * size / max(abs(dot(n, d)), 0.1));
}
// How far a patch reaches over the orbits when it is carried along s onto the ring at q.
fn tilt_wide(f: TiltFoot, q: vec3f, n: vec3f, s: vec3f) -> f32 {
  let away = normalize(q);
  let m = dot(n, s);
  let v = away - n * dot(s, away) / select(-max(abs(m), 0.02), max(abs(m), 0.02), m > 0.0);
  return length(vec2f(dot(v, f.a), dot(v, f.b)));
}
// Share of light that passes over a width of orbits about a; what lies past the ring's ends is open. deep: its bunches, over the cosine.
fn tilt_share(T: Tilt, a: f32, wide: f32, deep: f32) -> f32 {
  if (a + 0.5 * wide < T.a0 || a - 0.5 * wide >= tilt_end(T)) { return 1.0; }
  let n = u32(clamp(ceil(wide / T.da), 1.0, 40.0));
  var o = 0.0;
  for (var i = 0u; i < n; i++) {
    let x = a + wide * ((f32(i) + 0.5) / f32(n) - 0.5);
    if (tilt_on(T, x)) { o += exp(-tilt_row(T, x).tau * deep); } else { o += 1.0; }
  }
  return o / f32(n);
}
// The way square to the true, warped surface.
fn tilt_square(T: Tilt, p: vec3f) -> vec3f {
  let r = length(p);
  let h = 0.5 * T.da;
  return normalize(tilt_axis(T, r) + dot(p, tilt_axis(T, r + h) - tilt_axis(T, r - h)) / (2.0 * h) * p / r);
}
// Where the ray o + t d comes within reach: from, to; nothing where to is not above from.
fn tilt_reach(T: Tilt, o: vec3f, d: vec3f, first: f32) -> vec2f {
  let far = 1.25 * tilt_end(T);
  let b = dot(o, d);
  let q = b * b - dot(o, o) + far * far;
  if (q <= 0.0) { return vec2f(0.0); }
  return vec2f(max(-b - sqrt(q), first), -b + sqrt(q));
}
fn tilt_between(T: Tilt, o: vec3f, d: vec3f, a: f32, b: f32, side: f32) -> f32 {
  var lo = a;
  var hi = b;
  for (var i = 0; i < 20; i++) { let m = 0.5 * (lo + hi); if (tilt_high(T, o + m * d) * side > 0.0) { lo = m; } else { hi = m; } }
  return 0.5 * (lo + hi);
}
fn tilt_cloud(T: Tilt, p: vec3f) -> f32 {
  let a = tilt_orbit(T, p);
  if (!tilt_on(T, a)) { return 0.0; }
  let g = tilt_row(T, a);
  let x = dot(p, normalize(g.n)) / g.more.x;
  return select(0.0, g.tau / (g.more.x * 2.5066) * exp(-0.5 * x * x), abs(x) < 4.0);
}
// Share of light that comes to a patch through all rings of the planet, from the way d.
fn tilt_passed(ball: u32, o: vec3f, d: vec3f, foot: TiltFoot) -> f32 {
  var passed = 1.0;
  var sum = 0.0;
  for (var k = 0u; k < rings.tilted; k++) {
    let T = rings.tilts[k];
    if (T.ball != ball) { continue; }
    let reach = tilt_reach(T, o, d, 0.0);
    if (reach.y <= reach.x) { continue; }
    let h = (reach.y - reach.x) / 90.0;
    let cloudy = tilt_row(T, T.a0).more.x > 0.0;
    var was = 0.0;
    for (var i = 0; i <= 90; i++) {
      let t = reach.x + h * f32(i);
      let p = o + t * d;
      if (cloudy) { sum += tilt_cloud(T, p) * h; continue; }
      let e = tilt_high(T, p);
      if (i > 0 && was * e < 0.0) {
        let q = o + tilt_between(T, o, d, t - h, t, was) * d;
        let a = tilt_orbit(T, q);
        let n = tilt_square(T, q);
        let wide = tilt_wide(foot, q, n, d);
        passed *= tilt_share(T, a, wide, tilt_bunch(T, q, n, a, tilt_row(T, a).more.w, max(wide, 0.02)) / max(abs(dot(n, d)), 0.02));
      }
      was = e;
    }
  }
  return passed * exp(-sum);
}
// Share of the star's disc past the flattened planet, soft over the star's width.
fn tilt_shade(p: vec3f, s: vec3f, inv: f32, width: f32) -> f32 {
  let q = p * vec3f(1.0, 1.0, inv);
  let d = s * vec3f(1.0, 1.0, inv);
  let b = dot(q, d) / dot(d, d);
  if (b >= 0.0) { return 1.0; }
  let e = length(q - b * d) - 1.0;
  return smoothstep(-1.0, 1.0, e / (max(-b * width, 1e-4) + 0.0015));
}
fn tilt_lobe(g: f32, c: f32) -> f32 { return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5); }
fn tilt_dust(ca: f32) -> f32 { return 0.45 * tilt_lobe(0.75, -ca) + 0.55 * tilt_lobe(0.1, -ca); }
// Light of one sun toward the eye. n: square to the ring; d: the ray's way.
fn tilt_light(g: TiltRow, n: vec3f, d: vec3f, s: vec3f, tau: f32) -> vec3f {
  let mu = max(abs(dot(n, d)), 0.01);
  let ms = dot(n, s);
  let m0 = max(abs(ms), 0.004);
  let lit = ms * dot(n, d) < 0.0;
  var once = m0 / (mu + m0) * (1.0 - exp(-tau * (1.0 / mu + 1.0 / m0)));
  if (!lit) {
    let x = tau * (1.0 / m0 - 1.0 / mu);
    var part = 1.0;
    if (abs(x) >= 1e-3) { part = (1.0 - exp(min(-x, 60.0))) / x; }
    once = tau / mu * exp(-min(tau / mu, 80.0)) * part;
  }
  let ca = -dot(d, s);
  let al = acos(clamp(ca, -1.0, 1.0));
  let big = 0.75 * ((1.0 + ca) * (1.0 + ca) * 0.9 + 0.12) * (1.0 + 0.4 * exp(-al / 0.05));
  let again = 0.9 * (1.0 - exp(-1.2 * tau)) * m0 * select(exp(-0.8 * tau), 1.0, lit);
  return g.colour * 0.25 * once * (big * (1.0 - g.dust) + tilt_dust(ca) * g.dust) + 0.28 * g.colour * g.colour * again * (1.0 - g.dust);
}

// Every place where the ray meets one of them, among the hits of the flat rings.
fn tilts_meet(d: vec3f, p: vec2f, len: f32, pixel: f32) {
  for (var k = 0u; k < rings.tilted; k++) {
    let T = rings.tilts[k];
    let b = balls[T.ball];
    var m = cross(d, b.dir);
    if (b.ahead > 0.5) {
      let c = vec3f(b.at, -1.0);
      let o = p - b.at;
      m = vec3f(-o.y, o.x, o.x * c.y - o.y * c.x) / (len * length(c));
    }
    // The ray from its nearest place to the planet's middle, which is exact from any distance.
    let far = b.dist / b.radius;
    let nearest = far * cross(d, m);
    let middle = far * dot(d, b.dir);
    let o = tilt_axes(T, nearest);
    let way = tilt_axes(T, d);
    let reach = tilt_reach(T, o, way, 0.02 - middle);
    if (reach.y <= reach.x) { continue; }
    let h = (reach.y - reach.x) / 240.0;
    let cloudy = tilt_row(T, T.a0).more.x > 0.0;
    var was = 0.0;
    var met = vec2f(0.0);
    for (var i = 0; i <= 240 && ring_many < RING_HITS - 1u; i++) {
      let t = reach.x + h * f32(i);
      let e = tilt_high(T, o + t * way);
      if (cloudy) { let x = tilt_cloud(T, o + t * way) * h; met += x * vec2f(1.0, t); continue; }
      if (i > 0 && was * e < 0.0) {
        let to = tilt_between(T, o, way, t - h, t, was);
        let q = o + to * way;
        let a = tilt_orbit(T, q);
        let n = tilt_square(T, q);
        // The pixel's patch on the ring, square to its orbits.
        let foot = tilt_foot(n, way, (to + middle) * pixel);
        let wide = length(vec2f(dot(foot.a, normalize(q)), dot(foot.b, normalize(q))));
        let mu = max(abs(dot(n, way)), 0.01);
        let share = tilt_share(T, a, wide, tilt_bunch(T, q, n, a, tilt_row(T, a).more.w, (to + middle) * pixel) / mu);
        if (share < 1.0) {
          let g = tilt_row(T, a);
          let tau = -mu * log(max(share, 1e-30));
          let at = (nearest + to * d) * b.radius;
          var sum = vec3f(0.0);
          for (var s = 0u; s < min(view.sources, 2u); s++) {
            let star = pairs[b.id * view.balls + sources[s].body];
            let sun = star.xyz - at;
            let off = length(sun);
            let v = tilt_axes(T, sun / off);
            let open = tilt_shade(q, v, T.inv, star.w / off);
            if (open <= 0.0) { continue; }
            let near = KM_PER_AU / off;
            sum += tilt_light(g, n, way, v, tau) * open * ring_moons(b.id, at, sun / off, star.w / off) * tilt_passed(T.ball, q + 0.03 * v, v, foot) * sources[s].flux * near * near / 3.14159265;
          }
          ring_hits[ring_many] = RingHit((to + middle) * b.radius, sum, share);
          ring_many += 1u;
          rings_left += 1u;
        }
      }
      was = e;
    }
    if (met.x > 0.0 && ring_many < RING_HITS - 1u && view.sources > 0u) {
      // A cloud of dust, so thin that it hides nothing.
      let t = met.y / met.x;
      let sun = pairs[b.id * view.balls + sources[0].body].xyz - (nearest + t * d) * b.radius;
      let near = KM_PER_AU / length(sun);
      ring_hits[ring_many] = RingHit((t + middle) * b.radius, vec3f(0.30, 0.24, 0.19) * 0.25 * met.x * tilt_dust(-dot(d, normalize(sun))) * sources[0].flux * near * near / 3.14159265, 1.0);
      ring_many += 1u;
      rings_left += 1u;
    }
  }
}
