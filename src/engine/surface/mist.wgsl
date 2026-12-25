// Mist over the joined picture: falling water and cloud about a thing (mist.ts). Each body is walked by itself, the nearest first; what the picture holds stands before
// or behind it by its distance. Follows on packed-light, body/light, body/air, the sun view and the rows of mist.ts. Forms by alien-lands/more.rs (cloud/alien-lands).
struct View { size: vec2f, focal: f32, omega: f32, balls: u32, sources: u32, near: f32, pad: f32 }
struct MistNow { count: u32, top: u32, rows: u32, seconds: f32 }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(5) var<storage, read> pool: array<u32>;   // the rows
@group(0) @binding(13) var<uniform> sun_view: SunView;
@group(0) @binding(14) var sun_depth: texture_depth_2d_array;
@group(0) @binding(16) var sun_near: sampler_comparison;
@group(1) @binding(0) var<uniform> mist_now: MistNow;
@group(1) @binding(1) var drawn_light: texture_2d<u32>;
@group(1) @binding(2) var drawn_dist: texture_2d<f32>;
@group(1) @binding(3) var drawn_through: texture_2d<f32>;
@group(1) @binding(4) var out_light: texture_storage_2d<r32uint, write>;
@group(1) @binding(5) var out_through: texture_storage_2d<rgba8unorm, write>;

