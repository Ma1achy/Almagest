// #import ../history.wgsl
// #import ../../shaders/srgb.wgsl
// #import ../../shaders/look-hit.wgsl
// #import ./stood.wgsl

struct MeanParams {
  width: u32, height: u32, rowStart: u32, rowCount: u32,
  begins: u32, takes: u32, looks: u32, whitePerRef: f32,
}

@group(0) @binding(0) var<uniform> mean_cfg: MeanParams;
@group(0) @binding(1) var<storage, read_write> picture: array<RadiancePixel>;
@group(0) @binding(3) var<storage, read> look: array<vec4u>;
@group(0) @binding(4) var<storage, read_write> means: array<vec4u>;
@group(0) @binding(5) var<storage, read_write> shown: array<vec2u>;
@group(0) @binding(6) var<storage, read_write> carried: array<vec2u>;
@group(0) @binding(7) var<storage, read> meter: array<u32>;
@group(0) @binding(8) var<storage, read> stood: array<u32>;

struct Solid { depthM: f32, layer: u32, leaving: vec3f, through: vec3f }

fn mean_solid(hit: PictureHit) -> Solid {
  let depthM = hit.depthMotionEmitter.x;
  let layer = hit_layer(depthM, hit.transmission);
  if (!pic_hit(depthM)) { return Solid(FAR_DEPTH_M, layer, vec3f(0.0), vec3f(1.0)); }
  return Solid(depthM, layer, hit.emitted.xyz + hit.reflected.xyz, hit.transmission.xyz);
}

fn mean_known(idx: u32) -> Solid {
  let at = 5u * idx;
  return mean_solid(PictureHit(surface_grid[at], surface_grid[at + 1u], surface_grid[at + 2u], surface_grid[at + 3u], surface_grid[at + 4u]));
}

fn mean_solid_layer(solid: Solid) -> bool { return (solid.layer & (LAYER_OPAQUE | LAYER_TRANSPARENT)) != 0u; }

struct Held { radiance: vec3f, through: vec3f, depthM: f32, met: bool }

fn mean_light(idx: u32) -> Held {
  let one = picture[idx];
  return Held(one.radiance, apart_through(one), one.depthM, (one.flags & FLAG_FILLED) == 0u);
}

fn mean_plain(idx: u32) -> vec3f {
  let held = mean_light(idx);
  return held.radiance + held.through * mean_known(idx).leaving;
}

// source: OURS, gas and leaf edges whose cover differs by less than this lie before the same light
const SAME_THROUGH = 0.1;

fn mean_same(a: Solid, b: Solid) -> bool {
  if (a.layer != b.layer) { return false; }
  if (!mean_solid_layer(a)) { return true; }
  return abs(a.depthM - b.depthM) <= LAYER_TOLERANCE * max(b.depthM, 1e-6) && all(abs(a.through - b.through) < vec3f(SAME_THROUGH));
}

// source: Karis (2013), High Quality Temporal Supersampling, a sample counts the less the brighter it is, so that one glint does not outshine a pixel's edge, and samples
// all alike keep their light whole. OURS, up to white each counts one, and above it white over its own light.
fn mean_weight(radiance: vec3f) -> f32 {
  let white = bitcast<f32>(meter[259]) * mean_cfg.whitePerRef;
  return select(1.0, white / max(rec709_luma(radiance), 1e-37), white > 0.0 && rec709_luma(radiance) > white);
}

// source: OURS, the light of rays alone: what was laid between them fills its own picture and no later one
struct Elsewhere { radiance: vec3f, found: bool }

fn mean_elsewhere(px: i32, py: i32, solid: Solid) -> Elsewhere {
  var rad = vec3f(0.0);
  var weight = 0.0;
  var least = FAR_DEPTH_M;
  var way = 0.0;
  var nearest = Held(vec3f(0.0), vec3f(1.0), FAR_DEPTH_M, false);
  for (var at = 0; at < 9; at++) {
    let x = px + at % 3 - 1;
    let y = py + at / 3 - 1;
    if (x < 0 || y < 0 || x >= i32(mean_cfg.width) || y >= i32(mean_cfg.height)) { continue; }
    let idx = u32(y) * mean_cfg.width + u32(x);
    let known = mean_known(idx);
    let held = mean_light(idx);
    if (!held.met) { continue; }
    let near = 1.0 / f32(1 + (x - px) * (x - px) + (y - py) * (y - py));
    if (mean_same(solid, known)) {
      if (near > weight) { rad = held.radiance + held.through * solid.leaving; weight = near; }
    } else if ((solid.layer & LAYER_TRANSPARENT) != 0u && !mean_solid_layer(known)) {
      if (near > weight) { rad = solid.through * held.radiance + solid.leaving; weight = near; }
    }
    if ((known.layer & LAYER_TRANSPARENT) != 0u) { continue; }
    // source: Rybicki & Lightman 1.4, an even medium up to a solid; air towards the sky is met as an exponential about the mean way of its light
    let share = select(1.0 - exp(-solid.depthM / max(held.depthM, 1e-6)), min(solid.depthM / max(known.depthM, 1e-6), 4.0), mean_solid_layer(known));
    let off = abs(log2(max(share, 1e-6)));
    if (off < least) { least = off; way = share; nearest = held; }
  }
  if (weight > 0.0) { return Elsewhere(rad, true); }
  if ((solid.layer & LAYER_OPAQUE) == 0u || least >= FAR_DEPTH_M) { return Elsewhere(vec3f(0.0), false); }
  let whole = clamp(nearest.through, vec3f(1e-30), vec3f(1.0));
  let through = pow(whole, vec3f(way));
  let part = select((1.0 - through) / max(1.0 - whole, vec3f(1e-6)), vec3f(way), whole > vec3f(0.999));
  return Elsewhere(nearest.radiance * part + through * solid.leaving, true);
}

