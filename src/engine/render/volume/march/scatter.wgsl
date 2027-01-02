// #import ./coupled.wgsl
// #import ./closure.wgsl
// #import ./air.wgsl
// #import ./steam/sends.wgsl
// #import ./flames.wgsl
// source: planet-clouds-4 render.rs Scene::ray_, with the two-hemisphere closure and mixed-slab weights.
fn cloudLight(base: u32, region: CloudRegion, sample: CloudSample, x: vec3f, d: vec3f,
    foot: f32, swap: f32, hz: f32, tc: f32, gone: vec3f, wAir: vec4f) -> CloudLight {
  var result: CloudLight;
  let cfg = region.cfg;
  let flags = giverFlags(cfg);
  let lean = flags.x != 0u;
  let hasFog = flags.w != 0u;
  let lamps = airHeadU32(base, AIR_H_SUN_COUNT);
  let sunBase = base + airHeadU32(base, AIR_H_OFF_SUNS);
  let groundAlbedo = airV4(base + AIR_H_ALBEDO);
  let drop = base + airHeadU32(base, AIR_H_OFF_PHASES) + airHeadU32(base, AIR_H_SCAT_COUNT) * AIR_PHASE_WORDS;
  let ice = drop + AIR_PHASE_WORDS;
  let rain = drop + 3u * AIR_PHASE_WORDS;
  let omDrop = airV4(drop);
  let omIce = airV4(ice);
  let omRain = airV4(rain);
  let q0 = CLOUD_FIT_Q0;
  let q2 = CLOUD_FIT_Q2;
  let qv = vec3f(q0, sqrt(q0 * q2), q2);
  let tall = max(cl_top(cfg) / 19.0, 1.0);
  let tcl = exp(-min(tc, 80.0));
  var skyJCache = airV4(base + AIR_H_NIGHT);
  var skyHCache = vec4f(0.0);
  var groundSunFluxCache = vec4f(0.0);
  let hill = giverHillLit(cfg, x);
  let zx = cl_height(cfg, x);
  let ux = cl_up(cfg, x);
  let mv = dot(ux, region.axes * d);
  let dd = sample.depth;
  let wi = sample.ice;
  let wr = sample.rain;
  var c = sample.c;
  let grown = sample.grown;
  let tx = sample.tx;
  let wd = max(1.0 - wi - wr, 0.0);
  let steam = f32(vox_dense_km(cfg) > 0.0);
  let al = mix(wd * omDrop + wi * omIce + wr * omRain, mix(omDrop, puff_albedo(cfg), wi), steam);
  let first = min(0.03 + 0.4 * foot, 0.6) * tall;
  let far = foot > swap;
  var ownBase = vec2f(0.0);
  if (far) {
    for (var i = 0u; i < 4u; i++) {
      let b = CL_GIVER_LAY[i];
      if (c[b + 2u] > 0.0 && zx > c[b] && zx < c[b + 1u]) {
        ownBase = vec2f(ownBase.x + c[b + 2u] * (c[b + 1u] - zx), max(ownBase.y, c[b + 1u] - zx));
      }
    }
  }
  let g = select(vec2f(c[18], c[19]), vec2f(c[16], c[17]), zx < c[1] + 0.05 && c[2] > 0.0);
  let hasSlope = any(g != vec2f(0.0));
  let faceSoft = smoothstep(0.0, 0.5, foot) * mix(0.80, 0.50, wi) * (1.0 - smoothstep(1.6, 4.5, tx));
  let faceN = select(ux, giverFaceSlope(cfg, x, g * faceSoft), hasSlope);
  let icyT = c[8] * (c[7] - c[6]);
  let sheet = !grown && !far && foot > 0.09 && c[2] > 0.0 && zx > c[0] && zx < c[1] && c[10] < 0.6;
  let over = giverOver(c, zx);
  let farSky = giverFarSky(cfg, far);
  let longStep = (0.8 + 0.1 * foot) * tall;
  let heapBase = select(select(c[10], c[9], zx > c[1]), 1.0, grown);
  let heap = heapBase * (1.0 - 0.5 * smoothstep(1.0, 6.0, foot)) * (1.0 - wi);
  let past_ = exp(-min(qv * dd, vec3f(80.0)));
  let w0 = gone.x * dd * cloudMeanTrans4(wAir + vec4f(q0 * dd));
  let w1 = gone.y * dd * cloudMeanTrans4(wAir + vec4f(qv.y * dd));
  let w2 = gone.z * dd * cloudMeanTrans4(wAir + vec4f(q2 * dd));
  result.gone = gone * past_;
  let q2i = q2 * mix(1.0, 1.35, wi);
  let toEye = tc + min(0.5 * dd, 1.0);
  let fStep4 = (tcl * dd) * cloudMeanTrans4(wAir + vec4f(dd));

  var cloudAccum4 = vec4f(0.0);
  var minTs = 300.0;
  var minTb = 0.0;
  var maxMs = 0.0;
  var minM0 = 0.15;
  var anySunLit = false;

  let most = airStrongest(base, max(zx, 0.0) * 1e3, airLocal(region.axes, ux));
  // source: OURS, the flames near the clouds take their turns after the stars, so that the walk through the clouds stands once; without a flame there are none
  var flames = vec4f(0.0);
  for (var li = 0u; li < lamps + flameCount(); li++) {
    let isFlame = li >= lamps;
    var sun: u32;
    var sunDir: vec3f;
    var s: vec3f;
    var cs: f32;
    var ms: f32;
    var direct: vec4f;
    var ground: vec4f;
    var nl: u32;
    var level: f32;
    var icy: bool;
    var slant: f32;
    var own: vec2f;
    var walk: CloudWalk;
    var flame: Flame;
    var ts = 300.0;
    var tb = 0.0;
    var fg = 0.0;
    if (isFlame) {
      flame = flameAt(region, x, li - lamps);
      ts = 0.0;
    } else {
      sun = sunBase + li * AIR_SUN_WORDS;
      sunDir = airV3(sun);
      let sunE = airV4(sun + 4u);
      if (!airLampCounts(sunE, most)) { continue; }
      s = region.axes * sunDir;
      cs = dot(d, sunDir);
      ms = dot(ux, s);
      if (ms > -0.42) {
        let moments = airHarmonics(base, max(zx, 0.0) * 1e3, ms);
        skyJCache += max(airHarmonic(moments, 0u), vec4f(0.0)) * sunE;
        skyHCache += airHarmonic(moments, 1u) * sunE;
      }
      direct = airLit(base, max(zx, 0.0) * 1e3, ms) * sunE;
      ground = airLit(base, 20.0, ms) * sunE;
      groundSunFluxCache += ground * max(ms, 0.0);
      // source: the same Earth, 446 rays whose star stands too low for the sum of one column: three looks give .4 % more light than forty, 1.1 % at the ninetieth of a hundred
      nl = select(select(7u, 8u, foot < 1.2) + select(0u, 6u, ms < 0.16), 3u, farSky);
      level = select(max(ms, 0.05), max(dot(faceN, s), 0.06 + 0.25 * max(ms, 0.0)), hasSlope);
      icy = !grown && ((foot > 0.09 && icyT > 4.0) || (lean && cs < 0.80 && icyT < 6.0)) && zx > c[6] && zx < c[7];
      own = ownBase;
      if (icy) { own = vec2f(c[8] * (c[7] - zx), c[7] - zx); }
      else if (sheet) { own = vec2f(c[2] * (c[1] - zx), c[1] - zx); }
      slant = own.y / max(ms, 0.02);
      walk = CloudWalk(x, s, foot, nl, first, hz, 4u - 2u * u32(lean && tc > 1.2), WALK_STAR);
    }
    for (var leg = 0u; leg < 2u; leg++) {
      if (isFlame) {
        if (!flameCounts(flame)) { break; }
        walk = flameWalk(flame, x, leg, foot, hz);
      } else {
        if (leg == 0u && ms > -0.13) {
          anySunLit = true;
          ts = 0.0;
          if (icy && ms > 0.03) {
            ts = own.x / level;
            walk = CloudWalk(x + ux * (own.y + 0.05), s, foot, nl, longStep, hz, 4u, WALK_SOFT);
          } else if (((far && slant < 3.0 * tx) || (sheet && slant < 12.0 * tx)) && ms > 0.03) {
            ts = own.x / ms;
            walk = CloudWalk(x + s * (own.y / ms + 0.02), s, foot, nl, longStep, hz, 4u, WALK_SOFT);
          }
          result.shadowSteps += 1u;
          if (farSky && !grown) {
            let whole = giverStarOver(over, select(ms, level, icy), tx);
            if (whole >= 0.0) {
              ts = whole;
              continue;
            }
          }
        }
        if (leg == 1u) {
          if (hasFog && ms > -0.03) { fg = giverFogStar(cfg, x, foot, hz); }
          ts += fg;
          if (ms <= -0.13) { break; }
          if (sheet || foot > 1.67 * swap) {
            for (var i = 0u; i < 4u; i++) {
              let b = CL_GIVER_LAY[i];
              tb += c[b + 2u] * max(min(zx, c[b + 1u]) - c[b], 0.0);
            }
            tb /= max(ms, 0.08);
            break;
          }
          let whole = giverWholeDepth(cfg, x, s);
          if (whole >= 0.0) {
            tb = max(whole - ts, 0.0);
            break;
          }
          walk = CloudWalk(x, -s, foot * 2.0, 4u, first * 1.6, hz, 4u, WALK_ALONG);
        }
      }
      if (isFlame || ms > -0.13) {
        let depth = giverWalk(cfg, walk);
        if (leg == 0u) { ts += depth; } else { tb = depth; }
      }
    }
    if (isFlame) {
      flames += flameSends(region, flame, d, ts, tb, al);
      continue;
    }
    if (fg > 0.0 || giverFogLid(cfg, ux) > zx) { tb += 6.0 + fg; }
    let m0 = mix(level, max(level, 0.30 + 0.65 * exp(-min(ts * q2, 40.0))), heap);
    if (ts < minTs) {
      minTs = ts;
      minTb = tb;
      maxMs = max(ms, 0.0);
      minM0 = m0;
    }
    var icePh = airPhaseAtOff(base + airU32(ice + 12u), cs);
    let plate = airU32(sun + 8u);
    if (wi > 1e-4 && ts < 12.0 && plate != 0u) {
      icePh = airPlateMix(icePh, base + plate, d, sunDir, ts);
    }
    let dropPh = airPhaseAtOff(base + airU32(drop + 12u), cs);
    let rainPh = airPhaseAtOff(base + airU32(rain + 12u), cs);
    let first4 = w0 * exp(-min(q0 * ts, 80.0));
    let sharp4 = (wd * dropPh + wr * rainPh + wi * icePh) * (CLOUD_FIT_W0 * INV_FOUR_PI) * first4
      + w1 * (CLOUD_FIT_W1 * phase_hg(cs, CLOUD_FIT_G1) * exp(-min(qv.y * ts, 80.0)))
      + w2 * (q2 * CLOUD_FIT_W2 * phase_hg(cs, CLOUD_FIT_G2) * exp(-min(q2 * ts, 80.0)));
    let td = ts * m0 * q2i;
    let tt = (ts + tb) * m0 * q2i;
    let soft4 = w2 * (q2 * CLOUD_FIT_DIFF / (1.0 + 0.15 * heap * ts * q2)
      * (3.0 / (4.0 * AIR_PI)) * cloudEddington(td, tt, m0));
    let msp = max(ms, 0.0);
    let loss4 = cloudSimilarityLoss4(al, ts * m0 * q2);
    let bounce4 = fStep4 * cloudGroundBounce4(td, tt, msp, groundAlbedo, mv) * loss4;
    let steam4 = fStep4 * steamSends(cs, toEye, ts, tb, al);
    cloudAccum4 += mix(direct * (sharp4 * al * al + loss4 * soft4) + ground * bounce4, direct * steam4, steam) * hill;
  }

  cloudAccum4 += fStep4 * flames;
  var skyAboveTau = minTs;
  var skyBelowTau = minTb;
  if (!anySunLit) {
    skyAboveTau = over.x;
    skyBelowTau = 0.0;
    for (var i = 0u; i < 4u; i++) {
      let b = CL_GIVER_LAY[i];
      skyBelowTau += c[b + 2u] * max(min(zx, c[b + 1u]) - c[b], 0.0);
    }
  }
  // source: ESTIMATE, the sky reaches a place past the lumps right over it, two looks up a quarter of a kilometre, and past half of what stands before the star
  if (!far && tc < 4.0) {
    var overTau = 0.0;
    var upKm = 0.0;
    for (var i = 0u; i < 2u; i++) {
      let stepKm = 0.05 + 0.15 * f32(i);
      let over = giverCloudExt(cfg, x + ux * (upKm + stepKm * fract(hz + 0.618 * f32(i))), max(foot, 0.25 * stepKm), false);
      overTau += (over.drops + over.ice) * stepKm;
      upKm += stepKm;
      cloudWalked += 1u;
    }
    skyAboveTau = 0.5 * skyAboveTau + overTau;
  }
  let mSky = select(1.0, max(maxMs, 0.15), anySunLit);
  let dSky = skyAboveTau * mSky * q2i;
  let tSky = (skyAboveTau + skyBelowTau) * mSky * q2i;
  let skyDown4 = cloudSkyDownFromJH4(skyJCache, skyHCache);
  let skyUpAir4 = cloudSkyUpAir4(skyJCache, skyHCache, groundSunFluxCache, 1.0, groundAlbedo);
  let diffuse4 = skyDown4 * cloudSkyDiffuse4(dSky, tSky, groundAlbedo, mv)
    + skyUpAir4 * cloudSubAirDiffuse(dSky, tSky, mv);
  let ambLoss4 = cloudSimilarityLoss4(al, skyAboveTau * minM0 * q2);
  let around = steamFromAround(toEye, skyAboveTau, -mv, maxMs, skyDown4, max(skyJCache - 2.0 * skyHCache, vec4f(0.0)));
  result.radiance = cloudAccum4 + mix(diffuse4 * ambLoss4, around * cloudSimilarityLoss4(al, toEye * q2), steam) * fStep4;
  return result;
}
