// Rings in the body trace (src/photometric/body/ring.ts puts this in). Lengths in km on the view axes, light in nMgy.
struct Ring {
  pole: vec3f, inner: f32, outer: f32, ball: u32, pad0: vec2f,
  bright: vec4f, dark: vec4f,   // share of light clean and dirty grains send on in each channel
  glow: vec4f,                  // radiance of a black body as warm as the grains
}
struct Rings { count: u32, first: u32, pad1: u32, pad2: u32, list: array<Ring, 3> }
@group(0) @binding(17) var<uniform> rings: Rings;
// Its rows are among the shared tables (tables.wgsl), from layer `first` on: of a ring six, each half as fine: depth, share of clean grains, share of dust. RING_LAYERS a ring.
const RING_LAYERS = 3u;
fn ring_depth(k: u32, row: i32, x: i32) -> vec3f { return table_texel(rings.first + k * RING_LAYERS, u32(row) * 1024u + u32(x)).xyz; }

const RING_ACROSS = 1024.0;
const RING_LEVELS = 6;
struct RingHit { t: f32, light: vec3f, pass_on: vec3f }
var<private> ring_hits: array<RingHit, 3>;
var<private> rings_left: u32;

// x: 0 at the inner edge to 1 at the outer; wide: how much of that a pixel takes.
fn ring_at(k: u32, x: f32, wide: f32) -> vec3f {
  if (x <= 0.0 || x >= 1.0) { return vec3f(0.0); }
  let level = clamp(log2(max(wide * RING_ACROSS, 1.0)), 0.0, f32(RING_LEVELS) - 1.0);
  var sum = vec3f(0.0);
  for (var i = 0; i < 2; i++) {
    let l = min(i32(level) + i, RING_LEVELS - 1);
    let n = i32(RING_ACROSS) >> u32(l);
    let q = x * f32(n) - 0.5;
    let at = i32(floor(q));
    let a = ring_depth(k, l, clamp(at, 0, n - 1));
    let b = ring_depth(k, l, clamp(at + 1, 0, n - 1));
    let f = fract(level);
    sum += mix(a, b, q - floor(q)) * select(1.0 - f, f, i == 1);
  }
  return sum;
}

// A sun's light on the ball as the rings let it through.
fn rings_shade(p: BodyPoint, bare: Lit) -> Lit {
  var l = bare;
  for (var k = 0u; k < rings.count; k++) {
    let R = rings.list[k];
    if (balls[R.ball].id != p.body || all(l.light == vec3f(0.0))) { continue; }
    let own = p.normal * balls[R.ball].radius;
    let up = dot(R.pole, l.dir);
    let t = -dot(R.pole, own) / select(up, 1e-6, abs(up) < 1e-6);
    if (t <= 0.0) { continue; }
    let r = length(own + l.dir * t);
    // The sun's own width blurs the shadow.
    let wide = (2.0 * l.width * t / max(abs(up), 0.02)) / (R.outer - R.inner);
    let passed = exp(-ring_at(k, (r - R.inner) / (R.outer - R.inner), wide).x / max(abs(up), 0.01));
    l.light *= passed;
    l.share *= passed;
  }
  return l;
}

// Light of single scattering in a sheet, over w F / (4 pi) times the phase law.
fn ring_first(depth: f32, mu0: f32, mu: f32, same: bool) -> f32 {
  if (same) { return mu0 / (mu + mu0) * (1.0 - exp(-depth * (1.0 / mu + 1.0 / mu0))); }
  let x = depth * (1.0 / mu0 - 1.0 / mu);
  let k = select((1.0 - exp(-clamp(x, -60.0, 60.0))) / x, 1.0 - 0.5 * x, abs(x) < 1e-3);
  return depth / mu * exp(-min(depth / mu, 60.0)) * k;
}
// Stones send light back where it came from: the power law of measured rings, 1 in the mean. c: cosine between the ways to the sun and to the eye.
fn ring_stones(c: f32) -> f32 { return 0.15351 * pow(3.14159265 - acos(clamp(c, -1.0, 1.0)), 3.09); }
// Dust sends it on.
fn ring_dust(c: f32) -> f32 { let e = 1.49 + 1.4 * c; return 0.51 / (e * sqrt(e)); }

