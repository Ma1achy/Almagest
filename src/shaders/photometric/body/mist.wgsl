// Mist: falling water and cloud that hangs about one thing (src/engine/surface/mist.ts), as a field in the one march of the air. The list lies behind the air's tables, so
// it needs no binding of its own. A ray first notes the bodies it crosses (mist_gather); the march of the air takes each in when it comes to it (mist_met). Without a list
// that is one comparison a ray and one a step. Forms by alien-lands/more.rs (cloud/alien-lands). Lengths in m, from the eye on the view's axes. Goes with air.wgsl.
const MIST_FALL_STEPS = 24u;
const MIST_PUFF_STEPS = 16u;
const MIST_HITS = 6u;   // on one ray; what lies behind six is hidden or thin
struct MistBody { at: vec3f, sort: u32, half: vec3f, loss: f32, x: vec3f, size: f32, y: vec3f, seed: f32, z: vec3f, reach: f32, wind: vec2f, pull: f32, there: f32 }
struct MistHit { light: vec3f, left: f32, at: f32 }   // at: km along the ray to where its light comes from
var<private> mist_hits: u32;
var<private> mist_list: array<MistHit, MIST_HITS>;
fn mist_count() -> u32 { return u32(air.mist.x); }
fn mist_body(i: u32) -> MistBody {
  let o = i * 6u;
  let a = air.mists[o]; let b = air.mists[o + 1u]; let c = air.mists[o + 2u]; let d = air.mists[o + 3u]; let e = air.mists[o + 4u]; let f = air.mists[o + 5u];
  return MistBody(a.xyz, u32(a.w), b.xyz, b.w, c.xyz, c.w, d.xyz, d.w, e.xyz, e.w, f.xy, f.z, f.w);
}
fn mist_own(m: MistBody, v: vec3f) -> vec3f { return vec3f(dot(v, m.x), dot(v, m.y), dot(v, m.z)); }
fn mist_mid(m: MistBody) -> vec3f { return m.at - m.z * select(0.0, 0.5 * m.half.z, m.sort == 1u); }
fn mist_hash(c: vec3i) -> f32 {
  var h = (bitcast<u32>(c.x) * 0x8da6b343u) ^ (bitcast<u32>(c.y) * 0xd8163841u) ^ (bitcast<u32>(c.z) * 0xcb1ab31fu);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12u)) * 0x297a2d39u;
  return f32((h ^ (h >> 15u)) & 0xffffffu) / 8388608.0 - 1.0;
}
// Between -1 and 1.
fn mist_noise(p: vec3f) -> f32 {
  let c = floor(p);
  let f = p - c;
  let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let i = vec3i(c);
  let a = mix(mix(mist_hash(i), mist_hash(i + vec3i(1, 0, 0)), w.x), mix(mist_hash(i + vec3i(0, 1, 0)), mist_hash(i + vec3i(1, 1, 0)), w.x), w.y);
  let b = mix(mix(mist_hash(i + vec3i(0, 0, 1)), mist_hash(i + vec3i(1, 0, 1)), w.x), mix(mist_hash(i + vec3i(0, 1, 1)), mist_hash(i + vec3i(1, 1, 1)), w.x), w.y);
  return mix(a, b, w.z);
}
fn mist_fbm(p0: vec3f, n: u32) -> f32 {
  var p = p0;
  var a = 0.5;
  var s = 0.0;
  for (var i = 0u; i < n; i++) { s += a * mist_noise(p); a *= 0.5; p = vec3f(p.x * 1.6 + p.y * 1.2 + 3.7, p.y * 1.6 - p.x * 1.2 + 1.3, p.z * 2.0 + 5.1); }
  return s;
}
// Light lost for each metre in a puff. q: from its middle on its own axes, m.
fn mist_puff(m: MistBody, q: vec3f, fine: u32) -> f32 {
  var r = q / m.half;
  if (r.z < 0.0) { r.z *= 1.0 + m.wind.x; }   // flatter below
  let e = 1.0 - dot(r, r);
  if (e <= 0.0) { return 0.0; }
  let s = q / m.size + vec3f(m.seed * 7.3, m.seed * 3.1, m.seed);
  let n = 1.5 * mist_fbm(s, fine) - 0.25 * abs(mist_fbm(s * 2.7 + vec3f(5.0, 1.0, 2.0), max(fine, 2u) - 1u));
  return m.loss * smoothstep(0.0, 0.75, e * 0.85 + n - 0.42) * smoothstep(0.0, 0.55, e);
}
// Fog that lies level (more.rs `loss`, kind 2): thick below, torn above.
fn mist_layer(m: MistBody, p: vec3f, fine: u32) -> f32 {
  let q = p / m.half;
  let e = 1.0 - q.x * q.x - q.y * q.y;
  if (abs(q.z) > 1.0 || e <= 0.0) { return 0.0; }
  let n = mist_fbm(vec3f(p.xy, p.z * 1.9) / m.size + vec3f(m.seed * 7.3, m.seed * 3.1, m.seed), fine);
  let top = 0.55 + 0.9 * n;
  return m.loss * smoothstep(0.0, 0.3, e) * (1.0 - smoothstep(top - 0.55, top, q.z)) * (0.55 + 0.9 * clamp(0.5 + n, 0.0, 1.0)) * smoothstep(-1.0, -0.8, q.z);
}
// Falling water, followed by the moment it left the lip: a sheet, then clots, then drops that air holds up. Loss is 3 times the share of water over the drops' width.
// q: from the lip; x its way out, y along it, z up. The sheet parts near 6 q^0.32 m (Horeni).
fn mist_fall(m: MistBody, q: vec3f, fine: u32) -> f32 {
  let h = -q.z;
  if (h < 0.0 || h > m.half.z) { return 0.0; }
  let lip = 6.0 * pow(m.loss, 0.32);
  let part = h / lip;
  let mist = 1.0 - exp(-pow(h / (24.0 * lip), 1.6));   // share of the water that is mist by now
  let vt = 24.0 * (1.0 - mist) + 5.0 * mist;
  let k = min(h * m.pull / (vt * vt), 40.0);
  let e2 = exp(min(k, 8.0));
  let took = vt / m.pull * select(log(e2 + sqrt(max(e2 * e2 - 1.0, 0.0))), k + 0.6931, k > 8.0);
  let v = max(vt * sqrt(max(1.0 - exp(-2.0 * h * m.pull / (vt * vt)), 1e-4)), m.size);
  let born = air.mist.y - took;
  let sway = 0.05 * h * (0.35 + mist);
  let mid = m.wind * mist * 0.55 * took + sway * vec2f(mist_noise(vec3f(born * 0.33, m.seed, 1.0)), mist_noise(vec3f(born * 0.33, m.seed, 7.0)));
  let away = m.size * min(took, 1.5 + 0.2 * took);
  let wide = vec2f(0.10 + 0.018 * h + 0.085 * mist * h, m.half.x * (1.0 - 0.35 * clamp(part / 3.0, 0.0, 1.0) * (1.0 - mist)) + (0.018 + 0.085 * mist) * h);
  let a = vec2f(q.x - away, q.y) - mid;
  let r = a / wide;
  let b2 = r.y * r.y;
  // It thins to nothing at the foot of what is followed.
  let e = exp(-r.x * r.x) * exp(-b2 * (0.8 + b2)) * smoothstep(m.half.z, 0.8 * m.half.z, h);
  if (e < 0.004) { return 0.0; }
  let big = 1.0 / (0.55 + 0.05 * h);
  let c = vec2f(a.y * big, born * 1.5);
  // The lattice is turned and bent, another way for each size, so that no squares show.
  let bend = mist_noise(vec3f(c.x * 0.7 + 0.31 * c.y, c.y * 0.6 - 0.27 * c.x, m.seed + 50.0));
  var n = 0.0;
  let sizes = array<vec4f, 4>(vec4f(1.0, 0.45, 0.62, 0.0), vec4f(2.3, 1.15, 0.44, 9.0), vec4f(5.1, 0.7, 0.32, 19.0), vec4f(11.7, 1.9, 0.21, 29.0));
  for (var i = 0u; i < min(fine, 4u); i++) {
    let z = sizes[i];
    let g = vec2f(c.x * z.x + 0.55 * bend, c.y * z.x * 0.95 + 0.4 * bend);
    n += z.z * mist_noise(vec3f(g.x * cos(z.y) - g.y * sin(z.y), g.x * sin(z.y) + g.y * cos(z.y), m.seed + z.w + 0.6 * a.x * big * z.x));
  }
  let open = smoothstep(0.4, 2.0, part) * (1.0 - 0.45 * mist);
  let clot = smoothstep(-0.5 + 0.55 * open, 0.15 + 0.85 * open, n);
  var lace = 1.0;
  if (mist > 0.02) {
    let z = q.z * 0.42 + took * 1.1;
    let w = vec3f(q.x * 0.83 + z * 0.41 - q.y * 0.37, q.y * 0.86 - z * 0.33 + q.x * 0.29, z * 0.85 + 0.35 * q.x + 0.4 * q.y) / (1.6 + 0.07 * h);
    lace = clamp(0.62 + 1.15 * mist_fbm(w + vec3f(m.seed), max(fine, 3u)), 0.0, 1.0);
  }
  let water = m.loss * 2.0 * m.half.x / (v * wide.x * wide.y * 3.1416);
  let drop = 0.009 * (1.0 - mist) * (1.0 - mist) + 0.0011;
  return e * min(3.0 * water / drop, 14.0) * ((1.0 - mist) * clot * (1.0 + 0.8 * open) + mist * lace * lace);
}
fn mist_loss(m: MistBody, q: vec3f, fine: u32) -> f32 { if (m.sort == 1u) { return mist_fall(m, q, fine); } if (m.sort == 2u) { return mist_layer(m, q, fine); } if (m.sort == 3u) { return m.loss; } return mist_puff(m, q, fine); }
// From and to where a ray is in the body, m. o: the eye from its origin, on its axes.
fn mist_span(m: MistBody, o: vec3f, d: vec3f) -> vec2f {
  if (m.sort == 1u || m.sort == 2u) {
    let low = select(-m.half, vec3f(-m.half.y, -m.half.y, -m.half.z), m.sort == 1u);
    let high = select(m.half, vec3f(m.half.y, m.half.y, 0.5), m.sort == 1u);
    let i = 1.0 / select(d, vec3f(1e-9), abs(d) < vec3f(1e-9));
    let a = (low - o) * i;
    let b = (high - o) * i;
    let n = min(a, b);
    let f = max(a, b);
    return vec2f(max(max(n.x, n.y), max(n.z, 0.0)), min(f.x, min(f.y, f.z)));
  }
  let p = o / m.half;
  let q = d / m.half;
  let a = dot(q, q);
  let b = dot(p, q);
  let e = b * b - a * (dot(p, p) - 1.0);
  if (e <= 0.0) { return vec2f(1.0, 0.0); }
  return vec2f(max((-b - sqrt(e)) / a, 0.0), (-b + sqrt(e)) / a);
}
// A star's light in drops that have thrown it about: four orders, each weaker, more even and less dimmed (after Wrenninge and others 2013).
fn mist_thrown(c: f32, depth: f32) -> f32 {
  var a = 1.0;
  var b = 1.0;
  var k = 1.0;
  var s = 0.0;
  for (var i = 0u; i < 4u; i++) {
    let g = vec2f(0.82, -0.18) * k;
    let hg = 0.0795775 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, vec2f(1.5));
    s += a * exp(-depth * b) * (0.72 * hg.x + 0.28 * hg.y);
    a *= 0.62;
    b *= 0.34;
    k *= 0.55;
  }
  return s;
}

