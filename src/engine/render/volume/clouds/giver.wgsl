// #import ./config.wgsl
// #import ./pages.wgsl
// #import ./voxels.wgsl
// #import ./relief.wgsl
// #import ./fog.wgsl
// #import ./sunvol.wgsl
// #import ./ground.wgsl
// source: unified volume giver connecting ported planet-clouds fields to engine/render/volume/march

var<private> CL_GIVER_LAY: array<u32, 4> = array<u32, 4>(0u, 3u, 12u, 6u);

fn giverHasSurface(base: u32) -> bool {
  return !surfaceMissing(base);
}

fn giverFlags(base: u32) -> vec4u {
  let fl = cl_flags(base);
  return vec4u(fl.x, fl.y, fl.z, cl_u4(base, 54u).w);
}

fn giverSurfaceHit(base: u32, oKm: vec3f, dLocal: vec3f, t0Km: f32, t1Km: f32, px: f32) -> f32 {
  return rel_hit(base, oKm, dLocal, t0Km, t1Km, px);
}

fn giverHillLit(base: u32, pKm: vec3f) -> f32 {
  return rel_lit(base, pKm);
}

fn giverFogLid(base: u32, upLocal: vec3f) -> f32 {
  return fog_lid_up(base, upLocal);
}

fn giverFogStar(base: u32, pKm: vec3f, footKm: f32, jit: f32) -> f32 {
  return fog_star(base, pKm, footKm, jit);
}

fn giverStepPlan(base: u32, pKm: vec3f, upLocal: vec3f, zKm: f32, am: f32, near: bool) -> VolumeSkyStep {
  var res: VolumeSkyStep;
  let mg = select(0.0, 0.9, near);
  let got = page_read(base, pKm);
  res.c = got.c;
  res.tx = got.tx;
  res.lid = fog_lid_up(base, upLocal);
  res.gap = 1e9;
  res.inn = 1e9;
  res.hard = false;
  res.deck = false;
  for (var i = 0u; i < 5u; i++) {
    var b = 0.0;
    var h = max(got.c[3], 0.5) + 0.25;
    var k = select(0.0, 0.1, got.c[11] > 0.5);
    if (i < 4u) {
      let l = CL_GIVER_LAY[i];
      b = got.c[l];
      h = got.c[l + 1u];
      k = got.c[l + 2u];
    }
    if (k <= 0.0) { continue; }
    let lo = b - mg * select(0.4, 1.2, i == 2u && k > 6.0);
    let hi = h + mg;
    if (zKm >= lo && zKm <= hi) {
      res.inn = min(res.inn, hi - lo);
      res.hard = res.hard || i < 2u;
      res.deck = res.deck || i == 2u;
    } else {
      res.gap = min(res.gap, select(lo - zKm, zKm - hi, zKm > hi));
    }
  }
  res.misty = res.lid > zKm;
  if (res.misty) {
    res.inn = min(res.inn, 1.0);
    res.fogStride = fog_stride(base, upLocal, zKm);
  } else if (res.lid > 0.0) {
    res.gap = min(res.gap, zKm - res.lid);
  }
  res.way = vox_way(base, pKm);
  if (res.way <= 0.0) {
    res.inn = min(res.inn, 1.0);
    res.hard = true;
  }
  if (res.inn >= 1e8) {
    var leap = page_clear_way(base, pKm, zKm, am);
    if (res.lid > 0.0) { leap = min(leap, max((zKm - res.lid) / am, 0.02)); }
    res.clearLeap = leap;
  }
  return res;
}

fn giverCloudExt(base: u32, pKm: vec3f, footKm: f32, includeFog: bool) -> VolumeSkySample {
  var res = cloud_ext(base, pKm, footKm, includeFog);
  if (res.c[11] > 0.5) {
    res.rain = page_rain_at(base, pKm, footKm, res);
  }
  return res;
}

fn giverStarDepth(
  base: u32,
  pKm: vec3f,
  sunLocal: vec3f,
  footKm: f32,
  n: u32,
  firstKm: f32,
  jit: f32,
  ns: u32,
  soft: bool,
) -> f32 {
  if (soft) { return star_soft(base, pKm, sunLocal, footKm, n, firstKm, jit); }
  return star_depth(base, pKm, sunLocal, footKm, n, firstKm, jit, ns);
}

fn giverWholeDepth(base: u32, pKm: vec3f, sunLocal: vec3f) -> f32 {
  let nVols = cl_counts(base).z;
  if (dot(sunLocal, cl_star(base)) <= 0.999) { return -1.0; }
  for (var v = 0u; v < nVols; v++) {
    let w = vol_whole(base, v, pKm, sunLocal);
    if (w >= 0.0) { return w; }
  }
  return -1.0;
}

fn giverDepthAlong(base: u32, pKm: vec3f, dirLocal: vec3f, footKm: f32, n: u32, firstKm: f32, jit: f32) -> f32 {
  return depth_along(base, pKm, dirLocal, footKm, n, firstKm, jit);
}

fn giverFaceSlope(base: u32, pKm: vec3f, slope: vec2f) -> vec3f {
  return page_face(base, pKm, slope);
}
