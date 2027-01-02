// #import ./history.wgsl
// #import ../shaders/srgb.wgsl
// #import ./within-pixel/apart.wgsl

struct ResolveParams {
  width: u32, height: u32, stride: u32, hasSurfaceHits: u32,
  rowStart: u32, rowCount: u32, leftAt: u32, pxInfoOffset: u32,
  ptSlotsOffset: u32, focalPx: f32, tailAt: u32, apart: u32,
  white: f32, pullAt: u32, pad1: u32, pad2: u32,
  seaRight: vec4f, seaDown: vec4f, seaBack: vec4f, seaBands: vec4f,
  rimWay: vec4f, rim: vec4f,
}

@group(0) @binding(0) var<uniform> resolve_cfg: ResolveParams;
@group(0) @binding(1) var<storage, read> sparse_rad: array<SparsePixel>;
@group(0) @binding(3) var<storage, read_write> next_history: array<LightHistory>;
@group(0) @binding(4) var<storage, read_write> full_rad: array<RadiancePixel>;
@group(0) @binding(5) var<storage, read_write> left_out: array<atomic<u32>>;
@group(0) @binding(6) var<storage, read> tile_data: array<u32>;

// source: OURS, the row goes to the mean of the pixel with its light apart; and the screen before is told which pixels have another hit
const APART = 1u;
const TELLS = 2u;

