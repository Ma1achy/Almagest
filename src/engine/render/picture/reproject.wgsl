// #import ./history.wgsl
// #import ../shaders/srgb.wgsl
// #import ./shown/earlier.wgsl

struct ReprojectParams {
  width: u32, height: u32, hasHistory: u32, resetHistory: u32,
  focalPx: f32, prevFocalPx: f32, frameIndex: u32, hasSurfaceHits: u32,
  prevRightFromCurr: vec3f, useSurfaceMotion: u32,
  prevDownFromCurr: vec4f,
  prevBackFromCurr: vec4f,
  deltaEyePrevCamM: vec3f, outshinesWm2Sr: f32,
  rowStart: u32, rowCount: u32, renewCount: u32, behindM: f32,
  renewPx: array<vec4u, 8>,
}

@group(0) @binding(0) var<uniform> reproj_cfg: ReprojectParams;
@group(0) @binding(1) var<storage, read> prev_rad: array<LightHistory>;
@group(0) @binding(3) var<storage, read> prev_picture: array<RadiancePixel>;
@group(0) @binding(4) var<storage, read_write> curr_rad: array<SparsePixel>;

const REPROJ_MAX_PRIO: u32 = 65535u;

fn reproj_eye() -> EarlierEye {
  return EarlierEye(vec4f(reproj_cfg.prevRightFromCurr, 0.0), reproj_cfg.prevDownFromCurr, reproj_cfg.prevBackFromCurr, vec4f(reproj_cfg.deltaEyePrevCamM, 0.0),
    0.5 * vec2f(f32(reproj_cfg.width), f32(reproj_cfg.height)), reproj_cfg.focalPx, reproj_cfg.prevFocalPx);
}
fn reproj_way(px: u32, py: u32) -> vec3f { return earlier_way(reproj_eye(), px, py); }
fn reproj_place(way: vec3f, depthM: f32) -> vec3f { return earlier_place(reproj_eye(), way, depthM); }

fn reproj_nothing(idx: u32) -> SparsePixel {
  let through = pic_unmet(pic_layer(idx, reproj_cfg.hasSurfaceHits), FAR_DEPTH_M, LightHistory()).transmission;
  return SparsePixel(vec3f(0.0), FAR_DEPTH_M, through, 0u, 0u, 0u, 0u, REPROJ_MAX_PRIO << 16u);
}

fn reproj_log_luma(rgb: vec3f) -> f32 {
  return log2(max(rec709_luma(rgb), 1e-30));
}

fn reproj_matches(sample: LightHistory, layer: u32, depthM: f32) -> bool {
  if ((sample.flags & (LAYER_MASK | FLAG_HISTORY_VALID | FLAG_FILLED)) != (layer | FLAG_HISTORY_VALID)) { return false; }
  if (depthM >= 1e37) { return sample.depthM >= 1e37; }
  return abs(sample.depthM - depthM) <= LAYER_TOLERANCE * max(depthM, 1e-6);
}

