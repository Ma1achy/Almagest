// #import ./optics.wgsl

struct ClrTwoStream {
  front: vec3f,
  back: vec3f,
}

// source: Kubelka & Munk (1931) two-stream diffuse reflectance and transmittance for a thin scattering slab.
fn clr_km_back_and_through(absPerM: vec3f, scatPerM: vec3f, thickM: f32) -> ClrTwoStream {
  let d = max(0.0, thickM);
  var rFront = vec3f(0.0);
  var tBack = vec3f(0.0);
  for (var c = 0u; c < 3u; c++) {
    let k = max(0.0, absPerM[c]);
    let s = max(0.0, scatPerM[c]);
    if (s <= 1e-8) {
      rFront[c] = 0.0;
      tBack[c] = exp(-min(80.0, k * d));
      continue;
    }
    let turned = max(s, max(1e-3 * k, 1e-6));
    let a = k + turned;
    let b = sqrt(k * (k + 2.0 * turned));
    let x = b * d;
    let ex = exp(-min(80.0, x));
    var effLen = 2.0 * d * (1.0 - x + (2.0 / 3.0) * x * x);
    if (x >= 0.001) {
      effLen = (1.0 - ex * ex) / max(b, 1e-12);
    }
    let den = max(1e-9, a * effLen + 1.0 + ex * ex);
    rFront[c] = clamp((turned * effLen) / den, 0.0, 1.0);
    tBack[c] = clamp((2.0 * ex) / den, 0.0, 1.0);
  }
  return ClrTwoStream(rFront, tBack);
}