const MIST_FALL_STEPS = 24u;
const MIST_PUFF_STEPS = 16u;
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
fn mist_puff(m: MistRow, q: vec3f, fine: u32) -> f32 {
  var r = q / m.half;
  if (r.z < 0.0) { r.z *= 1.9; }   // flatter below
  let e = 1.0 - dot(r, r);
  if (e <= 0.0) { return 0.0; }
  let s = q / m.size + vec3f(m.seed * 7.3, m.seed * 3.1, m.seed);
  let n = 1.5 * mist_fbm(s, fine) - 0.25 * abs(mist_fbm(s * 2.7 + vec3f(5.0, 1.0, 2.0), max(fine, 2u) - 1u));
  return m.loss * smoothstep(0.0, 0.75, e * 0.85 + n - 0.42) * smoothstep(0.0, 0.55, e);
}
// Falling water, followed by the moment it left the lip: a sheet, then clots, then drops that air holds up. Loss is 3 times the share of water over the drops' width.
// q: from the lip; x its way out, y along it, z up. The sheet parts near 6 q^0.32 m (Horeni).
fn mist_fall(m: MistRow, q: vec3f, fine: u32) -> f32 {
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
  let born = mist_now.seconds - took;
  let sway = 0.05 * h * (0.35 + mist);
  let mid = m.wind * mist * 0.55 * took + sway * vec2f(mist_noise(vec3f(born * 0.33, m.seed, 1.0)), mist_noise(vec3f(born * 0.33, m.seed, 7.0)));
  let out = m.size * min(took, 1.5 + 0.2 * took);
  let wide = vec2f(0.10 + 0.018 * h + 0.085 * mist * h, m.half.x * (1.0 - 0.35 * clamp(part / 3.0, 0.0, 1.0) * (1.0 - mist)) + (0.018 + 0.085 * mist) * h);
  let a = vec2f(q.x - out, q.y) - mid;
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
fn mist_loss(m: MistRow, q: vec3f, fine: u32) -> f32 { if (m.sort == 1u) { return mist_fall(m, q, fine); } return mist_puff(m, q, fine); }
// From and to where a ray is in the body, m. o: the eye from its origin, on its axes.
fn mist_span(m: MistRow, o: vec3f, d: vec3f) -> vec2f {
  if (m.sort == 1u) {
    let low = vec3f(-m.half.y, -m.half.y, -m.half.z);
    let high = vec3f(m.half.y, m.half.y, 0.5);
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
struct Walked { light: vec3f, left: f32, at: f32 }   // at: m to where its light comes from
fn mist_walk(m: MistRow, d: vec3f, from_: f32, to: f32, own: f32, pixel: f32) -> Walked {
  let b = balls[m.body];
  let o = vec3f(dot(-m.at, m.x), dot(-m.at, m.y), dot(-m.at, m.z));
  let w = vec3f(dot(d, m.x), dot(d, m.y), dot(d, m.z));
  let steps = select(MIST_PUFF_STEPS, MIST_FALL_STEPS, m.sort == 1u);
  let dt = (to - from_) / f32(steps);
  // Detail down to two pixels.
  let lump = select(m.size, 0.55 + 0.025 * m.half.z, m.sort == 1u);
  let fine = u32(clamp(log2(lump / max(2.0 * from_ * pixel, 1e-3)) + 2.0, 2.0, 5.0));
  var out = Walked(vec3f(0.0), 1.0, 0.0);
  var seen = 0.0;
  // The suns and the sky at its middle: it is small beside the air.
  let mid = d * 0.5 * (from_ + to) / 1000.0;
  let up = normalize(mid - b.dir * b.dist);
  let h = max(length(mid - b.dir * b.dist) - b.radius, 0.0);
  let dip = b.radius / (b.radius + h);
  let here = BodyPoint(m.body, up, -sqrt(max(1.0 - dip * dip, 0.0)), h);
  var beams: array<vec3f, 4>;
  var ways: array<vec3f, 4>;
  var turns: array<f32, 4>;
  var sky = vec3f(0.0);
  let suns = min(view.sources, 4u);
  for (var k = 0u; k < suns; k++) {
    let l = light_at(here, k);
    let rise = dot(up, l.dir);
    var beam = l.light;
    if (has_air(m.body)) { beam *= air_beam(h, rise, b.radius); sky += l.whole * air_sky(h, rise); }
    sky += b.albedo * beam * max(rise, 0.0);   // from the ground below, as from above
    beams[k] = beam;
    ways[k] = vec3f(dot(l.dir, m.x), dot(l.dir, m.y), dot(l.dir, m.z));
    turns[k] = dot(d, l.dir);
  }
  for (var i = 0u; i < steps && out.left > 0.005; i++) {
    let t = from_ + (f32(i) + own) * dt;
    let q = o + w * t;
    let loss = mist_loss(m, q, fine) * m.there;
    if (loss <= 0.0) { continue; }
    var light = 0.5 * sky / 3.14159265 * (0.35 + 0.65 * exp(-0.3 * loss * lump));
    for (var k = 0u; k < suns; k++) {
      if (all(beams[k] <= vec3f(0.0))) { continue; }
      // Depth toward the sun, three steps, each longer.
      var deep = 0.0;
      var gone = 0.0;
      var s = 0.12 * select(min(m.half.x, m.half.z), m.half.x + 0.06 * -q.z, m.sort == 1u);
      for (var j = 0u; j < 3u; j++) { deep += s * mist_loss(m, q + ways[k] * (gone + 0.5 * s), 2u) * m.there; gone += s; s *= 2.2; }
      light += beams[k] * view_share(d * t, up, k) * mist_thrown(turns[k], deep);
    }
    let stop = out.left * (1.0 - exp(-loss * dt));
    out.light += stop * light;
    out.at += stop * t;
    seen += stop;
    out.left -= stop;
  }
  out.at /= max(seen, 1e-9);
  return out;
}

@compute @workgroup_size(8, 8) fn mist_over(@builtin(global_invocation_id) id0: vec3u) {
  let id = vec2u(id0.x, id0.y + mist_now.top);
  if (id0.y >= mist_now.rows || any(vec2f(id) >= view.size)) { return; }
  let word = textureLoad(drawn_light, id, 0).x;
  let passes = textureLoad(drawn_through, id, 0);
  let far = textureLoad(drawn_dist, id, 0).x * 1000.0;
  let ray = vec3f((vec2f(id) + 0.5 - 0.5 * view.size) / view.focal, -1.0);
  let len = length(ray);
  let d = ray / len;
  let end = select(1e9, far, far > 0.0);
  let own = fract(52.9829189 * fract(0.06711056 * f32(id.x) + 0.00583715 * f32(id.y)));
  var light = vec3f(0.0);
  var left = 1.0;
  for (var i = 0u; i < mist_now.count && left > 0.005; i++) {
    let m = mist_read(i * MIST_WORDS);
    // The ball round it first: most rays pass by.
    let mid = m.at - m.z * select(0.0, 0.5 * m.half.z, m.sort == 1u);
    let along = dot(mid, d);
    if (dot(mid, mid) - along * along > m.reach * m.reach || along < -m.reach) { continue; }
    let span = mist_span(m, vec3f(dot(-m.at, m.x), dot(-m.at, m.y), dot(-m.at, m.z)), vec3f(dot(d, m.x), dot(d, m.y), dot(d, m.z)));
    let to = min(span.y, end);
    if (to <= span.x) { continue; }
    let one = mist_walk(m, d, span.x, to, own, 1.0 / (view.focal * len));
    if (one.left >= 0.9999) { continue; }
    var haze = Haze(vec3f(0.0), vec3f(1.0), vec3f(1.0));
    let b = balls[m.body];
    if (has_air(m.body)) { haze = air_on(b, -b.dir * b.dist, d, 0.0, one.at / 1000.0); }
    // The air before it stays; that behind it is hidden with what stands there.
    light += left * (haze.soft * one.light + (1.0 - one.left) * haze.light);
    left *= one.left;
  }
  if (left >= 0.9999) { textureStore(out_light, id, vec4u(word, 0u, 0u, 0u)); textureStore(out_through, id, passes); return; }
  textureStore(out_light, id, vec4u(pack_light(unpack_light(word) * left + light * view.omega / (len * len * len)), 0u, 0u, 0u));
  let through = passes.rgb * left;
  textureStore(out_through, id, vec4f(through, 1.0 - dot(through, vec3f(1.0 / 3.0))));
}
