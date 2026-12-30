// #import ./suspension.wgsl
// #import ./lamps.wgsl
// #import ./caustics.wgsl
// #import ./bodies.wgsl
// #import ./media.wgsl
// #import ./water-field.wgsl

struct ClrTransport {
  radiance: vec3f,
  transmission: vec3f,
  opticalDepth: vec3f,
  steps: u32,
  overlap: u32,
}

fn clr_transport(orig: vec3f, dir: vec3f, upDir: vec3f, lastM: f32, evDist: f32,
    openMed: u32, openVol: u32, bounce: u32, jit: f32, initial: ClrTransport) -> ClrTransport {
  var rayRad = initial.radiance;
  var trans = initial.transmission;
  var pxOptDepth = initial.opticalDepth;
  var pxVolSteps = initial.steps;
  var pxMaxOverlap = initial.overlap;
  let segLen = evDist - lastM;
  var needsMarch = false;
  var useJitter = false;
  var overlapCount = 0u;
  for (var mi = 0u; mi < clear_cfg.clearMedCount; mi++) {
    if ((openMed & (1u << mi)) == 0u) { continue; }
    overlapCount += 1u;
    let mOff = clr_meds_off() + mi * 8u;
    let tagBits = bitcast<u32>(prim_data[mOff + 5u].w);
    let hasDens = (tagBits & 16u) != 0u;
    let hasCaus = ((tagBits >> 8u) & 0xfu) > 0u || clr_caustic_net_off() != 0u;
    let hasLf = clr_field_for(i32(mi));
    let hasScat = clear_cfg.lampCount > 0u && any(prim_data[mOff + 3u].xyz + prim_data[mOff + 4u].xyz > vec3f(0.0));
    if (bitcast<u32>(prim_data[mOff + 3u].w) != 0u || hasDens || hasCaus || hasScat || hasLf) { needsMarch = true; }
    if (hasCaus || hasScat || hasLf || (hasDens && prim_data[mOff + 7u].w > 0.0)) { useJitter = true; }
  }
  for (var vi = 0u; vi < clear_cfg.lightVolCount; vi++) {
    if ((openVol & (1u << vi)) == 0u) { continue; }
    overlapCount += 1u;
    if (clear_cfg.lampCount > 0u && clear_cfg.clearSurfCount > 0u && any(prim_data[clr_lvols_off() + vi * 6u + 5u].xyz > vec3f(0.0))) {
      needsMarch = true;
      useJitter = true;
    }
  }
  pxMaxOverlap = max(pxMaxOverlap, overlapCount);

  if (!needsMarch) {
    let midPt = orig + dir * (0.5 * (lastM + evDist));
    var totJ = vec3f(0.0);
    var totK = vec3f(0.0);
    for (var vi = 0u; vi < clear_cfg.lightVolCount; vi++) {
      if ((openVol & (1u << vi)) == 0u) { continue; }
      let vOff = clr_lvols_off() + vi * 6u;
      let v0 = prim_data[vOff];
      let v3 = prim_data[vOff + 3u];
      let v4 = prim_data[vOff + 4u];
      let v5 = prim_data[vOff + 5u];
      totJ += v3.xyz;
      totK += v4.xyz;
      if (any(v5.xyz > vec3f(0.0)) && clear_cfg.lampCount > 0u) {
        let selfE = bitcast<u32>(v3.w);
        for (var li = 0u; li < clear_cfg.lampCount; li++) {
          let lamp = clr_lamp(li, midPt, vec3f(0.0));
          if (all(lamp.flux == vec3f(0.0))) { continue; }
          if (selfE != 0u && lamp.emitterId == selfE) { continue; }
          let toL = lamp.direction;
          let flux = lamp.flux;
          totJ += v5.xyz * flux * phase_cs(clamp(dot(dir, toL), -1.0, 1.0), v0.w);
        }
      }
    }
    for (var mi = 0u; mi < clear_cfg.clearMedCount; mi++) {
      if ((openMed & (1u << mi)) == 0u) { continue; }
      let mOff = clr_meds_off() + mi * 8u;
      let sigS = prim_data[mOff + 3u].xyz + prim_data[mOff + 4u].xyz;
      totJ += prim_data[mOff + 5u].xyz + (prim_data[mOff + 6u].xyz * sigS) / (4.0 * CLR_PI);
      totK += prim_data[mOff + 2u].xyz + sigS;
    }
    rayRad += trans * totJ * clr_eff_vec(totK, segLen);
    trans *= exp(-min(vec3f(80.0), totK * segLen));
    pxOptDepth += totK * segLen;
    pxVolSteps += 1u;
    atomicAdd(&work_stats[3], 1u);
  } else {
    let maxSt = select(8u, select(24u, 20u, useJitter), bounce == 0u);
    let steps = clamp(u32(ceil(segLen * 1.25)), select(12u, 4u, useJitter), maxSt);
    let usePow = segLen > 24.0 && useJitter;
    for (var st = 0u; st < steps; st++) {
      if (all(trans < vec3f(1e-4))) { break; }
      let u0 = f32(st) / f32(steps);
      let u1 = f32(st + 1u) / f32(steps);
      let sStart = select(lastM + segLen * u0, lastM + segLen * pow(u0, 1.55), usePow);
      let sStop = select(lastM + segLen * u1, lastM + segLen * pow(u1, 1.55), usePow);
      let stepLen = sStop - sStart;
      let frac = fract(jit + f32(st) * 0.6180339);
      let midM = select(0.5 * (sStart + sStop), sStart + (0.15 + 0.7 * frac) * stepLen, useJitter);
      let p = orig + dir * midM;
      var stepJ = vec3f(0.0);
      var stepK = vec3f(0.0);
      for (var vi = 0u; vi < clear_cfg.lightVolCount; vi++) {
        if ((openVol & (1u << vi)) == 0u) { continue; }
        let vOff = clr_lvols_off() + vi * 6u;
        let v0 = prim_data[vOff];
        let v3 = prim_data[vOff + 3u];
        let v4 = prim_data[vOff + 4u];
        let v5 = prim_data[vOff + 5u];
        stepJ += v3.xyz;
        stepK += v4.xyz;
        if (any(v5.xyz > vec3f(0.0))) {
          let selfE = bitcast<u32>(v3.w);
          for (var li = 0u; li < clear_cfg.lampCount; li++) {
            let lamp = clr_lamp(li, p, vec3f(0.0));
            if (all(lamp.flux == vec3f(0.0))) { continue; }
            if (selfE != 0u && lamp.emitterId == selfE) { continue; }
            let toL = lamp.direction;
            let flux = lamp.flux;
            let dL = lamp.distanceM;
            let sh = clr_shadow_trans(p, toL, dL);
            stepJ += v5.xyz * flux * sh * phase_cs(clamp(dot(dir, toL), -1.0, 1.0), v0.w);
          }
        }
      }
      for (var mi = 0u; mi < clear_cfg.clearMedCount; mi++) {
        if ((openMed & (1u << mi)) == 0u) { continue; }
        let mOff = clr_meds_off() + mi * 8u;
        let p0 = prim_data[mOff];
        let p1 = prim_data[mOff + 1u];
        let p2 = prim_data[mOff + 2u];
        let p3 = prim_data[mOff + 3u];
        let p4 = prim_data[mOff + 4u];
        let p5 = prim_data[mOff + 5u];
        let p6 = prim_data[mOff + 6u];
        let rho = clr_med_density(mOff, p, upDir);
        let isLiq = p1.w > 1.02;
        let lfOff = clr_light_field_off();
        let useLf = clr_field_for(i32(mi));
        let grain = clr_particle_density(bitcast<u32>(p3.w), orig, dir, sStart, sStop);
        var turnScale = vec3f(1.0);
        if (useLf) {
          let wide = prim_data[lfOff + 4u].xyz;
          let dust = min(wide, prim_data[lfOff + 7u].xyz);
          let molecular = prim_data[lfOff + 8u].xyz;
          let excess = dust * (grain - 1.0);
          turnScale += excess / max(dust + molecular, vec3f(1e-30));
          stepK += (wide + excess) * rho;
          stepJ += p5.xyz * rho + clr_field_inscatter(p, -dir) * turnScale * rho;
        } else {
          var ambFade = vec3f(1.0);
          if (isLiq && (bitcast<u32>(p5.w) & 0xfu) == 0u) {
            let dW = max(0.0, p0.w - dot(p, p0.xyz));
            ambFade = exp(-min(vec3f(60.0), (p2.xyz + p3.xyz + p4.xyz) * dW));
          }
          let sigSAll = (grain * p3.xyz + p4.xyz) * rho;
          stepK += p2.xyz * rho + sigSAll;
          stepJ += p5.xyz * rho + (p6.xyz * ambFade * sigSAll) / (4.0 * CLR_PI);
        }
        let sigS = (grain * p3.xyz + p4.xyz) * rho;
        if (useLf || any(sigS > vec3f(0.0))) {
          let selfE = bitcast<u32>(p6.w);
          for (var li = 0u; li < clear_cfg.lampCount; li++) {
            let lamp = clr_medium_lamp(li, p, i32(mi), rho);
            if (all(lamp.flux == vec3f(0.0))) { continue; }
            if (selfE != 0u && lamp.emitterId == selfE) { continue; }
            let toL = lamp.direction;
            let flux = lamp.flux;
            let dL = lamp.distanceM;
            let isDir = lamp.directional;
            var sh = clr_shadow_trans(p, toL, dL);
            if (isLiq && isDir) {
              sh *= clr_water_sun_trans(mOff, p, toL, true, true);
            }
            let cosA = clamp(dot(dir, toL), -1.0, 1.0);
            var phVec = sigS * phase_cs(cosA, p2.w);
            if (useLf) { phVec = clr_field_turn(lfOff, cosA) * turnScale * rho; }
            else if (isLiq) { phVec = clr_liquid_phase(cosA, p4.xyz * rho, grain * p3.xyz * rho); }
            stepJ += phVec * flux * sh;
          }
        }
      }
      rayRad += trans * stepJ * clr_eff_vec(stepK, stepLen);
      trans *= exp(-min(vec3f(80.0), stepK * stepLen));
      pxOptDepth += stepK * stepLen;
      pxVolSteps += 1u;
      atomicAdd(&work_stats[3], 1u);
    }
  }
  return ClrTransport(rayRad, trans, pxOptDepth, pxVolSteps, pxMaxOverlap);
}
