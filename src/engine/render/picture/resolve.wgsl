// #import ./history.wgsl
// #import ../shaders/srgb.wgsl

struct ResolveParams {
  width: u32, height: u32, stride: u32, hasSurfaceHits: u32,
  rowStart: u32, rowCount: u32, leftAt: u32, pad1: u32,
}

@group(0) @binding(0) var<uniform> resolve_cfg: ResolveParams;
@group(0) @binding(1) var<storage, read> sparse_rad: array<RadiancePixel>;
@group(0) @binding(3) var<storage, read_write> next_history: array<LightHistory>;
@group(0) @binding(4) var<storage, read_write> full_rad: array<RadiancePixel>;
@group(0) @binding(5) var<storage, read_write> left_out: array<atomic<u32>>;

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
  if ((sparse_rad[idx].flags & (FLAG_CLOUDS_LEFT | FLAG_TRACED)) == (FLAG_CLOUDS_LEFT | FLAG_TRACED)) { atomicAdd(&left_out[resolve_cfg.leftAt], 1u); }
  let pixel = res_fill(idx, px, py, w, h, layer);
  var depthM = pixel.depthM;
  if ((layer & (LAYER_OPAQUE | LAYER_TRANSPARENT)) != 0u) { depthM = surface_grid[5u * idx].x; }
  next_history[idx] = LightHistory(pixel.radiance, depthM, pixel.transmission, pixel.flags | layer);

  var finished = pixel;
  if ((layer & LAYER_OPAQUE) != 0u) {
    let base = 5u * idx;
    // source: Rybicki & Lightman §1.4, formal solution with boundary radiance emitted plus reflected.
    let leaving = surface_grid[base + 2u].xyz + surface_grid[base + 3u].xyz;
    finished.radiance += pixel.transmission * leaving;
    finished.transmission = vec3f(0.0);
    if ((pixel.flags & FLAG_TRACED) == 0u) {
      let hit = surface_grid[base];
      finished.depthM = hit.x;
      finished.emitterId = bitcast<u32>(hit.w);
      finished.motionPx = hit.yz;
      finished.flags = (pixel.flags & ~FLAG_HAS_MOTION) | (bitcast<u32>(surface_grid[base + 1u].w) & FLAG_HAS_MOTION);
    }
  }
  full_rad[idx] = finished;
}