@compute @workgroup_size(8, 8, 1)
fn reprojectPicture(@builtin(global_invocation_id) gid: vec3u) {
  let px = gid.x;
  let py = reproj_cfg.rowStart + gid.y;
  if (px >= reproj_cfg.width || gid.y >= reproj_cfg.rowCount || py >= reproj_cfg.height) { return; }
  let idx = py * reproj_cfg.width + px;

  if (reproj_cfg.hasHistory == 0u || reproj_cfg.resetHistory != 0u) {
    curr_rad[idx] = reproj_nothing(idx);
    return;
  }

  let w = f32(reproj_cfg.width);
  let h = f32(reproj_cfg.height);

  let layer = pic_layer(idx, reproj_cfg.hasSurfaceHits);
  var estDepthM = FAR_DEPTH_M;
  var surfMot = vec2f(0.0);
  var hasSurfMot = false;
  if (reproj_cfg.hasSurfaceHits != 0u) {
    let s0 = surface_grid[5u * idx];
    let s1 = surface_grid[5u * idx + 1u];
    if (pic_hit(s0.x)) {
      estDepthM = s0.x;
      if (reproj_cfg.useSurfaceMotion != 0u && (bitcast<u32>(s1.w) & 1u) != 0u) {
        surfMot = s0.yz;
        hasSurfMot = true;
      }
    }
  }

  let dirPrevInf = reproj_way(px, py);
  if (dirPrevInf.z <= 1e-5) {
    curr_rad[idx] = reproj_nothing(idx);
    return;
  }

  let far = reproj_place(dirPrevInf, FAR_DEPTH_M);
  var uPrev = far.x;
  var vPrev = far.y;

  if (estDepthM >= 1e37 && uPrev >= 0.0 && uPrev < w && vPrev >= 0.0 && vPrev < h) {
    let ix0 = min(reproj_cfg.width - 1u, u32(floor(uPrev)));
    let iy0 = min(reproj_cfg.height - 1u, u32(floor(vPrev)));
    let probe = prev_rad[iy0 * reproj_cfg.width + ix0];
    if ((probe.flags & LAYER_MASK) == layer && pic_hit(probe.depthM)) {
      estDepthM = probe.depthM;
    }
    if ((probe.flags & (FLAG_HAS_MOTION | LAYER_MASK)) == (FLAG_HAS_MOTION | layer) && !hasSurfMot) {
      surfMot = prev_picture[iy0 * reproj_cfg.width + ix0].motionPx;
      hasSurfMot = true;
    }
  }

  if (estDepthM < 1e37 && any(reproj_cfg.deltaEyePrevCamM.xyz != vec3f(0.0))) {
    let near = reproj_place(dirPrevInf, estDepthM);
    if (near.z <= 1e-5) {
      curr_rad[idx] = reproj_nothing(idx);
      return;
    }
    uPrev = near.x;
    vPrev = near.y;
  }

  if (hasSurfMot) {
    uPrev -= surfMot.x;
    vPrev -= surfMot.y;
  }

  if (uPrev < 0.0 || uPrev >= w || vPrev < 0.0 || vPrev >= h) {
    curr_rad[idx] = reproj_nothing(idx);
    return;
  }

  let fx = clamp(uPrev - 0.5, 0.0, max(0.0, w - 1.0));
  let fy = clamp(vPrev - 0.5, 0.0, max(0.0, h - 1.0));
  let x0 = u32(floor(fx));
  let y0 = u32(floor(fy));
  let x1 = min(reproj_cfg.width - 1u, x0 + 1u);
  let y1 = min(reproj_cfg.height - 1u, y0 + 1u);
  let tx = fract(fx);
  let ty = fract(fy);

  let p00 = prev_rad[y0 * reproj_cfg.width + x0];
  let p10 = prev_rad[y0 * reproj_cfg.width + x1];
  let p01 = prev_rad[y1 * reproj_cfg.width + x0];
  let p11 = prev_rad[y1 * reproj_cfg.width + x1];

  let nx = min(reproj_cfg.width - 1u, u32(floor(uPrev)));
  let ny = min(reproj_cfg.height - 1u, u32(floor(vPrev)));
  let nearest = ny * reproj_cfg.width + nx;
  let center = prev_rad[nearest];

  if (!reproj_matches(center, layer, estDepthM)) {
    var air = pic_unmet(layer, estDepthM, center);
    if ((layer & LAYER_OPAQUE) != 0u && (center.flags & (LAYER_MASK | FLAG_HISTORY_VALID)) == (layer | FLAG_HISTORY_VALID)) { air = pic_even_air(center, estDepthM); }
    curr_rad[idx] = SparsePixel(
      air.radiance, estDepthM, air.transmission, 0u, pack2x16float(surfMot), 0u, 0u, (REPROJ_MAX_PRIO << 16u) | select(0u, FLAG_HAS_MOTION, hasSurfMot),
    );
    return;
  }

  let w00 = select(0.0, (1.0 - tx) * (1.0 - ty), reproj_matches(p00, layer, estDepthM));
  let w10 = select(0.0, tx * (1.0 - ty), reproj_matches(p10, layer, estDepthM));
  let w01 = select(0.0, (1.0 - tx) * ty, reproj_matches(p01, layer, estDepthM));
  let w11 = select(0.0, tx * ty, reproj_matches(p11, layer, estDepthM));
  let total = w00 + w10 + w01 + w11;
  let rad = p00.radiance * w00 + p10.radiance * w10 + p01.radiance * w01 + p11.radiance * w11;
  let tr = p00.transmission * w00 + p10.transmission * w10 + p01.transmission * w01 + p11.transmission * w11;

  let l00 = reproj_log_luma(p00.radiance);
  let l10 = reproj_log_luma(p10.radiance);
  let l01 = reproj_log_luma(p01.radiance);
  let l11 = reproj_log_luma(p11.radiance);
  let lMin = min(min(l00, l10), min(l01, l11));
  let lMax = max(max(l00, l10), max(l01, l11));
  let grad = clamp(lMax - lMin, 0.0, 16.0);

  let age = min(AGE_MOST, pic_age(center.flags) + 1u);
  let gradPrio = u32(grad * 1500.0);
  let agePrio = age * 128u;
  let prio = min(65000u, 1u + gradPrio + agePrio);

  let previous = prev_picture[nearest];
  let motFlags = select(0u, FLAG_HAS_MOTION, hasSurfMot || ((center.flags & FLAG_HAS_MOTION) != 0u));
  let outMot = select(previous.motionPx, surfMot, hasSurfMot);
  let outFlags = motFlags | FLAG_HISTORY_VALID | (age << 8u) | (prio << 16u);

  curr_rad[idx] = SparsePixel(
    rad / total, previous.depthM, tr / total, previous.samples, pack2x16float(outMot), 0u, previous.emitterId, outFlags,
  );
}

