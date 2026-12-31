// #import ./history.wgsl
// #import ../shaders/srgb.wgsl

struct ResolveParams {
  width: u32, height: u32, stride: u32, hasSurfaceHits: u32,
  rowStart: u32, rowCount: u32, leftAt: u32, pxInfoOffset: u32,
  ptSlotsOffset: u32, focalPx: f32, pad0: u32, pad1: u32,
}

@group(0) @binding(0) var<uniform> resolve_cfg: ResolveParams;
@group(0) @binding(1) var<storage, read> sparse_rad: array<SparsePixel>;
@group(0) @binding(3) var<storage, read_write> next_history: array<LightHistory>;
@group(0) @binding(4) var<storage, read_write> full_rad: array<RadiancePixel>;
@group(0) @binding(5) var<storage, read_write> left_out: array<atomic<u32>>;
@group(0) @binding(6) var<storage, read> tile_data: array<u32>;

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
  let pixel = res_fill(idx, px, py, w, h, layer);
  var depthM = pixel.depthM;
  if ((layer & (LAYER_OPAQUE | LAYER_TRANSPARENT)) != 0u) { depthM = surface_grid[5u * idx].x; }
  next_history[idx] = LightHistory(pixel.radiance, depthM, pixel.transmission, select(pixel.flags, pixel.flags & ~FLAGS_COUNTED, (traced & FLAG_TRACED) != 0u) | layer);

  var finished = RadiancePixel(
    pixel.radiance, pixel.depthM, pixel.transmission, pixel.samples & SAMPLES_MASK, unpack2x16float(pixel.motionPx), pixel.emitterId, pixel.flags,
  );
  finished = res_points(finished, idx, pixel.points, px, py, layer);
  if ((layer & LAYER_TRANSPARENT) != 0u) {
    var before = 1.0;
    if ((traced & FLAG_VEIL) != 0u) { before = pic_own(sparse_rad[idx].samples); } else if (found.veilW > 0.0) { before = found.veil / found.veilW; }
    finished.radiance += before * (surface_grid[5u * idx + 2u].xyz + surface_grid[5u * idx + 3u].xyz);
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
  full_rad[idx] = finished;
}