@compute @workgroup_size(8, 8, 1)
fn resolvePicture(@builtin(global_invocation_id) gid: vec3u) {
  let uy = resolve_cfg.rowStart + gid.y;
  if (gid.x >= resolve_cfg.width || gid.y >= resolve_cfg.rowCount || uy >= resolve_cfg.height) { return; }
  let px = i32(gid.x);
  let py = i32(uy);
  let w = i32(resolve_cfg.width);
  let h = i32(resolve_cfg.height);
  let idx = uy * resolve_cfg.width + gid.x;
  let layer = pic_layer(idx, resolve_cfg.hasSurfaceHits);
  let traced = sparse_rad[idx].flags;
  if ((traced & FLAG_TRACED) != 0u) {
    if ((traced & FLAG_STEPS_CUT) != 0u) { atomicAdd(&left_out[resolve_cfg.leftAt], 1u); }
    if (resolve_cfg.tailAt != 0u && (traced & FLAG_STEPS_CUT) != 0u) { atomicMax(&left_out[resolve_cfg.tailAt + 9u], idx + 1u); }
    if (resolve_cfg.tailAt != 0u && (traced & FLAG_BY_MEAN) != 0u) { atomicAdd(&left_out[resolve_cfg.tailAt + 8u], 1u); }
    if ((traced & FLAG_LIGHTS_LEFT) != 0u) { atomicAdd(&left_out[resolve_cfg.leftAt + 1u], 1u); }
  }
  if ((traced & FLAG_UNSOUND) != 0u) { atomicAdd(&left_out[resolve_cfg.leftAt + 2u], 1u); }
  var pixel = res_fill(idx, px, py, w, h, layer);
  pixel.flags &= ~(FLAG_UNSOUND | (FLAG_WIDE * u32((traced & FLAG_TRACED) != 0u)));
  if ((traced & FLAG_TRACED) != 0u) {
    let marched = sparse_rad[idx].points;
    if (resolve_cfg.tailAt != 0u && (marched & POINTS_KNOWN) == 0u) {
      let steps = (marched & 0xffffu) >> 4u;
      let energy = marched >> 16u;
      if (energy != 0u) {
        let exponent = energy >> 6u;
        let units = (energy & 63u) + 64u * u32(exponent != 0u);
        atomicAdd(&left_out[resolve_cfg.tailAt + 7u], 1u);
        atomicAdd(&left_out[resolve_cfg.tailAt + 10u + exponent], units);
      }
      let solid = 2u * u32((layer & LAYER_OPAQUE) != 0u);
      atomicAdd(&left_out[resolve_cfg.tailAt + 2u + solid], 1u);
      atomicAdd(&left_out[resolve_cfg.tailAt + 3u + solid], steps);
      atomicAdd(&left_out[resolve_cfg.tailAt + 6u], (steps * (marched & 15u) + 7u) / 15u);
    }
  }
  let met = (traced & FLAG_TRACED) != 0u || (!renewed && !outdated && history_real(traced));
  var depthM = pixel.depthM;
  if ((layer & (LAYER_OPAQUE | LAYER_TRANSPARENT)) != 0u) { depthM = surface_grid[5u * idx].x; }
  var before = 1.0;
  if ((layer & LAYER_TRANSPARENT) != 0u) {
    if ((traced & FLAG_VEIL) != 0u) { before = pic_own(sparse_rad[idx].samples); } else if (found.veilW > 0.0) { before = found.veil / found.veilW; }
  }
  let kept = history_flags(select(pixel.flags, pixel.flags & ~FLAGS_COUNTED, (traced & FLAG_TRACED) != 0u) | layer, before);
  // source: OURS, only what rays have met goes on into the next picture; what is laid between them is shown and forgotten
  let own = sparse_rad[idx];
  let plain = met && all(pixel.radiance == own.radiance);
  if (met) { next_history[idx] = LightHistory(own.radiance, depthM, own.transmission, kept); }
  else { next_history[idx] = LightHistory(pixel.radiance, depthM, pixel.transmission, kept | FLAG_FILLED); }

  var finished = RadiancePixel(
    pixel.radiance, pixel.depthM, pixel.transmission, pixel.samples & SAMPLES_MASK, unpack2x16float(pixel.motionPx), pixel.emitterId, pixel.flags,
  );
  finished = res_points(finished, idx, pixel.points, px, py, layer);
  let points = finished.radiance - pixel.radiance;
  if ((layer & LAYER_TRANSPARENT) != 0u) {
    finished.radiance += history_before(kept) * (surface_grid[5u * idx + 2u].xyz + surface_grid[5u * idx + 3u].xyz);
  }
  if ((layer & LAYER_OPAQUE) != 0u) {
    let base = 5u * idx;
    // source: Rybicki & Lightman §1.4, formal solution with boundary radiance emitted plus reflected.
    let leaving = surface_grid[base + 2u].xyz + surface_grid[base + 3u].xyz;
    finished.radiance += pixel.transmission * leaving;
    finished.transmission = vec3f(0.0);
    let hit = surface_grid[base];
    let asked = (pixel.flags & FLAG_TRACED) != 0u;
    if (!asked) {
      finished.depthM = hit.x;
      finished.emitterId = bitcast<u32>(hit.w);
    }
    if (!asked || (pixel.flags & FLAG_HAS_MOTION) == 0u) {
      finished.motionPx = hit.yz;
      finished.flags = (pixel.flags & ~FLAG_HAS_MOTION) | (bitcast<u32>(surface_grid[base + 1u].w) & FLAG_HAS_MOTION);
    }
  }
  if (resolve_cfg.tailAt != 0u && ((traced & FLAG_UNSOUND) != 0u || pic_unsound(finished.radiance))) {
    atomicAdd(&left_out[resolve_cfg.tailAt], 1u);
    atomicMax(&left_out[resolve_cfg.tailAt + 1u], idx + 1u);
  }
  if ((resolve_cfg.apart & APART) != 0u) {
    finished.radiance = pixel.radiance;
    finished.flags = (finished.flags & ~FLAG_FILLED) | select(FLAG_FILLED, 0u, plain);
    var through = pixel.transmission;
    if ((layer & LAYER_TRANSPARENT) != 0u) { through = vec3f(history_before(kept)); }
    finished = apart_write(finished, through, max(points, vec3f(0.0)));
  }
  full_rad[idx] = finished;
}

