// #import ./box.wgsl
const VOL_NO_GRID: u32 = 0xffffffffu;
const VOL_NO_AIR: u32 = 0xffffffffu;
const VOL_FLAG_SPHERE_GROUND: u32 = 1u;
const VOL_FLAG_SELF_SHADOW: u32 = 2u;
const VOL_FLAG_MULTI_SCATTER: u32 = 4u;
const VOL_FLAG_AIR_COUPLED: u32 = 8u;
const VOL_FLAG_SEA_SURFACE: u32 = 16u;
const VOL_FLAG_SUN_DISC: u32 = 32u;
const VOL_FLAG_PORTED_SKY: u32 = 64u;
const VOL_LIGHT_STRIDE: u32 = 6u;
const VOL_MAX_STEPS: u32 = 384u;
const VOL_PI: f32 = 3.14159265;

// source: light-picture contract (emission, extinction, scattering per metre plus record-driven phase).
struct VolumeMedium {
  extinctionPerM: vec3f,
  scatteringPerM: vec3f,
  emissionPerM: vec3f,
  phaseG: f32,
  phaseBackG: f32,
  phaseBackWeight: f32,
  stepHintM: f32,
  roughness: f32,
  surfaceNormal: vec3f,
  iceShare: f32,
  rainShare: f32,
  sunVisible: f32,
}

struct VolumeTile {
  rect: vec4f,
  bound: u32,
  frame: u32,
  exposure: f32,
  pixelRad: f32,
}

struct VolumeBound {
  leastM: vec3f,
  maxExtinctionPerM: f32,
  sizeM: vec3f,
  maxEmissionPerM: f32,
  eyeM: vec3f,
  minStepM: f32,
  up: vec3f,
  surfaceM: f32,
  recordFirst: u32,
  recordCount: u32,
  lampFirst: u32,
  lampCount: u32,
  lightGrid: u32,
  flags: u32,
  maxSteps: u32,
  airOffset: u32,
}

struct VolumeLamp {
  direction: vec3f,
  angularRadiusRad: f32,
  fluxNmgy: vec3f,
  kind: u32,
}

struct VolumeLightGrid {
  originM: vec3f,
  cellFirst: u32,
  axisX: vec3f,
  nx: u32,
  axisY: vec3f,
  ny: u32,
  axisZ: vec3f,
  nz: u32,
  sizeM: vec3f,
  surfaceM: f32,
  skyNmgy: vec3f,
  localReachM: f32,
  groundNmgy: vec3f,
  baseM: f32,
}

struct VolumeRay {
  light: vec3f,
  transmission: vec3f,
  firstM: f32,
  steps: u32,
  mediumReads: u32,
  lightReads: u32,
  shadowSteps: u32,
}

struct VolumeSpectralRay {
  light4: vec4f,
  trans4: vec4f,
  light: vec3f,
  transmission: vec3f,
  firstM: f32,
  steps: u32,
  mediumReads: u32,
  lightReads: u32,
  shadowSteps: u32,
}

@group(0) @binding(4) var<storage, read> volumeTiles: array<VolumeTile>;
@group(0) @binding(5) var<storage, read> volumeBounds: array<VolumeBound>;
@group(0) @binding(6) var<storage, read> volumeLamps: array<VolumeLamp>;
@group(0) @binding(7) var<storage, read> volumeLightGrids: array<VolumeLightGrid>;
@group(0) @binding(8) var<storage, read> volumeLightCells: array<vec4f>;
@group(0) @binding(16) var<storage, read> volume_store: array<vec4f>;

fn volumeAxes(bound: VolumeBound) -> mat3x3f {
  if (bound.lightGrid != VOL_NO_GRID) {
    let grid = volumeLightGrids[bound.lightGrid];
    return mat3x3f(grid.axisX, grid.axisY, grid.axisZ);
  }
  let up = bound.up;
  var east = vec3f(1.0, 0.0, 0.0);
  if (length(up.xy) > 1e-6) { east = normalize(vec3f(-up.y, up.x, 0.0)); }
  return mat3x3f(east, cross(up, east), up);
}

fn volumeLocal(bound: VolumeBound, direction: vec3f) -> vec3f {
  return airLocal(volumeAxes(bound), direction);
}
