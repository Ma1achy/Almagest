struct DrawView {
  origin: vec3f, pixelX: f32,
  residual: vec3f, pixelY: f32,
  right: vec3f, focalPx: f32,
  down: vec3f, metres: f32,
  back: vec3f, shift: f32,
  nowS: f32, growS: f32, viewFade: f32, spare: f32,
}

struct DrawCell {
  posHi: vec3f, radiusM: f32,
  posLo: vec3f, frameIndex: u32,
  parentIndex: u32, cellFlags: u32, firstInstance: u32, instanceCount: u32,
  bornS: f32, growS: f32, coarseLowerM: f32, minPixelSize: f32,
}

struct DrawInstance {
  posHi: vec3f, radiusM: f32,
  posLo: vec3f, scaleM: f32,
  quat: vec4f,
  parentOffset: vec3f, bornS: f32,
  archetypeIndex: u32, cellIndex: u32, emitterId: u32, instFlags: u32,
  reflectance: vec3f, emittedScale: f32,
  centre: vec3f, lot: f32,
  whole: vec3f, wholeRadiusM: f32,
}

struct DrawVisible {
  instanceIndex: u32,
  bucketIndex: u32,
  depthKey: u32,
  growBits: u32,
}

struct DrawParams {
  sunDir: vec3f, nearM: f32,
  sunIrradiance: vec3f, archetypeCount: u32,
  skyIrradiance: vec3f, overlayMode: u32,
  bucketIndex: u32, firstsOffset: u32, useIndirectFirstInstance: u32, pad0: u32,
}

@group(0) @binding(0) var<uniform> draw_cfg: DrawParams;
@group(0) @binding(1) var<storage, read> draw_views: array<DrawView>;
@group(0) @binding(2) var<storage, read> draw_cells: array<DrawCell>;
@group(0) @binding(3) var<storage, read> draw_instances: array<DrawInstance>;
@group(0) @binding(4) var<storage, read> draw_lods: array<u32>;
@group(0) @binding(5) var<storage, read> draw_visible: array<DrawVisible>;
@group(0) @binding(6) var<storage, read> draw_counters: array<u32>;

struct MeshCorner {
  @location(0) localPos: vec3f,
  @location(1) localNormal: vec3f,
  @location(2) texCoord: vec2f,
}

struct ShadedCorner {
  @builtin(position) clipPos: vec4f,
  @location(0) worldNormal: vec3f,
  @location(1) reflectance: vec3f,
  @location(2) emitted: vec3f,
  @location(3) @interpolate(flat) lodLevel: u32,
  @location(4) @interpolate(flat) growShare: f32,
}

fn cr_rotate_quat(q: vec4f, v: vec3f) -> vec3f {
  let u = q.xyz;
  let t = 2.0 * cross(u, v);
  return v + q.w * t + cross(u, t);
}

@vertex
fn crowdVertex(corner: MeshCorner, @builtin(instance_index) visIdx: u32) -> ShadedCorner {
  let baseInst = select(draw_counters[draw_cfg.firstsOffset + draw_cfg.bucketIndex], 0u, draw_cfg.useIndirectFirstInstance != 0u);
  let vis = draw_visible[baseInst + visIdx];
  let inst = draw_instances[vis.instanceIndex];
  let cell = draw_cells[inst.cellIndex];
  let viewRow = draw_views[cell.frameIndex];
  let grow = bitcast<f32>(vis.growBits);
  let archOff = inst.archetypeIndex * 8u;
  let bOff = draw_cfg.archetypeCount * 8u + (vis.bucketIndex & 0xffffu) * 8u;
  let isSolid = (inst.instFlags & 4u) != 0u;
  let lowerM = select(0.0, bitcast<f32>(draw_lods[bOff + 5u]) + cell.coarseLowerM, isSolid);
  let share = select(grow, 1.0, isSolid);
  let lodLevel = draw_lods[bOff + 7u];

  let rotated = cr_rotate_quat(inst.quat, corner.localPos * (inst.scaleM * max(0.05, grow)) - vec3f(0.0, lowerM, 0.0));
  let nrm = normalize(cr_rotate_quat(inst.quat, corner.localNormal));
  let invMetres = select(1.0, 1.0 / viewRow.metres, viewRow.metres > 0.0);
  let localDelta = rotated * invMetres;
  let rel = apart(inst.posHi, inst.posLo, viewRow.origin, viewRow.residual, viewRow.spare) + (1.0 - grow) * inst.parentOffset + localDelta;
  let xy = vec2f(dot(viewRow.right, rel), dot(viewRow.down, rel));
  let depthM = (viewRow.shift - dot(viewRow.back, rel)) * viewRow.metres;
  let pixels = vec2f(viewRow.pixelX, viewRow.pixelY);
  let clip = vec4f(xy * pixels * viewRow.focalPx * viewRow.metres, draw_cfg.nearM, depthM);

  let emitted = vec3f(
    bitcast<f32>(draw_lods[archOff + 2u]),
    bitcast<f32>(draw_lods[archOff + 3u]),
    bitcast<f32>(draw_lods[archOff + 4u]),
  ) * (inst.emittedScale * share);

  return ShadedCorner(clip, nrm, inst.reflectance * share, emitted, lodLevel, grow);
}

// source: Lambertian diffuse reflection (1/pi) under direct sun and sky hemisphere.
const INV_PI_SR: f32 = 0.31830988618;

@fragment
fn crowdFragment(frag: ShadedCorner) -> @location(0) vec4f {
  if (draw_cfg.overlayMode == 1u) {
    let lodCol = select(
      select(vec3f(0.95, 0.25, 0.25), vec3f(0.95, 0.78, 0.2), frag.lodLevel == 1u),
      select(vec3f(0.25, 0.85, 0.45), vec3f(0.25, 0.55, 0.98), frag.lodLevel == 3u),
      frag.lodLevel >= 2u,
    );
    return vec4f(lodCol, 1.0);
  }
  if (draw_cfg.overlayMode == 2u) {
    return vec4f(mix(vec3f(1.0, 0.95, 0.4), vec3f(0.18, 0.42, 0.85), frag.growShare), 1.0);
  }
  let n = normalize(frag.worldNormal);
  let ndl = max(0.0, dot(n, normalize(draw_cfg.sunDir)));
  // source: Liu & Jordan (1960), isotropic sky dome view factor (1 + cos(tilt)) / 2.
  let skyView = 0.5 + 0.5 * n.y;
  let reflected = frag.reflectance * INV_PI_SR * (draw_cfg.sunIrradiance * ndl + draw_cfg.skyIrradiance * skyView);
  return vec4f(frag.emitted + reflected, 1.0);
}
