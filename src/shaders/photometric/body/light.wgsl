// Light of the suns on a point of a sphere: the shader form of src/photometric/body/light.ts, which explains it.
// Nothing else may know where a sun is. Every vector is on the view axes, every length in km, light in nMgy.

// A sphere of the system. Lengths in km; radiance and albedo hold one value a channel.
struct Ball {
  dir: vec3f, dist: f32,      // from the eye to the centre
  sin_a: f32, cos_a: f32,     // of its angular radius
  radius: f32,
  power: f32,                 // square of the tangent's length: h (2 R + h)
  at: vec2f,                  // the centre on the image plane (focal length 1)
  ahead: f32,                 // 1 where `at` holds
  id: u32,                    // its row in `pairs`
  glow: vec3f, star: f32,     // of a star: radiance per steradian at the centre of the disc
  albedo: vec3f, land: f32,   // of a star: its limb darkening; land: 1 and the row of its ground, or 0
  pole: vec3f, warm: f32,     // of a lit sphere: its axis; the layer of ball_warm with its heat
  noon: vec3f, pad0: f32, side: vec3f, pad1: f32,   // the first sun's meridian, and the way longitudes grow from it
}
struct Source { flux: vec3f, body: u32, limb: vec3f, strips: u32 }   // flux at 1 AU
// The row in `pairs`, the unit vector from its centre, and the sine of the height at which the ground there hides the sky (0: level ground), and its height over the sphere, km.
struct BodyPoint { body: u32, normal: vec3f, edge: f32, rise: f32 }
struct Lit { dir: vec3f, width: f32, light: vec3f, share: vec3f, whole: vec3f, soft: vec3f, later: vec3f }   // dir: middle of the part still seen; light on a face turned to it; whole: with nothing in the way; soft: what the light of the sky goes by, later: what light turned twice or more goes by, both spread out of the half shadow

@group(0) @binding(1) var<storage, read> balls: array<Ball>;
@group(0) @binding(2) var<storage, read> sources: array<Source>;
// n x n: centre of the column's sphere from the row's (km), radius of the column's.
@group(0) @binding(3) var<storage, read> pairs: array<vec4f>;
// Per row and source: which spheres can stand between them.
@group(0) @binding(4) var<storage, read> may_cover: array<u32>;

const KM_PER_AU = 149597870.7;
const COVERS_MAX = 8u;
const SMALL_COVER = 0.3;

var<private> disc: array<vec3f, COVERS_MAX>;   // x, y, radius in the star's radii
var<private> discs: u32;
var<private> gone: array<vec2f, COVERS_MAX>;

struct Share { share: vec3f, mid: vec2f }

fn strip_q(y: f32, h: f32) -> f32 { return sqrt(max(h * h - y * y, 0.0)); }
fn strip_round(y: f32, h: f32) -> f32 { return 0.5 * (y * strip_q(y, h) + h * h * asin(clamp(y / h, -1.0, 1.0))); }

