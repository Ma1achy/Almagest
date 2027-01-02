// #import ./waves.wgsl
// #import ./sheets.wgsl
// #import ./distance-field.wgsl

struct ClrCragEval {
  normal: vec3f,
  shade: f32,
  secondaryShare: f32,
}

struct ClrSurfaceHit {
  hit: u32,
  distanceM: f32,
  frontFace: u32,
  chordM: f32,
  pointM: vec3f,
  foamCover: f32,
  normal: vec3f,
  slopeVar: f32,
  shade: f32,
  wetOverride: f32,
  secondaryShare: f32,
  veinShare: f32,
  alpha: f32,
}

fn clr_crag_height(amp: f32, scaleM: f32, seed: u32, p: vec3f) -> f32 {
  let s = max(0.02, scaleM);
  let n0 = clr_noise3(p / s, seed ^ 13u);
  let n1 = clr_noise3(p / (s * 0.47), seed ^ 37u);
  let n2 = clr_noise3(p / (s * 0.21), seed ^ 79u);
  let n3 = clr_noise3(p / (s * 0.095), seed ^ 127u);
  let r0 = 1.0 - abs(n0) * 1.85;
  let r1 = 1.0 - abs(n1) * 1.75;
  let strata = 0.12 * sin(p.y / (s * 0.36) + 2.1 * n0);
  return amp * (0.46 * (0.62 * r0 + 0.38 * n0) + 0.26 * (0.55 * r1 + 0.45 * n1) + 0.16 * n2 + 0.08 * n3 + strata);
}

fn clr_crag_eval(amp: f32, scaleM: f32, colVar: f32, seed: u32, p: vec3f, baseN: vec3f) -> ClrCragEval {
  let s = max(0.02, scaleM);
  let eps = max(0.005, s * 0.045);
  let h0 = clr_crag_height(amp, scaleM, seed, p);
  let gx = (clr_crag_height(amp, scaleM, seed, p + vec3f(eps, 0.0, 0.0)) - h0) / eps;
  let gy = (clr_crag_height(amp, scaleM, seed, p + vec3f(0.0, eps, 0.0)) - h0) / eps;
  let gz = (clr_crag_height(amp, scaleM, seed, p + vec3f(0.0, 0.0, eps)) - h0) / eps;
  let gVec = vec3f(gx, gy, gz);
  let nrm = normalize(baseN - (gVec - baseN * dot(gVec, baseN)));
  let n0 = clr_noise3(p / s, seed ^ 13u);
  let n1 = clr_noise3(p / (s * 0.47), seed ^ 37u);
  let n2 = clr_noise3(p / (s * 0.21), seed ^ 79u);
  let relH = h0 / max(1e-4, abs(amp));
  let cavity = clr_smooth01(-0.55, 0.42, relH);
  let shade = clamp(0.42 + 0.72 * cavity + colVar * (0.48 * n1 + 0.42 * n2), 0.18, 1.48);
  let sec = clr_smooth01(0.08, 0.56, 0.42 + 0.75 * n0 + 0.45 * n1);
  return ClrCragEval(nrm, shade, sec);
}

fn clr_make_wave_hit(waveIdx: u32, orig: vec3f, dir: vec3f, tHit: f32, p0: vec4f, uAxis: vec3f, vAxis: vec3f, baseN: vec3f, halfU: f32, halfV: f32, denom: f32, pxAng: f32, thickM: f32) -> ClrSurfaceHit {
  var noneHit: ClrSurfaceHit;
  noneHit.hit = 0u;
  let hitPt = orig + dir * tHit;
  let relH = hitPt - p0.xyz;
  let uH = dot(relH, uAxis);
  let vH = dot(relH, vAxis);
  if (abs(uH) > halfU || abs(vH) > halfV) { return noneHit; }
  let fp = max(0.004, tHit * pxAng / max(0.12, abs(denom)));
  let ws = clr_wave_eval(waveIdx, uH, vH, fp);
  let ngRaw = normalize(baseN - uAxis * ws.slopeU - vAxis * ws.slopeV);
  let front = denom < 0.0;
  var nFace = select(-ngRaw, ngRaw, front);
  let facing = -dot(dir, nFace);
  if (facing < 0.03) {
    nFace = normalize(nFace - dir * (0.03 - facing));
  }
  let sVar = select(prim_data[clr_waves_off() + waveIdx * 27u].y + ws.slopeVarAdd, ws.slopeVarAdd, waveIdx == 0u && clr_wave_page_count() > 0u);
  return ClrSurfaceHit(1u, tHit, select(0u, 1u, front), thickM, hitPt, ws.foamCover, nFace, sVar, 1.0, -1.0, 0.0, 0.0, 1.0);
}

