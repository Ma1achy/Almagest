// #import ./optics.wgsl

struct ClrWaveEval {
  heightM: f32,
  slopeU: f32,
  slopeV: f32,
  curvature: f32,
  foamCover: f32,
  slopeVarAdd: f32,
}

struct ClrReliefEval {
  heightM: f32,
  slopeU: f32,
  slopeV: f32,
  shade: f32,
  secondaryShare: f32,
}

// source: underwater/planet-water/src/foam.rs cell-wall foam lace preserving cover share.
fn clr_foam_lace(u: f32, v: f32, life: f32, fp: f32, seed: u32) -> vec2f {
  if (life <= 2e-4) { return vec2f(0.0); }
  let wx = 0.22 * clr_noise2(u / 1.05, v / 1.05, seed ^ 1u) + 0.08 * clr_noise2(u / 0.32, v / 0.32, seed ^ 2u);
  let wy = 0.22 * clr_noise2(u / 1.05, v / 1.05, seed ^ 3u) + 0.08 * clr_noise2(u / 0.32, v / 0.32, seed ^ 4u);
  let f0 = clr_smooth01(1.4, 0.25, fp / 0.75);
  let f1 = clr_smooth01(1.4, 0.25, fp / 0.24);
  let n0 = abs(clr_noise2((u + wx) / 0.75, (v + wy) / 0.75, seed ^ 5u));
  let n1 = abs(clr_noise2((u + wx) / 0.24, (v + wy) / 0.24, seed ^ 6u));
  let cellWall = 0.55 * (1.0 - min(1.0, n0 * 2.4)) * f0 + 0.45 * (1.0 - min(1.0, n1 * 2.4)) * f1;
  let foamPatch = clamp(life + 1.8 * life * (1.0 - life) * clr_noise2(u / 3.8, v / 3.8, seed ^ 91u), 0.0, 1.0);
  let thresh = 1.0 - foamPatch;
  let cover = clamp((cellWall - thresh + 0.16) / 0.32, 0.0, 1.0) * clr_smooth01(0.0, 0.08, foamPatch);
  let lump = 0.5 * f0 * clr_noise2(u / 0.45, v / 0.45, seed ^ 20u) + 0.35 * f1 * clr_noise2(u / 0.14, v / 0.14, seed ^ 21u);
  return vec2f(cover, lump);
}

fn clr_wave_page_max_amp() -> f32 {
  let off = clr_wave_pages_off();
  let count = clr_wave_page_count();
  var maxA = 0.05;
  for (var p = 0u; p < count; p++) {
    maxA = max(maxA, prim_data[off + 2u + 2u * p + 1u].y);
  }
  return maxA;
}

fn clr_wave_page_bilinear(pageSlot: u32, u: f32, v: f32) -> vec4f {
  let off = clr_wave_pages_off() + 2u + 2u * pageSlot;
  let hdr = prim_data[off];
  let info = prim_data[off + 1u];
  let n = bitcast<u32>(hdr.x);
  let dataOff = bitcast<u32>(info.x);
  let k = f32(n) / (2.0 * hdr.w);
  let maxC = f32(n) - 1.001;
  let px = clamp((u - hdr.y + hdr.w) * k - 0.5, 0.0, maxC);
  let py = clamp((v - hdr.z + hdr.w) * k - 0.5, 0.0, maxC);
  let i = u32(floor(px));
  let j = u32(floor(py));
  let fx = px - f32(i);
  let fy = py - f32(j);
  let row0 = dataOff + j * n + i;
  let row1 = row0 + n;
  let a = prim_data[row0];
  let b = prim_data[row0 + 1u];
  let c = prim_data[row1];
  let d = prim_data[row1 + 1u];
  return mix(mix(a, b, fx), mix(c, d, fx), fy);
}

fn clr_wave_pages_sample(u: f32, v: f32) -> vec4f {
  let count = clr_wave_page_count();
  let off = clr_wave_pages_off();
  var val = vec4f(0.0, 0.0, 0.0, prim_data[off].x);
  var p = i32(count) - 1;
  while (p >= 0) {
    let hdr = prim_data[off + 2u + 2u * u32(p)];
    let edge = max(abs(u - hdr.y), abs(v - hdr.z)) / hdr.w;
    if (edge < 0.99) {
      let cur = clr_wave_page_bilinear(u32(p), u, v);
      let blend = clr_smooth01(0.99, 0.84, edge);
      val = mix(val, cur, blend);
    }
    p -= 1;
  }
  return val;
}