// The share of a disc left by `disc` and by the ground, which hides dot(p, cut.xy) < cut.z.
fn disc_share(cut: vec3f, limb: vec3f, strips: u32) -> Share {
  if (cut.z >= 1.0) { return Share(vec3f(0.0), vec2f(0.0)); }
  var a = cut.xy;
  if (cut.z <= -1.0) {
    var near = 1e30;
    a = vec2f(1.0, 0.0);
    for (var i = 0u; i < discs; i++) {
      let d = length(disc[i].xy);
      if (d - disc[i].z < near) { near = d - disc[i].z; if (d > 1e-6) { a = disc[i].xy / d; } }
    }
  }
  let mean = (limb.x + limb.y + limb.z) / 3.0;
  let ca = dot(cut.xy, a);
  let cb = cut.y * a.x - cut.x * a.y;
  var seen = vec3f(0.0);
  var whole = vec3f(0.0);
  var m = vec3f(0.0);
  for (var i = 0u; i < strips; i++) {
    let phi = 3.14159265 * f32(i + 1u) / f32(strips + 1u);
    let x = cos(phi);
    let h = sin(phi);
    var lo = -h;
    var hi = h;
    let rest = cut.z - cb * x;
    if (ca > 1e-4) { lo = max(lo, rest / ca); }
    else if (ca < -1e-4) { hi = min(hi, rest / ca); }
    else if (rest > 0.0) { hi = lo; }
    var n = 0u;
    for (var j = 0u; j < discs; j++) {
      let along = dot(disc[j].xy, a);
      let across = disc[j].y * a.x - disc[j].x * a.y;
      let half2 = disc[j].z * disc[j].z - (x - across) * (x - across);
      if (half2 <= 0.0) { continue; }
      let g = vec2f(along - sqrt(half2), along + sqrt(half2));
      var k = n;
      while (k > 0u) {
        if (gone[k - 1u].x <= g.x) { break; }
        gone[k] = gone[k - 1u];
        k--;
      }
      gone[k] = g;
      n++;
    }
    var start = lo;
    for (var j = 0u; j <= n; j++) {
      var g = vec2f(hi);
      if (j < n) { g = gone[j]; }
      let end = min(g.x, hi);
      if (end > start) {
        let flat_part = end - start;
        let bent = strip_round(end, h) - strip_round(start, h);
        seen += h * ((1.0 - limb) * flat_part + limb * bent);
        let part = h * ((1.0 - mean) * flat_part + mean * bent);
        let q0 = strip_q(start, h);
        let q1 = strip_q(end, h);
        m += vec3f(part, x * part, h * ((1.0 - mean) * 0.5 * (end * end - start * start) - mean * (q1 * q1 * q1 - q0 * q0 * q0) / 3.0));
      }
      start = max(start, g.y);
    }
    whole += h * ((1.0 - limb) * 2.0 * h + limb * 0.5 * 3.14159265 * h * h);
  }
  if (!(m.x > 0.0)) { return Share(vec3f(0.0), vec2f(0.0)); }
  let mid = m.yz / m.x;
  return Share(seen / whole, mid.y * a + mid.x * vec2f(-a.y, a.x));
}

// The way to the middle of a source.
fn sun_way(p: BodyPoint, src: u32) -> vec3f {
  let row = p.body * u32(sqrt(f32(arrayLength(&pairs))) + 0.5);
  return normalize(pairs[row + sources[src].body].xyz - p.normal * (pairs[row + p.body].w + p.rise));
}

