// source: planet-air view.rs, RK2 refracted ray per band for dispersed limb-darkened star discs.
fn airBentBand(base: u32, z0M: f32, a0: f32, band: u32) -> vec3f {
  let airOff = base + airHeadU32(base, AIR_H_OFF_AIR);
  let r0M = airHead(base, AIR_H_RADIUS_KM) * 1e3;
  let topM = airHead(base, AIR_H_TOP_KM) * 1e3;
  let nz = airHeadU32(base, AIR_H_NZ);
  let extOff = base + airU32(airOff + 9u);
  let peakOff = base + airU32(airOff + 10u);
  let densOff = base + airU32(airOff + 12u);
  let hsOff = base + airU32(airOff + 13u);
  let n0 = airBand(airV4(base + AIR_H_REFR), band);
  var z = z0M;
  var a = a0;
  var t = 0.0;
  var t2 = 0.0;
  var turned = 0.0;
  for (var it = 0u; it < 2048u; it++) {
    if (t > 60.0 || (a < -0.5 && z < topM && z0M < 1.0)) {
      return vec3f(0.0, 0.0, 0.0);
    }
    let u = sqrt(min(max(z, 0.0) / topM, 1.0)) * f32(nz - 1u);
    let i = min(u32(u), nz - 2u);
    let f = u - f32(i);
    let hs = airWord(hsOff + i);
    let stepM = min(min(min(hs / max(abs(sin(a)), 1e-9), sqrt(2.0 * r0M * hs)), topM * 0.25) * 0.5, min(3000.0 + 0.03 * z, r0M * 0.02));
    let d1 = mix(airWord(densOff + i), airWord(densOff + i + 1u), f);
    let zA = topM * (f32(i) / f32(nz - 1u)) * (f32(i) / f32(nz - 1u));
    let zB = topM * (f32(i + 1u) / f32(nz - 1u)) * (f32(i + 1u) / f32(nz - 1u));
    let g1 = (airWord(densOff + i + 1u) - airWord(densOff + i)) / max(zB - zA, 1e-6);
    let r = r0M + z;
    let k1 = cos(a) * (1.0 / r + n0 * g1 / (1.0 + n0 * d1));
    let am = a + 0.5 * stepM * k1;
    let zm = z + 0.5 * stepM * sin(a);
    let um = sqrt(min(max(zm, 0.0) / topM, 1.0)) * f32(nz - 1u);
    let im = min(u32(um), nz - 2u);
    let fm = um - f32(im);
    let dm = mix(airWord(densOff + im), airWord(densOff + im + 1u), fm);
    let zAm = topM * (f32(im) / f32(nz - 1u)) * (f32(im) / f32(nz - 1u));
    let zBm = topM * (f32(im + 1u) / f32(nz - 1u)) * (f32(im + 1u) / f32(nz - 1u));
    let gm = (airWord(densOff + im + 1u) - airWord(densOff + im)) / max(zBm - zAm, 1e-6);
    let bm = n0 * gm / (1.0 + n0 * dm);
    a += stepM * cos(am) * (1.0 / (r0M + zm) + bm);
    turned -= stepM * cos(am) * bm;
    let zNext = z + stepM * sin(am);
    let un = sqrt(min(max(zNext, 0.0) / topM, 1.0)) * f32(nz - 1u);
    let iN = min(u32(un), nz - 2u);
    let fN = un - f32(iN);
    let e1 = mix(airWord(extOff + i * 4u + band), airWord(extOff + (i + 1u) * 4u + band), f);
    let e2 = mix(airWord(extOff + iN * 4u + band), airWord(extOff + (iN + 1u) * 4u + band), fN);
    let p1 = mix(airWord(peakOff + i * 4u + band), airWord(peakOff + (i + 1u) * 4u + band), f);
    let p2 = mix(airWord(peakOff + iN * 4u + band), airWord(peakOff + (iN + 1u) * 4u + band), fN);
    t += 0.5 * stepM * (e1 + e2);
    t2 += 0.5 * stepM * (p1 + p2);
    z = zNext;
    if (z < 0.0) {
      return vec3f(0.0, 0.0, 0.0);
    }
    if (z > topM) {
      return vec3f(1.0, turned, airEx(-t - t2));
    }
  }
  return vec3f(0.0, 0.0, 0.0);
}

fn airDiscs(base: u32, eyeKm: vec3f, ray: vec3f, cloudTr: f32, ta: vec4f) -> vec4f {
  let sunCount = airHeadU32(base, AIR_H_SUN_COUNT);
  let sunBase = base + airHeadU32(base, AIR_H_OFF_SUNS);
  let r = airHead(base, AIR_H_RADIUS_KM);
  let topM = airHead(base, AIR_H_TOP_KM) * 1e3;
  let hasSolved = airHeadU32(base, AIR_H_HAS_SOLVED) != 0u;
  let up = airUp(eyeKm, r);
  let hM = max(airAlt(eyeKm, r), 0.0) * 1e3;
  let el = asin(clamp(dot(up, ray), -1.0, 1.0));
  let flat = ray - up * dot(up, ray);
  let flatLen2 = dot(flat, flat);
  let lam = airV4(base + AIR_H_LAM);
  var res = vec4f(0.0);
  for (var i = 0u; i < sunCount; i++) {
    let sunOff = sunBase + i * AIR_SUN_WORDS;
    let sunD = airV3(sunOff);
    let radius = airWord(sunOff + 3u);
    let sunE = airV4(sunOff + 4u);
    if (radius <= 0.0 || dot(ray, sunD) <= 0.0) { continue; }
    let lateral = dot(cross(ray, sunD), up);
    if (abs(lateral) > radius) { continue; }
    if (dot(ray, sunD) < 0.996 && abs(el) > 0.12) { continue; }
    for (var b = 0u; b < 4u; b++) {
      var dirB = ray;
      var through = airBand(ta, b);
      if (hasSolved && hM < topM && flatLen2 > 0.0) {
        let bent = airBentBand(base, hM, el, b);
        if (bent.x <= 0.0) { continue; }
        let eb = el - bent.y;
        dirB = up * sin(eb) + normalize(flat) * cos(eb);
        through = bent.z;
      }
      let offset = cross(dirB, sunD);
      let r2 = dot(offset, offset) / (radius * radius);
      if (r2 < 1.0 && dot(dirB, sunD) > 0.0) {
        let dark = 0.93 - 0.55 * (airBand(lam, b) - 0.39) / 0.31;
        let intensity = (1.0 - dark + dark * sqrt(1.0 - r2)) / (1.0 - dark / 3.0);
        let addVal = cloudTr * through * airBand(sunE, b) * intensity / (AIR_PI * radius * radius);
        if (b == 0u) { res.x += addVal; }
        else if (b == 1u) { res.y += addVal; }
        else if (b == 2u) { res.z += addVal; }
        else { res.w += addVal; }
      }
    }
  }
  return res;
}
