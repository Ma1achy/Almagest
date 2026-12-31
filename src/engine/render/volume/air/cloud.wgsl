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

fn airAtmosphere(base: u32, p: vec3f, q: vec3f, d: vec3f, shade: f32, coarseShare: f32) -> AirLocalSample {
  let h = max(q.z, 0.0);
  let node = airNodeAt(base, h);
  if (airHeadU32(base, AIR_H_HAS_SOLVED) == 0u) {
    return AirLocalSample(vec4f(0.0), node.ext);
  }
  let r = airHead(base, AIR_H_RADIUS_KM);
  let u = airUp(p, r);
  let up = dot(u, d);
  let thin = airLocalExtPerKm(base, h * 1e3);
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
  let lvlK = coarseShare * airLevelInside(base, q);
  var lum = vec4f(0.0);
  let most = airStrongest(base, h * 1e3, u);

  for (var i = 0u; i < sunCount; i++) {
    let sunOff = sunBase + i * AIR_SUN_WORDS;
    let sunD = airV3(sunOff);
    let sunE = airV4(sunOff + 4u);
    if (!airLampCounts(sunE, most)) { continue; }
    let ms = dot(u, sunD);
    let c = dot(d, sunD);
    let e = airSunAt(base, p, sunD);
    if (airBmax(e) > 0.0) {
      var sh = vec4f(shade);
      if (lvlK > 0.0) {
        let t = airLevelDepth(base, q, true, i);
        let v = select(airEx(-t.x * (1.0 - fDrop) - t.y * (1.0 - fIce) - t.w * (1.0 - fRain)), 0.0, t.x > 85.0);
        sh -= lvlK * (vec4f(1.0) - v * airEx4(-t.z * mistCol * (vec4f(1.0) - fMist)));
      }
      var td = vec4f(0.0);
      if (airBmax(fbar) > 0.0) {
        let eb = airSunBareAt(base, p, sunD);
        for (var b = 0u; b < 4u; b++) {
          let fb = airBand(fbar, b);
          if (fb > 0.0) {
            let val = clamp(log(max(airBand(e, b), 1e-30) / max(airBand(eb, b), 1e-30)) / fb, 0.0, 76.0);
            if (b == 0u) { td.x = val; }
            else if (b == 1u) { td.y = val; }
            else if (b == 2u) { td.z = val; }
            else { td.w = val; }
          }
        }
      }
      for (var z = 0u; z < scatCount; z++) {
        let descOff = phaseBase + z * AIR_PHASE_WORDS;
        let ph = airScatterPhase(base, descOff, c, td);
        lum += airNodeSca(node, z) * ph * (0.25 / AIR_PI) * e * sunE * sh;
      }
    }
    if (ms > -0.42) {
      let den = sqrt(max((1.0 - ms * ms) * (1.0 - up * up), 1e-12));
      let cosp = clamp((c - ms * up) / den, -1.0, 1.0);
      lum += airLater(base, h * 1e3, up, ms, cosp) * 1e3 * sunE;
    }
  }
  if (lvlK > 0.0) {
    let pair = airFieldBlend(base, q, false);
    let f = pair[0];
    let c = pair[1];
    let df0 = f.m0 - c.m0;
    let dfl = -((f.m1 - c.m1) * d.x + (f.m2 - c.m2) * d.y + (f.m3 - c.m3) * d.z);
    for (var z = 0u; z < scatCount; z++) {
      let g = airV4(phaseBase + z * AIR_PHASE_WORDS + 8u);
      lum += coarseShare * airNodeSca(node, z) * (df0 + 3.0 * g * dfl);
    }
    lum = max(lum, vec4f(0.0));
  }
  return AirLocalSample(lum, thin);
}
