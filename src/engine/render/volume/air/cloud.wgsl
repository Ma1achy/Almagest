// source: planet-air view.rs, 18% horizontal hexagonal plate share.
fn airPlateMix(randomIce: vec4f, plate: u32, ray: vec3f, lamp: vec3f, depth: f32) -> vec4f {
  return 0.82 * randomIce + 0.18 * (airPlateAt(plate, ray, lamp) * airEx(-depth));
}

fn airToward(base: u32, lamp: u32, p: vec3f, q: vec3f, foot: f32, jit: f32, hills: bool, here: f32) -> vec4f {
  if (airLevelInside(base, q) <= 0.0) {
    return vec4f(0.0);
  }
  let sunOff = base + airHeadU32(base, AIR_H_OFF_SUNS) + lamp * AIR_SUN_WORDS;
  let s = airV3(sunOff);
  let lOff = base + airHeadU32(base, AIR_H_OFF_LEVEL);
  let cell = airWord(lOff + 3u);
  let cz = airWord(lOff + 4u);
  let reach0 = 1.7 * min(cell, cz / max(abs(s.z), 0.05));
  let r = airHead(base, AIR_H_RADIUS_KM);
  var acc = vec4f(0.0);
  var reach = 0.0;
  if (here * reach0 >= 0.12) {
    reach = 0.7 * reach0;
    let wts = vec3f(0.08, 0.22, 0.40);
    let full = reach / 0.70;
    var t = 0.0;
    for (var n = 0u; n < 3u; n++) {
      let stepD = full * wts[n];
      let x = t + stepD * fract(jit + f32(n) * 0.618);
      acc += airDenseExtQ(base, airArc(p + s * x, r)) * stepD;
      t += stepD;
    }
  }
  return acc + airLevelDepth(base, airArc(p + s * reach, r), hills, lamp);
}

fn airCloud(base: u32, p: vec3f, q: vec3f, d: vec3f, m: vec4f, foot: f32, jit: f32, plain: f32) -> AirSrc {
  let scatCount = airHeadU32(base, AIR_H_SCAT_COUNT);
  let sunCount = airHeadU32(base, AIR_H_SUN_COUNT);
  let sunBase = base + airHeadU32(base, AIR_H_OFF_SUNS);
  let phaseBase = base + airHeadU32(base, AIR_H_OFF_PHASES);
  let mistCol = airV4(base + AIR_H_MIST);
  let fDrop = airV4(phaseBase + scatCount * AIR_PHASE_WORDS + 4u).y;
  let fMist = airV4(phaseBase + (scatCount + 2u) * AIR_PHASE_WORDS + 4u);
  let fld = airFieldBlend(base, q, true)[0];
  let all = m.x + m.y + m.z + m.w;
  var a = vec4f(0.0);
  var b = vec4f(0.0);
  let most = airStrongest(base, max(q.z, 0.0) * 1e3, airUp(p, airHead(base, AIR_H_RADIUS_KM)));
  for (var lamp = 0u; lamp < sunCount; lamp++) {
    let sunOff = sunBase + lamp * AIR_SUN_WORDS;
    let sunD = airV3(sunOff);
    let sunE = airV4(sunOff + 4u);
    if (lamp > 0u && !airLampCounts(sunE, most)) { continue; }
    let plateRel = airU32(sunOff + 8u);
    let c = dot(d, sunD);
    let e = airSunAt(base, p, sunD) * sunE;
    let day = airBmax(e) > 0.0;
    let t = select(vec4f(90.0), airToward(base, lamp, p, q, foot, jit, true, all), day);
    let ts = t.x + t.y + t.w;
    let mistAtt = airEx4(-t.z * mistCol * (vec4f(1.0) - fMist));
    for (var z = 0u; z < 4u; z++) {
      let mz = airBand(m, z);
      if (mz <= 0.0) { continue; }
      let pIdx = scatCount + z;
      let descOff = phaseBase + pIdx * AIR_PHASE_WORDS;
      let omega = airV4(descOff + 0u);
      let pf = airV4(descOff + 4u);
      let pg = airV4(descOff + 8u);
      let hasBent = airU32(descOff + 13u) != 0u;
      let col = select(vec4f(1.0), mistCol, z == 2u);
      var va = vec4f(0.0);
      var vb = vec4f(0.0);
      if (z == 2u) {
        let vp = airPhaseAtOff(base + airU32(descOff + 12u), c) * airEx(-ts * (1.0 - fDrop));
        va = select(vec4f(0.0), vp, plain > 0.0);
        vb = select(vec4f(0.0), vp, plain < 1.0);
      } else {
        if (plain > 0.0) { va = airPhaseSeen(base, pIdx, c, ts, false); }
        if (plain < 1.0) { vb = airPhaseSeen(base, pIdx, c, ts, true); }
      }
      if (z == 1u && hasBent && ts < 12.0 && day && plateRel != 0u) {
        va = airPlateMix(va, base + plateRel, d, sunD, ts);
        vb = airPlateMix(vb, base + plateRel, d, sunD, ts);
      }
      let s = mz * col * omega;
      let one = s * e * mistAtt * (0.25 / AIR_PI);
      let fl = -(fld.m1 * d.x + fld.m2 * d.y + fld.m3 * d.z);
      let diff = select(vec4f(0.0), s, lamp == 0u);
      a += plain * (one * va + diff * max(fld.m0 + 3.0 * pg * fl, vec4f(0.0)));
      b += (1.0 - plain) * (one * vb + diff * max((vec4f(1.0) - pf) * fld.m0 + 3.0 * (pg - pf) * fl, vec4f(0.0)));
    }
  }
  return AirSrc(a, b);
}