fn clr_hit_clear_surface(surfIdx: u32, orig: vec3f, dir: vec3f, pxAng: f32, maxDistM: f32, pickFar: bool) -> ClrSurfaceHit {
  var noneHit: ClrSurfaceHit;
  noneHit.hit = 0u;
  let sOff = clr_surfs_off() + surfIdx * 8u;
  let p0 = prim_data[sOff];
  let p1 = prim_data[sOff + 1u];
  let p2 = prim_data[sOff + 2u];
  let p3 = prim_data[sOff + 3u];
  let p4 = prim_data[sOff + 4u];
  let p5 = prim_data[sOff + 5u];
  let p6 = prim_data[sOff + 6u];
  let tagBits = bitcast<u32>(p5.w);
  let shapeType = tagBits & 0xfu;
  let maskMode = (tagBits >> 4u) & 0xfu;
  let hasRelief = (tagBits & 256u) != 0u;
  let hasCap = (tagBits & 512u) != 0u;
  let waveSlot = (tagBits >> 16u) & 0xffu;
  let matIdx = bitcast<u32>(p6.w);
  let m0 = mat_data[matIdx * 8u];

  if (shapeType == 1u) {
    if (pickFar) { return noneHit; }
    let t = clr_tri_hit(orig, dir, p0.xyz, p1.xyz, p2.xyz);
    if (t <= CLR_EPS || t > maxDistM) { return noneHit; }
    let ng = normalize(cross(p1.xyz - p0.xyz, p2.xyz - p0.xyz));
    let front = dot(dir, ng) < 0.0;
    return ClrSurfaceHit(1u, t, select(0u, 1u, front), m0.z, orig + dir * t, 0.0, select(-ng, ng, front), 0.0, 1.0, -1.0, 0.0, 0.0, 1.0);
  }

  if (shapeType == 0u) {
    if (pickFar) { return noneHit; }
    let uAxis = p1.xyz;
    let vAxis = p2.xyz;
    let baseN = normalize(cross(uAxis, vAxis));
    let denom = dot(dir, baseN);
    let halfU = p0.w;
    let halfV = p1.w;

    if (waveSlot > 0u || hasRelief) {
      let waveIdx = waveSlot - 1u;
      let oRel = orig - p0.xyz;
      let oH = dot(oRel, baseN);
      if (waveSlot > 0u && abs(denom) > 1e-6) {
        let tMean = -oH / denom;
        if (tMean > CLR_EPS && tMean <= maxDistM && (tMean * pxAng / max(0.08, abs(denom))) > 3.5) {
          return clr_make_wave_hit(waveIdx, orig, dir, tMean, p0, uAxis, vAxis, baseN, halfU, halfV, denom, pxAng, m0.z);
        }
      }
      var boundAmp = 0.02;
      if (waveSlot > 0u) {
        if (waveIdx == 0u && clr_wave_page_count() > 0u) {
          boundAmp = clr_wave_page_max_amp();
        } else {
          boundAmp = prim_data[clr_waves_off() + waveIdx * 27u + 1u].w;
        }
      } else {
        boundAmp = abs(p3.z) * 1.4 + abs(p4.x) * 1.4 + 0.08 + abs(p3.x) * halfU + abs(p3.y) * halfV;
      }
      var tLo = CLR_EPS;
      var tHi = maxDistM;
      if (abs(denom) > 1e-6) {
        let ta = (-boundAmp - oH) / denom;
        let tb = (boundAmp - oH) / denom;
        tLo = max(tLo, min(ta, tb));
        tHi = min(tHi, max(ta, tb));
      } else if (abs(oH) > boundAmp) {
        return noneHit;
      }
      if (tLo >= tHi) { return noneHit; }
      let rSeed = bitcast<u32>(p5.z);
      var tPrev = tLo;
      let rel0 = (orig + dir * tPrev) - p0.xyz;
      var gPrev = dot(rel0, baseN) - clr_surf_height(waveSlot, p3, p4, rSeed, dot(rel0, uAxis), dot(rel0, vAxis), max(0.004, tPrev * pxAng));
      let side = select(-1.0, 1.0, gPrev >= 0.0);
      for (var st = 0u; st < 72u; st++) {
        let stepScale = select(0.45, 0.85, waveSlot > 0u);
        let maxStep = select(0.55, 0.85, waveSlot > 0u) + 0.028 * tPrev;
        let stepM = clamp(abs(gPrev) * stepScale / (abs(denom) + 0.55), 0.012 + tPrev * pxAng * 1.2, maxStep);
        let tNext = min(tHi, tPrev + stepM);
        let relN = (orig + dir * tNext) - p0.xyz;
        let gNext = dot(relN, baseN) - clr_surf_height(waveSlot, p3, p4, rSeed, dot(relN, uAxis), dot(relN, vAxis), max(0.004, tNext * pxAng));
        if (gNext * side <= 0.0) {
          var a = tPrev;
          var b = tNext;
          var fa = gPrev;
          var fb = gNext;
          for (var rf = 0u; rf < 6u; rf++) {
            let frac = clamp(fa / select(1.0, fa - fb, abs(fa - fb) > 1e-12), 0.05, 0.95);
            let mid = a + (b - a) * frac;
            let relM = (orig + dir * mid) - p0.xyz;
            let fm = dot(relM, baseN) - clr_surf_height(waveSlot, p3, p4, rSeed, dot(relM, uAxis), dot(relM, vAxis), max(0.004, mid * pxAng));
            if (fm * side <= 0.0) { b = mid; fb = fm; } else { a = mid; fa = fm; }
          }
          let tHit = 0.5 * (a + b);
          if (waveSlot > 0u) {
            return clr_make_wave_hit(waveIdx, orig, dir, tHit, p0, uAxis, vAxis, baseN, halfU, halfV, denom, pxAng, m0.z);
          }
          let hitPt = orig + dir * tHit;
          let relH = hitPt - p0.xyz;
          let uH = dot(relH, uAxis);
          let vH = dot(relH, vAxis);
          if (abs(uH) > halfU || abs(vH) > halfV) { return noneHit; }
          let fp = max(0.004, tHit * pxAng / max(0.12, abs(denom)));
          let rs = clr_relief_eval(p3, p4, rSeed, uH, vH, fp);
          var suR = rs.slopeU;
          var svR = rs.slopeV;
          var hR = rs.heightM;
          if (p4.x > 0.0 && clr_ripple_tile_off() != 0u) {
            let rEps = max(0.01, min(0.04, 0.5 * fp + 0.01));
            let r0 = clr_ripple_height(uH, vH);
            hR += r0;
            suR += (clr_ripple_height(uH + rEps, vH) - r0) / rEps;
            svR += (clr_ripple_height(uH, vH + rEps) - r0) / rEps;
          }
          let ng = normalize(baseN - uAxis * suR - vAxis * svR);
          let front = dot(dir, ng) < 0.0;
          var wetOv = -1.0;
          if (p5.x > 0.0) {
            let hAbove = hR - p5.y;
            wetOv = select(1.0 - clr_smooth01(0.0, p5.x, hAbove), 1.0, hAbove <= 0.0);
          }
          return ClrSurfaceHit(1u, tHit, select(0u, 1u, front), m0.z, hitPt, 0.0, select(-ng, ng, front), 0.0, rs.shade, wetOv, rs.secondaryShare, 0.0, 1.0);
        }
        if (tNext >= tHi) { break; }
        tPrev = tNext;
        gPrev = gNext;
      }
      if (waveSlot > 0u && abs(denom) > 1e-6) {
        let tMean = -oH / denom;
        if (tMean > CLR_EPS && tMean <= maxDistM) {
          return clr_make_wave_hit(waveIdx, orig, dir, tMean, p0, uAxis, vAxis, baseN, halfU, halfV, denom, pxAng, m0.z);
        }
      }
      return noneHit;
    }

    if (abs(denom) < 1e-10) { return noneHit; }
    let t = dot(p0.xyz - orig, baseN) / denom;
    if (t <= CLR_EPS || t > maxDistM) { return noneHit; }
    let hitPt = orig + dir * t;
    let rel = hitPt - p0.xyz;
    let u = dot(rel, uAxis);
    let v = dot(rel, vAxis);
    if (abs(u) > halfU || abs(v) > halfV) { return noneHit; }
    let mk = clr_surface_mask(maskMode, p3, u / halfU, v / halfV);
    if (mk.x <= 0.01) { return noneHit; }
    let front = denom < 0.0;
    return ClrSurfaceHit(1u, t, select(0u, 1u, front), m0.z, hitPt, 0.0, select(-baseN, baseN, front), 0.0, 1.0, -1.0, 0.0, mk.y, mk.x);
  }

  if (shapeType == 2u) {
    if (hasRelief && p3.x > 0.0) {
      if (pickFar) { return noneHit; }
      let cSeed = bitcast<u32>(p5.z);
      let boundR = p0.w + p3.x * 1.45;
      let spC = clr_sphere_span(orig, dir, p0.xyz, boundR);
      if (!(spC.y > spC.x)) { return noneHit; }
      let tLo = max(CLR_EPS, spC.x);
      let tHi = min(maxDistM, spC.y);
      if (tLo >= tHi) { return noneHit; }
      var tPrev = tLo;
      let pt0 = orig + dir * tPrev;
      var fPrev = clr_len(pt0 - p0.xyz) - (p0.w + clr_crag_height(p3.x, p3.y, cSeed, pt0));
      if (fPrev <= 0.0) {
        let nBase = normalize(pt0 - p0.xyz);
        let ev = clr_crag_eval(p3.x, p3.y, p3.z, cSeed, pt0, nBase);
        let nOut = vec3f(ev.normal);
        let front = dot(dir, nOut) < 0.0;
        return ClrSurfaceHit(1u, tPrev, select(0u, 1u, front), max(0.0, tHi - tPrev), pt0, 0.0, select(-nOut, nOut, front), 0.0, ev.shade, -1.0, ev.secondaryShare, 0.0, 1.0);
      }
      for (var st = 0u; st < 32u; st++) {
        let stepM = clamp(abs(fPrev) * 0.62, max(0.012, p3.y * 0.04), boundR * 0.22);
        let tNext = min(tHi, tPrev + stepM);
        let ptN = orig + dir * tNext;
        let fNext = clr_len(ptN - p0.xyz) - (p0.w + clr_crag_height(p3.x, p3.y, cSeed, ptN));
        if (fNext <= 0.0) {
          var a = tPrev;
          var b = tNext;
          var fa = fPrev;
          var fb = fNext;
          for (var rf = 0u; rf < 5u; rf++) {
            let frac = clamp(fa / select(1.0, fa - fb, abs(fa - fb) > 1e-12), 0.05, 0.95);
            let mid = a + (b - a) * frac;
            let ptM = orig + dir * mid;
            let fm = clr_len(ptM - p0.xyz) - (p0.w + clr_crag_height(p3.x, p3.y, cSeed, ptM));
            if (fm <= 0.0) { b = mid; fb = fm; } else { a = mid; fa = fm; }
          }
          let tHit = 0.5 * (a + b);
          let ptH = orig + dir * tHit;
          let nBase = normalize(ptH - p0.xyz);
          let ev = clr_crag_eval(p3.x, p3.y, p3.z, cSeed, ptH, nBase);
          let nOut = vec3f(ev.normal);
          let front = dot(dir, nOut) < 0.0;
          return ClrSurfaceHit(1u, tHit, select(0u, 1u, front), max(0.0, tHi - tHit), ptH, 0.0, select(-nOut, nOut, front), 0.0, ev.shade, -1.0, ev.secondaryShare, 0.0, 1.0);
        }
        if (tNext >= tHi) { break; }
        tPrev = tNext;
        fPrev = fNext;
      }
      return noneHit;
    }

    let span = clr_sphere_span(orig, dir, p0.xyz, p0.w);
    if (!(span.y > span.x)) { return noneHit; }
    let t = select(span.x, span.y, pickFar);
    if (t <= CLR_EPS || t > maxDistM) { return noneHit; }
    let hitPt = orig + dir * t;
    let nOut = normalize(hitPt - p0.xyz);
    if (hasCap) {
      let cDot = dot(nOut, p1.xyz);
      if (cDot < p1.w || cDot > p2.x) { return noneHit; }
    }
    let front = dot(dir, nOut) < 0.0;
    let chord = select(max(0.0, span.y - max(0.0, span.x)), p2.w, p2.w > 0.0);
    return ClrSurfaceHit(1u, t, select(0u, 1u, front), chord, hitPt, 0.0, select(-nOut, nOut, front), 0.0, 1.0, -1.0, 0.0, 0.0, 1.0);
  }

  if (shapeType == 3u) {
    if (pickFar) { return noneHit; }
    let axis = p1.xyz;
    let uAxis = clr_ortho_u(axis);
    let vAxis = normalize(cross(axis, uAxis));
    let relO = orig - p0.xyz;
    let ox = dot(relO, uAxis);
    let oy = dot(relO, vAxis);
    let oz = dot(relO, axis);
    let dx = dot(dir, uAxis);
    let dy = dot(dir, vAxis);
    let dz = dot(dir, axis);
    let r0 = p2.w;
    let r1 = p1.w;
    let slope = (r1 - r0) / max(1e-6, p0.w);
    let a = dx * dx + dy * dy - slope * slope * dz * dz;
    let b = ox * dx + oy * dy - (r0 + slope * oz) * slope * dz;
    let c = ox * ox + oy * oy - (r0 + slope * oz) * (r0 + slope * oz);
    let disc = b * b - a * c;
    if (disc < 0.0 || abs(a) < 1e-12) { return noneHit; }
    let root = sqrt(disc);
    let t0 = (-b - root) / a;
    let t1 = (-b + root) / a;
    let t = select(t1, t0, t0 > CLR_EPS);
    if (t <= CLR_EPS || t > maxDistM) { return noneHit; }
    let zHit = oz + dz * t;
    if (zHit < 0.0 || zHit > p0.w) { return noneHit; }
    let rAt = max(1e-5, r0 + slope * zHit);
    let radDir = normalize(uAxis * ((ox + dx * t) / rAt) + vAxis * ((oy + dy * t) / rAt));
    var nOut = normalize(radDir - axis * slope);
    let hitPt = orig + dir * t;
    var shVal = 1.0;
    var secVal = 0.0;
    if (hasRelief && p3.x > 0.0) {
      let ev = clr_crag_eval(p3.x, p3.y, p3.z, bitcast<u32>(p5.z), hitPt, nOut);
      nOut = vec3f(ev.normal);
      shVal = ev.shade;
      secVal = ev.secondaryShare;
    }
    let front = dot(dir, nOut) < 0.0;
    return ClrSurfaceHit(1u, t, select(0u, 1u, front), max(0.0, t1 - max(0.0, t0)), hitPt, 0.0, select(-nOut, nOut, front), 0.0, shVal, -1.0, secVal, 0.0, 1.0);
  }

  let right = p2.xyz;
  let fwd = normalize(cross(right, p3.xyz));
  let up = normalize(cross(fwd, right));
  let relO = orig - p0.xyz;
  let lo = vec3f(dot(relO, right), dot(relO, up), dot(relO, fwd));
  let ld = vec3f(dot(dir, right), dot(dir, up), dot(dir, fwd));
  let span = clr_box_span(lo, ld, -p1.xyz, p1.xyz);
  if (!(span.y > span.x)) { return noneHit; }
  let t = select(span.x, span.y, pickFar);
  if (t <= CLR_EPS || t > maxDistM) { return noneHit; }
  let lp = lo + ld * t;
  var bestAxis = 0u;
  var bestErr = 1e30;
  var bestSign = 1.0;
  for (var k = 0u; k < 3u; k++) {
    let ep = abs(lp[k] - p1[k]);
    if (ep < bestErr) { bestErr = ep; bestAxis = k; bestSign = 1.0; }
    let en = abs(lp[k] + p1[k]);
    if (en < bestErr) { bestErr = en; bestAxis = k; bestSign = -1.0; }
  }
  var nOut = right * bestSign;
  if (bestAxis == 1u) { nOut = up * bestSign; }
  else if (bestAxis == 2u) { nOut = fwd * bestSign; }
  let front = dot(dir, nOut) < 0.0;
  return ClrSurfaceHit(1u, t, select(0u, 1u, front), max(0.0, span.y - max(0.0, span.x)), orig + dir * t, 0.0, select(-nOut, nOut, front), 0.0, 1.0, -1.0, 0.0, 0.0, 1.0);
}

