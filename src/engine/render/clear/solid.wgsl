// #import ./diffusion.wgsl
// #import ./ambient.wgsl
// #import ./lamps.wgsl
// #import ./air.wgsl
// #import ./caustics.wgsl
// #import ./glitter.wgsl
// #import ./sheets.wgsl
// #import ./bodies.wgsl
// #import ./media.wgsl
// #import ./transport.wgsl

struct ClrShade {
  radiance: vec3f,
  opticalDepth: vec3f,
}

fn clr_solid(bh: ClrBrickHit, dir: vec3f, curMed: i32, upDir: vec3f, pxAng: f32) -> ClrShade {
  var pxOptDepth = vec3f(0.0);
  let evDist = bh.distanceM;
  let bOff = clr_sdf_bricks_off() + bh.brickIdx * 10u;
  let b5 = prim_data[bOff + 5u];
  let b6 = prim_data[bOff + 6u];
  let b7 = prim_data[bOff + 7u];
  let b8 = prim_data[bOff + 8u];
  let bFlags = bitcast<u32>(b6.w);
  let isSssB = (bFlags & 1u) != 0u && clr_has_pass(CLR_BIT_SSS);
  let isTwoB = (bFlags & 2u) != 0u && clr_has_pass(CLR_BIT_TWOSIDE);
  let viewOut = -dir;
  let nrm = vec3f(bh.normal);
  let cosV = clamp(dot(nrm, viewOut), 0.001, 1.0);
  let nIn = clr_med_index(curMed);
  let fIdx = select(1.45, b8.w, isSssB);
  let wetS = bh.wetShare;
  let bhAlb = vec3f(bh.albedo);
  var diffAlb = select(bhAlb, clr_wet_albedo(bhAlb, 1.333, wetS), clr_has_pass(CLR_BIT_FILM) && wetS > 0.0);
  let effRough = select(bh.roughness, max(0.06, bh.roughness * (1.0 - 0.65 * wetS)), clr_has_pass(CLR_BIT_FILM) && wetS > 0.0);
  var backT = select(vec3f(0.0), b8.xyz, isTwoB);
  var wrapF = vec3f(0.0);

  let layered = isSssB && (bFlags & 8u) != 0u;
  if (layered) {
    let layers = clr_layer_path(bh, dir, pxAng);
    let diffuse = clr_km_back_and_through(layers.xyz, vec3f(layers.w), 1.0);
    diffAlb = diffuse.front;
    backT = diffuse.back;
    pxOptDepth += layers.xyz + layers.w;
  } else if (isSssB) {
    let chordM = clr_brick_chord(bh, dir, pxAng);
    let diffuse = clr_diffusion(fIdx, b6.xyz, b7.xyz, b7.w, max(1e-5, b5.w), chordM);
    diffAlb = mix(diffAlb, diffuse.reflection, 0.78);
    wrapF = min(diffuse.wrap, vec3f(0.88));
    backT = diffuse.transmission;
    pxOptDepth += diffuse.opticalDepth;
  }

  let fv = fresnel(cosV, fIdx / nIn);
  let pastV = 1.0 - fv;
  let inLiqB = curMed >= 0 && u32(curMed) < clear_cfg.clearMedCount;
  var shaded = vec3f(0.0);
  let lid = layered && clr_field_for(curMed) && prim_data[clr_light_field_off() + 8u].w > 0.0;
  var upperFlux = vec3f(0.0);
  if (lid) {
    upperFlux = clr_ambient(bh.pointM, upDir, upDir, -1, 1.0).front;
  }

  for (var li = 0u; li < clear_cfg.lampCount; li++) {
    var lamp = clr_medium_lamp(li, bh.pointM, curMed, 1.0);
    if (layered) {
      let exterior = clr_lamp(li, bh.pointM, vec3f(0.0));
      if (exterior.directional && lid) {
        let cosine = max(0.0, dot(exterior.direction, upDir));
        upperFlux += exterior.flux * (cosine * (1.0 - fresnel(cosine, fIdx)));
        continue;
      }
      if (exterior.directional && dot(exterior.direction, nrm) < 0.0) { lamp = exterior; }
    }
    if (all(lamp.flux == vec3f(0.0))) { continue; }
    let toL = lamp.direction;
    let flux = lamp.flux;
    let dL = lamp.distanceM;
    let isDir = lamp.directional;
    let nl = dot(nrm, toL);
    if (layered && nl < 0.0) {
      let path = clr_layer_path(bh, toL, pxAng);
      let sheet = clr_km_back_and_through(path.xyz, vec3f(path.w), 1.0);
      let through = sheet.back * pastV * (1.0 - fresnel(-nl, fIdx));
      shaded += through * flux * (-nl / CLR_PI);
      continue;
    }
    let shOrig = bh.pointM + select(-nrm, nrm, nl >= 0.0) * (0.015 + 1.5 * evDist * pxAng);
    var sh = clr_shadow_trans(shOrig, toL, dL);
    if (inLiqB && isDir) {
      sh *= clr_water_sun_trans(clr_meds_off() + u32(curMed) * 8u, bh.pointM, toL, true, false);
    }
    if (nl > 0.0) {
      let fi = fresnel(nl, fIdx / nIn);
      let sp = clr_ggx(nrm, viewOut, toL, effRough);
      let fSpec = fresnel(sp.y, fIdx / nIn);
      for (var c = 0u; c < 3u; c++) {
        let wf = wrapF[c];
        let lamb = select(nl, max(0.0, (nl + wf) / ((1.0 + wf) * (1.0 + wf))), wf > 0.0);
        let diff = (diffAlb[c] * pastV * (1.0 - fi) * lamb) / CLR_PI;
        let gleam = select(0.0, fSpec * sp.x, clr_has_pass(CLR_BIT_REFLECT));
        shaded[c] += (diff + gleam) * flux[c] * sh[c];
      }
    } else if (isSssB) {
      let fwdP = phase_hg(clamp(dot(dir, toL), -1.0, 1.0), b7.w);
      for (var c = 0u; c < 3u; c++) {
        let wf = wrapF[c];
        let wrapped = max(0.0, (nl + wf) / ((1.0 + wf) * (1.0 + wf)));
        shaded[c] += ((diffAlb[c] * pastV * wrapped) / CLR_PI + backT[c] * pastV * ((-nl) / CLR_PI + 0.55 * fwdP)) * flux[c] * sh[c];
      }
    } else if (isTwoB) {
      let fwdP = phase_hg(clamp(dot(dir, toL), -1.0, 1.0), 0.72);
      shaded += (backT * pastV * ((-nl) / CLR_PI + 0.48 * fwdP)) * flux * sh;
    }
  }

  let environment = clr_solid_environment(bh.pointM, nrm, curMed);
  let ambient = clr_ambient(bh.pointM, nrm, upDir, curMed, environment.w);
  let ambFront = select(environment.xyz, ambient.front, inLiqB && !clr_field_for(curMed));
  let ambBack = ambient.back;
  shaded += (diffAlb * pastV * ambFront) / CLR_PI;
  if (lid) {
    // source: Kubelka & Munk (1931), downward two-stream flux per horizontal area projected onto the lower face.
    let column = clr_layer_path(bh, upDir, pxAng);
    let transfer = clr_km_back_and_through(column.xyz, vec3f(column.w), 1.0);
    shaded += transfer.back * upperFlux * (pastV * max(0.0, -dot(nrm, upDir)) / CLR_PI);
  } else if (isSssB || isTwoB) {
    shaded += (backT * pastV * ambBack) / CLR_PI;
  }
  if (clr_has_pass(CLR_BIT_REFLECT)) {
    let rDirB = normalize(dir - nrm * (2.0 * dot(dir, nrm)));
    var envRB = vec3f(0.0);
    if (inLiqB) {
      if (clr_field_for(curMed)) {
        envRB = clr_field_radiance(bh.pointM, -rDirB);
      } else {
        envRB = ambFront / CLR_PI;
      }
    } else {
      envRB = clr_sky_eval(rDirB);
    }
    if (clr_visible_direction(bh.pointM + nrm * (4.0 * CLR_EPS), rDirB)) {
      shaded += fv * envRB;
    }
  }
  if (!inLiqB && clr_sky_dome_off() != 0u) {
    let vl = clr_aerial_veil(dir, evDist);
    shaded = shaded * vl.trans + vl.added;
  }
  return ClrShade(shaded, pxOptDepth);
}
