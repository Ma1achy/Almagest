// #import ../foam/lace.wgsl
// source: makers/land/sea/ripples.ts and sea/rust sample.rs Reader::read, the short waves as tiles laid in turned patches; two rows a band, then a row a texel of every level
const RIPPLE_PLACE = 2u;
const RIPPLE_STRENGTH = 3u;
// source: OURS, the pieces a long strip of water is read in
const RIPPLE_STRIP = 6u;
var<private> rippleFirst: u32;

struct Ripples { slope: vec2f, spread: f32 }
struct RippleBand { sideM: f32, patchM: f32, first: u32, quick: f32, variance: f32, longestM: f32, seed: u32, cells: u32 }

fn ripple_band(i: u32) -> RippleBand {
  let a = sea_row(rippleFirst + 2u * i);
  let b = sea_row(rippleFirst + 2u * i + 1u);
  return RippleBand(a.x, a.y, rippleFirst + u32(a.z), a.w, b.x, b.y, u32(b.z), u32(b.w));
}

fn ripple_level(b: RippleBand, at: vec2f, level: u32) -> vec4f {
  let n = b.cells >> level;
  let first = b.first + (4u * (b.cells * b.cells - n * n)) / 3u;
  let texel = fract(at) * f32(n) - (0.5 - 0.5 / f32(1u << level));
  let low = floor(texel);
  let f = texel - low;
  let a = vec2u(vec2i(low) & vec2i(i32(n) - 1));
  let c = (a + 1u) & vec2u(n - 1u);
  return mix(mix(sea_row(first + a.y * n + a.x), sea_row(first + a.y * n + c.x), f.x),
    mix(sea_row(first + c.y * n + a.x), sea_row(first + c.y * n + c.x), f.x), f.y);
}

struct RippleSample { slope: vec2f, spread: f32, fold: f32 }
fn ripple_at(b: RippleBand, atM: vec2f, chart: u32, lod: f32) -> RippleSample {
  let v = atM.y / (b.patchM * 0.8660254);
  let u = atM.x / b.patchM - 0.5 * v;
  let cell = floor(vec2f(u, v));
  let p = vec2f(u, v) - cell;
  let over = p.x + p.y >= 1.0;
  let eastSteps = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 1.0), over);
  let northSteps = select(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 1.0, 0.0), over);
  var shares = select(vec3f(1.0 - p.x - p.y, p.x, p.y), vec3f(p.x + p.y - 1.0, 1.0 - p.x, 1.0 - p.y), over);
  shares = shares * shares * (3.0 - 2.0 * shares);
  shares /= length(shares);
  let level = u32(lod);
  let between = lod - f32(level);
  var o = RippleSample(vec2f(0.0), 0.0, 0.0);
  for (var i = 0u; i < 3u; i++) {
    let share = shares[i];
    if (share < 0.02) { continue; }
    let corner = cell + vec2f(eastSteps[i], northSteps[i]);
    let bits = foam_hash(i32(corner.x), i32(corner.y), i32(b.seed), chart);
    let turned = 0.31 * (f32(bits & 1023u) / 1023.0 - 0.5);
    let mirror = select(1.0, -1.0, (bits & 1024u) != 0u);
    let away = atM - b.patchM * vec2f(corner.x + 0.5 * corner.y, 0.8660254 * corner.y);
    let c = cos(turned);
    let s = sin(turned);
    let place = vec2f(c * away.x + s * away.y, mirror * (c * away.y - s * away.x)) / b.sideM
      + vec2f(f32((bits >> 11u) & 1023u), f32((bits >> 21u) & 1023u)) / 1024.0;
    var r = ripple_level(b, place, level);
    if (between > 0.0) { r = mix(r, ripple_level(b, place, level + 1u), between); }
    let slope = vec2f(r.x, mirror * r.y);
    o.slope += share * vec2f(c * slope.x - s * slope.y, s * slope.x + c * slope.y);
    o.spread += share * share * max(r.z - dot(r.xy, r.xy), 0.0);
    o.fold += share * r.w;
  }
  return o;
}

// source: sea/rust sample.rs, short waves stand higher on the crests of the longer ones and lower in their troughs
fn ripple_sum(chart: u32, windRad: f32, atM: vec2f, strengths: vec3f, foot: WaterFoot, fold: f32, folded: f32) -> Ripples {
  let wind = vec2f(cos(windRad), sin(windRad));
  let turn = mat2x2f(wind.x, -wind.y, wind.y, wind.x);
  let place = turn * atM;
  let strip = turn * foot.along;
  let longM = length(strip);
  let pieces = clamp(u32(ceil(longM / max(1.8 * foot.acrossM, 1e-9))), 1u, RIPPLE_STRIP);
  let footM = max(foot.acrossM, longM / f32(pieces));
  var mean = vec2f(0.0);
  var square = 0.0;
  for (var piece = 0u; piece < pieces; piece++) {
    let at = place + strip * ((f32(piece) + 0.5) / f32(pieces) - 0.5);
    var press = fold;
    var pressed = folded;
    var slope = vec2f(0.0);
    var spread = 0.0;
    for (var i = 0u; i < RIPPLE_BANDS; i++) {
      let b = ripple_band(i);
      let ride = 2.6 * b.quick;
      let strength = strengths[i] * exp(clamp(clamp(ride * press, -1.8, 1.8) - ride * ride * pressed, -2.5, 1.4));
      let all = strength * strength * b.variance;
      let lod = max(log2(footM * f32(b.cells) / b.sideM), 0.0);
      if (all < 1e-9) { continue; }
      if (b.longestM < 1.2 * footM || lod >= 4.0) { spread += all; continue; }
      let r = ripple_at(b, at, chart, lod);
      let hidden = strength * strength * r.spread;
      slope += strength * r.slope;
      spread += hidden;
      press -= strength * r.fold;
      pressed += 0.8 * max(all - hidden, 0.0);
    }
    mean += slope;
    square += spread + dot(slope, slope);
  }
  mean /= f32(pieces);
  return Ripples(vec2f(wind.x * mean.x - wind.y * mean.y, wind.y * mean.x + wind.x * mean.y), max(square / f32(pieces) - dot(mean, mean), 0.0));
}