// Behind the rows of may_cover, for each source: a mark and the ball whose sky it darkens, what stands before it, how far the rows go, km; then the share of its light by the root of the distance from the middle
// line of the shadow, for the sky's light and for light turned more than once (src/photometric/body/wander.ts).
const SOFT_ROWS = 96u;
const SOFT_WORDS = 580u;
const SOFT_MARK = 1397704192u;
fn soft_row(o: u32, x: f32) -> vec3f {
  let i = min(u32(x), SOFT_ROWS - 2u);
  let a = o + 3u * i;
  return mix(vec3f(bitcast<f32>(may_cover[a]), bitcast<f32>(may_cover[a + 1u]), bitcast<f32>(may_cover[a + 2u])), vec3f(bitcast<f32>(may_cover[a + 3u]), bitcast<f32>(may_cover[a + 4u]), bitcast<f32>(may_cover[a + 5u])), x - f32(i));
}
// Its light with nothing in the way: `whole` of light_at, for who asks for no more.
fn light_whole(p: BodyPoint, src: u32) -> vec3f {
  let S = sources[src];
  if (S.body == p.body) { return vec3f(0.0); }
  let row = p.body * u32(sqrt(f32(arrayLength(&pairs))) + 0.5);
  let near = KM_PER_AU / length(pairs[row + S.body].xyz - p.normal * (pairs[row + p.body].w + p.rise));
  return S.flux * near * near;
}
// #place light_at
fn light_at(p: BodyPoint, src: u32) -> Lit {
  let S = sources[src];
  // A moon that lights others does not light itself.
  if (S.body == p.body) { return Lit(p.normal, 1.0, vec3f(0.0), vec3f(0.0), vec3f(0.0), vec3f(0.0), vec3f(0.0)); }
  let n = u32(sqrt(f32(arrayLength(&pairs))) + 0.5);
  let row = p.body * n;
  let own = pairs[row + p.body].w + p.rise;
  let star = pairs[row + S.body];
  let to = star.xyz - p.normal * own;
  let d = length(to);
  let s = to / d;
  let width = asin(min(star.w / d, 1.0));
  let up = asin(clamp(dot(p.normal, s), -1.0, 1.0)) - asin(clamp(p.edge, -1.0, 1.0));
  let near = KM_PER_AU / d;
  let whole = S.flux * near * near;
  var covers = may_cover[p.body * arrayLength(&sources) + src];
  var soft = whole;
  var later = whole;
  if (covers != 0u) {
    let rows = n * arrayLength(&sources) + src * SOFT_WORDS;
    if (arrayLength(&may_cover) >= rows + SOFT_WORDS) {
      if (may_cover[rows] == SOFT_MARK + p.body) {
        let to_cover = pairs[row + may_cover[rows + 1u]].xyz;
        let line = normalize(star.xyz - to_cover);
        let off = p.normal * own - to_cover;
        let x = sqrt(min(length(off - line * dot(off, line)) / bitcast<f32>(may_cover[rows + 2u]), 1.0)) * f32(SOFT_ROWS - 1u);
        soft *= soft_row(rows + 4u, x);
        later *= soft_row(rows + 4u + 3u * SOFT_ROWS, x);
      }
    }
  }
  if (up <= -width) { return Lit(s, width, vec3f(0.0), vec3f(0.0), whole, soft, later); }
  if (up >= width && covers == 0u) { return Lit(s, width, whole, vec3f(1.0), whole, soft, later); }
  let e1 = normalize(cross(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(s.z) < 0.9), s));
  let e2 = cross(s, e1);
  discs = 0u;
  var small = vec3f(0.0);
  while (covers != 0u) {
    let c = firstTrailingBit(covers);
    covers &= covers - 1u;
    let C = pairs[row + c];
    let at = C.xyz - p.normal * own;
    let dc = length(at);
    if (dc >= d) { continue; }
    let dir = at / dc;
    let t2 = vec2f(dot(dir, e1), dot(dir, e2));
    let t = length(t2);
    let off = atan2(t, dot(dir, s)) / width;
    let r = asin(min(C.w / dc, 1.0)) / width;
    if (off >= 1.0 + r) { continue; }
    if (r >= SMALL_COVER && discs < COVERS_MAX) {
      disc[discs] = vec3f(t2 * off / max(t, 1e-12), r);
      discs++;
      continue;
    }
    let over = clamp((1.0 + r - off) / (2.0 * r), 0.0, 1.0);
    let mid = clamp(min(off, 0.5 * (1.0 + off - r)), 0.0, 1.0);
    let mu = sqrt(1.0 - mid * mid);
    small += r * r * over * over * (3.0 - 2.0 * over) * (1.0 - S.limb * (1.0 - mu)) / (1.0 - S.limb / 3.0);
  }
  let flat_n = vec2f(dot(p.normal, e1), dot(p.normal, e2));
  let seen = disc_share(vec3f(flat_n / max(length(flat_n), 1e-12), -up / width), S.limb, S.strips);
  let share = max(seen.share - small, vec3f(0.0));
  return Lit(normalize(s + width * (e1 * seen.mid.x + e2 * seen.mid.y)), width, whole * share, share, whole, soft, later);
}