// The points of the pixel, through as much dust as its ray has met before them. Without a ray: through all of it behind the middle of the light, through none before.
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
    if (known == 0u) {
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

// What a pixel knows of itself while it reads the rays round it.
struct Asker {
  layer: u32, hasHit: u32, hasHist: u32, byDepth: u32,
  normal: vec3f, hasNormal: u32,
  side: u32, id: u32, depthM: f32, logLum: f32,
}
var<private> asks: Asker;

struct Gathered {
  rad: vec3f, radW: f32,
  trans: vec3f, w: f32,
  depth: f32, depthW: f32, farthestM: f32, dimmestLog: f32,
  samples: u32, count: u32,
  sameRad: vec3f, sameW: f32,
  sameTrans: vec3f, sameSamples: u32,
  sameMin: vec3f, sameCount: u32,
  sameMax: vec3f, most: f32,
  mostRad: vec3f, mostW: f32,
  second: f32, veil: f32, veilW: f32,
}
var<private> found: Gathered;

fn res_forget() {
  found = Gathered();
  found.dimmestLog = 1e38;
  found.sameMin = vec3f(1e38);
}

// One ray, by its place in the picture. `lone`: a mean weighted by inverse luminance keeps a lone star out of the sky beside it, Karis (2013).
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
  let selfFinite = asks.depthM < 1e37;
  let nbFinite = depthM < 1e37;
  var sameLayer = selfFinite == nbFinite;
  if (asks.byDepth != 0u) {
    if (selfFinite && nbFinite) {
      let dDiff = abs(depthM - asks.depthM) / max(asks.depthM, 1e-6);
      wt *= exp(-dDiff * 4.0);
      if (dDiff > LAYER_TOLERANCE) {
        if (asks.hasHit != 0u) { return; }
        sameLayer = false;
      }
    } else if (selfFinite != nbFinite) { wt *= 0.02; }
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
  found.farthestM = max(found.farthestM, depthM);
  if (nbFinite) { found.depth += depthM * wt; found.depthW += wt; }
  found.samples += nb.samples & SAMPLES_MASK;
  found.count += 1u;
  let logLum = log2(lum);
  found.dimmestLog = min(found.dimmestLog, logLum);
  if (!sameLayer || asks.hasHist == 0u) { return; }
  // source: Tomasi & Manduchi (1998) joint bilateral range weight in log2 luminance.
  let lumDiff = abs(logLum - asks.logLum);
  if (lumDiff >= 3.0) { return; }
  let rWt = wt * exp(-lumDiff * 0.75);
  found.sameRad += light * rWt;
  found.sameTrans += nb.transmission * rWt;
  found.sameW += rWt;
  found.sameMin = min(found.sameMin, light);
  found.sameMax = max(found.sameMax, light);
  found.sameSamples += nb.samples & SAMPLES_MASK;
  found.sameCount += 1u;
}

// source: the quadratic B-spline (Unser 1999), whose slope has no break
fn res_spline(x: f32) -> f32 {
  let a = abs(x);
  return select(0.5 * max(1.5 - a, 0.0) * max(1.5 - a, 0.0), 0.75 - a * a, a < 0.5);
}

// source: OURS, a ray so many times brighter than the next bright one round a pixel has met a star
const LONE_LIGHT = 256.0;

// The nine rays round the pixel of the lattice whose rays stand `step` pixels apart, compose.wgsl. Whether all of them have come.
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
  // a lone light among dark ones is its own pixel's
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

  let hasHist = !traced && (selfPix.flags & FLAG_HISTORY_VALID) != 0u;
  let fresh = ((selfPix.flags >> 8u) & 0xffu) == 0u;
  let hasHit = (layer & (LAYER_OPAQUE | LAYER_TRANSPARENT)) != 0u;
  asks = Asker(layer, u32(hasHit), u32(hasHist), u32(hasHit || (hasHist && !fresh)), vec3f(0.0), 0u, 0u, 0u, selfPix.depthM, log2(max(rec709_luma(selfPix.radiance), 1e-30)));
  if (hasHit) {
    let s0 = surface_grid[5u * idx];
    let s1 = surface_grid[5u * idx + 1u];
    asks.side = bitcast<u32>(s1.w) & 12u;
    asks.id = bitcast<u32>(s0.w);
    asks.depthM = s0.x;
    if ((bitcast<u32>(s1.w) & 2u) != 0u) { asks.normal = s1.xyz; asks.hasNormal = 1u; }
  }
  let selfDepth = asks.depthM;
  let selfFinite = selfDepth < 1e37;

  // the finest lattice whose rays have all come round the pixel
  var blockPx = 2;
  var whole = false;
  loop {
    res_forget();
    whole = res_lattice(px, py, w, h, blockPx);
    whole = whole && found.w >= LEAST_KIN;
    if (whole || blockPx >= 16) { break; }
    blockPx = 2 * blockPx;
  }
  if (traced) {
    if (!whole || rec709_luma(selfPix.radiance) >= LONE_LIGHT * max(found.second, 1e-30)) { return selfPix; }
    var smooth_ = selfPix;
    smooth_.radiance = found.rad / found.radW + selfPix.radiance * pic_kept(selfPix.samples, selfPix.flags);
    smooth_.transmission = found.trans / found.w;
    return smooth_;
  }

  let radius = i32(LEAST_FIXED);
  if (!whole) {
    // rays that stand in no lattice, as after a move of the eye
    res_forget();
    blockPx = i32(LEAST_FIXED);
    let side = 2 * radius + 1;
    for (var at = 0; at < side * side; at++) {
      let nx = px + at % side - radius;
      let ny = py + at / side - radius;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) { continue; }
      let dx = nx - px;
      let dy = ny - py;
      res_take(u32(ny * w + nx), exp(-f32(dx * dx + dy * dy) / 12.0), true);
    }
    if (found.count == 0u) {
      blockPx = 8;
      whole = res_lattice(px, py, w, h, 8);
    }
    if (found.count == 0u) {
      blockPx = 16;
      whole = res_lattice(px, py, w, h, 16);
    }
  }

  // source: the 25% depth tolerance above, with every traced neighbour on the near side of the old layer.
  let arrived = !hasHit && found.depth > 0.0 && found.farthestM < 1e37 && (!selfFinite || found.farthestM < (1.0 - LAYER_TOLERANCE) * selfDepth);
  // new matter stands here (age 0), and nothing round the pixel is like what was shown
  let other = found.sameCount == 0u && found.count > 0u && fresh;
  let litSince = other || (found.sameCount == 0u && found.dimmestLog < 1e37 && found.dimmestLog > asks.logLum);
  if (!hasHist || arrived || litSince) {
    if (found.w <= 0.0) {
      return selfPix;
    }
    let spatialRad = found.rad / found.radW;
    let spatialTrans = found.trans / found.w;
    let spatialDepth = select(selfPix.depthM, found.depth / found.w, found.depth > 0.0);
    let avgSamples = select(selfPix.samples, max(1u, found.samples / max(1u, found.count)), found.count > 0u);
    return SparsePixel(
      spatialRad, spatialDepth, spatialTrans, avgSamples, selfPix.motionPx, 0u, selfPix.emitterId, selfPix.flags | FLAG_HISTORY_VALID,
    );
  }

  if (found.sameW <= 1e-4 || found.sameCount == 0u) {
    return selfPix;
  }

  let spatialRad = found.sameRad / found.sameW;
  let spatialTrans = found.sameTrans / found.sameW;
  let avgSamples = max(1u, found.sameSamples / found.sameCount);
  let loClamp = found.sameMin * 0.5;
  let hiClamp = found.sameMax * 2.0 + vec3f(1e-30);
  let isWide = blockPx > i32(LEAST_FIXED);
  let clampedHist = select(clamp(selfPix.radiance, loClamp, hiClamp), selfPix.radiance, isWide);
  let age = f32((selfPix.flags >> 8u) & 0xffu);
  let nearness = min(1.0, f32(radius * radius) / f32(max(1, blockPx * blockPx)));
  let blend = clamp(0.15 + age * 0.04, 0.15, 0.65) * nearness;
  let outRad = mix(clampedHist, spatialRad, blend);
  let outTrans = mix(selfPix.transmission, spatialTrans, blend);

  return SparsePixel(
    outRad, selfPix.depthM, outTrans, max(selfPix.samples, avgSamples), selfPix.motionPx, 0u, selfPix.emitterId, selfPix.flags,
  );
}
