// #import ../shaders/srgb.wgsl

struct ResolveParams {
  width: u32, height: u32, stride: u32, hasSurfaceHits: u32,
  rowStart: u32, rowCount: u32, pad0: u32, pad1: u32,
}

struct ResolvePixel {
  radiance: vec3f, depthM: f32,
  transmission: vec3f, samples: u32,
  motionPx: vec2f, emitterId: u32, flags: u32,
}

@group(0) @binding(0) var<uniform> resolve_cfg: ResolveParams;
@group(0) @binding(1) var<storage, read> sparse_rad: array<ResolvePixel>;
@group(0) @binding(2) var<storage, read> resolve_surface: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> full_rad: array<ResolvePixel>;

const RES_TRACED: u32 = 2u;
const RES_HISTORY_VALID: u32 = 4u;

@compute @workgroup_size(8, 8, 1)
fn resolvePicture(@builtin(global_invocation_id) gid: vec3u) {
  let uy = resolve_cfg.rowStart + gid.y;
  if (gid.x >= resolve_cfg.width || gid.y >= resolve_cfg.rowCount || uy >= resolve_cfg.height) { return; }
  let px = i32(gid.x);
  let py = i32(uy);
  let w = i32(resolve_cfg.width);
  let h = i32(resolve_cfg.height);
  let idx = uy * resolve_cfg.width + gid.x;
  let selfPix = sparse_rad[idx];

  if ((selfPix.flags & RES_TRACED) != 0u || resolve_cfg.stride <= 1u) {
    full_rad[idx] = selfPix;
    return;
  }

  let hasHist = (selfPix.flags & RES_HISTORY_VALID) != 0u;
  let radius = i32(resolve_cfg.stride);
  var selfNormal = vec3f(0.0);
  var hasNormal = false;
  var withinSide = 0u;
  var withinId = 0u;
  var selfDepth = selfPix.depthM;
  if (resolve_cfg.hasSurfaceHits != 0u) {
    let s0 = resolve_surface[5u * idx];
    let s1 = resolve_surface[5u * idx + 1u];
    withinSide = bitcast<u32>(s1.w) & 12u;
    withinId = bitcast<u32>(s0.w);
    if (s0.x > 0.0 && s0.x < 1e37) { selfDepth = s0.x; }
    if ((bitcast<u32>(s1.w) & 2u) != 0u) { selfNormal = s1.xyz; hasNormal = true; }
  }

  var sumRad = vec3f(0.0);
  var sumTrans = vec3f(0.0);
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

  let selfFinite = selfDepth < 1e37;
  let selfLogLum = log2(max(rec709_luma(selfPix.radiance), 1e-30));
  let sigma2 = f32(radius * radius) * 0.75;

  for (var dy = -radius; dy <= radius; dy++) {
    let ny = py + dy;
    if (ny < 0 || ny >= h) { continue; }
    for (var dx = -radius; dx <= radius; dx++) {
      let nx = px + dx;
      if (nx < 0 || nx >= w) { continue; }
      let nIdx = u32(ny) * resolve_cfg.width + u32(nx);
      let nb = sparse_rad[nIdx];
      if ((nb.flags & RES_TRACED) == 0u) { continue; }
      if (resolve_cfg.hasSurfaceHits != 0u) {
        let otherSide = bitcast<u32>(resolve_surface[5u * nIdx + 1u].w) & 12u;
        if (((withinSide | otherSide) & 4u) != 0u &&
            (withinSide != otherSide || withinId != bitcast<u32>(resolve_surface[5u * nIdx].w))) { continue; }
      }
      let dist2 = f32(dx * dx + dy * dy);
      var wt = exp(-dist2 / max(1.0, sigma2));
      let nbFinite = nb.depthM < 1e37;
      var sameLayer = selfFinite == nbFinite;
      if (selfFinite && nbFinite) {
        let dDiff = abs(nb.depthM - selfDepth) / max(selfDepth, 1e-6);
        wt *= exp(-dDiff * 4.0);
        if (dDiff > 0.25) { sameLayer = false; }
      } else if (selfFinite != nbFinite) {
        wt *= 0.02;
      }
      if (hasNormal && resolve_cfg.hasSurfaceHits != 0u) {
        let ns1 = resolve_surface[5u * nIdx + 1u];
        if ((bitcast<u32>(ns1.w) & 2u) != 0u) {
          wt *= pow(max(0.05, dot(selfNormal, ns1.xyz)), 4.0);
        }
      }
      sumRad += nb.radiance * wt;
      sumTrans += nb.transmission * wt;
      if (nbFinite) { sumDepth += nb.depthM * wt; }
      sumW += wt;
      sumSamples += nb.samples;
      sampleCount += 1u;
      if (sameLayer && hasHist) {
        // source: Tomasi & Manduchi (1998) joint bilateral range weight in log2 luminance.
        let lumDiff = abs(log2(max(rec709_luma(nb.radiance), 1e-30)) - selfLogLum);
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
  }

  if (!hasHist) {
    if (sumW <= 0.0) {
      full_rad[idx] = selfPix;
      return;
    }
    let spatialRad = sumRad / sumW;
    let spatialTrans = sumTrans / sumW;
    let spatialDepth = select(selfPix.depthM, sumDepth / sumW, sumDepth > 0.0);
    let avgSamples = select(selfPix.samples, max(1u, sumSamples / max(1u, sampleCount)), sampleCount > 0u);
    full_rad[idx] = ResolvePixel(
      spatialRad, spatialDepth, spatialTrans, avgSamples, selfPix.motionPx, selfPix.emitterId, selfPix.flags | RES_HISTORY_VALID,
    );
    return;
  }

  if (sameW <= 1e-4 || sameCount == 0u) {
    full_rad[idx] = selfPix;
    return;
  }

  let spatialRad = sameRad / sameW;
  let spatialTrans = sameTrans / sameW;
  let avgSamples = select(selfPix.samples, max(1u, sameSamples / sameCount), sameCount > 0u);
  let loClamp = sameMinRad * 0.5;
  let hiClamp = sameMaxRad * 2.0 + vec3f(1e-30);
  let clampedHist = clamp(selfPix.radiance, loClamp, hiClamp);
  let age = f32((selfPix.flags >> 8u) & 0xffu);
  let blend = clamp(0.15 + age * 0.04, 0.15, 0.65);
  let outRad = mix(clampedHist, spatialRad, blend);
  let outTrans = mix(selfPix.transmission, spatialTrans, blend);

  full_rad[idx] = ResolvePixel(
    outRad, selfPix.depthM, outTrans, max(selfPix.samples, avgSamples), selfPix.motionPx, selfPix.emitterId, selfPix.flags,
  );
}
