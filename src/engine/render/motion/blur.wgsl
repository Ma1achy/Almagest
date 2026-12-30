struct BlurParams {
  width: u32, height: u32, taps: u32, enabled: u32,
  shutterScale: f32, maxBlurPx: f32, depthSoftM: f32, spare: f32,
}

struct BlurRadiancePixel {
  radiance: vec3f, depthM: f32,
  transmission: vec3f, samples: u32,
  motionPx: vec2f, emitterId: u32, flags: u32,
}

@group(0) @binding(0) var<uniform> mblur_cfg: BlurParams;
@group(0) @binding(1) var<storage, read> mblur_in: array<BlurRadiancePixel>;
@group(0) @binding(2) var<storage, read_write> mblur_out: array<BlurRadiancePixel>;

fn mblur_clamp_vel(v: vec2f, maxPx: f32) -> vec2f {
  let l = length(v);
  if (l <= maxPx || l < 1e-6) { return v; }
  return v * (maxPx / l);
}

// source: McGuire et al. 2012, JCGT 1(1):1-25, depth-aware velocity-guided shutter reconstruction.
@compute @workgroup_size(64, 1, 1)
fn motionBlur(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  let total = mblur_cfg.width * mblur_cfg.height;
  if (idx >= total) { return; }
  let px = idx % mblur_cfg.width;
  let py = idx / mblur_cfg.width;
  let center = mblur_in[idx];
  if (mblur_cfg.enabled == 0u || mblur_cfg.taps <= 1u || mblur_cfg.shutterScale <= 0.0) {
    mblur_out[idx] = center;
    return;
  }

  let hasCenterMotion = (center.flags & 1u) != 0u;
  let centerVel = select(vec2f(0.0), mblur_clamp_vel(center.motionPx * mblur_cfg.shutterScale, mblur_cfg.maxBlurPx), hasCenterMotion);
  let speedPx = length(centerVel);
  if (speedPx < 0.05) {
    mblur_out[idx] = center;
    return;
  }

  let taps = min(mblur_cfg.taps, 31u);
  let softM = max(1e-3, mblur_cfg.depthSoftM);
  var sumRad = center.radiance;
  var sumWeight = 1.0;
  let maxX = i32(mblur_cfg.width) - 1;
  let maxY = i32(mblur_cfg.height) - 1;

  for (var t = 0u; t < taps; t++) {
    let frac = (f32(t) + 0.5) / f32(taps) - 0.5;
    let offset = centerVel * frac;
    let sx = clamp(i32(round(f32(px) + offset.x)), 0, maxX);
    let sy = clamp(i32(round(f32(py) + offset.y)), 0, maxY);
    let sIdx = u32(sy) * mblur_cfg.width + u32(sx);
    if (sIdx == idx) { continue; }
    let samplePx = mblur_in[sIdx];
    let sampleVel = select(vec2f(0.0), mblur_clamp_vel(samplePx.motionPx * mblur_cfg.shutterScale, mblur_cfg.maxBlurPx), (samplePx.flags & 1u) != 0u);
    let distPx = length(offset);
    let sampleSpeed = length(sampleVel);
    let fore = clamp(1.0 - (samplePx.depthM - center.depthM) / softM, 0.0, 1.0);
    let back = clamp(1.0 - (center.depthM - samplePx.depthM) / softM, 0.0, 1.0);
    let velCover = clamp(1.0 - distPx / max(sampleSpeed * 0.5 + 0.5, 0.5), 0.0, 1.0);
    let sameLayer = fore * velCover + back * 0.85;
    let wt = max(0.0, sameLayer);
    sumRad += samplePx.radiance * wt;
    sumWeight += wt;
  }

  var outPx = center;
  outPx.radiance = sumRad / max(sumWeight, 1e-6);
  mblur_out[idx] = outPx;
}