fn airScatterPhase(base: u32, description: u32, cosine: f32, depth: vec4f) -> vec4f {
  let haze = airU32(description + 15u);
  if (haze != 0u) { return airHazeSeen(base + haze, cosine, depth); }
  return airPhaseAtOff(base + airU32(description + 12u), cosine);
}

// What each scatterer of the air sends along a ray from one place, for as much of it as stands where it is thickest: straight from the stars, and of light that was scattered before
struct AirAsked {
  atKm: f32,
  thick: f32,
  direct: array<vec4f, 6>,
  later: array<vec4f, 6>,
}

fn airAskedAt(base: u32, atKm: f32, p: vec3f, q: vec3f, d: vec3f, lvlK: f32) -> AirAsked {
  var asked: AirAsked;
  asked.atKm = atKm;
  let h = max(q.z, 0.0);
  let u = airUp(p, airHead(base, AIR_H_RADIUS_KM));
  let up = dot(u, d);
  let order = airHeadU32(base, AIR_H_ORDER);
  let chiOff = base + airU32(base + airHeadU32(base, AIR_H_OFF_AIR) + 8u);
  let sunCount = airHeadU32(base, AIR_H_SUN_COUNT);
  let scatCount = airHeadU32(base, AIR_H_SCAT_COUNT);
  let sunBase = base + airHeadU32(base, AIR_H_OFF_SUNS);
  let phaseBase = base + airHeadU32(base, AIR_H_OFF_PHASES);
  let mistCol = airV4(base + AIR_H_MIST);
  let fbar = airV4(base + AIR_H_FBAR);
  let fDrop = airV4(phaseBase + scatCount * AIR_PHASE_WORDS + 4u).y;
  let fIce = airV4(phaseBase + (scatCount + 1u) * AIR_PHASE_WORDS + 4u).y;
  let fMist = airV4(phaseBase + (scatCount + 2u) * AIR_PHASE_WORDS + 4u);
  let fRain = airV4(phaseBase + (scatCount + 3u) * AIR_PHASE_WORDS + 4u).y;
  let most = airStrongest(base, h * 1e3, u);
  let node = airNodeAt(base, h);
  var air = airMixAt(base, h);
  asked.thick = airBmax(air.ext);
  for (var i = 0u; i < sunCount; i++) {
    let sunOff = sunBase + i * AIR_SUN_WORDS;
    let sunD = airV3(sunOff);
    let sunE = airV4(sunOff + 4u);
    if (!airLampCounts(sunE, most)) { continue; }
    let ms = dot(u, sunD);
    let c = dot(d, sunD);
    let e = airSunAt(base, p, sunD);
    if (airBmax(e) > 0.0) {
      var sh = vec4f(1.0);
      if (lvlK > 0.0) {
        let t = airLevelDepth(base, q, true, i);
        let v = select(airEx(-t.x * (1.0 - fDrop) - t.y * (1.0 - fIce) - t.w * (1.0 - fRain)), 0.0, t.x > 85.0);
        sh -= lvlK * (vec4f(1.0) - v * airEx4(-t.z * mistCol * (vec4f(1.0) - fMist)));
      }
      var td = vec4f(0.0);
      if (airBmax(fbar) > 0.0) {
        let eb = airSunBareAt(base, p, sunD);
        let bent = clamp(log(max(e, vec4f(1e-30)) / max(eb, vec4f(1e-30))) / max(fbar, vec4f(1e-30)), vec4f(0.0), vec4f(76.0));
        td = select(vec4f(0.0), bent, fbar > vec4f(0.0));
      }
      for (var z = 0u; z < scatCount; z++) {
        let ph = airScatterPhase(base, phaseBase + z * AIR_PHASE_WORDS, c, td);
        asked.direct[z] += airNodeSca(node, z) / max(air.much[z], 1e-20) * ph * (0.25 / AIR_PI) * e * sunE * sh;
      }
    }
    if (ms > -0.42) {
      let den = sqrt(max((1.0 - ms * ms) * (1.0 - up * up), 1e-12));
      var per = airLater(base, h * 1e3, up, ms, clamp((c - ms * up) / den, -1.0, 1.0));
      for (var z = 0u; z < scatCount; z++) {
        for (var l = 0u; l <= order; l++) { asked.later[z] += airV4(chiOff + (z * (order + 1u) + l) * 4u) * per[l] * 1e3 * sunE; }
      }
    }
  }
  return asked;
}

