fn clr_focus_surface(slot: u32, atM: vec2f, footprintM: f32) -> vec3f {
  let sea = wavePatch(waterPaths[slot].anchors, atM, footprintM);
  return vec3f(sea.slope, sea.spread);
}
fn clr_focus_bend(slot: u32, atM: vec2f, footprintM: f32) -> vec3f {
  return wavePatch(waterPaths[slot].anchors, atM, footprintM).bend;
}

struct WaterFocusAt { pointM: vec2f, depthM: f32, sun: vec3f }
fn waterFocusAt(path: WaterPath, alongM: f32) -> WaterFocusAt {
  let w = path.water;
  let east = sea_row(path.table).xyz;
  let north = sea_row(path.table + 1u).xyz;
  let bentM = (alongM - path.surfaceM) * path.bed.perM;
  let depthM = select(-bentM * dot(path.bed.ray, w.up), path.eyeDepthM + alongM * dot(path.eye, w.up), path.below);
  let reachM = select(alongM - path.surfaceM, alongM, path.below && !path.exits) * path.bed.perM;
  return WaterFocusAt(path.atM + reachM * vec2f(dot(path.bed.ray, east), dot(path.bed.ray, north)), depthM,
    vec3f(dot(w.sun, east), dot(w.sun, north), dot(w.sun, w.up)));
}

// source: the blur is that of the disc of the sun and of the tilt left in short waves, so it grows as the depth; it is read once a ray, where a metre of loss or the bed ends the light
fn waterBlur(slot: u32, endM: f32) -> f32 {
  let path = waterPaths[slot];
  let w = path.water;
  if (!path.resolved || dot(w.sun, w.up) <= 0.0 || water_leads(w) == 0.0) { return 0.0; }
  let deepM = max(waterFocusAt(path, endM).depthM, select(0.0, path.eyeDepthM, path.below));
  let depthM = min(deepM, 1.0 / max(w.loss.least.y, 1e-6));
  if (depthM <= 0.0) { return 0.0; }
  return clr_focus_blur(slot, path.atM, depthM, w.ior, 2.0 * depthM * tan(path.radiusRad)) / depthM;
}

fn waterFocus(slot: u32, alongM: f32) -> f32 {
  let path = waterPaths[slot];
  if (path.blurPerM <= 0.0) { return 1.0; }
  let at = waterFocusAt(path, alongM);
  if (at.depthM <= 0.0) { return 1.0; }
  return clr_wave_focus(slot, at.pointM, at.depthM, at.sun, path.water.ior, max(alongM / compose_cfg.focalPx, path.blurPerM * at.depthM));
}

const BEAM_STEPS = 8u;
// source: OURS, places of equal light lost along the ray; where a place spans many beams the crowding in it is the mean of that many draws
fn waterGather(slot: u32, share: f32, fromM: f32, lengthM: f32) -> WaterSeen {
  let path = waterPaths[slot];
  let w = path.water;
  let shone = water_shone(w, path.iceTransmission);
  let way = water_way(w, shone, path.bed.ray);
  let perM = path.bed.perM * way;
  let nearDownM = select(0.0, path.eyeDepthM / shone.downCos, path.below);
  let begunM = fromM - select(path.surfaceM, 0.0, path.below);
  let lossPerM = max(dot(w.loss.mean, vec3f(1.0 / 3.0)) * perM, 1e-3 / lengthM);
  let lost = 1.0 - exp(-lossPerM * lengthM);
  let across = length(cross(path.bed.ray, refract(-w.sun, w.up, 1.0 / w.ior))) * path.bed.perM;
  let steps = select(BEAM_STEPS / 2u, BEAM_STEPS, path.blurPerM > 0.0);
  let before = water_loss_depth(w.loss, nearDownM + begunM * perM);
  var light = vec3f(0.0);
  var nearM = 0.0;
  for (var i = 0u; i < steps; i++) {
    let midM = -log(1.0 - lost * (f32(i) + 0.5) / f32(steps)) / lossPerM;
    let farM = select(-log(max(1.0 - lost * f32(i + 1u) / f32(steps), 1e-30)) / lossPerM, lengthM, i + 1u == steps);
    let depthM = max(0.0, waterFocusAt(path, fromM + midM).depthM);
    let kept = sqrt(clamp(2.0 * path.blurPerM * depthM / max((farM - nearM) * across, 1e-9), 0.0, 1.0));
    let focus = 1.0 + kept * (waterFocus(slot, fromM + midM) - 1.0);
    let atM = nearDownM + (begunM + nearM) * perM;
    let source = share * water_source(w, path.turns, shone, path.bed.ray, depthM, focus) / (max(w.loss.returned, vec3f(1e-6)) * way);
    light += water_column(w.loss, source, atM, (farM - nearM) * perM).light * exp(before - water_loss_depth(w.loss, atM));
    nearM = farM;
  }
  if (!path.below) { return WaterSeen(light, exp(before - water_loss_depth(w.loss, (begunM + lengthM) * perM))); }
  let eyeBefore = water_loss_depth(w.loss, begunM);
  return WaterSeen(light * exp(eyeBefore - before), exp(eyeBefore - water_loss_depth(w.loss, begunM + lengthM)));
}
