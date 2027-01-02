// #import ../../../../core/physics/light/gas/airglow.wgsl
fn airGlowResponse(shell: u32, modes: u32, pKm: vec3f, radiusKm: f32, shellKm: f32, zKm: f32, widthKm: f32) -> f32 {
  let gamma = airWord(shell + AIR_SHELL_LIGHT + 3u);
  let chemistry = airV4(shell + AIR_SHELL_CHEMISTRY);
  let scaleKm = chemistry.x;
  let radius = length(pKm);
  let heightKm = radius - radiusKm - shellKm;
  let up = pKm / radius;
  var totalKm = 0.0;
  for (var i = 0u; i < modes; i++) {
    let mode = shell + AIR_SHELL_WORDS + i * AIR_MODE_WORDS;
    let horizontalKm = glowHorizontalKm(radiusKm, dot(up, airV3(mode)));
    let phase = airV4(mode + AIR_MODE_PHASE);
    let phaseRad = glowPhaseRad(horizontalKm, heightKm, phase.x, phase.y, phase.w);
    let envelope = airWeatherNoise(pKm / phase.z, airU32(mode + 3u));
    totalKm += glowModeKm(heightKm, scaleKm, airWord(mode + AIR_MODE_AMPLITUDE), airWord(mode + AIR_MODE_AMPLITUDE + 1u), phaseRad, envelope);
  }
  let liftKm = glowDisplacementKm(totalKm, scaleKm);
  let density = glowDensity(liftKm, scaleKm, gamma);
  let species = glowSpecies(liftKm, scaleKm, gamma, zKm - shellKm, widthKm);
  return glowRatio(density, species, chemistry.y, chemistry.z, chemistry.w);
}

// source: planet-air.md section 13, five airglow shells in rationalized km coordinates.
fn airGlowAlong(base: u32, oKm: vec3f, d: vec3f, beginKm: f32, limitKm: f32) -> vec4f {
  let count = airHeadU32(base, AIR_H_SHELL_COUNT);
  if (count == 0u) {
    return vec4f(0.0);
  }
  let r = airHead(base, AIR_H_RADIUS_KM);
  let shOff = base + airHeadU32(base, AIR_H_OFF_SHELLS);
  let h0 = airAlt(oKm, r);
  let b = dot(oKm, d) + r * d.z;
  let highKm = max(airAlt(oKm + d * beginKm, r), airAlt(oKm + d * limitKm, r));
  var g = vec3f(0.0);
  var so = shOff + 12u;
  for (var sIdx = 0u; sIdx < count; sIdx++) {
    let modes = airU32(so + AIR_SHELL_WAVES);
    let zShell = airWord(so + 0u);
    let loKm = airWord(so + 1u);
    let hiKm = airWord(so + 2u);
    let up = airWord(so + 3u);
    let col = airV3(so + AIR_SHELL_LIGHT);
    var w = 0.0;
    let layers = select(13u, 0u, highKm < zShell - 2.6 * loKm);
    for (var i = 0u; i < layers; i++) {
      let x = (f32(i) + 0.5) / 13.0 * 5.2 - 2.6;
      let h = select(hiKm, loKm, x < 0.0);
      let z = zShell + x * h;
      let dz = 5.2 / 13.0 * h;
      let k = exp(-0.5 * x * x);
      let zInner = z - 0.5 * dz;
      let zOuter = z + 0.5 * dz;
      let dOuter = (h0 - zOuter) * (2.0 * r + h0 + zOuter);
      let qOuter = b * b - dOuter;
      if (qOuter <= 0.0) { continue; }
      let sOuter = sqrt(qOuter);
      let dInner = (h0 - zInner) * (2.0 * r + h0 + zInner);
      let sInner = sqrt(max(0.0, b * b - dInner));
      for (var leg = 0u; leg < 2u; leg++) {
        let t0 = max(beginKm, select(-b + sInner, -b - sOuter, leg == 0u));
        let t1 = min(limitKm, select(-b + sOuter, -b - sInner, leg == 0u));
        if (t1 <= t0) { continue; }
        let tm = 0.5 * (t0 + t1);
        let p = vec3f(oKm.x + d.x * tm, oKm.y + d.y * tm, oKm.z + r + d.z * tm);
        let wave = airGlowResponse(so, modes, p, r, zShell, z, h);
        w += k * (t1 - t0) * wave;
      }
    }
    so += AIR_SHELL_WORDS + modes * AIR_MODE_WORDS;
    let scale = (w / (1.2533 * (loKm + hiKm))) * up;
    g += scale * col;
  }
  let y = rec709_luma(g);
  let mn = min(g.x, min(g.y, g.z));
  if (mn < 0.0) {
    let k = y / max(y - mn, 1e-12);
    g = vec3f(y) + (g - vec3f(y)) * k;
  }
  var bands = vec4f(0.0);
  for (var band = 0u; band < 4u; band++) {
    let po = shOff + band * 3u;
    let val = airWord(po) * g.x + airWord(po + 1u) * g.y + airWord(po + 2u) * g.z;
    if (band == 0u) { bands.x = val; }
    else if (band == 1u) { bands.y = val; }
    else if (band == 2u) { bands.z = val; }
    else { bands.w = val; }
  }
  return bands;
}
