// #import ../config.wgsl
// #import ../voxels.wgsl
// #import ../walk.wgsl
// source: ../giver.wgsl, ../sunvol.wgsl cloud_only and cloud_walk, for blocks that hold densities alone: no layers of a sky, no fog, no relief

// source: OURS, how steeply a ray that is wider than the lumps goes through the layers; nought for every other ray
var<private> cloudSlant: f32 = 0.0;

fn giverFlags(base: u32) -> vec4u { return cl_flags(base); }
fn giverHillLit(base: u32, pKm: vec3f) -> f32 { return 1.0; }
fn giverFogStar(base: u32, pKm: vec3f, footKm: f32, jit: f32) -> f32 { return 0.0; }

fn giverStepPlan(base: u32, pKm: vec3f, upLocal: vec3f, zKm: f32, am: f32, near: bool) -> VolumeSkyStep {
  var res: VolumeSkyStep;
  res.lid = -1.0;
  res.way = vox_way(base, pKm);
  res.hard = res.way <= 0.0;
  res.inn = select(1e9, 1.0, res.hard);
  res.gap = 1e9;
  res.clearLeap = max(res.way, 0.0);
  return res;
}

fn giverCloudExt(base: u32, pKm: vec3f, footKm: f32, includeFog: bool) -> VolumeSkySample {
  var res: VolumeSkySample;
  for (var i = 0u; i < cl_counts(base).y; i++) {
    let cell = vox_ext_one(base, i, pKm, footKm);
    if (!cell.hit || cell.ext <= 0.0) { continue; }
    res.drops = cell.ext * (1.0 - cell.burnt);
    // source: ../sunvol.wgsl cloud_only, in the place of ice stands what was burnt
    res.ice = cell.ext * cell.burnt;
    res.grown = true;
    break;
  }
  return res;
}

fn giverForget() {}
fn giverFarSky(base: u32, far: bool) -> bool { return false; }
fn giverStarOverAt(base: u32, pKm: vec3f, zKm: f32, ms: f32) -> f32 { return -1.0; }

fn giverWalk(base: u32, walk: CloudWalk) -> f32 {
  let steps = walk_along(base, walk);
  var goneKm = 0.0;
  var stepKm = walk.first;
  var depth = 0.0;
  for (var i = 0u; i < walk.count; i++) {
    if (goneKm >= steps.length || depth > 90.0) { break; }
    cloudWalked += 1u;
    let at = walk.at + walk.toward * (goneKm + stepKm * fract(walk.jitter + f32(i) * 0.618));
    let ext = giverCloudExt(base, at, max(walk.foot, stepKm * 0.5), false);
    depth += (ext.drops + ext.ice) * stepKm;
    goneKm += ray_step(goneKm, stepKm, 0.0);
    stepKm *= steps.growth;
  }
  return depth;
}
