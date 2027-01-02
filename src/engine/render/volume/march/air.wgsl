// #import ./closure.wgsl
// #import ../air/tables.wgsl
// #import ../air/scattering.wgsl
// #import ../air/terrain.wgsl
// #import ../air/field.wgsl
// #import ../air/density.wgsl
// #import ../air/cloud.wgsl
// #import ../air/along.wgsl
// #import ../air/sea.wgsl
// #import ../air/glow.wgsl
// #import ../air/sight.wgsl

// source: OURS, this ray met a cloud that moves with the clock, or one that a flame lights
var<private> airMoves: bool;

// source: OURS, the light of the air as last asked along this ray, so that the next interval asks again only where it has changed
struct AirHeld {
  sample: AirLocalSample,
  share: f32,
  nextT: f32,
  lastT: f32,
}
const AIR_UNASKED = AirHeld(AirLocalSample(vec4f(0.0), vec4f(0.0)), 1.0, -1.0, -1e9);
var<private> airHeld: AirHeld;
// source: OURS, the share of the clouds of this air that has come in over its coarse ones
var<private> airCloudsShown: f32 = 1.0;
var<private> airCloudsTurned: f32 = 1.0;
var<private> airLot: f32 = 0.0;
// source: OURS, a ray as wide as the lobe of many waves meets the gaps of a broken sky and its clouds at once
var<private> cloudsWide: bool = false;

struct AirSegment {
  beginKm: f32,
  limitKm: f32,
  background: bool,
  solidDepth: bool,
  budget: u32,
  bound: u32,
  jitter: f32,
  sea: bool,
  resumes: bool,
  wideKm: f32,
  stride: f32,
}