// Depth of all mist from a place toward a sun: three steps to a body. For the ground, and for the air that lies in its shade.
fn mist_depth(p: vec3f, way: vec3f, steps: u32) -> f32 {
  var depth = 0.0;
  for (var i = 0u; i < mist_count() && depth < 8.0; i++) {
    let m = mist_body(i);
    let to = mist_mid(m) - p;
    let along = dot(to, way);
    if (along < -m.reach || dot(to, to) - along * along > m.reach * m.reach) { continue; }
    let o = mist_own(m, p - m.at);
    let w = mist_own(m, way);
    let span = mist_span(m, o, w);
    if (span.y <= span.x) { continue; }
    let dt = (span.y - span.x) / f32(steps);
    for (var k = 0u; k < steps; k++) { depth += dt * m.there * mist_loss(m, o + w * (span.x + (f32(k) + 0.5) * dt), 2u); }
  }
  return depth;
}
// The bodies on a ray, the nearest first, lit; to `end`, km. eye: from the ball's middle, km. `dim`: share of each sun that the planet's own clouds let down here.
fn mist_gather(b: Ball, eye: vec3f, d: vec3f, end: f32, own: f32, dim: vec4f) {
  mist_hits = 0u;
  if (air.mist.x < 1.0 || air.body != b.id) { return; }
  // The camera's own ray begins at nothing, to the last bit.
  let from_ = (eye + b.dir * b.dist) * 1000.0;
  for (var i = 0u; i < mist_count() && mist_hits < MIST_HITS; i++) {
    let m = mist_body(i);
    // The ball round it first: most rays pass by.
    let to = mist_mid(m) - from_;
    let along = dot(to, d);
    if (along < -m.reach || dot(to, to) - along * along > m.reach * m.reach) { continue; }
    let span = mist_span(m, mist_own(m, from_ - m.at), mist_own(m, d));
    let last = min(span.y, end * 1000.0);
    if (last <= span.x) { continue; }
    let one = mist_walk(b, m, from_, d, span.x, last, own, dim);
    if (one.left >= 0.9999) { continue; }
    mist_list[mist_hits] = one;
    mist_hits++;
  }
}
fn mist_walk(b: Ball, m: MistBody, eye: vec3f, d: vec3f, from_: f32, to: f32, own: f32, dim: vec4f) -> MistHit {
  let o = mist_own(m, eye - m.at);
  let w = mist_own(m, d);
  let steps = select(MIST_PUFF_STEPS, MIST_FALL_STEPS, m.sort == 1u);
  let dt = (to - from_) / f32(steps);
  // Detail down to two pixels.
  let even = m.sort == 3u;
  let lump = select(select(m.size, 1.0, even), 0.55 + 0.025 * m.half.z, m.sort == 1u);
  let fine = u32(clamp(log2(lump / max(2.0 * (from_ + length(eye)) / view.focal, 1e-3)) + 2.0, 2.0, 5.0));
  var got = MistHit(vec3f(0.0), 1.0, 0.0);
  var seen = 0.0;
  // The suns and the sky at its middle: it is small beside the air.
  let mid = (eye + d * 0.5 * (from_ + to)) / 1000.0 - b.dir * b.dist;
  let up = normalize(mid);
  let h = max(length(mid) - b.radius, 0.0);
  let dip = b.radius / (b.radius + h);
  let here = BodyPoint(b.id, up, -sqrt(max(1.0 - dip * dip, 0.0)), h);
  var beams: array<vec3f, 4>;
  var ways: array<vec3f, 4>;
  var turns: array<f32, 4>;
  var sky = vec3f(0.0);
  let suns = min(view.sources, 4u);
  for (var k = 0u; k < suns; k++) {
    let l = light_at(here, k);
    let rise = dot(up, l.dir);
    beams[k] = l.light * air_beam(h, rise, b.radius) * dim[k];
    // From the sky, and from the ground below.
    sky += l.whole * air_sky(h, rise) + b.albedo * beams[k] * max(rise, 0.0);
    ways[k] = mist_own(m, l.dir);
    turns[k] = dot(d, l.dir);
  }
  for (var i = 0u; i < steps && got.left > 0.005; i++) {
    let t = from_ + (f32(i) + own) * dt;
    let q = o + w * t;
    let loss = mist_loss(m, q, fine) * m.there;
    if (loss <= 0.0) { continue; }
    var light = 0.5 * sky / 3.14159265 * select(0.35 + 0.65 * exp(-0.3 * loss * lump), 1.0, even);
    for (var k = 0u; k < suns; k++) {
      if (all(beams[k] <= vec3f(0.0))) { continue; }
      if (even) {
        // Three quarters thrown ahead, one all ways (the plant maker's own light, draw/main.rs `beam`).
        let g = m.size;
        light += beams[k] * 0.0795775 * (0.75 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * turns[k], 1.5) + 0.25);
        continue;
      }
      // Depth toward the sun, three steps, each longer.
      var deep = 0.0;
      var gone = 0.0;
      var s = 0.12 * select(min(m.half.x, m.half.z), m.half.x + 0.06 * -q.z, m.sort == 1u);
      for (var j = 0u; j < 3u; j++) { deep += s * mist_loss(m, q + ways[k] * (gone + 0.5 * s), 2u) * m.there; gone += s; s *= 2.2; }
      light += beams[k] * mist_thrown(turns[k], deep);
    }
    let stop = got.left * (1.0 - exp(-loss * dt));
    got.light += stop * light;
    got.at += stop * t;
    seen += stop;
    got.left -= stop;
  }
  got.at /= max(seen, 1e-9) * 1000.0;
  return got;
}
// The march of the air has gone from `before` to `t`, km: what mist it met there.
fn mist_met(o: Haze, before: f32, t: f32) -> Haze {
  var h = o;
  for (var i = 0u; i < mist_hits; i++) {
    let one = mist_list[i];
    if (one.at <= before || one.at > t) { continue; }
    h.light += h.soft * one.light;
    h.soft *= one.left;
    h.sharp *= one.left;
  }
  return h;
}

// Small lamps of things: glowing plants, fireflies, windows (engine/surface/lamps.ts). Nothing stands in their way here.
fn lamp_count() -> u32 { return u32(air.mist.z); }
struct LampHere { way: vec3f, light: vec3f }
fn lamp_at(i: u32, p: vec3f) -> LampHere {
  let a = air.lamps[2u * i];
  let q = a.xyz - p;
  let far = dot(q, q);
  return LampHere(q / sqrt(max(far, 1e-12)), air.lamps[2u * i + 1u].rgb / (far + a.w * a.w));
}
// Their light on a face, both on the view's axes. p: m from the eye.
fn lamps_on(p: vec3f, n: vec3f) -> vec3f {
  var sum = vec3f(0.0);
  for (var i = 0u; i < lamp_count(); i++) { let l = lamp_at(i, p); sum += l.light * max(dot(n, l.way), 0.0); }
  return sum;
}