fn rings_meet(d: vec3f, p: vec2f, len: f32, pixel: f32) {
  rings_left = 0u;
  for (var k = 0u; k < rings.count; k++) {
    let R = rings.list[k];
    let b = balls[R.ball];
    ring_hits[k].t = 0.0;
    let down = dot(R.pole, d);
    if (abs(down) < 1e-6) { continue; }
    let t = b.dist * dot(R.pole, b.dir) / down;
    if (t <= 0.0) { continue; }
    var m = cross(d, b.dir);
    if (b.ahead > 0.5) {
      let c = vec3f(b.at, -1.0);
      let o = p - b.at;
      m = vec3f(-o.y, o.x, o.x * c.y - o.y * c.x) / (len * length(c));
    }
    // From the middle of the ball: exact also where both ways are long.
    let at = b.dist / down * cross(R.pole, m);
    let r = length(at);
    if (r > R.outer || r < 1.0) { continue; }
    let outward = at / r;
    let g = outward - R.pole * dot(d, outward) / down;
    let wide = t * pixel * length(g - d * dot(g, d)) / (R.outer - R.inner);
    let what = ring_at(k, (r - R.inner) / (R.outer - R.inner), wide);
    if (what.x <= 0.0) { continue; }
    let mu = max(abs(down), 0.003);
    let grains = mix(R.dark.rgb, R.bright.rgb, what.y);
    var sum = vec3f(0.0);
    for (var s = 0u; s < view.sources; s++) {
      let star = pairs[b.id * view.balls + sources[s].body];
      let to = star.xyz - at;
      let far = length(to);
      let way = to / far;
      let near = KM_PER_AU / far;
      var flux = sources[s].flux * near * near;
      // The planet stands before the sun.
      let along = dot(at, way);
      if (along < 0.0) {
        let off = length(at - along * way);
        let soft = max(-along * star.w / far, 0.5);
        flux *= smoothstep(-1.0, 1.0, (off - b.radius) / soft);
      }
      let tall = dot(R.pole, way);
      let mu0 = max(abs(tall), 0.003);
      let same = tall * down < 0.0;
      let c = -dot(way, d);
      let first = ring_first(what.x, mu0, mu, same);
      let law = mix(ring_stones(c), ring_dust(c), what.z);
      // Light passed from grain to grain: Chandrasekhar's function for a deep even layer, less where it is thin (APPROXIMATE).
      let root = sqrt(max(1.0 - grains, vec3f(0.0)));
      let more = ((1.0 + 2.0 * mu) / (1.0 + 2.0 * mu * root) * (1.0 + 2.0 * mu0) / (1.0 + 2.0 * mu0 * root) - 1.0) * (1.0 - exp(-2.0 * what.x)) * select(exp(-what.x), 1.0, same);
      sum += flux * grains / (4.0 * 3.14159265) * first * (law + more);
    }
    let pass_on = exp(-what.x / mu);
    ring_hits[k] = RingHit(t, sum + R.glow.rgb * (1.0 - grains) * (1.0 - pass_on), vec3f(pass_on));
    rings_left += 1u;
  }
}

// How far the ray goes before it meets a ball, or passes it.
fn ring_limit(b: Ball, d: vec3f, p: vec2f, len: f32) -> f32 {
  let c = dot(d, b.dir);
  let half2 = (c - b.cos_a) * (c + b.cos_a);
  if (c > 0.0 && half2 > 0.0) { return b.power / (b.dist * (c + sqrt(half2))); }
  return b.dist;
}

fn rings_upto(limit: f32, light: ptr<function, vec3f>, through: ptr<function, vec3f>, dist: ptr<function, f32>) {
  for (var turn = 0u; turn < rings.count; turn++) {
    var next = 0u;
    var t = limit;
    var found = false;
    for (var k = 0u; k < rings.count; k++) { if (ring_hits[k].t > 0.0 && ring_hits[k].t < t) { t = ring_hits[k].t; next = k; found = true; } }
    if (!found) { return; }
    *light += *through * ring_hits[next].light;
    *through *= ring_hits[next].pass_on;
    if (*dist == 0.0 && ring_hits[next].pass_on.x < 0.98) { *dist = t; }
    ring_hits[next].t = 0.0;
    rings_left -= 1u;
  }
}
