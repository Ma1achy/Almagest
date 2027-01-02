// #import ./solid.wgsl
// #import ../../../core/physics/light/schlick.wgsl

fn clr_coating(hit: ClrSurfaceHit, sOff: u32, dir: vec3f, upDir: vec3f, curMed: i32, bounce: u32) -> ClrShade {
  var pxOptDepth = vec3f(0.0);
  let evDist = hit.distanceM;
  let wls = clr_wls();
  let sMeta = bitcast<u32>(prim_data[sOff + 5u].w);
  let matIdx = bitcast<u32>(prim_data[sOff + 6u].w);
  let m0 = mat_data[matIdx * 8u];
  let m1 = mat_data[matIdx * 8u + 1u];
  let m2 = mat_data[matIdx * 8u + 2u];
  let m3 = mat_data[matIdx * 8u + 3u];
  let m4 = mat_data[matIdx * 8u + 4u];
  let m5 = mat_data[matIdx * 8u + 5u];
  let m6 = mat_data[matIdx * 8u + 6u];
  let m7 = mat_data[matIdx * 8u + 7u];
  let mFlags = bitcast<u32>(m2.w);
  let hasFilm = clr_has_pass(CLR_BIT_FILM) && (mFlags & 4u) != 0u;
  let viewOut = -dir;
  let nrm = hit.normal;
  let cosV = clamp(dot(nrm, viewOut), 0.001, 1.0);
  let nIn = clr_med_index(curMed);

  let wetShare = select(select(0.0, m6.w, hasFilm), hit.wetOverride, hit.wetOverride >= 0.0);
  let filmIdx = m3.w;
  var baseAlb = m3.xyz;
  if ((sMeta & 1024u) != 0u && hit.secondaryShare > 0.0) {
    baseAlb = mix(baseAlb, prim_data[sOff + 6u].xyz, hit.secondaryShare);
  }
  baseAlb *= hit.shade;
  let effAlb = select(baseAlb, clr_wet_albedo(baseAlb, filmIdx, wetShare), clr_has_pass(CLR_BIT_FILM) && wetShare > 0.0);
  let effRough = select(m0.w, max(0.03, m0.w * (1.0 - 0.72 * wetShare)), clr_has_pass(CLR_BIT_FILM) && wetShare > 0.0);
  let fIdx = select(m0.x, mix(m0.x, filmIdx, wetShare), clr_has_pass(CLR_BIT_FILM) && wetShare > 0.0);

  let isThin = clr_is_thin_sheet(matIdx);
  let isSss = !isThin && m1.w > 0.0 && clr_has_pass(CLR_BIT_SSS);
  var diffAlb = effAlb;
  var backT = vec3f(0.0);
  var wrapF = vec3f(0.0);

  if (isThin) {
    if ((mFlags & 8u) != 0u) {
      backT = m7.xyz;
    } else {
      let km = clr_km_back_and_through(m1.xyz, m2.xyz, m0.z);
      diffAlb = km.front;
      backT = km.back;
    }
    pxOptDepth += m1.xyz * m0.z;
  } else if (isSss) {
    let chordM = select(m0.z, hit.chordM, hit.chordM > 0.0);
    let diffuse = clr_diffusion(fIdx, m1.xyz, m2.xyz, m0.y, max(1e-5, m1.w), chordM);
    diffAlb = diffuse.reflection;
    wrapF = min(diffuse.wrap, vec3f(0.85));
    backT = diffuse.transmission;
    pxOptDepth += diffuse.opticalDepth;
    if ((sMeta & 1024u) != 0u && hit.secondaryShare > 0.0) {
      diffAlb = mix(diffAlb, prim_data[sOff + 6u].xyz, hit.secondaryShare * 0.55);
    }
    diffAlb *= clamp(hit.shade, 0.45, 1.35);
  }

  let fv = fresnel(cosV, fIdx / nIn);
  let pastV = 1.0 - fv;
  var shaded = vec3f(0.0);
  let inLiq = curMed >= 0 && u32(curMed) < clear_cfg.clearMedCount;

  for (var li = 0u; li < clear_cfg.lampCount; li++) {
    let lamp = clr_medium_lamp(li, hit.pointM, curMed, 1.0);
    if (all(lamp.flux == vec3f(0.0))) { continue; }
    let toL = lamp.direction;
    let flux = lamp.flux;
    let dL = lamp.distanceM;
    let isDir = lamp.directional;
    let nl = dot(nrm, toL);
    let shOrigin = hit.pointM + select(-nrm, nrm, nl >= 0.0) * (3.0 * CLR_EPS);
    var sh = clr_shadow_trans(shOrigin, toL, dL);
    if (inLiq && isDir) {
      sh *= clr_water_sun_trans(clr_meds_off() + u32(curMed) * 8u, hit.pointM, toL, true, false);
    }
    if (nl > 0.0) {
      let fi = fresnel(nl, fIdx / nIn);
      let sp = clr_ggx(nrm, viewOut, toL, effRough);
      var fSpec = vec3f(fresnel(sp.y, fIdx / nIn));
      if (hasFilm && m5.w > 0.0) {
        fSpec = clr_thin_film_r(sp.y, nIn, fIdx, m3.w, m4.w, m5.w, m6.xyz, wls);
      } else {
        for (var c = 0u; c < 3u; c++) {
          if (m4[c] > 0.0) { fSpec[c] = schlick(m4[c], sp.y); }
        }
      }
      let nonMetal = vec3f(1.0) - m4.xyz;
      for (var c = 0u; c < 3u; c++) {
        let wf = wrapF[c];
        let lamb = select(nl, max(0.0, (nl + wf) / ((1.0 + wf) * (1.0 + wf))), wf > 0.0);
        let diff = (nonMetal[c] * diffAlb[c] * pastV * (1.0 - fi) * lamb) / CLR_PI;
        let gleam = select(0.0, fSpec[c] * sp.x, clr_has_pass(CLR_BIT_REFLECT));
        shaded[c] += (diff + gleam) * flux[c] * sh[c];
      }
    } else if (isSss) {
      let fwdP = phase_hg(clamp(dot(dir, toL), -1.0, 1.0), m0.y);
      for (var c = 0u; c < 3u; c++) {
        let wf = wrapF[c];
        let wrapped = max(0.0, (nl + wf) / ((1.0 + wf) * (1.0 + wf)));
        let creep = (diffAlb[c] * pastV * wrapped) / CLR_PI;
        let bGlow = backT[c] * pastV * ((-nl) / CLR_PI + 0.65 * fwdP);
        shaded[c] += (creep + bGlow) * flux[c] * sh[c];
      }
    } else if (isThin && clr_has_pass(CLR_BIT_TWOSIDE)) {
      let fiB = fresnel(-nl, fIdx / nIn);
      let fwdP = phase_hg(clamp(dot(dir, toL), -1.0, 1.0), m0.y);
      let tDiff = (backT * pastV * (1.0 - fiB) * (-nl)) / CLR_PI;
      let tFwd = backT * pastV * (fwdP * 0.42);
      shaded += (tDiff + tFwd) * flux * sh;
    }
  }

  let ambient = clr_ambient(hit.pointM, nrm, upDir, curMed, 1.0);
  let ambFront = ambient.front;
  let ambBack = ambient.back;
  shaded += ((vec3f(1.0) - m4.xyz) * diffAlb * pastV * ambFront) / CLR_PI;
  if ((isThin && clr_has_pass(CLR_BIT_TWOSIDE)) || isSss) {
    shaded += (backT * pastV * ambBack) / CLR_PI;
  }
  if (clr_has_pass(CLR_BIT_REFLECT) && (wetShare > 0.05 || any(m4.xyz > vec3f(0.1))) && bounce < clear_cfg.maxBounces) {
    let rDir = normalize(dir - nrm * (2.0 * dot(dir, nrm)));
    let envR = clr_sky_eval(rDir);
    for (var c = 0u; c < 3u; c++) {
      let rf = select(fv, schlick(m4[c], cosV), m4[c] > 0.0);
      shaded[c] += rf * envR[c] * (1.0 - effRough * 0.8);
    }
  }
  if (!inLiq && clr_sky_dome_off() != 0u) {
    let vl = clr_aerial_veil(dir, evDist);
    shaded = shaded * vl.trans + vl.added;
  }
  return ClrShade(shaded, pxOptDepth);
}
