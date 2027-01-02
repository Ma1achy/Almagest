// #import ../coupled.wgsl
// #import ../closure.wgsl
// #import ../air.wgsl
// #import ./sends.wgsl
// #import ../flames.wgsl
// source: MEASURED on the hot spring and the launch still at a sun 4 degrees up, 1 January 2027: looks toward the star for each depth of steam there may be on the way, as far as the eye sees into it. Against up to fourteen looks everywhere, 999 of 1000 pixels of the launch keep within 4.9 % of their light and 95 of 100 within 0.13 %; another starting point of the same looks alone moves 5 of 100 by more than 4 %
const SHADE_LOOKS: f32 = 10.0;
// source: ../scatter.wgsl cloudLight, where a block of densities is all the cloud there is: drops alone, no layers above or below, no fog
fn cloudLight(base: u32, region: CloudRegion, sample: CloudSample, x: vec3f, d: vec3f,
    foot: f32, swap: f32, hz: f32, tc: f32, gone: vec3f, wAir: vec4f) -> CloudLight {
  var result: CloudLight;
  let cfg = region.cfg;
  let lean = giverFlags(cfg).x != 0u;
  let lamps = airHeadU32(base, AIR_H_SUN_COUNT);
  let sunBase = base + airHeadU32(base, AIR_H_OFF_SUNS);
  let water = airV4(base + airHeadU32(base, AIR_H_OFF_PHASES) + airHeadU32(base, AIR_H_SCAT_COUNT) * AIR_PHASE_WORDS);
  let albedo = mix(water, puff_albedo(cfg), sample.ice);
  let tall = max(cl_top(cfg) / 19.0, 1.0);
  let zx = cl_height(cfg, x);
  let ux = cl_up(cfg, x);
  // source: OURS, a first step of four cells, so that the forms of a small cloud throw shade on one another
  let first = min(min(0.03 + 0.4 * foot, 0.6) * tall, max(4.0 * vox_dense_km(cfg), 0.5 * foot));
  let slab = vec3f(CLOUD_FIT_Q0, sqrt(CLOUD_FIT_Q0 * CLOUD_FIT_Q2), CLOUD_FIT_Q2);
  result.gone = gone * exp(-min(slab * sample.depth, vec3f(80.0)));
  let toEye = tc + min(0.5 * sample.depth, 1.0);
  let fStep4 = (exp(-min(tc, 80.0)) * sample.depth) * cloudMeanTrans4(wAir + vec4f(sample.depth));

  var skyJ = airV4(base + AIR_H_NIGHT);
  var skyH = vec4f(0.0);
  var sent = vec4f(0.0);
  var above = 300.0;
  var highest = 0.0;
  var anySunLit = false;
  let most = airStrongest(base, max(zx, 0.0) * 1e3, airLocal(region.axes, ux));
  // source: ../scatter.wgsl, the flames take their turns after the stars
  var flames = vec4f(0.0);
  for (var li = 0u; li < lamps + flameCount(); li++) {
    let isFlame = li >= lamps;
    var sunDir: vec3f;
    var sunE: vec4f;
    var s: vec3f;
    var ms: f32;
    var flame: Flame;
    var walks = false;
    var looks = 0u;
    var ts = 300.0;
    var tb = 0.0;
    if (isFlame) {
      flame = flameAt(region, x, li - lamps);
      walks = flameCounts(flame);
      ts = 0.0;
    } else {
      let sun = sunBase + li * AIR_SUN_WORDS;
      sunDir = airV3(sun);
      sunE = airV4(sun + 4u);
      if (!airLampCounts(sunE, most)) { continue; }
      s = region.axes * sunDir;
      ms = dot(ux, s);
      if (ms > -0.42) {
        let moments = airHarmonics(base, max(zx, 0.0) * 1e3, ms);
        skyJ += max(airHarmonic(moments, 0u), vec4f(0.0)) * sunE;
        skyH += airHarmonic(moments, 1u) * sunE;
      }
      walks = ms > -0.13;
      anySunLit = anySunLit || walks;
      result.shadowSteps += u32(walks);
      let dense = select(7u, 8u, foot < 1.2) + select(0u, 6u, ms < 0.16);
      let wayKm = min(vox_reach(cfg, x) / 4.0, max(cl_top(cfg) - zx, 0.0) / max(ms, 0.1));
      looks = clamp(u32(ceil(SHADE_LOOKS * exp(-min(tc, 80.0)) * min(sample.depth / max(sample.lengthKm, 1e-9) * wayKm, 20.0))), 2u, dense);
    }
    for (var leg = 0u; leg < 2u && walks; leg++) {
      var walk: CloudWalk;
      if (isFlame) { walk = flameWalk(flame, x, leg, foot, hz); } else if (leg == 0u) {
        walk = CloudWalk(x, s, foot, looks, first, hz, select(4u, 2u, lean && tc > 1.2), WALK_STAR);
      } else { walk = CloudWalk(x, -s, foot * 2.0, min(looks, 4u), first * 1.6, hz, 4u, WALK_ALONG); }
      let depth = giverWalk(cfg, walk);
      if (leg == 0u) { ts = depth; } else { tb = depth; }
    }
    if (isFlame) {
      flames += flameSends(region, flame, d, ts, tb, albedo);
      continue;
    }
    if (ts < above) {
      above = ts;
      highest = max(ms, 0.0);
    }
    sent += airLit(base, max(zx, 0.0) * 1e3, ms) * sunE * fStep4 * steamSends(dot(d, sunDir), toEye, ts, tb, albedo);
  }
  sent += fStep4 * flames;
  if (!anySunLit) { above = 0.0; }
  let around = steamFromAround(toEye, above, -dot(ux, region.axes * d), highest, cloudSkyDownFromJH4(skyJ, skyH), max(skyJ - 2.0 * skyH, vec4f(0.0)));
  result.radiance = sent + around * cloudSimilarityLoss4(albedo, toEye * CLOUD_FIT_Q2) * fStep4;
  return result;
}
