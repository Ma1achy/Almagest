// #import ./waves.wgsl
// #import ./water-field.wgsl

fn clr_sheet1_bilinear(dataOff: u32, n: u32, cu: f32, cv: f32, halfM: f32, u: f32, v: f32) -> f32 {
  let k = f32(n) / (2.0 * halfM);
  let maxC = f32(n) - 1.001;
  let px = clamp((u - cu + halfM) * k - 0.5, 0.0, maxC);
  let py = clamp((v - cv + halfM) * k - 0.5, 0.0, maxC);
  let i = u32(floor(px));
  let j = u32(floor(py));
  let fx = px - f32(i);
  let fy = py - f32(j);
  let o = j * n + i;
  let a = clr_prim_f32(dataOff, o);
  let b = clr_prim_f32(dataOff, o + 1u);
  let c = clr_prim_f32(dataOff, o + n);
  let d = clr_prim_f32(dataOff, o + n + 1u);
  return mix(mix(a, b, fx), mix(c, d, fx), fy);
}

// source: refracted-ray caustic floor & beam sheets; underwater/planet-ocean/src/dive/waves.rs Nets.
fn clr_caustic_net_floor(pt: vec3f) -> f32 {
  let off = clr_caustic_net_off();
  let c0 = prim_data[off];
  let c1 = prim_data[off + 1u];
  let c2 = prim_data[off + 2u];
  let c3 = prim_data[off + 3u];
  let c4 = prim_data[off + 4u];
  let depthM = max(0.0, c1.w - dot(pt, c4.xyz));
  let rel = pt - c1.xyz;
  let u = dot(rel, c2.xyz) + c0.x * depthM;
  let v = dot(rel, c3.xyz) + c0.y * depthM;
  let c5 = prim_data[off + 5u];
  let c6 = prim_data[off + 6u];
  let c7 = prim_data[off + 7u];
  let c8 = prim_data[off + 8u];
  let en = max(abs(u - c5.y), abs(v - c5.z)) / c5.w;
  let ef = max(abs(u - c7.y), abs(v - c7.z)) / c7.w;
  let kn = clr_smooth01(0.96, 0.80, en);
  let kf = clr_smooth01(0.96, 0.70, ef);
  var val = c0.w;
  if (kf > 0.0) {
    let dFar = clr_sheet1_bilinear(bitcast<u32>(c8.w), bitcast<u32>(c8.y), c7.y, c7.z, c8.z, u, v);
    let lit = 1.0 - clr_smooth01(0.12, 0.30, depthM - dFar);
    let fVal = clr_sheet1_bilinear(bitcast<u32>(c8.x), bitcast<u32>(c7.x), c7.y, c7.z, c7.w, u, v);
    val = mix(val, fVal * lit, kf);
  }
  if (kn > 0.0) {
    let dNear = clr_sheet1_bilinear(bitcast<u32>(c6.w), bitcast<u32>(c6.y), c5.y, c5.z, c6.z, u, v);
    let lit = 1.0 - clr_smooth01(0.045, 2.5 * 0.045, depthM - dNear);
    let nVal = clr_sheet1_bilinear(bitcast<u32>(c6.x), bitcast<u32>(c5.x), c5.y, c5.z, c5.w, u, v);
    val = mix(val, nVal * lit, kn);
  }
  return val;
}

// source: dive/waves.rs Nets::open and dive/trace.rs, direct beam visibility along the refracted sun ray.
fn clr_sun_open(off: u32, u: f32, v: f32, depthM: f32) -> f32 {
  for (var i = 0u; i < 2u; i++) {
    let sheet = prim_data[off + 5u + 2u * i];
    let penumbra = prim_data[off + 6u + 2u * i];
    let edge = max(abs(u - sheet.y), abs(v - sheet.z)) / penumbra.z;
    if (edge < 0.97) {
      let receiverM = clr_sheet1_bilinear(bitcast<u32>(penumbra.w), bitcast<u32>(penumbra.y), sheet.y, sheet.z, penumbra.z, u, v);
      return 1.0 - clr_smooth01(0.05, 0.25, depthM - receiverM);
    }
  }
  return 1.0;
}

fn clr_caustic_net_beam(pt: vec3f) -> f32 {
  let off = clr_caustic_net_off();
  let c0 = prim_data[off];
  let volCount = bitcast<u32>(c0.z);
  let c1 = prim_data[off + 1u];
  let c2 = prim_data[off + 2u];
  let c3 = prim_data[off + 3u];
  let c4 = prim_data[off + 4u];
  let c9 = prim_data[off + 9u];
  let c10 = prim_data[off + 10u];
  let depthM = max(0.0, c1.w - dot(pt, c4.xyz));
  let rel = pt - c1.xyz;
  let u = dot(rel, c2.xyz) + c0.x * depthM;
  let v = dot(rel, c3.xyz) + c0.y * depthM;
  let visibility = clr_sun_open(off, u, v, depthM);
  if (visibility == 0.0) { return 0.0; }
  if (volCount < 2u) { return visibility * c0.w; }
  let edge = max(abs(u - c9.y), abs(v - c9.z)) / c9.w;
  if (edge > 0.97) { return visibility * c0.w; }
  let x = clamp(log(max(0.01, depthM) / c10.y) / log(c10.z), 0.0, f32(volCount) - 1.001);
  let idx = u32(floor(x));
  let frac = x - f32(idx);
  let vSize = bitcast<u32>(c9.x);
  let sheetVec4s = (vSize * vSize + 3u) >> 2u;
  let baseOff = bitcast<u32>(c10.x);
  let a = clr_sheet1_bilinear(baseOff + idx * sheetVec4s, vSize, c9.y, c9.z, c9.w, u, v);
  let b = clr_sheet1_bilinear(baseOff + (idx + 1u) * sheetVec4s, vSize, c9.y, c9.z, c9.w, u, v);
  let beam = mix(a, b, frac);
  let raw = mix(beam, c0.w, clr_smooth01(0.75, 0.97, edge));
  return visibility * raw;
}

