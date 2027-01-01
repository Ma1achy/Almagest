// #import ./history.wgsl
// #import ../shaders/srgb.wgsl
// #import ./within-pixel/apart.wgsl

struct ResolveParams {
  width: u32, height: u32, stride: u32, hasSurfaceHits: u32,
  rowStart: u32, rowCount: u32, leftAt: u32, pxInfoOffset: u32,
  ptSlotsOffset: u32, focalPx: f32, tailAt: u32, apart: u32,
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
    if ((traced & FLAG_LIGHTS_LEFT) != 0u) { atomicAdd(&left_out[resolve_cfg.leftAt + 1u], 1u); }
  }
  if ((traced & FLAG_UNSOUND) != 0u) { atomicAdd(&left_out[resolve_cfg.leftAt + 2u], 1u); }
  var pixel = res_fill(idx, px, py, w, h, layer);
  pixel.flags &= ~(FLAG_UNSOUND | (FLAG_WIDE * u32((traced & FLAG_TRACED) != 0u)));
  if ((traced & FLAG_TRACED) != 0u) {
    let marched = sparse_rad[idx].points;
    if (resolve_cfg.tailAt != 0u && (marched & POINTS_KNOWN) == 0u) {
      let steps = marched >> 4u;
      let solid = 2u * u32((layer & LAYER_OPAQUE) != 0u);
      atomicAdd(&left_out[resolve_cfg.tailAt + 2u + solid], 1u);
      atomicAdd(&left_out[resolve_cfg.tailAt + 3u + solid], steps);
      atomicAdd(&left_out[resolve_cfg.tailAt + 6u], (steps * (marched & 15u) + 7u) / 15u);
    }
  }
  let met = (traced & FLAG_TRACED) != 0u || (!renewed && history_real(traced));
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
  low: f32, high: f32,
}
var<private> found: Gathered;
var<private> renewed: bool;

fn res_forget() {
  found = Gathered();
  found.lowStops = 1e9;
  found.highStops = -1e9;
  found.low = 1e38;
}

fn res_take(nIdx: u32, weight: f32, lone: bool) {
  let nb = sparse_rad[nIdx];
  if ((nb.flags & FLAG_TRACED) == 0u || pic_layer(nIdx, resolve_cfg.hasSurfaceHits) != asks.layer) { return; }
  let own = pic_kept(nb.samples, nb.flags);
  if (own >= 1.0) { return; }
  let light = nb.radiance * (1.0 - own);
  var depthM = nb.depthM;
  if (asks.hasHit != 0u) {
    depthM = surface_grid[5u * nIdx].x;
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
  let radWt = select(wt, wt / lum, lone);
  found.rad += light * radWt;
  found.radW += radWt;
  if (lum > found.most) {
    found.second = found.most;
    found.most = lum;
    found.mostRad = light * radWt;
    found.mostW = radWt;
  } else { found.second = max(found.second, lum); }
  found.trans += nb.transmission * wt;
  if ((nb.flags & FLAG_VEIL) != 0u) { found.veil += pic_own(nb.samples) * wt; found.veilW += wt; }
  found.w += wt;
  if (depthM < 1e37) { found.depth += depthM * wt; found.depthW += wt; }
  found.samples += nb.samples & SAMPLES_MASK;
  found.count += 1u;
  if (own > 0.0) { return; }
  let most = pic_most(light);
  found.low = min(found.low, most);
  found.high = max(found.high, most);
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
      res_take(nIdx, res_spline(at.x - f32(k.x)) * res_spline(at.y - f32(k.y)), false);
    }
  }
  if (found.count > 1u && found.most > LONE_LIGHT * found.second && found.radW > found.mostW) {
    found.rad -= found.mostRad;
    found.radW -= found.mostW;
  }
  return whole;
}

fn res_enclosed(px: i32, py: i32, w: i32, h: i32) -> bool {
  for (var at = 0; at < 9; at++) {
    let n = vec2i(px + at % 3 - 1, py + at / 3 - 1);
    if (n.x < 0 || n.y < 0 || n.x >= w || n.y >= h) { continue; }
    if ((sparse_rad[n.y * w + n.x].flags & FLAG_TRACED) == 0u) { return false; }
  }
  return true;
}

// source: OURS, less than this share of the weight on rays of the pixel's own layer is no mean of it
const LEAST_KIN = 0.25;

fn res_fill(idx: u32, px: i32, py: i32, w: i32, h: i32, layer: u32) -> SparsePixel {
  let selfPix = sparse_rad[idx];
  if (resolve_cfg.stride <= 1u) { return selfPix; }
  let traced = (selfPix.flags & FLAG_TRACED) != 0u;
  if (traced && res_enclosed(px, py, w, h)) { return selfPix; }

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

  var blockPx = 2;
  var whole = false;
  loop {
    res_forget();
    whole = res_lattice(px, py, w, h, blockPx);
    whole = whole && found.w >= LEAST_KIN;
    if (whole || blockPx >= 16) { break; }
    blockPx = 2 * blockPx;
  }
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
    if (found.count == 0u) { whole = res_lattice(px, py, w, h, 8); }
    for (var step = 16; found.count == 0u && step <= 256; step *= 2) { whole = res_lattice(px, py, w, h, step); }
  }
  if (found.w <= 0.0 || found.radW <= 0.0) { return selfPix; }

  var shown = selfPix;
  shown.radiance = found.rad / found.radW;
  shown.transmission = found.trans / found.w;
  let since = select(0.0, res_stops(selfPix.flags), traced);
  let stood = pic_stood(selfPix.flags) || (traced && (selfPix.flags >> 16u) != 0u);
  let stops = found.stops / max(found.stopsW, 1e-30);
  let goesOn = stood && found.stopsW > 0.0 && abs(stops) <= ANOTHER;
  if (traced && stood) {
    found.lowStops = min(found.lowStops, since);
    found.highStops = max(found.highStops, since);
  }
  if (goesOn) {
    let changed = smoothstep(UNCHANGED, CHANGED, abs(stops));
    if (changed == 0.0 && abs(since) <= UNCHANGED) { return selfPix; }
    let was = pic_most(selfPix.radiance) * exp2(-since);
    let apart = smoothstep(UNCHANGED, CHANGED, found.highStops - found.lowStops);
    let light = was * exp2(stops * changed);
    let within = clamp(light, min(found.low, select(was, found.low, traced)), max(found.high, select(was, found.high, traced)));
    let hue = mix(selfPix.radiance / max(pic_most(selfPix.radiance), 1e-37), shown.radiance / max(pic_most(shown.radiance), 1e-37), changed);
    shown.radiance = hue * mix(light, within, apart);
    shown.transmission = mix(selfPix.transmission, shown.transmission, changed);
  }
  renewed = !traced && !goesOn;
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

// source: OURS, rays that say as one how the light has changed carry the detail between them along; where they differ nothing brighter or darker is laid than they have met. Rays whose mean is within a thirtieth of a stop of what stood there say nothing new, those a seventh off all they say; beyond three stops it is another light
const UNCHANGED = 0.03;
const CHANGED = 0.15;
const ANOTHER = 3.0;