fn res_points(ray: RadiancePixel, idx: u32, known: u32, px: i32, py: i32, layer: u32) -> RadiancePixel {
  var lit = ray;
  let info = tile_data[resolve_cfg.pxInfoOffset + idx];
  let count = info & 0xfu;
  if (count == 0u) { return lit; }
  let solidAngleSr = pic_pixel_sr(f32(resolve_cfg.width), f32(resolve_cfg.height), resolve_cfg.focalPx, f32(px), f32(py));
  let share = pic_share(known);
  let through = ray.transmission;
  let depthM = ray.depthM;
  var stopM = FAR_DEPTH_M;
  if ((layer & LAYER_OPAQUE) != 0u) { stopM = surface_grid[5u * idx].x; }
  for (var i = 0u; i < count; i++) {
    let base = resolve_cfg.ptSlotsOffset + 8u * ((info >> 4u) + i);
    let distM = bitcast<f32>(tile_data[base + 3u]);
    var part = share;
    if ((known & POINTS_KNOWN) == 0u) {
      part = through;
      if (depthM < 1e37) { part = pow(through, vec3f(smoothstep(0.8, 1.2, distM / depthM))); }
      if (distM > stopM) { part = vec3f(0.0); }
    }
    let light = part * vec3f(bitcast<f32>(tile_data[base]), bitcast<f32>(tile_data[base + 1u]), bitcast<f32>(tile_data[base + 2u])) / solidAngleSr;
    if (any(light > lit.radiance) && distM < lit.depthM) {
      lit.depthM = distM;
      lit.emitterId = tile_data[base + 5u];
    }
    lit.radiance += light;
  }
  return lit;
}

struct Asker {
  layer: u32, hasHit: u32, side: u32, id: u32,
  normal: vec3f, hasNormal: u32,
  depthM: f32,
}
var<private> asks: Asker;

struct Gathered {
  rad: vec3f, radW: f32,
  trans: vec3f, w: f32,
  depth: f32, depthW: f32, most: f32, second: f32,
  mostRad: vec3f, mostW: f32,
  veil: f32, veilW: f32, samples: u32, count: u32,
  stops: f32, stopsW: f32, lowStops: f32, highStops: f32,
  low: vec3f, high: vec3f,
  bright: vec3f, brightW: f32,
}
var<private> found: Gathered;
var<private> renewed: bool;
// source: OURS, the rays round a pixel have met another light than stood there: what stood is no sample for the pictures after it, or a round that begins anew with the same rays would find them unchanged and show the old light between them as a grid
var<private> outdated: bool;

fn res_forget() {
  found = Gathered();
  found.lowStops = 1e9;
  found.highStops = -1e9;
  found.low = vec3f(1e38);
}

// source: OURS, a pixel of the sky over the air of a world, into which the light of that air is not laid
var<private> res_over_air: bool;

fn res_take(nIdx: u32, weight: f32, lone: bool) {
  let nb = sparse_rad[nIdx];
  if ((nb.flags & FLAG_TRACED) == 0u || pic_layer(nIdx, resolve_cfg.hasSurfaceHits) != asks.layer) { return; }
  if (res_over_air && res_high(i32(nIdx % resolve_cfg.width), i32(nIdx / resolve_cfg.width)) < RIM_SCALES * resolve_cfg.rim.z) { return; }
  let own = pic_kept(nb.samples, nb.flags);
  if (own >= 1.0) { return; }
  let light = nb.radiance * (1.0 - own);
  var depthM = nb.depthM;
  if (asks.hasHit != 0u) { depthM = surface_grid[5u * nIdx].x; }
  if (asks.hasHit != 0u) {
    let otherSide = bitcast<u32>(surface_grid[5u * nIdx + 1u].w) & 12u;
    if (((asks.side | otherSide) & 4u) != 0u && (asks.side != otherSide || asks.id != bitcast<u32>(surface_grid[5u * nIdx].w))) { return; }
  }
  var wt = weight;
  if (asks.hasHit != 0u && asks.depthM < 1e37 && depthM < 1e37) {
    let dDiff = abs(depthM - asks.depthM) / max(asks.depthM, 1e-6);
    if (dDiff > LAYER_TOLERANCE) { return; }
    wt *= exp(-dDiff * 4.0);
  }
  if (asks.hasNormal != 0u) {
    let ns1 = surface_grid[5u * nIdx + 1u];
    if ((bitcast<u32>(ns1.w) & 2u) != 0u) { wt *= pow(max(0.05, dot(asks.normal, ns1.xyz)), 4.0); }
  }
  let lum = max(rec709_luma(light), 1e-30);
  let filmed = select(0.0, 1.0 / resolve_cfg.white, resolve_cfg.white > 0.0);
  // source: Karis (2013), High Quality Temporal Supersampling, light is weighed as the film shows it: a ray of fire beside one of the sky would else whiten all between them
  let radWt = select(wt / (1.0 + lum * filmed), wt / lum, lone);
  found.rad += light * radWt;
  found.radW += radWt;
  if (lum * filmed > 1.0) {
    found.bright += light * wt;
    found.brightW += wt;
  }
  if (lum > found.most) {
    found.second = found.most;
    found.most = lum;
    found.mostRad = light * radWt;
    found.mostW = radWt;
  } else { found.second = max(found.second, lum); }
  found.low = min(found.low, light);
  found.high = max(found.high, light);
  found.trans += nb.transmission * wt;
  if ((nb.flags & FLAG_VEIL) != 0u) { found.veil += pic_own(nb.samples) * wt; found.veilW += wt; }
  found.w += wt;
  if (depthM < 1e37) { found.depth += depthM * wt; found.depthW += wt; }
  found.samples += nb.samples & SAMPLES_MASK;
  found.count += 1u;
  if (own > 0.0) { return; }
  if ((nb.flags >> 16u) == 0u) { return; }
  let stops = res_stops(nb.flags);
  found.stops += stops * wt;
  found.stopsW += wt;
  found.lowStops = min(found.lowStops, stops);
  found.highStops = max(found.highStops, stops);
}

