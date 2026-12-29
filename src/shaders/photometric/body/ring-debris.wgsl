// Debris on free orbits, each piece its own: `rings_debris` of cloud/rings-ice-2 (src/photometric/body/rings/debris.ts). Its map lies in the place of the flat rings' tables, a texel for each
// radius and angle: depth of stones, of dust, height of its middle, and in ten thousandths its spread with the glow of fresh impacts behind the point. Between them the cloud is a bell.
const DEBRIS_R = 512u;
const DEBRIS_A = 1120u;
struct DebrisHere { stones: f32, dust: f32, mid: f32, wide: f32, glow: f32 }
fn debris_texel(i: u32, j: u32) -> DebrisHere {
  let v = ring_texel(rings.debris.first + (j % DEBRIS_A) * DEBRIS_R + min(i, DEBRIS_R - 1u));
  return DebrisHere(v.x, v.y, v.z, floor(v.w) * 1e-4, fract(v.w) / 0.99);
}
fn debris_mix(a: DebrisHere, b: DebrisHere, f: f32) -> DebrisHere { return DebrisHere(mix(a.stones, b.stones, f), mix(a.dust, b.dust, f), mix(a.mid, b.mid, f), mix(a.wide, b.wide, f), mix(a.glow, b.glow, f)); }
fn debris_at(p: vec3f) -> DebrisHere {
  let T = rings.debris;
  let x = (length(p.xy) - T.a0) / (T.da * f32(DEBRIS_R)) * f32(DEBRIS_R) - 0.5;
  if (x < 0.0 || x > f32(DEBRIS_R) - 1.0) { return DebrisHere(0.0, 0.0, 0.0, 1.0, 0.0); }
  let y = fract((atan2(p.y, p.x) - T.spin) / 6.2831853) * f32(DEBRIS_A) + f32(DEBRIS_A) - 0.5;
  let i = u32(x);
  let j = u32(y);
  return debris_mix(debris_mix(debris_texel(i, j), debris_texel(i + 1u, j), fract(x)), debris_mix(debris_texel(i, j + 1u), debris_texel(i + 1u, j + 1u), fract(x)), fract(y));
}
const DEBRIS_TALL = 0.8;     // it is not looked for higher over the planet's equator than this
// The other map, of pieces all made on one line in the equator (rows: 1; spin: its way): 90 places along it, 56 distances from it in even ratios, 112 angles; stones, dust and glow by volume.
fn debris_along(u: f32) -> f32 {
  let x = abs(u);
  var i = x / 1.4 * 9.0;
  if (x > 2.3) { i = 32.0 + (x - 2.3) / 2.7 * 12.5; } else if (x > 1.4) { i = 9.0 + (x - 1.4) / 0.9 * 23.0; }
  return 44.5 + select(-i, i, u > 0.0);
}
fn debris_line(p: vec3f) -> vec3f {
  let c = cos(rings.debris.spin);
  let s = sin(rings.debris.spin);
  let q = vec3f(p.x * c + p.y * s, p.y * c - p.x * s, p.z);
  let at = vec3f(debris_along(q.x), max(log(max(length(q.yz), 1e-6) / 0.006) / 0.1225, 0.0), fract(atan2(q.z, q.y) / 6.2831853) * 112.0 + 111.5);
  if (at.x < 0.0 || at.x >= 88.999 || at.y >= 54.999) { return vec3f(0.0); }
  let i = vec3u(at);
  let f = at - vec3f(i);
  var o = vec3f(0.0);
  for (var k = 0u; k < 8u; k++) {
    let e = vec3u(k & 1u, (k >> 1u) & 1u, k >> 2u);
    let w = mix(1.0 - f, f, vec3f(e));
    let j = i + e;
    o += w.x * w.y * w.z * ring_texel(rings.debris.first + ((j.z % 112u) * 90u + j.x) * 56u + j.y).rgb;
  }
  return o;
}
fn debris_meet(d: vec3f, p: vec2f, len: f32) {
  let T = rings.debris;
  if (T.rows == 0u || ring_many >= RING_HITS || view.sources == 0u) { return; }
  let b = balls[T.ball];
  var m = cross(d, b.dir);
  if (b.ahead > 0.5) {
    let c = vec3f(b.at, -1.0);
    let o = p - b.at;
    m = vec3f(-o.y, o.x, o.x * c.y - o.y * c.x) / (len * length(c));
  }
  let far = b.dist / b.radius;
  let nearest = far * cross(d, m);
  let middle = far * dot(d, b.dir);
  let o = vec3f(dot(nearest, T.east), dot(nearest, cross(T.east, T.pole)), dot(nearest, T.pole));
  let way = vec3f(dot(d, T.east), dot(d, cross(T.east, T.pole)), dot(d, T.pole));
  let rim = T.a0 + T.da * f32(DEBRIS_R);
  // Within its drum: round, and level above and below.
  let line = T.rows == 1u;
  let q = select(rim * rim + DEBRIS_TALL * DEBRIS_TALL, 25.0, line) - dot(o, o);
  if (q <= 0.0) { return; }
  var from_ = max(-sqrt(q), 0.02 - middle);
  var to = sqrt(q);
  if (abs(way.z) > 1e-6 && !line) { let u = (-DEBRIS_TALL - o.z) / way.z; let v = (DEBRIS_TALL - o.z) / way.z; from_ = max(from_, min(u, v)); to = min(to, max(u, v)); }
  // The planet hides what lies behind it.
  let k = vec3f(1.0, 1.0, T.inv);
  let w = way * k;
  let c = o * k;
  let hb = dot(c, w) / dot(w, w);
  let hq = hb * hb - (dot(c, c) - 1.0) / dot(w, w);
  if (hq > 0.0 && -hb - sqrt(hq) > from_) { to = min(to, -hb - sqrt(hq)); }
  if (to <= from_) { return; }
  let star = pairs[b.id * view.balls + sources[0].body];
  let sun = star.xyz - nearest * b.radius;
  let off = length(sun);
  let s = tilt_axes(Tilt(T.pole, T.ball, T.east, 0u, 0.0, 0.0, 0u, 0u, 0.0, 0.0, 1.0, 0.0), sun / off);
  let ca = -dot(way, s);
  let dusty = 0.4 * tilt_lobe(0.75, -ca) + 0.6 * tilt_lobe(0.1, -ca);
  let stony = 0.75 * ((1.0 + ca) * (1.0 + ca) * 0.9 + 0.12);
  // Steps that reach a bell's width where it is thin and stride over what is empty.
  var tau = 0.0;
  var sum = vec3f(0.0);
  var t = from_;
  if (line) {
    let axis = vec3f(cos(T.spin), sin(T.spin), 0.0);
    for (var i = 0; i < 300 && t < to; i++) {
      let p = o + t * way;
      // The thread on the line is thin: steps as long as a part of the way to it.
      let h = min(clamp(0.22 * length(p - dot(p, axis) * axis), 0.004, 0.16), to - t);
      let x = p + 0.5 * h * way;
      let g = debris_line(x) * h;
      tau += g.x + g.y;
      let lit = 0.25 * tilt_shade(x, s, T.inv, star.w / off);
      sum += T.stones * (g.x * stony * lit) + T.dust * (g.y * dusty * lit) + 0.35 * g.z * 0.5 * (T.stones + T.dust);
      t += h;
    }
  }
  for (var i = 0; i < 300 && t < to; i++) {
    let here = debris_at(o + t * way);
    let high = o.z + t * way.z - here.mid;
    let wide = max(here.wide, 0.004);
    let h = clamp(max(0.35 * wide, 0.45 * (abs(high) - 3.0 * wide)) / max(abs(way.z), 0.05), 0.005, 0.04);
    let x = o + (t + 0.5 * h) * way;
    let g = debris_at(x);
    let y = (x.z - g.mid) / max(g.wide, 0.004);
    let thick = exp(-0.5 * y * y) / (max(g.wide, 0.004) * 2.5066) * min(h, to - t);
    if (thick * (g.stones + g.dust) > 0.0) {
      tau += thick * (g.stones + g.dust);
      let lit = 0.25 * tilt_shade(x, s, T.inv, star.w / off);
      sum += thick * (T.stones * (g.stones * stony * lit) + T.dust * (g.dust * dusty * lit) + 0.35 * T.glow * g.glow * 0.5 * (T.stones + T.dust));
    }
    t += h;
  }
  if (tau <= 1e-6) { return; }
  let near = KM_PER_AU / off;
  // Pieces shade one another, and light goes on among them.
  let light = sum * (1.0 - exp(-tau)) / max(tau, 1e-6) * (1.0 + 0.5 * tau / (1.0 + tau));
  ring_hits[ring_many] = RingHit(max(from_ + middle, 0.02) * b.radius, light * sources[0].flux * near * near / 3.14159265, exp(-tau));
  ring_many += 1u;
  rings_left += 1u;
}