// A light that fades evenly for each part of the way, unless one end is all but dark
fn airFading(here: vec4f, there: vec4f, share: f32) -> vec4f {
  let a = max(here, vec4f(1e-30));
  let b = max(there, vec4f(1e-30));
  return select(mix(here, there, share), exp(mix(log(a), log(b), share)), max(a, b) < 20.0 * min(a, b));
}

// The light at a height between two places that were asked
fn airBetween(asked: array<AirAsked, 2>, share: f32, air: AirMix, scatCount: u32, shade: f32) -> AirLocalSample {
  var ends = asked;
  var mixed = air;
  var direct = vec4f(0.0);
  var later = vec4f(0.0);
  for (var z = 0u; z < scatCount; z++) {
    direct += mixed.much[z] * airFading(ends[0].direct[z], ends[1].direct[z], share);
    later += mixed.much[z] * mix(ends[0].later[z], ends[1].later[z], share);
  }
  return AirLocalSample(direct * shade + max(later, vec4f(0.0)), mixed.ext);
}

fn airAtmosphere(base: u32, p: vec3f, q: vec3f, d: vec3f, shade: f32, coarseShare: f32) -> AirLocalSample {
  let h = max(q.z, 0.0);
  if (airHeadU32(base, AIR_H_HAS_SOLVED) == 0u) { return AirLocalSample(vec4f(0.0), vec4f(0.0)); }
  let scatCount = airHeadU32(base, AIR_H_SCAT_COUNT);
  let lvlK = coarseShare * airLevelInside(base, q);
  let asked = airAskedAt(base, 0.0, p, q, d, lvlK);
  var seen = airBetween(array<AirAsked, 2>(asked, asked), 0.0, airMixAt(base, h), scatCount, shade);
  if (lvlK > 0.0) {
    let phaseBase = base + airHeadU32(base, AIR_H_OFF_PHASES);
    let node = airNodeAt(base, h);
    let pair = airFieldBlend(base, q, false);
    let f = pair[0];
    let c = pair[1];
    let df0 = f.m0 - c.m0;
    let dfl = -((f.m1 - c.m1) * d.x + (f.m2 - c.m2) * d.y + (f.m3 - c.m3) * d.z);
    for (var z = 0u; z < scatCount; z++) {
      let g = airV4(phaseBase + z * AIR_PHASE_WORDS + 8u);
      seen.radiance += coarseShare * airNodeSca(node, z) * (df0 + 3.0 * g * dfl);
    }
    seen.radiance = max(seen.radiance, vec4f(0.0));
  }
  return seen;
}
