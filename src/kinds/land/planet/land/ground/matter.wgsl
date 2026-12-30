struct NearGround {
  cell: vec3i, body: u32,
  rest: vec3f, widest: f32,
  age: f32, seed: u32, pad0: f32, pad1: f32,
  mean: array<vec4f, 10>,
  spread: array<vec4f, 10>,
  words: array<vec4u, GROUND_WORDS>,
}
@group(0) @binding(23) var<uniform> near_ground: NearGround;

const PEBBLES = 8u;
const SLABS = 9u;

struct Pattern { sent: vec3f, sand: vec3f, n: vec3f, rough2: f32, open: f32, contact: Contact }
struct Look { tint: vec3f, n: vec3f, rough2: f32, between: f32, open: f32 }

fn ground_soil(i: u32, r: MaterialRow, p: vec3f, n: vec3f, fp: f32) -> Look {
  let mean = near_ground.mean[i];
  if (mean.w <= 0.0) { return Look(vec3f(1.0), n, 0.0, 0.0, 1.0); }
  let cause = Cause(0.0, 0.5, n.z, near_ground.age);
  var m = mat_aged(r, mat_young(r, p, n, fp, cause), p, fp, cause);
  var between = 0.0;
  if (i == PEBBLES) {
    let gap = r.sub.w;
    var kept = vec4f(0.0);
    for (var q = 0u; q < 4u; q++) {
      if (m.sub[q] == gap) { between += m.share[q]; }
      else { kept[q] = m.share[q]; }
    }
    if (between > 0.999) { return Look(vec3f(1.0), n, 0.0, 1.0, 1.0); }
    m.share = kept / max(1.0 - between, 1e-3);
  }
  let k = matter_skin(m);
  // source: Kajiya 1986, keep spectral reflectance separate from hemisphere visibility
  let tint = clamp(k.sent, vec3f(0.0), vec3f(1.0)) / max(mean.rgb, vec3f(1e-3));
  let open = clamp(m.open, 0.0, 1.0);
  return Look(tint, m.n, m.rough * m.rough - near_ground.spread[i].x, between, open);
}

// source: probability that all three exposed grades and the two supporting grades miss the point
fn pebbleCover(density: f32) -> f32 {
  let below = clastDensity(density, true);
  let exposed = 1.0 - density * clastFootprint(density, true);
  let support = 1.0 - below * clastFootprint(below, true);
  return 1.0 - exposed * exposed * exposed * support * support;
}

fn pebble_layer(pebbles: f32, seed: u32) -> MaterialRow {
  var r = unpack_material(PEBBLES);
  r.seed += seed;
  if (repeatLayer(r, 0u).spacingM > 0.0 && r.piece.z > 0.0) {
    var low = 0.0;
    var high = 1.0;
    // source: bisection to one part in 4096, finer than the page's eight-bit cover
    for (var i = 0u; i < 12u; i++) {
      let mid = 0.5 * (low + high);
      if (pebbleCover(mid) < pebbles) { low = mid; } else { high = mid; }
    }
    r.own[2] = 0.5 * (low + high);
  } else {
    r.own[2] = clamp((1.0 - pow(1.0 - min(pebbles, 0.75), 0.3333333)) / ISOLATED_AREA, 0.0, 1.0);
  }
  return r;
}

fn ground_pattern(soils: array<f32, 8>, pebbles: f32, p: vec3f, n: vec3f, fp: f32, seed: u32, broad: vec2f) -> Pattern {
  let parts = soils;
  let blend = soilMix(parts, p, fp, seed, broad);
  let here = blend.weights;
  let top = blend.top;
  let all = blend.total;
  var o: Pattern;
  o.open = 1.0;
  var total = 0.0;
  let bare = 1.0 - smoothstep(0.1, 0.4, parts[6]);
  let grain = 1.0 - smoothstep(0.5 * GROUND_GRAIN, GROUND_GRAIN, fp);
  for (var i = 0u; i < 8u; i++) {
    let w = parts[i] / max(all, 1e-6);
    if (w <= 0.0) { continue; }
    let part = here[i];
    if (part <= 0.0) { continue; }
    let much = grain * smoothstep(top.w, top.w + 0.05, part) * smoothstep(0.01, 0.04, part);
    let base_open = select(1.0, clamp(near_ground.mean[i].w, 0.0, 1.0), near_ground.mean[i].w > 0.0);
    var one = Look(vec3f(1.0), n, 0.0, 0.0, base_open);
    var next: Contact;
    if (much > 0.0) {
      let level = select(0.0, smoothstep(0.75, 0.88, n.z), i == 1u || i == 5u);
      let own = select(1.0, bare, i == 1u);
      let rows = vec3u(i, SLABS, 6u);
      let weights = vec3f((1.0 - level) * own, level * own, 1.0 - own);
      one = Look(vec3f(0.0), vec3f(0.0), 0.0, 0.0, 0.0);
      for (var q = 0u; q < 3u; q++) {
        if (weights[q] <= 0.0) { continue; }
        var r = unpack_material(rows[q]);
        r.seed += seed;
        let look = ground_soil(rows[q], r, p, n, fp);
        if (weights[q] >= 0.5) { next = contactOf(r); }
        one = Look(one.tint + weights[q] * look.tint, one.n + weights[q] * look.n, one.rough2 + weights[q] * look.rough2, 0.0, one.open + weights[q] * look.open);
      }
      one = Look(mix(vec3f(1.0), one.tint, much), mix(n, one.n, much), one.rough2 * much, 0.0, mix(base_open, one.open, much));
    }
    total += part;
    let area = part / total;
    let visible = contactShare(o.contact, next, area, p, fp);
    if (visible >= 0.5) { o.contact = next; }
    o.sand = mix(o.sand, select(vec3f(0.0), one.tint / w, i == 1u), area);
    o.sent = mix(o.sent, clamp(all * soil_sent(i) * one.tint, vec3f(0.0), vec3f(1.0)), area);
    o.n = mix(o.n, one.n, visible);
    o.rough2 = mix(o.rough2, one.rough2, area);
    o.open = mix(o.open, one.open, area);
  }
  if (parts[1] <= 0.0) { o.sand = vec3f(1.0); }
  if (pebbles > 0.002 && fp < 0.1) {
    let r = pebble_layer(pebbles, seed);
    let one = ground_soil(PEBBLES, r, p, n, fp);
    let there = (1.0 - one.between) * (1.0 - smoothstep(0.05, 0.1, fp));
    var mean = vec3f(0.0);
    for (var i = 0u; i < 8u; i++) { mean += parts[i] * soil_sent(i); }
    if (there >= 0.5) { o.contact = contactOf(r); }
    o.sent = mix(o.sent, clamp(mean * one.tint, vec3f(0.0), vec3f(1.0)), there);
    o.sand = mix(o.sand, one.tint, there);
    o.n = mix(o.n, one.n, there);
    o.rough2 = mix(o.rough2, one.rough2, there);
    o.open = mix(o.open, one.open, there);
  }
  o.n = normalize(o.n);
  return o;
}