fn res_stops(flags: u32) -> f32 { return (f32(flags >> 16u) - 32768.0) / 2048.0; }

// source: the quadratic B-spline (Unser 1999), whose slope has no break
fn res_spline(x: f32) -> f32 {
  let a = abs(x);
  return select(0.5 * max(1.5 - a, 0.0) * max(1.5 - a, 0.0), 0.75 - a * a, a < 0.5);
}

// source: OURS, a ray so many times brighter than the next bright one round a pixel has met a star
const LONE_LIGHT = 256.0;

fn res_lattice(px: i32, py: i32, w: i32, h: i32, step: i32) -> bool {
  var first = 0;
  if (step > i32(LEAST_FIXED)) { first = i32(LEAST_FIXED); }
  let last = vec2i((w - 1) / step, (h - 1) / step);
  let at = vec2f(f32(px - first), f32(py - first)) / f32(step);
  let near = vec2i(i32(floor(at.x + 0.5)), i32(floor(at.y + 0.5)));
  var whole = true;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let k = vec2i(near.x + i, near.y + j);
      let nx = min(clamp(k.x, 0, last.x) * step + first, w - 1);
      let ny = min(clamp(k.y, 0, last.y) * step + first, h - 1);
      let nIdx = u32(ny * w + nx);
      whole = whole && (sparse_rad[nIdx].flags & FLAG_TRACED) != 0u;
      let off = abs(at - vec2f(k));
      let soft = vec2f(res_spline(off.x), res_spline(off.y));
      // source: OURS, a spline softens what it passes over and a straight line shows its corners; of rays two pixels apart half of each is laid
      let share = select(soft, 0.5 * (soft + max(vec2f(1.0) - off, vec2f(0.0))), step == 2);
      res_take(nIdx, share.x * share.y, false);
    }
  }
  if (found.count > 1u && found.most > LONE_LIGHT * found.second && found.radW > found.mostW) {
    found.rad -= found.mostRad;
    found.radW -= found.mostW;
  }
  return whole;
}

// source: OURS, the spline of a lattice laid over the rays of the next finer one, a quarter of it to each, so that one of them that is missing moves the mean little
fn res_wider(px: i32, py: i32, w: i32, h: i32, step: i32, share: f32) {
  let apart = step / 2;
  let first = i32(LEAST_FIXED);
  let last = vec2i((w - 1) / apart, (h - 1) / apart);
  let at = vec2f(f32(px - first), f32(py - first)) / f32(apart);
  let near = vec2i(floor(at)) - vec2i(2);
  for (var i = 0; i < 36; i++) {
    let k = near + vec2i(i % 6, i / 6);
    if (any(k < vec2i(0)) || any(k > last)) { continue; }
    let nx = min(k.x * apart + first, w - 1);
    let ny = min(k.y * apart + first, h - 1);
    res_take(u32(ny * w + nx), 0.25 * share * res_spline(0.5 * (at.x - f32(k.x))) * res_spline(0.5 * (at.y - f32(k.y))), false);
  }
}