// source: OURS, the looks that fell on the solid of the first one leave only the solid's light here, so that the light before it goes on being that of all rays; the looks that fell elsewhere are whole
// source: OURS, a row holds the means and their weights, not the sums, so that what a weight loses to rounding never reaches the light of samples all alike
struct PixelMean { elsewhere: vec3f, weight: f32, leaving: vec3f, own: f32 }

// source: OURS, a weight in thirteen bits, six of its power of two and seven of its mantissa: whole numbers under 128 are exact
fn weight_word(weight: f32) -> u32 {
  if (weight <= 0.0) { return 0u; }
  let power = clamp(frexp(weight).exp, -55, 7);
  return min(u32(max(ldexp(weight, 8 - power), 128.0) + 0.5) - 128u + (u32(power + 56) << 7u), 8191u);
}
fn weight_of(word: u32) -> f32 { return select(ldexp(f32(128u + (word & 127u)), i32(word >> 7u) - 64), 0.0, word == 0u); }

fn mean_read(idx: u32) -> PixelMean {
  let word = means[idx];
  let weight = weight_of(tight_rest(word.xy));
  let own = weight_of(tight_rest(word.zw));
  return PixelMean(weight * loose(word.xy), weight, own * loose(word.zw), own);
}
fn mean_write(idx: u32, mean: PixelMean) {
  means[idx] = vec4u(tight(mean.elsewhere / max(mean.weight, 1e-30), weight_word(mean.weight)), tight(mean.leaving / max(mean.own, 1e-30), weight_word(mean.own)));
}

// source: OURS, a look on the solid of the first one keeps only what leaves the solid, for the light before it changes with the rays: kept as it was met by a neighbour, it stood round each new ray as a grid of the old light. A look on another solid takes the light that a neighbour's ray met on the way to it
fn mean_take(idx: u32, px: i32, py: i32, before: PixelMean, solid: Solid) -> PixelMean {
  let held = mean_light(idx);
  let same = mean_same(solid, mean_known(idx));
  var mean = before;
  if (same) {
    let weight = mean_weight(held.radiance + held.through * solid.leaving);
    mean.leaving += weight * solid.leaving;
    mean.own += weight;
    return mean;
  }
  let other = mean_elsewhere(px, py, solid);
  if (other.found) {
    let weight = mean_weight(other.radiance);
    mean.elsewhere += weight * other.radiance;
    mean.weight += weight;
  }
  return mean;
}

// source: Salvi (2016), An Excursion in Temporal Supersampling, the pictures before held within the mean and this many deviations of what stands round the pixel now
const DEVIATIONS = 1.25;
// source: OURS, the pictures of a moving eye that a pixel is the mean of; Karis (2013) takes a tenth of each new one
const PICTURES_KEPT = 8.0;

fn mean_held(idx: u32, px: i32, py: i32) {
  let was = shown_read(carried[idx]);
  if (was.w <= 0.0 || stood_missed(stood[idx]) > 0u) { return; }
  var near: array<vec3f, 9>;
  var count = 0;
  var sum = vec3f(0.0);
  var low = vec3f(1e38);
  var high = vec3f(0.0);
  for (var at = 0; at < 9; at++) {
    let x = px + at % 3 - 1;
    let y = py + at / 3 - 1;
    if (x < 0 || y < 0 || x >= i32(mean_cfg.width) || y >= i32(mean_cfg.height)) { continue; }
    let one = mean_plain(u32(y) * mean_cfg.width + u32(x));
    near[count] = one;
    count++;
    sum += one;
    low = min(low, one);
    high = max(high, one);
  }
  let middle = sum / f32(count);
  let unit = max(high, vec3f(1e-37));
  var squares = vec3f(0.0);
  for (var at = 0; at < count; at++) {
    let off = (near[at] - middle) / unit;
    squares += off * off;
  }
  let reach = DEVIATIONS * unit * sqrt(squares / f32(count));
  carried[idx] = shown_write(clamp(was.xyz, max(low, middle - reach), min(high, middle + reach)), was.w);
}