fn clr_wave_micro(u: f32, v: f32, amp: f32, scaleM: f32, seed: u32, fp: f32) -> f32 {
  if (!(amp > 0.0 && scaleM > 0.0)) { return 0.0; }
  var val = 0.0;
  let f0 = clr_smooth01(0.8, 0.2, fp / scaleM);
  if (f0 > 0.0) { val += f0 * clr_noise2(u / scaleM, v / scaleM, seed ^ 11u); }
  let s1 = scaleM * 0.43;
  let f1 = clr_smooth01(0.8, 0.2, fp / s1);
  if (f1 > 0.0) { val += f1 * 0.45 * clr_noise2(u / s1, v / s1, seed ^ 29u); }
  let s2 = scaleM * 0.19;
  let f2 = clr_smooth01(0.8, 0.2, fp / s2);
  if (f2 > 0.0) { val += f2 * 0.22 * clr_noise2(u / s2, v / s2, seed ^ 53u); }
  return amp * val;
}

fn clr_wave_height(waveIdx: u32, u: f32, v: f32, fp: f32) -> f32 {
  if (waveIdx == 0u && clr_wave_page_count() > 0u) {
    return clr_wave_pages_sample(u, v).x;
  }
  let wOff = clr_waves_off() + waveIdx * 27u;
  let h0 = prim_data[wOff];
  let h1 = prim_data[wOff + 1u];
  let count = bitcast<u32>(h0.x);
  let seed = bitcast<u32>(h1.z);
  var hVal = 0.0;
  for (var i = 0u; i < count; i++) {
    let wA = prim_data[wOff + 3u + 2u * i];
    let wB = prim_data[wOff + 4u + 2u * i];
    let wl = (2.0 * CLR_PI) / max(1e-4, wA.z);
    let atten = clr_smooth01(0.85, 0.2, fp / wl);
    if (atten <= 0.0) { continue; }
    let arg = wA.z * (wA.x * u + wA.y * v) + wB.x;
    let c = cos(arg);
    let s = sin(arg);
    hVal += atten * wA.w * (c + 0.5 * wB.y * (c * c - s * s));
  }
  hVal += clr_wave_micro(u, v, h0.z, h0.w, seed, fp);
  return hVal;
}

