struct NearGround {
  cell: vec3i, body: u32,
  rest: vec3f, widest: f32,      // m from that cube's corner to `under` on the sphere; pixels wider than this, m, show no pattern
  age: f32, seed: u32, pad0: f32, pad1: f32,
  mean: array<vec4f, 10>,
  spread: array<vec4f, 10>,
  words: array<vec4u, GROUND_WORDS>,
}
@group(0) @binding(23) var<uniform> near_ground: NearGround;

const GROUND_CELL = 512.0;
const GROUND_PATCH = 1.4;       // m: soils lie in patches this large, and these in larger ones
const GROUND_GLADE = 8.0;
const GROUND_FIELD = 32.0;
const GROUND_GRAIN = 0.6;       // m a pixel: from there on only patches are seen, no material
const GROUND_SEAM = 4.0;        // m: the border of a cube is ragged by as much
const PEBBLES = 8u;
const SLABS = 9u;

struct Pattern { sent: vec3f, sand: vec3f, n: vec3f, rough2: f32 }
struct Look { tint: vec3f, n: vec3f, rough2: f32, between: f32 }

fn ground_soil(i: u32, r: MaterialRow, p: vec3f, n: vec3f, fp: f32) -> Look {
  let mean = near_ground.mean[i];
  if (mean.w <= 0.0) { return Look(vec3f(1.0), n, 0.0, 0.0); }
  let cause = Cause(0.0, 0.5, n.z, near_ground.age);
  var m = mat_aged(r, mat_young(r, p, n, fp, cause), p, fp, cause);
  var between = 0.0;
  if (i == PEBBLES) {
    between = m.share.w;
    m.share = vec4f(m.share.xyz / max(1.0 - between, 1e-3), 0.0);
    if (between > 0.999) { return Look(vec3f(1.0), n, 0.0, 1.0); }
  }
  let k = matter_skin(m);
  let tint = k.sent / max(mean.rgb, vec3f(1e-3)) * mix(1.0, m.open / mean.w, 0.7) / mix(vec3f(1.0), max(near_ground.spread[i].yzw, vec3f(0.2)), shows(r.piece.x, fp));
  return Look(clamp(tint, vec3f(0.0), vec3f(5.0)), m.n, m.rough * m.rough - near_ground.spread[i].x, between);
}

fn ground_of(i: u32, p: vec3f, n: vec3f, fp: f32, seed: u32) -> Look {
  var r = unpack_material(i);
  r.seed += seed;
  return ground_soil(i, r, p, n, fp);
}

// soils: shares of the pages; pebbles: share of the ground under loose pieces finer than a hand; p: m, z up; fp: m a pixel covers.
fn ground_pattern(soils: array<f32, 8>, pebbles: f32, p: vec3f, n: vec3f, fp: f32, seed: u32, broad: vec2f) -> Pattern {
  var parts = soils;
  var all = 0.0;
  for (var i = 0u; i < 8u; i++) { all += parts[i]; }
  let small = shows(GROUND_PATCH, fp);
  let glade = shows(GROUND_GLADE, fp);
  let f = shows(GROUND_FIELD, fp);
  var v = 0.42 * glade * broad.x + 0.52 * f * broad.y;
  if (small > 0.0) {
    v += 0.6 * small * (0.62 * wave3(p / GROUND_PATCH, seed).w + 0.27 * wave3(p * (3.1 / GROUND_PATCH), seed + 1u).w + 0.11 * wave3(p * (9.7 / GROUND_PATCH), seed + 2u).w);
  }
  let hidden = 0.36 * (1.0 - small * small) + 0.25 * (1.0 - glade * glade) + 0.39 * (1.0 - f * f);
  let pick = 1.0 / (1.0 + exp(-v / (0.172 * sqrt(max(1.0 - hidden, 1e-4)))));
  let soft = 0.04 + 0.4 * min(fp / GROUND_PATCH, 0.1) + 0.5 * sqrt(hidden);
  let lo = pick - soft;
  let hi = pick + soft;
  var o = Pattern(vec3f(0.0), vec3f(1.0), vec3f(0.0), 0.0);
  let bare = 1.0 - smoothstep(0.1, 0.4, parts[6]);
  var past = 0.0;
  var here: array<f32, 8>;
  var top = vec4f(0.0);
  for (var i = 0u; i < 8u; i++) {
    let w = parts[i] / max(all, 1e-6);
    here[i] = 0.0;
    if (w <= 0.0) { continue; }
    let to = past + w;
    let over = max(min(to, hi) - max(past, lo), 0.0) + max(min(to, -lo) - past, 0.0) + max(to - max(past, 2.0 - hi), 0.0);
    let part = mix(w, over / (hi - lo), f);
    past += w;
    here[i] = part;
    if (part > top.x) { top = vec4f(part, top.xyz); } else if (part > top.y) { top = vec4f(top.x, part, top.yz); } else if (part > top.z) { top = vec4f(top.xy, part, top.z); } else if (part > top.w) { top.w = part; }
  }
  let grain = 1.0 - smoothstep(0.5 * GROUND_GRAIN, GROUND_GRAIN, fp);
  for (var i = 0u; i < 8u; i++) {
    let w = parts[i] / max(all, 1e-6);
    if (w <= 0.0) { continue; }
    let part = here[i];
    if (i == 1u) { o.sand = vec3f(0.0); }
    if (part < 0.004) { continue; }
    let much = grain * smoothstep(top.w, top.w + 0.05, part) * smoothstep(0.01, 0.04, part);
    if (much <= 0.0) {
      if (i == 1u) { o.sand = vec3f(part / w); }
      o.sent += part * all * soil_sent(i);
      o.n += part * n;
      continue;
    }
    let level = select(0.0, smoothstep(0.75, 0.88, n.z), i == 1u || i == 5u);
    let own = select(1.0, bare, i == 1u);
    let rows = vec3u(i, SLABS, 6u);
    let weights = vec3f((1.0 - level) * own, level * own, 1.0 - own);
    var one = Look(vec3f(0.0), vec3f(0.0), 0.0, 0.0);
    for (var q = 0u; q < 3u; q++) {
      if (weights[q] <= 0.0) { continue; }
      let look = ground_of(rows[q], p, n, fp, seed);
      one = Look(one.tint + weights[q] * look.tint, one.n + weights[q] * look.n, one.rough2 + weights[q] * look.rough2, 0.0);
    }
    one = Look(mix(vec3f(1.0), one.tint, much), mix(n, one.n, much), one.rough2 * much, 0.0);
    if (i == 1u) { o.sand = one.tint * (part / w); }
    o.sent += part * all * soil_sent(i) * one.tint;
    o.n += part * one.n;
    o.rough2 += part * one.rough2;
  }
  if (pebbles > 0.002 && fp < 0.1) {
    var r = unpack_material(PEBBLES);
    r.seed += seed;
    r.own[2] = clamp((1.0 - pow(1.0 - min(pebbles, 0.75), 0.3333333)) / 0.456, 0.0, 1.0);
    let one = ground_soil(PEBBLES, r, p, n, fp);
    let there = (1.0 - one.between) * (1.0 - smoothstep(0.05, 0.1, fp));
    var mean = vec3f(0.0);
    for (var i = 0u; i < 8u; i++) { mean += parts[i] * soil_sent(i); }
    o.sent = mix(o.sent, mean * one.tint, there);
    o.sand = mix(o.sand, one.tint, there);
    o.n = mix(o.n, one.n, there);
    o.rough2 = mix(o.rough2, one.rough2, there);
  }
  o.n = normalize(o.n);
  return o;
}