fn clr_surface_mask(maskMode: u32, mParams: vec4f, nu: f32, nv: f32) -> vec2f {
  if (maskMode == 0u) { return vec2f(1.0, 0.0); }
  let edge = max(0.012, mParams.w);
  if (maskMode == 4u) {
    let r = length(vec2f(nu, nv));
    let innerR = clamp(mParams.x, 0.15, 0.85);
    let inBand = clr_smooth01(innerR - edge, innerR + edge, r) * (1.0 - clr_smooth01(1.0 - edge, 1.0, r));
    if (inBand <= 0.001) { return vec2f(0.0, 0.0); }
    let t = clamp((r - innerR) / max(1e-4, 1.0 - innerR), 0.0, 1.0);
    let gap = 1.0 - 0.92 * exp(-pow((t - mParams.y) / 0.028, 2.0));
    let encke = 1.0 - 0.72 * exp(-pow((t - 0.88) / 0.012, 2.0));
    let cRing = clr_smooth01(0.0, 0.24, t);
    let ringlets = 0.72 + 0.16 * sin(t * 95.0) + 0.12 * sin(t * 240.0 + 1.3) + 0.08 * cos(t * 43.0);
    let opacity = clamp(inBand * (0.18 + 0.76 * cRing) * gap * encke * ringlets, 0.0, 0.94);
    let tone = clamp(0.35 + 0.55 * cRing * ringlets * mParams.z, 0.0, 1.0);
    return vec2f(opacity, tone);
  }
  if (maskMode == 3u) {
    let pairs = clamp(u32(round(mParams.x)), 2u, 7u);
    let spread = clamp(mParams.y, 0.15, 0.95);
    let v01 = clamp((nv + 1.0) * 0.5, 0.0, 1.0);
    let stemBend = 0.08 * sin(nv * 2.4);
    let stemW = 0.018 * (1.15 - 0.65 * v01);
    var alpha = (1.0 - clr_smooth01(stemW, stemW + edge * 0.5, abs(nu - stemBend)))
      * (1.0 - clr_smooth01(0.88, 0.98, abs(nv)));
    var vein = alpha * mParams.z * 0.6;
    let totalBlades = 2u * pairs + 1u;
    for (var i = 0u; i < totalBlades; i++) {
      let isTip = i == (totalBlades - 1u);
      let pairIdx = i / 2u;
      let side = select(1.0, -1.0, (i & 1u) == 0u);
      let frac = select((f32(pairIdx) + 0.55) / (f32(pairs) + 0.35), 0.92, isTip);
      let anchorV = -0.82 + 1.56 * frac;
      let anchorU = 0.08 * sin(anchorV * 2.4);
      let ang = select(side * (0.48 + 0.46 * spread * (1.0 - 0.35 * frac)), 0.05, isTip);
      let lenB = select(0.34 + 0.34 * spread * sin(frac * CLR_PI * 0.85 + 0.2), 0.36, isTip);
      let widB = lenB * (0.28 + 0.14 * (1.0 - spread));
      let du = nu - anchorU;
      let dv = nv - anchorV;
      let ca = cos(ang);
      let sa = sin(ang);
      let along = (du * sa + dv * ca) / max(0.05, lenB);
      let across = (du * ca - dv * sa) / max(0.02, widB);
      if (along > -0.05 && along < 1.05) {
        let taper = pow(sin(clamp(along, 0.0, 1.0) * CLR_PI), 0.72) * (1.0 - 0.22 * along);
        let aBlade = (1.0 - clr_smooth01(taper - edge, taper + edge, abs(across)))
          * clr_smooth01(-0.02, 0.08, along) * (1.0 - clr_smooth01(0.92, 1.02, along));
        if (aBlade > alpha) {
          alpha = aBlade;
          let midrib = 1.0 - clr_smooth01(0.04, 0.22, abs(across));
          let bladeTone = 0.28 * (f32((i * 37u) % 11u) / 10.0 - 0.4);
          vein = clamp(mParams.z * (0.55 * midrib + 0.45 * (1.0 - along)) + bladeTone, 0.0, 1.0);
        }
      }
    }
    return vec2f(alpha, vein);
  }
  if (maskMode == 2u) {
    let v01 = clamp((nv + 1.0) * 0.5, 0.0, 1.0);
    let prof = pow(sin(v01 * CLR_PI), 0.76) * (1.0 - 0.16 * nv);
    let lobeW = 1.0 + mParams.y * 0.28 * sin(nv * mParams.x * CLR_PI);
    let hw = clamp(prof * lobeW, 0.0, 1.05);
    let inV = 1.0 - clr_smooth01(0.96 - edge, 1.0, abs(nv));
    let inU = 1.0 - clr_smooth01(hw - edge, hw + edge, abs(nu));
    let alpha = inV * inU;
    let midrib = 1.0 - clr_smooth01(0.015, 0.055, abs(nu));
    let rib = 0.5 + 0.5 * cos((nv * 5.2 - abs(nu) * 3.4) * CLR_PI);
    let vein = mParams.z * clamp(0.65 * midrib + 0.35 * pow(rib, 5.0), 0.0, 1.0);
    return vec2f(alpha, vein);
  }
  let r = length(vec2f(nu, nv));
  let alpha = 1.0 - clr_smooth01(1.0 - edge, 1.0 + edge, r);
  let midrib = 1.0 - clr_smooth01(0.02, 0.08, abs(nu));
  let rib = 0.5 + 0.5 * cos((nv * 4.5 - abs(nu) * 2.2) * CLR_PI);
  let vein = mParams.z * clamp(0.65 * midrib + 0.35 * pow(rib, 4.0), 0.0, 1.0);
  return vec2f(alpha, vein);
}

fn clr_is_pure_slab(matIdx: u32) -> bool {
  let m0 = mat_data[matIdx * 8u];
  let m2 = mat_data[matIdx * 8u + 2u];
  let m3 = mat_data[matIdx * 8u + 3u];
  let flags = bitcast<u32>(m2.w);
  if ((flags & 2u) != 0u) { return false; }
  return m0.z > 0.0 && m2.x < 1.0 && m2.y < 1.0 && m2.z < 1.0 && m3.x < 0.08 && m3.y < 0.08 && m3.z < 0.08;
}

fn clr_is_thin_sheet(matIdx: u32) -> bool {
  let m0 = mat_data[matIdx * 8u];
  let m2 = mat_data[matIdx * 8u + 2u];
  let flags = bitcast<u32>(m2.w);
  let dbl = (flags & 1u) != 0u;
  let bnd = (flags & 2u) != 0u;
  let hasDt = (flags & 8u) != 0u;
  return dbl && !bnd && m0.z > 0.0 && (any(m2.xyz > vec3f(0.0)) || hasDt);
}