// source: Born & Wolf, geometrical optics. Snell ray displacement to a plane below the interface.
fn clr_wave_shift(wave: u32, atM: vec2f, depthM: f32, light: vec3f, index: f32, footprintM: f32) -> vec2f {
  let surface = clr_wave_eval(wave, atM.x, atM.y, footprintM);
  let normal = normalize(vec3f(-surface.slopeU, -surface.slopeV, 1.0));
  let cosine = dot(normal, light);
  let root = sqrt(index * index - 1.0 + cosine * cosine);
  let ray = light + normal * (root - cosine);
  return -depthM * ray.xy / ray.z;
}

// source: Born & Wolf, ray tube flux conservation. Central differences over one projected pixel.
fn clr_wave_caustic(wave: u32, pointM: vec2f, depthM: f32, light: vec3f, index: f32, footprintM: f32) -> f32 {
  let du = vec2f(0.5 * footprintM, 0.0);
  let dv = du.yx;
  var atM = pointM + depthM * light.xy / sqrt(index * index - 1.0 + light.z * light.z);
  for (var step = 0u; step < 2u; step++) {
    atM = pointM - clr_wave_shift(wave, atM, depthM, light, index, footprintM);
  }
  let a = clr_wave_shift(wave, atM + du, depthM, light, index, footprintM);
  let b = clr_wave_shift(wave, atM - du, depthM, light, index, footprintM);
  let c = clr_wave_shift(wave, atM + dv, depthM, light, index, footprintM);
  let d = clr_wave_shift(wave, atM - dv, depthM, light, index, footprintM);
  let x = vec2f(1.0, 0.0) + (a - b) / footprintM;
  let y = vec2f(0.0, 1.0) + (c - d) / footprintM;
  let area = abs(x.x * y.y - x.y * y.x);
  let pixelSr = footprintM * footprintM / (depthM * depthM);
  return 1.0 / max(area, pixelSr / CLR_PI);
}

fn clr_water_sun_trans(mOff: u32, pt: vec3f, sunDir: vec3f, countCaustic: bool, forBeam: bool) -> vec3f {
  let p0 = prim_data[mOff];
  let p1 = prim_data[mOff + 1u];
  let p2 = prim_data[mOff + 2u];
  let p3 = prim_data[mOff + 3u];
  let p4 = prim_data[mOff + 4u];
  let tagBits = bitcast<u32>(prim_data[mOff + 5u].w);
  let shapeType = tagBits & 0xfu;
  var up = vec3f(0.0, -1.0, 0.0);
  if (shapeType == 0u) { up = p0.xyz; }
  else if (clr_sky_dome_off() != 0u) { up = prim_data[clr_sky_dome_off() + 3u].xyz; }
  else if (clear_cfg.hasSky != 0u) { up = prim_data[clr_sky_off()].xyz; }
  let inField = clr_field_for(i32((mOff - clr_meds_off()) / 8u));
  if (inField) { up = prim_data[clr_light_field_off() + 3u].xyz; }
  let depthM = max(0.0, p4.w - dot(pt, up));
  let nW = p1.w;
  let cosAir = min(1.0, dot(sunDir, up));
  if (cosAir <= 0.0) { return vec3f(0.0); }
  var cosIn = cosAir;
  var passed = 1.0;
  if (!inField) {
    cosIn = sqrt(1.0 - (1.0 - cosAir * cosAir) / (nW * nW));
    if (clr_caustic_net_off() == 0u) { passed = 1.0 - fresnel(cosAir, nW); }
  }
  let pathM = depthM / cosIn;
  var kd = p2.xyz + p4.xyz + p3.xyz;
  if (inField) {
    kd = prim_data[clr_light_field_off() + 4u].xyz;
  }
  let sunT = exp(-min(vec3f(60.0), kd * pathM));
  var caustic = 1.0;
  let cSlot = (tagBits >> 8u) & 0xfu;
  if (clr_has_pass(CLR_BIT_CAUSTIC) && depthM > 0.02) {
    if (clr_caustic_net_off() != 0u) {
      if (forBeam) { caustic = clr_caustic_net_beam(pt); }
      else { caustic = clr_caustic_net_floor(pt); }
      if (countCaustic) { atomicAdd(&work_stats[6], 1u); }
    } else if (cSlot > 0u) {
      let uAx = clr_ortho_u(up);
      let vAx = normalize(cross(up, uAx));
      let light = vec3f(dot(sunDir, uAx), dot(sunDir, vAx), cosAir);
      let pointM = vec2f(dot(pt, uAx), dot(pt, vAx));
      let footprintM = max(length(pt), depthM) / clear_cfg.focalPx;
      caustic = clr_wave_caustic(cSlot - 1u, pointM, depthM, light, nW, footprintM);
      if (countCaustic) { atomicAdd(&work_stats[6], 1u); }
    }
  }
  return sunT * passed * caustic;
}