@compute @workgroup_size(8, 8, 1)
fn renewPicture(@builtin(global_invocation_id) gid: vec3u) {
  let px = gid.x;
  let py = reproj_cfg.rowStart + gid.y;
  if (px >= reproj_cfg.width || gid.y >= reproj_cfg.rowCount || py >= reproj_cfg.height) { return; }
  let idx = py * reproj_cfg.width + px;
  let held = curr_rad[idx];
  var changed = false;
  for (var i = 0u; i < reproj_cfg.renewCount; i++) {
    let rect = reproj_cfg.renewPx[i];
    changed = changed || (px >= rect.x && py >= rect.y && px < rect.z && py < rect.w);
  }
  var shown = prev_rad[idx];
  // source: screen.gpu.ts, a tile of the kept sky that has come changes no pixel that is a thousand times as bright as the brightest galaxy
  changed = changed && !(reproj_cfg.outshinesWm2Sr > 0.0 && history_real(shown.flags) && all(shown.radiance >= vec3f(reproj_cfg.outshinesWm2Sr)));
  let layer = pic_layer(idx, reproj_cfg.hasSurfaceHits);
  let otherLayer = (shown.flags & LAYER_MASK) != layer;
  if (reproj_cfg.hasSurfaceHits != 0u) {
    let depthM = surface_grid[5u * idx].x;
    changed = changed && !((layer & LAYER_OPAQUE) != 0u && depthM < reproj_cfg.behindM);
    changed = changed || otherLayer || (pic_hit(depthM) && abs(shown.depthM - depthM) > LAYER_TOLERANCE * max(depthM, 1e-6));
  }
  if (!changed && (held.flags & FLAG_TRACED) != 0u) { return; }
  if (otherLayer && (layer & LAYER_OPAQUE) != 0u) {
    let air = pic_unmet(layer, surface_grid[5u * idx].x, shown);
    curr_rad[idx] = SparsePixel(
      air.radiance, air.depthM, air.transmission, 0u, 0u, 0u, 0u, FLAG_HISTORY_VALID | FLAG_FILLED | (REPROJ_MAX_PRIO << 16u),
    );
    return;
  }
  // source: OURS, the ray that ended on a thing which has left tells nothing of what lies behind it
  if (otherLayer) {
    curr_rad[idx] = SparsePixel(vec3f(0.0), FAR_DEPTH_M, vec3f(1.0), 0u, 0u, 0u, 0u, FLAG_FILLED | (REPROJ_MAX_PRIO << 16u));
    return;
  }
  if ((layer & LAYER_OPAQUE) != 0u) { shown = pic_even_air(shown, surface_grid[5u * idx].x); }
  curr_rad[idx] = SparsePixel(
    shown.radiance, shown.depthM, shown.transmission, held.samples & ~(ROUNDS_MOST << 16u), held.motionPx, 0u, held.emitterId,
    (held.flags & FLAG_HAS_MOTION) | (shown.flags & (FLAG_HISTORY_VALID | FLAG_FILLED)) | select(1u << 8u, 0u, changed) | (REPROJ_MAX_PRIO << 16u),
  );
}
