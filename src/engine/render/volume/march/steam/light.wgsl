// #import ../coupled.wgsl
// #import ../closure.wgsl
// #import ../air.wgsl
// #import ./sends.wgsl
// #import ../flames.wgsl
// source: MEASURED on the hot spring and the launch still, 1 January 2027: looks toward the star for each depth of steam there may be on the way, as far as the eye sees into it. Against seven looks everywhere, 95 of 100 pixels keep within 1.3 % of their light, 0.4 % in the mean
const SHADE_LOOKS: f32 = 2.0;
// source: ../scatter.wgsl cloudLight, where a block of densities is all the cloud there is: drops alone, no layers above or below, no fog
fn cloudLight(base: u32, region: CloudRegion, sample: CloudSample, x: vec3f, d: vec3f,
    foot: f32, swap: f32, hz: f32, tc: f32, gone: vec3f, wAir: vec4f) -> CloudLight {
  var result: CloudLight;
  let cfg = region.cfg;
  let lean = giverFlags(cfg).x != 0u;
  let lamps = airHeadU32(base, AIR_H_SUN_COUNT);
  let sunBase = base + airHeadU32(base, AIR_H_OFF_SUNS);
  let groundAlbedo = airV4(base + AIR_H_ALBEDO);
  let water = airV4(base + airHeadU32(base, AIR_H_OFF_PHASES) + airHeadU32(base, AIR_H_SCAT_COUNT) * AIR_PHASE_WORDS);
  let albedo = mix(water, puff_albedo(cfg), sample.ice);
  let tall = max(cl_top(cfg) / 19.0, 1.0);
  let zx = cl_height(cfg, x);
  let ux = cl_up(cfg, x);
  let mv = dot(ux, region.axes * d);
  // source: OURS, a first step of four cells, so that the forms of a small cloud throw shade on one another
  let first = min(min(0.03 + 0.4 * foot, 0.6) * tall, max(4.0 * vox_dense_km(cfg), 0.5 * foot));
  let heap = 1.0 - 0.5 * smoothstep(1.0, 6.0, foot);
  let slab = vec3f(CLOUD_FIT_Q0, sqrt(CLOUD_FIT_Q0 * CLOUD_FIT_Q2), CLOUD_FIT_Q2);
  result.gone = gone * exp(-min(slab * sample.depth, vec3f(80.0)));
  let fStep4 = (exp(-min(tc, 80.0)) * sample.depth) * cloudMeanTrans4(wAir + vec4f(sample.depth));

  var skyJ = airV4(base + AIR_H_NIGHT);
  var skyH = vec4f(0.0);
  var groundSun = vec4f(0.0);
  var sent = vec4f(0.0);
  var above = 300.0;
  var below = 0.0;
  var highest = 0.0;
  var slant = 0.15;
  var anySunLit = false;
  let most = airStrongest(base, max(zx, 0.0) * 1e3, airLocal(region.axes, ux));
  for (var li = 0u; li < lamps; li++) {
    let sun = sunBase + li * AIR_SUN_WORDS;
    let sunDir = airV3(sun);
    let sunE = airV4(sun + 4u);
    if (!airLampCounts(sunE, most)) { continue; }
    let s = region.axes * sunDir;
    let ms = dot(ux, s);
    if (ms > -0.42) {
      let moments = airHarmonics(base, max(zx, 0.0) * 1e3, ms);
      skyJ += max(airHarmonic(moments, 0u), vec4f(0.0)) * sunE;
      skyH += airHarmonic(moments, 1u) * sunE;
    }
    groundSun += airLit(base, 20.0, ms) * sunE * max(ms, 0.0);
    var ts = 300.0;
    var tb = 0.0;
    if (ms > -0.13) {
      anySunLit = true;
      result.shadowSteps += 1u;
      let most = select(7u, 8u, foot < 1.2) + select(0u, 6u, ms < 0.16);
      let wayKm = min(vox_reach(cfg, x) / 4.0, max(cl_top(cfg) - zx, 0.0) / max(ms, 0.1));
      let looks = clamp(u32(ceil(SHADE_LOOKS * exp(-min(tc, 80.0)) * min(sample.depth / max(sample.lengthKm, 1e-9) * wayKm, 20.0))), 1u, most);
      var walk = CloudWalk(x, s, foot, looks, first, hz, select(4u, 2u, lean && tc > 1.2), WALK_STAR);
      for (var leg = 0u; leg < 2u; leg++) {
        let depth = giverWalk(cfg, walk);
        if (leg == 0u) { ts = depth; } else { tb = depth; }
        walk = CloudWalk(x, -s, foot * 2.0, min(looks, 4u), first * 1.6, hz, 4u, WALK_ALONG);
      }
    }
    if (ts < above) {
      above = ts;
      below = tb;
      highest = max(ms, 0.0);
      let level = max(ms, 0.05);
      slant = mix(level, max(level, 0.30 + 0.65 * exp(-min(ts * CLOUD_FIT_Q2, 40.0))), heap);
    }
    sent += airLit(base, max(zx, 0.0) * 1e3, ms) * sunE * fStep4 * steamSends(dot(d, sunDir), ts, tb, albedo);
  }
  sent += fStep4 * flameLight(region, x, d, foot, hz, albedo);
  if (!anySunLit) { above = 0.0; below = 0.0; }
  let mSky = select(1.0, max(highest, 0.15), anySunLit);
  let dSky = above * mSky * CLOUD_FIT_Q2;
  let tSky = (above + below) * mSky * CLOUD_FIT_Q2;
  let diffuse4 = cloudSkyDownFromJH4(skyJ, skyH) * cloudSkyDiffuse4(dSky, tSky, groundAlbedo, mv)
    + cloudSkyUpAir4(skyJ, skyH, groundSun, 1.0, groundAlbedo) * cloudSubAirDiffuse(dSky, tSky, mv);
  result.radiance = sent + diffuse4 * cloudSimilarityLoss4(albedo, above * slant * CLOUD_FIT_Q2) * fStep4;
  return result;
}