fn clr_shadow_trans(orig: vec3f, toLight: vec3f, maxDistM: f32) -> vec3f {
  var tr = clr_shadow_sdf_bricks(orig, toLight, maxDistM);
  if (all(tr < vec3f(1e-4))) { return vec3f(0.0); }
  let wls = clr_wls();
  for (var i = 0u; i < clear_cfg.clearSurfCount; i++) {
    let sOff = clr_surfs_off() + i * 8u;
    let matIdx = bitcast<u32>(prim_data[sOff + 6u].w);
    let m0 = mat_data[matIdx * 8u];
    let m1 = mat_data[matIdx * 8u + 1u];
    let m2 = mat_data[matIdx * 8u + 2u];
    let flags = bitcast<u32>(m2.w);
    if ((flags & 2u) != 0u) { continue; }
    let hit = clr_hit_clear_surface(i, orig, toLight, 0.01, maxDistM, false);
    if (hit.hit == 0u || hit.distanceM <= 2.0 * CLR_EPS || hit.distanceM >= maxDistM) { continue; }
    if (clr_is_pure_slab(matIdx)) {
      let cosI = clamp(abs(dot(toLight, hit.normal)), 0.05, 1.0);
      let m3 = mat_data[matIdx * 8u + 3u];
      let m4 = mat_data[matIdx * 8u + 4u];
      let m5 = mat_data[matIdx * 8u + 5u];
      let m6 = mat_data[matIdx * 8u + 6u];
      let slab = clr_slab_eval(cosI, 1.0, m0.x, select(0.0, m0.z, clr_has_pass(CLR_BIT_THICK)), m1.xyz,
        clr_has_pass(CLR_BIT_FILM) && (flags & 4u) != 0u, m3.w, m4.w, m5.w, m6.xyz, wls);
      tr *= slab.transmittance;
    } else if (clr_is_thin_sheet(matIdx)) {
      var kmT = vec3f(0.0);
      if (clr_has_pass(CLR_BIT_TWOSIDE)) {
        if ((flags & 8u) != 0u) {
          kmT = mat_data[matIdx * 8u + 7u].xyz;
        } else {
          let km = clr_km_back_and_through(m1.xyz, m2.xyz, m0.z);
          kmT = km.back;
        }
      }
      tr *= vec3f(1.0 - hit.alpha) + hit.alpha * kmT;
    } else {
      tr *= vec3f(1.0 - hit.alpha);
    }
    if (all(tr < vec3f(1e-4))) { return vec3f(0.0); }
  }
  return tr;
}