// source: OURS, the air of a world seen from outside it thins within a few pixels, less than rays lie apart, but it is the same all along the limb: so a pixel there is laid from the rays that pass as high over the ground as its own does, and not from those beside it
const RIM_SCALES = 12.0;
const RIM_REACH = 6;
const LEAST_ALONG = 0.01;
const RIM_STEP = 8;
const RIM_WIDE_PX = 24.0;
fn res_high(px: i32, py: i32) -> f32 {
  let way = normalize(vec3f(f32(px) + 0.5 - 0.5 * f32(resolve_cfg.width), f32(py) + 0.5 - 0.5 * f32(resolve_cfg.height), resolve_cfg.focalPx));
  let along = dot(way, resolve_cfg.rimWay.xyz);
  return select(1e9, sqrt(max(0.0, 1.0 - along * along)) * resolve_cfg.rim.x - resolve_cfg.rim.y, along > 0.0);
}
fn res_along_rim(px: i32, py: i32, w: i32, h: i32) -> bool {
  if (resolve_cfg.rim.x <= 0.0) { return false; }
  let high = res_high(px, py);
  let scale = resolve_cfg.rim.z;
  if (high < -1.0 || high > RIM_SCALES * scale) { return false; }
  let like = max(1.0, 0.5 * scale);
  let first = i32(LEAST_FIXED);
  let near = vec2i((px - first) / RIM_STEP, (py - first) / RIM_STEP);
  res_forget();
  for (var j = -RIM_REACH; j <= RIM_REACH; j++) {
    for (var i = -RIM_REACH; i <= RIM_REACH; i++) {
      let n = (near + vec2i(i, j)) * RIM_STEP + first;
      if (n.x < 0 || n.y < 0 || n.x >= w || n.y >= h) { continue; }
      let off = vec2f(n - vec2i(px, py)) / RIM_WIDE_PX;
      let other = (res_high(n.x, n.y) - high) / like;
      res_take(u32(n.y * w + n.x), exp(-0.5 * (dot(off, off) + other * other)), false);
    }
  }
  return found.count >= NEAR_ENOUGH && found.w >= LEAST_ALONG && found.radW > 0.0;
}

struct Over { light: vec3f, through: vec3f }
// source: shader-code.ts puts the plain sea here where the waters are known to the program
// #place plain_sea
fn res_plain_sea(idx: u32, px: i32, py: i32, over: Over) -> Over { return over; }
// #end plain_sea

// source: OURS, each finer lattice has its say by how much of its weight has come, so that none of them ends at an edge
const LATTICE_SPARSE = 0.7;
const FINEST_SPARSE = 0.85;
// source: OURS, light that was laid goes on into the next pictures until rays come, or the ground would stand there without its air; a plain sea is laid anew in each
fn res_laid(shown: SparsePixel, layer: u32) -> u32 {
  let lit = any(shown.radiance > vec3f(0.0)) || any(shown.transmission < vec3f(1.0));
  return FLAG_HISTORY_VALID * u32(lit && (layer & LAYER_OPAQUE) != 0u && (layer & LAYER_CROSSING) == 0u);
}
fn res_from_afar(idx: u32, px: i32, py: i32, w: i32, h: i32, layer: u32, selfPix: SparsePixel) -> SparsePixel {
  var shown = selfPix;
  var under = Over(vec3f(0.0), vec3f(1.0));
  if ((selfPix.flags & FLAG_TRACED) == 0u) { under = Over(selfPix.radiance, selfPix.transmission); }
  if ((layer & LAYER_CROSSING) != 0u) { under = res_plain_sea(idx, px, py, under); }
  let far = pull_at(0u, vec2f(f32(px), f32(py)) + 0.5, pull_kind(layer));
  let left = 1.0 - far.says;
  shown.radiance = far.light + left * under.light;
  shown.transmission = far.through + left * under.through;
  for (var step = 16; step >= 2; step /= 2) {
    res_forget();
    _ = res_lattice(px, py, w, h, step);
    let share = smoothstep(select(LATTICE_SPARSE, FINEST_SPARSE, step == 2), 1.0, found.w) * f32(found.radW > 0.0);
    if (share <= 0.0) { continue; }
    shown.radiance = mix(shown.radiance, found.rad / found.radW, share);
    shown.transmission = mix(shown.transmission, found.trans / found.w, share);
  }
  shown.flags |= res_laid(shown, layer);
  return shown;
}

