// #import ./water-field.wgsl
// #import ./air.wgsl
// #import ./distance-field.wgsl

struct ClrAmbient {
  front: vec3f,
  back: vec3f,
}

fn clr_ambient(pointM: vec3f, nrm: vec3f, upDir: vec3f, curMed: i32, openness: f32) -> ClrAmbient {
  let inLiquid = curMed >= 0 && u32(curMed) < clear_cfg.clearMedCount;
  let skyHemi = 0.5 + 0.5 * dot(nrm, upDir);
  var ambFront = vec3f(0.0);
  var ambBack = vec3f(0.0);
  if (inLiquid) {
    if (clr_field_for(curMed)) {
      ambFront = clr_field_cube(pointM, nrm) * openness;
      ambBack = clr_field_cube(pointM, -nrm) * openness;
    } else {
      let mOff = clr_meds_off() + u32(curMed) * 8u;
      let p0 = prim_data[mOff];
      let p2 = prim_data[mOff + 2u];
      let p3 = prim_data[mOff + 3u];
      let p6 = prim_data[mOff + 6u];
      let dW = select(0.0, max(0.0, p0.w - dot(pointM, p0.xyz)), (bitcast<u32>(prim_data[mOff + 5u].w) & 0xfu) == 0u);
      let irradiance = p6.xyz * exp(-min(vec3f(60.0), (p2.xyz + p3.xyz + prim_data[mOff + 4u].xyz) * dW)) * openness;
      ambFront = irradiance * skyHemi;
      ambBack = irradiance * (1.0 - skyHemi);
    }
  } else if (clr_sky_dome_off() != 0u) {
    let sAmb = prim_data[clr_sky_dome_off() + 7u].xyz;
    let gAmb = prim_data[clr_sky_dome_off() + 8u].xyz * CLR_PI;
    ambFront = mix(gAmb, sAmb, skyHemi) * openness;
    ambBack = mix(sAmb, gAmb, skyHemi) * openness;
  } else if (clear_cfg.hasSky != 0u) {
    let sOffSky = clr_sky_off();
    let skyM = prim_data[sOffSky + 1u].xyz * CLR_PI;
    let gndM = prim_data[sOffSky + 3u].xyz * CLR_PI;
    ambFront = mix(gndM, skyM, skyHemi) * openness;
    ambBack = mix(skyM, gndM, skyHemi) * openness;
  }
  return ClrAmbient(ambFront, ambBack);
}

// source: Kajiya (1986), cosine-weighted hemispherical integral with equal projected areas.
fn clr_solid_environment(pt: vec3f, nrm: vec3f, medium: i32) -> vec4f {
  let tangent = clr_ortho_u(nrm);
  let bitangent = cross(nrm, tangent);
  let start = pt + nrm * (4.0 * CLR_EPS);
  var visible = 0.0;
  var sum = vec3f(0.0);
  for (var k = 0u; k < 12u; k++) {
    let r2 = (f32(k) + 0.5) / 12.0;
    let angle = CLR_PI * (3.0 - sqrt(5.0)) * f32(k);
    let dir = sqrt(1.0 - r2) * nrm + sqrt(r2) * (tangent * cos(angle) + bitangent * sin(angle));
    if (!clr_visible_direction(start, dir)) { continue; }
    visible += 1.0;
    if (clr_field_for(medium)) { sum += clr_field_radiance(pt, -dir); }
    else if (medium < 0) { sum += clr_sky_eval(dir); }
  }
  return vec4f(sum * CLR_PI, visible) / 12.0;
}
