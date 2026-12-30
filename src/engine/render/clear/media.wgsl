// #import ./optics.wgsl

fn clr_med_span(medIdx: u32, orig: vec3f, dir: vec3f, curMed: i32, px: u32, py: u32, maxDistM: f32) -> vec2f {
  let mOff = clr_meds_off() + medIdx * 8u;
  let p0 = prim_data[mOff];
  let p1 = prim_data[mOff + 1u];
  let tagBits = bitcast<u32>(prim_data[mOff + 5u].w);
  let shapeType = tagBits & 0xfu;
  if (shapeType == 0u) {
    let farCap = min(maxDistM, 160.0);
    let hasBnd = (tagBits & 32u) != 0u;
    let hasWave = ((tagBits >> 12u) & 0xfu) > 0u;
    if (hasBnd) {
      return select(vec2f(1.0, 0.0), vec2f(0.0, farCap), curMed == i32(medIdx));
    }
    if (hasWave) {
      if (curMed == i32(medIdx)) { return vec2f(0.0, farCap); }
      if (dot(dir, p0.xyz) >= 0.0) { return vec2f(1.0, 0.0); }
    }
    let n = p0.xyz;
    let oSig = dot(orig, n) - p0.w;
    let dn = dot(dir, n);
    if (abs(dn) < 1e-10) { return select(vec2f(1.0, 0.0), vec2f(0.0, farCap), oSig <= 0.0); }
    let tP = -oSig / dn;
    if (oSig <= 0.0) {
      return select(vec2f(0.0, farCap), vec2f(0.0, min(farCap, max(0.0, tP))), dn > 0.0);
    }
    if (dn < 0.0 && tP < farCap) { return vec2f(max(0.0, tP), farCap); }
    return vec2f(1.0, 0.0);
  }
  if (shapeType == 1u) {
    let sp = clr_box_span(orig, dir, p0.xyz, p1.xyz);
    return vec2f(sp.x, min(maxDistM, sp.y));
  }
  if (shapeType == 2u) {
    let sp = clr_sphere_span(orig, dir, p0.xyz, p0.w);
    if (!(sp.y > sp.x)) { return vec2f(1.0, 0.0); }
    return vec2f(max(0.0, sp.x), min(maxDistM, sp.y));
  }
  if (!clr_in_rect(px, py, bitcast<u32>(p0.z), bitcast<u32>(p0.w))) { return vec2f(1.0, 0.0); }
  let toM = min(maxDistM, p0.y);
  if (toM > p0.x) { return vec2f(max(0.0, p0.x), toM); }
  return vec2f(1.0, 0.0);
}

fn clr_med_index(medIdx: i32) -> f32 {
  if (medIdx < 0 || u32(medIdx) >= clear_cfg.clearMedCount) { return 1.0; }
  return prim_data[clr_meds_off() + u32(medIdx) * 8u + 1u].w;
}

fn clr_point_inside_med(medIdx: u32, pt: vec3f) -> bool {
  let mOff = clr_meds_off() + medIdx * 8u;
  let p0 = prim_data[mOff];
  let p1 = prim_data[mOff + 1u];
  let tagBits = bitcast<u32>(prim_data[mOff + 5u].w);
  let shapeType = tagBits & 0xfu;
  if (shapeType == 0u) { return dot(pt, p0.xyz) - p0.w <= 0.0; }
  if (shapeType == 1u) { return all(pt >= p0.xyz) && all(pt <= p1.xyz); }
  if (shapeType == 2u) { return clr_len(pt - p0.xyz) <= p0.w; }
  return false;
}

fn clr_detect_med(pt: vec3f) -> i32 {
  var i = i32(clear_cfg.clearMedCount) - 1;
  while (i >= 0) {
    let mOff = clr_meds_off() + u32(i) * 8u;
    if (prim_data[mOff + 1u].w > 1.001 && clr_point_inside_med(u32(i), pt)) { return i; }
    i -= 1;
  }
  return -1;
}

fn clr_med_density(mOff: u32, pt: vec3f, upDir: vec3f) -> f32 {
  let tagBits = bitcast<u32>(prim_data[mOff + 5u].w);
  if ((tagBits & 16u) == 0u) { return 1.0; }
  let shapeType = tagBits & 0xfu;
  let dVec = prim_data[mOff + 7u];
  var vert = 1.0;
  if (shapeType == 2u) {
    let p0 = prim_data[mOff];
    let rNorm = clamp(clr_len(pt - p0.xyz) / max(1e-4, p0.w), 0.0, 1.0);
    vert = pow(max(0.0, 1.0 - rNorm), max(0.5, dVec.y));
  } else if (dVec.y > 0.0) {
    let h = dot(pt, upDir) - dVec.x;
    vert = exp(-max(0.0, h) / dVec.y);
  }
  if (!(dVec.w > 0.0 && dVec.z > 0.0)) { return vert; }
  let seed = tagBits >> 16u;
  let s = dVec.z;
  let n0 = clr_noise3(pt / s, seed);
  let n1 = clr_noise3((pt * 2.1) / s, seed ^ 37u);
  return vert * max(0.08, 1.0 + dVec.w * (0.7 * n0 + 0.35 * n1));
}