struct Around { traced: u32, known: u32 }
fn res_around(px: i32, py: i32, w: i32, h: i32) -> Around {
  var around = Around(1u, 1u);
  for (var at = 0; at < 9; at++) {
    let n = vec2i(px + at % 3 - 1, py + at / 3 - 1);
    if (n.x < 0 || n.y < 0 || n.x >= w || n.y >= h) { continue; }
    let flags = sparse_rad[n.y * w + n.x].flags;
    let ray = (flags & FLAG_TRACED) != 0u;
    around.traced *= u32(ray);
    around.known *= u32(ray || history_real(flags));
  }
  return around;
}

// source: OURS, less than this share of the weight on rays of the pixel's own layer is no mean of it
const LEAST_KIN = 0.25;
// source: OURS, of nine places two pixels apart, as many as say where an edge goes
const NEAR_ENOUGH = 3u;

fn res_fill(idx: u32, px: i32, py: i32, w: i32, h: i32, layer: u32) -> SparsePixel {
  let selfPix = sparse_rad[idx];
  if (resolve_cfg.stride <= 1u) { return selfPix; }
  let traced = (selfPix.flags & FLAG_TRACED) != 0u;
  let around = res_around(px, py, w, h);
  if (around.traced != 0u) { return selfPix; }

  let hasHit = (layer & (LAYER_OPAQUE | LAYER_TRANSPARENT)) != 0u;
  asks = Asker(layer, u32(hasHit), 0u, 0u, vec3f(0.0), 0u, selfPix.depthM);
  if (hasHit) {
    let s0 = surface_grid[5u * idx];
    let s1 = surface_grid[5u * idx + 1u];
    asks.side = bitcast<u32>(s1.w) & 12u;
    asks.id = bitcast<u32>(s0.w);
    asks.depthM = s0.x;
    if ((bitcast<u32>(s1.w) & 2u) != 0u) { asks.normal = s1.xyz; asks.hasNormal = 1u; }
  }

  let unmet = !traced && !history_real(selfPix.flags);
  // source: OURS, where nothing stood the picture is laid soft from as far as rays lie, over what is known without them
  if ((unmet || (traced && (selfPix.flags >> 16u) == 0u)) && (layer & LAYER_OPAQUE) != 0u && resolve_cfg.pullAt != 0u) { return res_from_afar(idx, px, py, w, h, layer, selfPix); }
  var blockPx = 2;
  var whole = false;
  var came = false;
  var near: Gathered;
  res_over_air = !hasHit && resolve_cfg.rim.x > 0.0 && res_high(px, py) > RIM_SCALES * resolve_cfg.rim.z;
  let along = !hasHit && !res_over_air && res_along_rim(px, py, w, h);
  if (along) { near = found; whole = true; came = true; }
  while (!along) {
    res_forget();
    whole = res_lattice(px, py, w, h, blockPx);
    came = whole;
    whole = whole && found.w >= LEAST_KIN;
    if (blockPx == 2) { near = found; }
    if (whole || blockPx >= 16) { break; }
    blockPx = 2 * blockPx;
  }
  // source: Gortler et al. (1996), The Lumigraph, pull and push: where rays of the widest lattice are missing, what they would weigh is filled from the next wider one, so that no border shows between rays that have come and those that have not
  for (var step = 32; !came && step <= 256 && found.w < 1.0; step *= 2) {
    res_wider(px, py, w, h, step, 1.0 - found.w);
  }
  whole = whole || (!came && found.w >= LEAST_KIN);
  if (!whole) {
    res_forget();
    let radius = i32(LEAST_FIXED);
    let side = 2 * radius + 1;
    for (var at = 0; at < side * side; at++) {
      let nx = px + at % side - radius;
      let ny = py + at / side - radius;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) { continue; }
      let dx = nx - px;
      let dy = ny - py;
      res_take(u32(ny * w + nx), exp(-f32(dx * dx + dy * dy) / 12.0), true);
    }
    if (found.w <= 0.0) { whole = res_lattice(px, py, w, h, 8); }
    for (var step = 16; found.w <= 0.0 && step <= 256; step *= 2) { whole = res_lattice(px, py, w, h, step); }
  }
  var shown = selfPix;
  if (found.w <= 0.0 || found.radW <= 0.0) {
    // source: OURS, water lies over what stood there too, with the air before it: that air goes on, and a bed that was shown goes out of sight at once
    if (unmet && (layer & LAYER_CROSSING) != 0u) {
      let sea = res_plain_sea(idx, px, py, Over(selfPix.radiance, selfPix.transmission));
      shown.radiance = sea.light;
      shown.transmission = sea.through;
    }
    if (unmet) { shown.flags |= res_laid(shown, layer); }
    return shown;
  }

  shown.radiance = found.rad / found.radW;
  // source: OURS, above the film's white the mean of the bright rays looks the same and keeps their light, which the glow reads; it begins a little under white, so that no step shows
  let over = smoothstep(0.7, 2.0, rec709_luma(shown.radiance) / max(resolve_cfg.white, 1e-30)) * f32(resolve_cfg.white > 0.0 && found.brightW > 0.0);
  shown.radiance = mix(shown.radiance, found.bright / max(found.brightW, 1e-30), over);
  // source: OURS, where the rays close by are many enough to say what lies there, one farther off does not shine over them
  if (near.count >= NEAR_ENOUGH) { shown.radiance = clamp(shown.radiance, near.low, near.high); }
  shown.transmission = found.trans / found.w;
  let stood = pic_stood(selfPix.flags) || (traced && (selfPix.flags >> 16u) != 0u);
  let since = res_stops(selfPix.flags) * f32(traced && stood);
  if (traced && stood) {
    found.lowStops = min(found.lowStops, since);
    found.highStops = max(found.highStops, since);
  }
  let stops = found.stops / max(found.stopsW, 1e-30);
  let sure = f32(stood && found.stopsW > 0.0) * (1.0 - smoothstep(ALIKE, UNLIKE, found.highStops - found.lowStops)) * (1.0 - smoothstep(0.75 * ANOTHER, ANOTHER, abs(stops)));
  let keeps = sure * f32(around.known);
  let changed = smoothstep(UNCHANGED, CHANGED, abs(stops));
  outdated = changed >= 0.5;
  if (keeps > 0.0) {
    let hue = mix(selfPix.radiance / max(pic_most(selfPix.radiance), 1e-37), shown.radiance / max(pic_most(shown.radiance), 1e-37), changed);
    shown.radiance = mix(shown.radiance, hue * pic_most(selfPix.radiance) * exp2(stops * changed - since), keeps);
    shown.transmission = mix(shown.transmission, selfPix.transmission, keeps * (1.0 - changed));
  }
  renewed = !traced && sure < 0.5;
  if (traced) {
    if (rec709_luma(selfPix.radiance) >= LONE_LIGHT * max(found.second, 1e-30) && found.second > 0.0) { return selfPix; }
    shown.radiance += selfPix.radiance * pic_kept(selfPix.samples, selfPix.flags);
    return shown;
  }
  if (renewed) {
    shown.depthM = select(selfPix.depthM, found.depth / max(found.depthW, 1e-30), found.depthW > 0.0);
    shown.samples = max(1u, found.samples / max(1u, found.count));
  }
  shown.flags |= FLAG_HISTORY_VALID;
  return shown;
}

// source: OURS, one rule for a pixel with a ray and for one without: it shows the mean of the rays round it. Where every pixel round it has had its own ray, now or in the pictures before, that mean takes the detail that stood there along, brighter or darker by as much as the rays say; the more they differ about that, the less of it. Rays whose mean is within a thirtieth of a stop of what stood there leave it as it was, those a seventh off give their own hue
const UNCHANGED = 0.03;
const CHANGED = 0.15;
// source: OURS, rays of one cloud differ from round to round by a tenth of its light; an edge that has passed changes one of two rays by a stop or more
const ALIKE = 0.25;
const UNLIKE = 1.0;
// source: OURS, light eight times brighter or darker is another light, and nothing of the earlier one goes along
const ANOTHER = 3.0;