fn clr_wave_eval(waveIdx: u32, u: f32, v: f32, fp: f32) -> ClrWaveEval {
  if (waveIdx == 0u && clr_wave_page_count() > 0u) {
    let wp = clr_wave_pages_sample(u, v);
    let wpHdr = prim_data[clr_wave_pages_off()];
    var foam = 0.0;
    if (wpHdr.y > 0.0) {
      let slopeMag = length(wp.yz);
      let life = clamp(wpHdr.y * clr_smooth01(0.08, 0.36, wp.x * 1.4 + 0.45 * slopeMag), 0.0, 1.0);
      foam = clr_foam_lace(u, v, life, fp, bitcast<u32>(wpHdr.z)).x;
    }
    return ClrWaveEval(wp.x, wp.y, wp.z, 0.0, foam, wp.w);
  }
  let wOff = clr_waves_off() + waveIdx * 27u;
  let h0 = prim_data[wOff];
  let h1 = prim_data[wOff + 1u];
  let count = bitcast<u32>(h0.x);
  let seed = bitcast<u32>(h1.z);
  var hVal = 0.0;
  var su = 0.0;
  var sv = 0.0;
  var curv = 0.0;
  var slopeVarAdd = 0.0;
  for (var i = 0u; i < count; i++) {
    let wA = prim_data[wOff + 3u + 2u * i];
    let wB = prim_data[wOff + 4u + 2u * i];
    let k = wA.z;
    let wl = (2.0 * CLR_PI) / max(1e-4, k);
    let atten = clr_smooth01(0.85, 0.2, fp / wl);
    let ak = wA.w * k;
    slopeVarAdd += 0.5 * (1.0 - atten * atten) * ak * ak;
    if (atten <= 0.0) { continue; }
    let arg = k * (wA.x * u + wA.y * v) + wB.x;
    let c = cos(arg);
    let s = sin(arg);
    let amp = atten * wA.w;
    let sharp = wB.y;
    hVal += amp * (c + 0.5 * sharp * (c * c - s * s));
    let dArg = -amp * k * (s + 2.0 * sharp * s * c);
    su += dArg * wA.x;
    sv += dArg * wA.y;
    curv += -amp * k * k * (c + 2.0 * sharp * (c * c - s * s));
  }
  if (h0.z > 0.0 && h0.w > 0.0) {
    let s0 = h0.w;
    let f0 = clr_smooth01(0.8, 0.2, fp / s0);
    let s1 = s0 * 0.43;
    let f1 = clr_smooth01(0.8, 0.2, fp / s1);
    let s2 = s0 * 0.19;
    let f2 = clr_smooth01(0.8, 0.2, fp / s2);
    let r0 = h0.z / s0;
    let r1 = (h0.z * 0.45) / s1;
    let r2 = (h0.z * 0.22) / s2;
    slopeVarAdd += 0.5 * ((1.0 - f0 * f0) * r0 * r0 + (1.0 - f1 * f1) * r1 * r1 + (1.0 - f2 * f2) * r2 * r2);
    if (f0 > 0.0 || f1 > 0.0 || f2 > 0.0) {
      let eps = max(0.015 * h0.w, 0.25 * fp);
      let m0 = clr_wave_micro(u, v, h0.z, h0.w, seed, fp);
      let mu = clr_wave_micro(u + eps, v, h0.z, h0.w, seed, fp);
      let mv = clr_wave_micro(u, v + eps, h0.z, h0.w, seed, fp);
      let mlu = clr_wave_micro(u - eps, v, h0.z, h0.w, seed, fp);
      let mlv = clr_wave_micro(u, v - eps, h0.z, h0.w, seed, fp);
      hVal += m0;
      su += (mu - m0) / eps;
      sv += (mv - m0) / eps;
      curv += (mlu + mu + mlv + mv - 4.0 * m0) / (eps * eps);
    }
  }
  var foam = 0.0;
  if (h1.x > 0.0) {
    let slopeMag = length(vec2f(su, sv));
    let crest = hVal + 0.35 * slopeMag + 0.12 * max(0.0, -curv);
    let baseFoam = clr_smooth01(h1.x, h1.x * 1.85, crest);
    if (baseFoam > 0.0) {
      let fl0 = clr_smooth01(1.2, 0.25, fp / 0.42);
      let fl1 = clr_smooth01(1.2, 0.25, fp / 0.15);
      let lace = 0.5
        + 0.7 * fl0 * clr_noise2(u * 2.4, v * 2.4, seed ^ 97u)
        + 0.35 * fl1 * clr_noise2(u * 6.8, v * 6.8, seed ^ 131u);
      let distFade = clr_smooth01(6.0, 0.5, fp);
      foam = clamp(baseFoam * clr_smooth01(0.22, 0.72, lace) * (0.25 + 0.75 * distFade), 0.0, 0.92);
    }
  }
  return ClrWaveEval(hVal, su, sv, curv, foam, slopeVarAdd);
}