fn res_fill(idx: u32, px: i32, py: i32, w: i32, h: i32, layer: u32) -> RadiancePixel {
  let selfPix = sparse_rad[idx];

  if ((selfPix.flags & FLAG_TRACED) != 0u || resolve_cfg.stride <= 1u) {
    return selfPix;
  }

  let hasHist = (selfPix.flags & FLAG_HISTORY_VALID) != 0u;
  let radius = i32(min(resolve_cfg.stride, LEAST_FIXED));
  var selfNormal = vec3f(0.0);
  var hasNormal = false;
  var withinSide = 0u;
  var withinId = 0u;
  var selfDepth = selfPix.depthM;
  let hasHit = (layer & (LAYER_OPAQUE | LAYER_TRANSPARENT)) != 0u;
  if (hasHit) {
    let s0 = surface_grid[5u * idx];
    let s1 = surface_grid[5u * idx + 1u];
    withinSide = bitcast<u32>(s1.w) & 12u;
    withinId = bitcast<u32>(s0.w);
    selfDepth = s0.x;
    if ((bitcast<u32>(s1.w) & 2u) != 0u) { selfNormal = s1.xyz; hasNormal = true; }
  }

  var sumRad = vec3f(0.0);
  var sumRadW = 0.0;
  var sumTrans = vec3f(0.0);
  var farthestM = 0.0;
  var sumDepth = 0.0;
  var sumW = 0.0;
  var sumSamples: u32 = 0u;
  var sampleCount: u32 = 0u;

  var sameRad = vec3f(0.0);
  var sameTrans = vec3f(0.0);
  var sameW = 0.0;
  var sameMinRad = vec3f(1e38);
  var sameMaxRad = vec3f(0.0);
  var sameSamples: u32 = 0u;
  var sameCount: u32 = 0u;
  var dimmestLog = 1e38;

  let selfFinite = selfDepth < 1e37;
  let selfLogLum = log2(max(rec709_luma(selfPix.radiance), 1e-30));
  let sigma2 = f32(radius * radius) * 0.75;

  // while a wide step runs, and where a narrow one has not come yet, the rays of the wide blocks round the pixel are read
  var blockPx = 0;
  if (resolve_cfg.stride > LEAST_FIXED) { blockPx = i32(resolve_cfg.stride); }
  loop {
    let wide = blockPx > 0;
    var reach = radius;
    if (wide) { reach = 1; }
    let side = 2 * reach + 1;
    let places = side * side;
    for (var at = 0; at < places; at++) {
      var nx = px + at % side - reach;
      var ny = py + at / side - reach;
      if (wide) {
        nx = (px / blockPx + at % side - reach) * blockPx;
        ny = (py / blockPx + at / side - reach) * blockPx;
      }
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) { continue; }
      if (wide) {
        nx = min(nx + i32(LEAST_FIXED), w - 1);
        ny = min(ny + i32(LEAST_FIXED), h - 1);
      }
      let dx = nx - px;
      let dy = ny - py;
      let nIdx = u32(ny) * resolve_cfg.width + u32(nx);
      let nb = sparse_rad[nIdx];
      if ((nb.flags & FLAG_TRACED) == 0u) { continue; }
      if (pic_layer(nIdx, resolve_cfg.hasSurfaceHits) != layer) { continue; }
      var depthM = nb.depthM;
      if (hasHit) {
        depthM = surface_grid[5u * nIdx].x;
        let otherSide = bitcast<u32>(surface_grid[5u * nIdx + 1u].w) & 12u;
        if (((withinSide | otherSide) & 4u) != 0u &&
            (withinSide != otherSide || withinId != bitcast<u32>(surface_grid[5u * nIdx].w))) { continue; }
      }
      let dist2 = f32(dx * dx + dy * dy);
      var wt = exp(-dist2 / max(1.0, select(sigma2, 0.3 * f32(blockPx * blockPx), wide)));
      let nbFinite = depthM < 1e37;
      var sameLayer = selfFinite == nbFinite;
      if (selfFinite && nbFinite) {
        let dDiff = abs(depthM - selfDepth) / max(selfDepth, 1e-6);
        wt *= exp(-dDiff * 4.0);
        if (dDiff > LAYER_TOLERANCE) {
          if (hasHit) { continue; }
          sameLayer = false;
        }
      } else if (selfFinite != nbFinite) {
        wt *= 0.02;
      }
      if (hasNormal && resolve_cfg.hasSurfaceHits != 0u) {
        let ns1 = surface_grid[5u * nIdx + 1u];
        if ((bitcast<u32>(ns1.w) & 2u) != 0u) {
          wt *= pow(max(0.05, dot(selfNormal, ns1.xyz)), 4.0);
        }
      }
      sumTrans += nb.transmission * wt;
      farthestM = max(farthestM, depthM);
      if (nbFinite) { sumDepth += depthM * wt; }
      sumW += wt;
      sumSamples += nb.samples;
      sampleCount += 1u;
      let nbLum = max(rec709_luma(nb.radiance), 1e-30);
      // source: Karis (2013), a mean weighted by inverse luminance keeps a lone star out of the sky beside it
      sumRad += nb.radiance * (wt / nbLum);
      sumRadW += wt / nbLum;
      let nbLogLum = log2(nbLum);
      dimmestLog = min(dimmestLog, nbLogLum);
      if (sameLayer && hasHist) {
        // source: Tomasi & Manduchi (1998) joint bilateral range weight in log2 luminance.
        let lumDiff = abs(nbLogLum - selfLogLum);
        if (lumDiff < 3.0) {
          let rWt = wt * exp(-lumDiff * 0.75);
          sameRad += nb.radiance * rWt;
          sameTrans += nb.transmission * rWt;
          sameW += rWt;
          sameMinRad = min(sameMinRad, nb.radiance);
          sameMaxRad = max(sameMaxRad, nb.radiance);
          sameSamples += nb.samples;
          sameCount += 1u;
        }
      }
    }
    if (sampleCount > 0u || wide) { break; }
    blockPx = 2 * i32(LEAST_FIXED);
  }

  // source: the 25% depth tolerance above, with every traced neighbour on the near side of the old layer.
  let arrived = !hasHit && sumDepth > 0.0 && farthestM < 1e37 && (!selfFinite || farthestM < (1.0 - LAYER_TOLERANCE) * selfDepth);
  let litSince = sameCount == 0u && dimmestLog < 1e37 && dimmestLog > selfLogLum;
  if (!hasHist || arrived || litSince) {
    if (sumW <= 0.0) {
      return selfPix;
    }
    let spatialRad = sumRad / sumRadW;
    let spatialTrans = sumTrans / sumW;
    let spatialDepth = select(selfPix.depthM, sumDepth / sumW, sumDepth > 0.0);
    let avgSamples = select(selfPix.samples, max(1u, sumSamples / max(1u, sampleCount)), sampleCount > 0u);
    return RadiancePixel(
      spatialRad, spatialDepth, spatialTrans, avgSamples, selfPix.motionPx, selfPix.emitterId, selfPix.flags | FLAG_HISTORY_VALID,
    );
  }

  if (sameW <= 1e-4 || sameCount == 0u) {
    return selfPix;
  }

  let spatialRad = sameRad / sameW;
  let spatialTrans = sameTrans / sameW;
  let avgSamples = select(selfPix.samples, max(1u, sameSamples / sameCount), sameCount > 0u);
  let loClamp = sameMinRad * 0.5;
  let hiClamp = sameMaxRad * 2.0 + vec3f(1e-30);
  let isWide = blockPx > 0;
  let clampedHist = select(clamp(selfPix.radiance, loClamp, hiClamp), selfPix.radiance, isWide);
  let age = f32((selfPix.flags >> 8u) & 0xffu);
  let nearness = min(1.0, f32(radius * radius) / f32(max(1, blockPx * blockPx)));
  let blend = clamp(0.15 + age * 0.04, 0.15, 0.65) * nearness;
  let outRad = mix(clampedHist, spatialRad, blend);
  let outTrans = mix(selfPix.transmission, spatialTrans, blend);

  return RadiancePixel(
    outRad, selfPix.depthM, outTrans, max(selfPix.samples, avgSamples), selfPix.motionPx, selfPix.emitterId, selfPix.flags,
  );
}