fn soil_sent(i: u32) -> vec3f { return lands.bodies[ground].soils[i].sent; }

fn ground_near(o: Lie, off: vec3f) -> Lie {
  var lie = o;
  lie.sand = vec3f(1.0);
  lie.open = 1.0;
  lie.mean_open = 1.0;
  if (near_ground.body != ground) { return lie; }
  let under = lands.bodies[ground].under;
  let up = normalize(under + off);
  let to = 1e3 * ((lands.bodies[ground].radius + o.high) * off - under * (lands.bodies[ground].above - o.high));
  let far = max(length(to), 1e-3);
  let n = normalize(up - o.slope);
  let fp = far * lands.bodies[ground].pixel / sqrt(max(-dot(n, to) / far, 0.05));
  let w = 1.0 - smoothstep(0.5, 1.0, fp / near_ground.widest);
  var plain = vec3f(0.0);
  var plain_open = 0.0;
  var soil_sum = 0.0;
  for (var i = 0u; i < 8u; i++) {
    plain += o.soils[i] * soil_sent(i);
    if (o.soils[i] > 0.0) {
      let mo = select(1.0, clamp(near_ground.mean[i].w, 0.0, 1.0), near_ground.mean[i].w > 0.0);
      plain_open += o.soils[i] * mo;
      soil_sum += o.soils[i];
    }
  }
  let mean_open = select(1.0, plain_open / soil_sum, soil_sum > 1e-4);
  if (w <= 0.0) {
    lie.open = mean_open;
    lie.mean_open = mean_open;
    return lie;
  }
  let P = near_ground.rest + 1e3 * lands.bodies[ground].radius * off;
  let area = groundSupport(near_ground.cell, P);
  groundCell = near_ground.cell;
  let broad = vec2f(broad_noise(P, GROUND_GLADE, near_ground.seed + 64u), broad_noise(P, GROUND_FIELD, near_ground.seed + 65u));
  var q: Pattern;
  q.open = 1.0;
  var total = 0.0;
  for (var k = 0u; k < 8u; k++) {
    let corner = supportCorner(k);
    let weight = supportWeight(area, corner);
    if (weight <= 0.0) { continue; }
    let frame = supportFrame(area, corner, 1e3 * o.high);
    let shape = vec3f(dot(n, frame.basis[0]), dot(n, frame.basis[1]), dot(n, frame.basis[2]));
    let one = ground_pattern(o.soils, o.strewn.w, frame.atM, shape, fp, near_ground.seed + frame.seed, broad);
    total += weight;
    let area = weight / total;
    let visible = frameShare(one.contact, area, fp);
    if (visible >= 0.5) { q.contact = one.contact; }
    q.sent = mix(q.sent, one.sent, area);
    q.sand = mix(q.sand, one.sand, area);
    q.n = mix(q.n, frame.basis * one.n, visible);
    q.rough2 = mix(q.rough2, one.rough2, area);
    q.open = mix(q.open, one.open, area);
  }
  let bent = normalize(q.n);
  lie.sent = min(o.sent * mix(vec3f(1.0), q.sent / max(plain, vec3f(1e-4)), w), max(o.sent, vec3f(0.97)));
  lie.sand = mix(vec3f(1.0), q.sand, w);
  lie.grain = w * (up - bent / max(dot(bent, up), 0.15) - o.slope);
  lie.spread = max(o.spread + 2.0 * w * q.rough2, 0.0);
  lie.open = clamp(mix(mean_open, q.open, w), 0.0, 1.0);
  lie.mean_open = mean_open;
  return lie;
}