// source: Tricard 2019 narrow-band phasor sand ripples; underwater/planet-ocean/src/dive/floor.rs Lines.
fn clr_ripple_height(u: f32, v: f32) -> f32 {
  let off = clr_ripple_tile_off();
  if (off == 0u) { return 0.0; }
  let r0 = prim_data[off];
  let r1 = prim_data[off + 1u];
  let n = bitcast<u32>(r0.x);
  let waves = r0.y;
  let amp = r0.z;
  let wl = max(0.02, r0.w);
  let uRot = (u * r1.x + v * r1.y) / wl;
  let vRot = (-u * r1.y + v * r1.x) / wl;
  let k = f32(n) / waves;
  let px = uRot * k;
  let py = vRot * k;
  let ix = i32(floor(px));
  let iy = i32(floor(py));
  let fx = px - f32(ix);
  let fy = py - f32(iy);
  let mask = n - 1u;
  let i0 = bitcast<u32>(ix) & mask;
  let i1 = (i0 + 1u) & mask;
  let j0 = (bitcast<u32>(iy) & mask) * n;
  let j1 = ((bitcast<u32>(iy) + 1u) & mask) * n;
  let base = off + 2u;
  let idx00 = j0 + i0;
  let idx10 = j0 + i1;
  let idx01 = j1 + i0;
  let idx11 = j1 + i1;
  let p00 = prim_data[base + (idx00 >> 1u)];
  let p10 = prim_data[base + (idx10 >> 1u)];
  let p01 = prim_data[base + (idx01 >> 1u)];
  let p11 = prim_data[base + (idx11 >> 1u)];
  let z00 = select(p00.xy, p00.zw, (idx00 & 1u) != 0u);
  let z10 = select(p10.xy, p10.zw, (idx10 & 1u) != 0u);
  let z01 = select(p01.xy, p01.zw, (idx01 & 1u) != 0u);
  let z11 = select(p11.xy, p11.zw, (idx11 & 1u) != 0u);
  let z = mix(mix(z00, z10, fx), mix(z01, z11, fx), fy);
  let mag = length(z);
  let c = z.x / max(1e-6, mag);
  let s = sqrt(max(0.0, 0.5 * (1.0 - c)));
  let prof = 1.0 - s * (1.35 - 0.35 * s);
  return amp * (0.5 * prof * (0.4 + 0.6 * min(1.0, mag)));
}

fn clr_relief_height(rA: vec4f, rB: vec4f, seed: u32, u: f32, v: f32) -> f32 {
  let s1 = max(0.02, rA.w);
  let s2 = max(0.01, rB.y);
  let n1 = clr_noise2(u / s1, v / s1, seed ^ 7u);
  let n2 = clr_noise2(u / s2 + 0.35 * n1, v / s2 - 0.25 * n1, seed ^ 23u);
  let rip = sin((u * 0.85 + v * 0.52) / s2 * CLR_PI + 1.8 * n1);
  let sharp = clamp(rB.z, 0.0, 1.0);
  let h1 = rA.z * ((1.0 - sharp) * n1 + sharp * (1.0 - abs(n1) * 1.8));
  let h2 = rB.x * ((1.0 - 0.5 * sharp) * rip * 0.5 + n2 * 0.7);
  return rA.x * u + rA.y * v + h1 + h2;
}

fn clr_relief_eval(rA: vec4f, rB: vec4f, seed: u32, u: f32, v: f32, fp: f32) -> ClrReliefEval {
  let s1 = max(0.02, rA.w);
  let s2 = max(0.01, rB.y);
  let n1 = clr_noise2(u / s1, v / s1, seed ^ 7u);
  let n2 = clr_noise2(u / s2 + 0.35 * n1, v / s2 - 0.25 * n1, seed ^ 23u);
  let hVal = clr_relief_height(rA, rB, seed, u, v);
  let eps = max(0.01, min(0.15 * s2, 0.5 * fp + 0.015));
  let su = (clr_relief_height(rA, rB, seed, u + eps, v) - hVal) / eps;
  let sv = (clr_relief_height(rA, rB, seed, u, v + eps) - hVal) / eps;
  let grain = clr_noise2(u / (s2 * 0.31), v / (s2 * 0.31), seed ^ 71u);
  let shade = clamp(1.0 + rB.w * (0.65 * n2 + 0.45 * grain), 0.35, 1.55);
  let sec = clr_smooth01(0.15, 0.65, 0.5 + 0.8 * n1 + 0.35 * n2);
  return ClrReliefEval(hVal, su, sv, shade, sec);
}

fn clr_surf_height(waveSlot: u32, p3: vec4f, p4: vec4f, rSeed: u32, u: f32, v: f32, fp: f32) -> f32 {
  if (waveSlot > 0u) {
    return clr_wave_height(waveSlot - 1u, u, v, fp);
  }
  var h = clr_relief_height(p3, p4, rSeed, u, v);
  if (p4.x > 0.0 && clr_ripple_tile_off() != 0u) {
    h += clr_ripple_height(u, v);
  }
  return h;
}