fn soil_sent(i: u32) -> vec3f { return lands.bodies[ground].soils[i].sent; }

fn broad_noise(P: vec3f, size: f32, s: u32) -> f32 {
  let i = floor(P / size);
  let f = P / size - i;
  let u = f * f * (3.0 - 2.0 * f);
  let c = vec3i(i) + near_ground.cell * i32(GROUND_CELL / size);
  var x = 0.0;
  for (var k = 0; k < 8; k++) {
    let o = vec3i(k & 1, (k >> 1u) & 1, (k >> 2u) & 1);
    let w = mix(1.0 - u, u, vec3f(o));
    x += w.x * w.y * w.z * (f32(mh(c.x + o.x, c.y + o.y, c.z + o.z, s)) / 8388608.0 - 1.0);
  }
  return x;
}

fn seam_noise(P: vec3f, s: u32) -> f32 { return broad_noise(P, GROUND_SEAM, s); }

fn ground_near(o: Lie, off: vec3f) -> Lie {
  var lie = o;
  lie.sand = vec3f(1.0);
  if (near_ground.body != ground) { return lie; }
  let under = lands.bodies[ground].under;
  let up = normalize(under + off);
  let to = 1e3 * ((lands.bodies[ground].radius + o.high) * off - under * (lands.bodies[ground].above - o.high));
  let far = max(length(to), 1e-3);
  let n = normalize(up - o.slope);
  let fp = far * lands.bodies[ground].pixel / sqrt(max(-dot(n, to) / far, 0.05));
  let w = 1.0 - smoothstep(0.5, 1.0, fp / near_ground.widest);
  if (w <= 0.0) { return lie; }
  let P = near_ground.rest + 1e3 * lands.bodies[ground].radius * off;
  let rest = P / GROUND_CELL - floor(P / GROUND_CELL);
  var c = floor(P / GROUND_CELL);
  if (any(min(rest, vec3f(1.0) - rest) * GROUND_CELL < vec3f(GROUND_SEAM))) { c = floor((P + GROUND_SEAM * vec3f(seam_noise(P, 61u), seam_noise(P, 62u), seam_noise(P, 63u))) / GROUND_CELL); }
  let cell = near_ground.cell + vec3i(c);
  let z = normalize(vec3f(cell) + 0.5);
  let x = normalize(cross(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(z.z) < 0.9), z));
  let y = cross(z, x);
  let l = P - (c + 0.5) * GROUND_CELL;
  let p = vec3f(dot(l, x), dot(l, y), 1e3 * o.high);
  let q = ground_pattern(o.soils, o.strewn.w, p, vec3f(dot(n, x), dot(n, y), dot(n, z)), fp, near_ground.seed + mh(cell.x, cell.y, cell.z, 60u), vec2f(broad_noise(P, GROUND_GLADE, near_ground.seed + 64u), broad_noise(P, GROUND_FIELD, near_ground.seed + 65u)));
  let bent = x * q.n.x + y * q.n.y + z * q.n.z;
  var plain = vec3f(0.0);
  for (var i = 0u; i < 8u; i++) { plain += o.soils[i] * soil_sent(i); }
  lie.sent = min(o.sent * mix(vec3f(1.0), q.sent / max(plain, vec3f(1e-4)), w), max(o.sent, vec3f(0.97)));
  lie.sand = mix(vec3f(1.0), q.sand, w);
  lie.grain = w * (up - bent / max(dot(bent, up), 0.15) - o.slope);
  lie.spread = max(o.spread + 2.0 * w * q.rough2, 0.0);
  return lie;
}