fn airInterval(segment: AirSegment, base: u32, oKm: vec3f, d: vec3f, pxRad: f32, includeGround: bool, includeDisc: bool) -> AirRayResult {
  let r = airHead(base, AIR_H_RADIUS_KM);
  let topKm = airHead(base, AIR_H_TOP_KM);
  let night = airV4(base + AIR_H_NIGHT);
  let hasSolved = airHeadU32(base, AIR_H_HAS_SOLVED) != 0u;

  var steps = 0u;
  var reads = vec3u(0u);
  let bare = !hasSolved || topKm <= 0.0;

  var p0 = oKm;
  var dist = 0.0;
  var farKm = 0.0;
  var hitG = vec2f(0.0, 0.0);
  if (bare) {
    let ends = airSphereEnds(oKm, d, r, 0.0);
    hitG = vec2f(f32(ends.hitGround), ends.groundKm);
  } else if (airAlt(oKm, r) > topKm) {
    let ends = airSphereEnds(oKm, d, r, topKm);
    if (ends.hitTop != 0u) {
      p0 = oKm + d * ends.topNearKm;
      dist = ends.topNearKm;
      farKm = max(ends.topFarKm - ends.topNearKm, 0.0);
    }
  } else {
    let ends = airSphereEnds(p0, d, r, topKm);
    farKm = select(0.0, ends.topFarKm, ends.hitTop != 0u);
  }

  if (farKm > 0.0 && !segment.solidDepth) {
    hitG = airGroundHit(base, p0, d, farKm);
  }
  var shadeGround = includeGround;
  // #place cloud_surface
  let ground = hitG.x > 0.5 && dist + hitG.y <= segment.limitKm;
  let endKm = select(min(select(farKm, hitG.y, ground), segment.limitKm - dist), 0.0, bare);

  let scatCount = airHeadU32(base, AIR_H_SCAT_COUNT);
  let sunCount = airHeadU32(base, AIR_H_SUN_COUNT);
  let sunBase = base + airHeadU32(base, AIR_H_OFF_SUNS);
  let phaseBase = base + airHeadU32(base, AIR_H_OFF_PHASES);
  let mistCol = airV4(base + AIR_H_MIST);
  let omDrop = airV4(phaseBase + scatCount * AIR_PHASE_WORDS + 0u);
  let fDrop = airV4(phaseBase + scatCount * AIR_PHASE_WORDS + 4u).y;
  let fIce = airV4(phaseBase + (scatCount + 1u) * AIR_PHASE_WORDS + 4u).y;
  let fMist = airV4(phaseBase + (scatCount + 2u) * AIR_PHASE_WORDS + 4u);
  let fRain = airV4(phaseBase + (scatCount + 3u) * AIR_PHASE_WORDS + 4u).y;
  let denseCount = airHeadU32(base, AIR_H_DENSE_COUNT);
  let minCell = select(1.0, airDenseMinCell(base), denseCount > 0u);

  var plain = 0.0;
  for (var i = 0u; i < sunCount; i++) {
    plain = max(plain, airSmooth(0.970, 0.996, dot(d, airV3(sunBase + i * AIR_SUN_WORDS))));
  }

  var lum = vec4f(0.0);
  var ta = vec4f(1.0);
  var t1 = 0.0;
  var t2 = vec4f(0.0);
  var t = max(0.0, segment.beginKm - dist);
  var hz = segment.jitter;
  if (!segment.resumes) { airHeld = AIR_UNASKED; }
  airAskedAny = false;
  airSendsRead = false;
  airStretchedKm = -1.0;

  let way = AirWay(base, airHeights(base), airLevelBox(base), airV3(sunBase), p0, d, r, endKm, segment.jitter);
  let hasLevel = way.box.cellKm > 0.0;
  let lvlCell = select(1.0, way.box.cellKm, hasLevel);
  var cloudTopKm = 0.0;
  // #place cloud_path
  for (var nStep = 0u; nStep < segment.budget; nStep++) {
    if (t >= endKm - 1e-6) { break; }
    if (!ray_may_step()) { break; }
    steps++;
    let hurry = ray_hurry();
    hz = fract(hz + 0.618034);
    let p = p0 + d * t;
    let q = airArc(p, r);
    let h = max(q.z, 0.0);
    let up = dot(airUp(p, r), d);
    if (h > topKm && up > 0.0) { break; }
    let foot = segment.wideKm + (dist + t) * pxRad;
    // source: OURS, a ray that comes down steps by the thinner of the layer it is in and the one half of that under it, so that it does not pass over the haze near the ground
    let around = airScaleKm(way.heights, h);
    let sc = min(around, airScaleKm(way.heights, max(h - 0.5 * around * step(up, 0.0), 0.0)));
    var da = min(0.22 * sc / max(abs(up), 0.02), 0.16 * sqrt(2.0 * r * sc)) * segment.stride;
    // source: OURS, the first step is shorter by each pixel's own share, so that the last ones do not end together and draw rings on the ground
    da *= 1.0 - 0.6 * segment.jitter * step(f32(nStep), 0.5);
    let coarse = hasLevel && airLevelWithin(way.box, q) > 0.0;
    if (coarse) { da = min(da, 2.0 * lvlCell + 0.02 * (dist + t)); }
    var coarseShare = 1.0;
    var needCoarse = true;
    var bd = vec2f(0.0, 1e30);
    // #place cloud_region
    if (needCoarse) {
      let bound = airDenseBound(base, p, d);
      bd = vec2f(bound.x, min(bound.y, bd.y));
    }
    // Over the clouds a stretch is known by its ends and its middle, and may be longer
    var clearKm = 0.0;
    if (!coarse && bd.x <= 0.0 && h >= cloudTopKm) { clearKm = airClearKm(way.star, way.heights, h, airUp(p, r), d, sc, r); }
    let clear = clearKm > 1.5 * da;
    da = select(da, clearKm, clear);
    // source: OURS, a ray that lands stands on the lower face of the lowest cell, where the way to the next face is zero
    bd.y = ray_step(t, bd.y, 1e-3 * da);
    let m = bd.x;
    var ds = min(min(da, bd.y) * hurry, endKm - t);
    if (m > 0.0) {
      let nearD = min(max(0.010 + 0.7 * foot, min(0.12 / m, 0.5 * minCell)) * (1.0 + 0.35 * min(t1, 8.0)), 2.0);
      ds = min(ds, nearD * hurry);
    }
    // #place cloud_step
    var ext = vec4f(0.0);
    var x = p;
    var qx = q;
    if (m > 0.0) {
      x = p + d * (0.5 * ds);
      qx = airArc(x, r);
      ext = coarseShare * airDenseExtQ(base, qx);
    }
    if (clear || coarseShare != airHeld.share || t >= airHeld.nextT || t - airHeld.lastT > da || (t + 0.5 * ds > airHeld.nextT && ds > 1.6 * (airHeld.nextT - airHeld.lastT))) {
      let overlap = coarseShare > 0.0 && coarseShare < 1.0;
      let reach = select(min(max(ds, 0.5 * da), endKm - t), ds, overlap || clear);
      let c = p + d * (0.5 * reach);
      var shade = 1.0;
      // #place cloud_shadow
      // A clear stretch is told from where it begins, any other by one place in it
      let seen = airOver(way, select(t + 0.5 * reach, t, clear), select(0.0, ds, clear), shade, coarseShare);
      airHeld = AirHeld(seen, coarseShare, select(min(endKm, t + 0.7 * da), t, clear), t);
    }
    let a = airHeld.sample.radiance;
    let ea = airHeld.sample.ext;
    var extraDepth = 0.0;
    // #place cloud_light
    let all = ext.x + ext.y + ext.z + ext.w;
    if (all <= 1e-6) {
      let c1 = airEx(-t1);
      let dimV = select(plain * c1 + (1.0 - plain) * airEx4(-t2), vec4f(c1), plain >= 1.0);
      let w = ea * ds + vec4f(extraDepth);
      let g = cloudMeanTrans4(w) * ds;
      lum += ta * dimV * a * g;
      ta *= airEx4(-ea * ds);
    } else {
      let src = airCloud(base, x, qx, d, ext, foot, hz, plain);
      let d1 = all * ds;
      let c1 = airEx(-t1);
      let am = select(vec4f(0.0), ext.z * mistCol, ext.z > 0.0);
      let g = vec4f((ext.x + ext.y + ext.w) * ds) + am * ds;
      let g2 = (ext.x * (vec4f(1.0) - fDrop * omDrop) + vec4f(ext.y * (1.0 - fIce) + ext.w * (1.0 - fRain)) + am * (vec4f(1.0) - fMist)) * ds;
      let c2 = airEx4(-t2);
      let w = ea * ds + vec4f(extraDepth);
      let gw = g + w;
      let g2w = g2 + w;
      let mt1 = cloudMeanTrans4(gw);
      let mt2 = cloudMeanTrans4(g2w);
      let airMix = plain * c1 * mt1 + select(vec4f(0.0), (1.0 - plain) * c2 * mt2, plain < 1.0);
      lum += ta * ds * (src.a * c1 * mt1 + src.b * c2 * mt2 + a * airMix);
      t2 += g2;
      ta *= airEx4(-ea * ds);
      t1 += d1;
      if (t2.y > 9.0) {
        return AirRayResult(lum, vec4f(0.0), 0u, dist, steps, reads.x, reads.y, reads.z);
      }
    }
    t1 += extraDepth;
    t2 += vec4f(extraDepth);
    // #place cloud_stop
    t += ray_step(t, ds, 0.0);
  }

  let c1 = airEx(-t1);
  let dimEnd = select(plain * c1 + (1.0 - plain) * airEx4(-t2), vec4f(c1), plain >= 1.0);
  let tr = ta * c1;
  if (ground) {
    if (shadeGround) {
      let gp = p0 + d * hitG.y;
      var g: vec4f;
      // #place cloud_ground
      {
        g = airGround(base, segment.sea, gp, d, (dist + hitG.y) * pxRad, 0.5);
      }
      lum += ta * dimEnd * g;
    }
    return AirRayResult(lum, select(ta * dimEnd, vec4f(0.0), shadeGround || bare), 1u, dist + hitG.y, steps, reads.x, reads.y, reads.z);
  }
  if (airHeadU32(base, AIR_H_SHELL_COUNT) > 0u) {
    lum += ta * dimEnd * airGlowAlong(base, oKm, d, segment.beginKm, segment.limitKm);
  }
  if (!segment.background) {
    return AirRayResult(lum, ta * dimEnd, 0u, dist, steps, reads.x, reads.y, reads.z);
  }
  lum += ta * dimEnd * night;
  if (includeDisc) {
    lum += airDiscs(base, oKm, d, c1, ta);
  }
  return AirRayResult(lum, tr, 0u, dist, steps, reads.x, reads.y, reads.z);
}