struct Laid { now: vec3f, plain: vec3f, own: f32, all: f32, ownMean: f32, was: vec4f, kept: f32, looks: f32 }

fn mean_laid(idx: u32, held: Held, known: Solid) -> Laid {
  let mean = mean_read(idx);
  let plain = held.radiance + held.through * known.leaving;
  var now = plain;
  var own = 1.0;
  let all = mean.own + mean.weight;
  if (all > 0.0) {
    now = (mean.own * held.radiance + held.through * mean.leaving + mean.elsewhere) / all;
    if (mean.weight > 0.0) {
      let here = mean.own / mean_weight(plain);
      own = here / (here + mean.weight / mean_weight(mean.elsewhere / mean.weight));
    }
  }
  let was = shown_read(carried[idx]);
  let looks = f32(mean_cfg.looks);
  let kept = clamp(was.w, 0.0, PICTURES_KEPT) * max(0.0, 1.0 - (looks - 1.0) / PICTURES_KEPT);
  return Laid(now, plain, own, all, mean.own, was, kept, looks);
}

fn mean_joined(laid: Laid, light: vec3f) -> vec3f {
  let fresh = laid.looks * mean_weight(light);
  let old = laid.kept * mean_weight(laid.was.xyz);
  return (fresh * light + old * laid.was.xyz) / (fresh + old);
}

@compute @workgroup_size(8, 8, 1)
fn takeLook(@builtin(global_invocation_id) gid: vec3u) {
  let py = mean_cfg.rowStart + gid.y;
  if (gid.x >= mean_cfg.width || gid.y >= mean_cfg.rowCount || py >= mean_cfg.height) { return; }
  let idx = py * mean_cfg.width + gid.x;
  let x = i32(gid.x);
  let y = i32(py);
  if (mean_cfg.begins != 0u) {
    mean_write(idx, mean_take(idx, x, y, PixelMean(vec3f(0.0), 0.0, vec3f(0.0), 0.0), mean_known(idx)));
    mean_held(idx, x, y);
  }
  if (mean_cfg.takes != 0u) { mean_write(idx, mean_take(idx, x, y, mean_read(idx), mean_solid(lookHit(look[idx])))); }
}

// source: OURS, a pixel without a ray goes on by the ray beside it that met the same light; with none beside it the pictures before go on as they were, and nothing of this one joins them. It is kept before any pixel is shown: a shown one no longer holds its light apart, and its neighbour would read another colour there
@compute @workgroup_size(8, 8, 1)
fn keepMean(@builtin(global_invocation_id) gid: vec3u) {
  let py = mean_cfg.rowStart + gid.y;
  if (gid.x >= mean_cfg.width || gid.y >= mean_cfg.rowCount || py >= mean_cfg.height) { return; }
  let idx = py * mean_cfg.width + gid.x;
  let held = mean_light(idx);
  let known = mean_known(idx);
  let laid = mean_laid(idx, held, known);
  var traced = laid.now;
  var met = held.met || laid.ownMean <= 0.0;
  if (!met) {
    let beside = mean_elsewhere(i32(gid.x), i32(py), known);
    met = beside.found;
    if (met) { traced += laid.ownMean / laid.all * (beside.radiance - laid.plain); }
  }
  let count = select(min(laid.kept + laid.looks, PICTURES_KEPT), PICTURES_KEPT, laid.was.w < 0.0);
  shown[idx] = select(shown_write(laid.was.xyz, laid.kept), shown_write(mean_joined(laid, traced), count), met);
}

@compute @workgroup_size(8, 8, 1)
fn showMean(@builtin(global_invocation_id) gid: vec3u) {
  let py = mean_cfg.rowStart + gid.y;
  if (gid.x >= mean_cfg.width || gid.y >= mean_cfg.rowCount || py >= mean_cfg.height) { return; }
  let idx = py * mean_cfg.width + gid.x;
  let held = mean_light(idx);
  let points = apart_points(picture[idx]);
  let known = mean_known(idx);
  let laid = mean_laid(idx, held, known);
  picture[idx].radiance = mean_joined(laid, laid.now) + laid.own * points;
  picture[idx].transmission = held.through * f32((known.layer & (LAYER_OPAQUE | LAYER_TRANSPARENT)) == 0u);
  picture[idx].flags &= 0xffffu;
}
