// #import ../../shaders/phase.wgsl
// #import ./types.wgsl

// source: planet-air four-band solved atmosphere tables packed by weather.wasm air_pack.
struct AirHeader {
  rM: f32,
  topM: f32,
  kScat: u32,
  nOrder: u32,
  albedo: vec4f,
  night: vec4f,
  rgb0: vec4f,
  rgb1: vec4f,
  rgb2: vec4f,
  lam: vec4f,
  lampCount: u32,
  nNodes: u32,
  nPhase: u32,
  nZn: u32,
  nAx: u32,
  nTz: u32,
  nTm: u32,
  nc: u32,
  offNodes: u32,
  offEmin: u32,
  offTsun: u32,
  offZn: u32,
  offAx: u32,
  offGd: u32,
  offShA: u32,
  offPhase: u32,
  offScatChi: u32,
  offPhaseMeta: u32,
  offLamps: u32,
}

struct AirNode {
  ext: vec4f,
  sca0: vec4f,
  sca1: vec4f,
  locSca0: f32,
  locSca1: f32,
  scaleM: f32,
}

fn airHeader(base: u32) -> AirHeader {
  let h0 = volumeAirData[base];
  let h1 = volumeAirData[base + 1u];
  let h2 = volumeAirData[base + 2u];
  let h3 = volumeAirData[base + 3u];
  let h4 = volumeAirData[base + 4u];
  let h5 = volumeAirData[base + 5u];
  let h6 = volumeAirData[base + 6u];
  let h7 = volumeAirData[base + 7u];
  let h8 = volumeAirData[base + 8u];
  let h9 = volumeAirData[base + 9u];
  let h10 = volumeAirData[base + 10u];
  let h11 = volumeAirData[base + 11u];
  return AirHeader(
    h0.x, h0.y, u32(h0.z + 0.5), u32(h0.w + 0.5),
    h1, h2, h3, h4, h5, h6,
    u32(h7.x + 0.5), u32(h7.y + 0.5), u32(h7.z + 0.5), u32(h7.w + 0.5),
    u32(h8.x + 0.5), u32(h8.y + 0.5), u32(h8.z + 0.5), u32(h8.w + 0.5),
    base + u32(h9.x + 0.5), base + u32(h9.y + 0.5), base + u32(h9.z + 0.5), base + u32(h9.w + 0.5),
    base + u32(h10.x + 0.5), base + u32(h10.y + 0.5), base + u32(h10.z + 0.5), base + u32(h10.w + 0.5),
    base + u32(h11.x + 0.5), base + u32(h11.y + 0.5), base + u32(h11.z + 0.5),
  );
}

fn airScalar(vec4Base: u32, idx: u32) -> f32 {
  return volumeAirData[vec4Base + (idx >> 2u)][idx & 3u];
}

fn airFindAxis(vec4Base: u32, n: u32, val: f32) -> vec2f {
  if (n < 2u) { return vec2f(0.0, 0.0); }
  var lo = 0u;
  var hi = n - 1u;
  for (var step = 0u; step < 7u; step++) {
    if (lo + 1u >= hi) { break; }
    let mid = (lo + hi) >> 1u;
    if (airScalar(vec4Base, mid) <= val) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  let a = airScalar(vec4Base, lo);
  let b = airScalar(vec4Base, lo + 1u);
  let f = clamp((val - a) / max(b - a, 1e-12), 0.0, 1.0);
  return vec2f(f32(lo), f);
}

fn airAltM(pointM: vec3f, upRef: vec3f, rM: f32) -> f32 {
  let rel = pointM - upRef * rM;
  let s = dot(rel, rel) + 2.0 * rM * dot(rel, upRef);
  return s / (sqrt(max(s + rM * rM, 0.0)) + rM);
}

fn airNode(ah: AirHeader, zM: f32) -> AirNode {
  if (zM > ah.topM) {
    return AirNode(vec4f(0.0), vec4f(0.0), vec4f(0.0), 0.0, 0.0, ah.topM * 0.05);
  }
  let u = sqrt(clamp(zM / max(ah.topM, 1.0), 0.0, 1.0)) * f32(ah.nNodes - 1u);
  let i = min(u32(u), ah.nNodes - 2u);
  let f = u - f32(i);
  let a = ah.offNodes + i * 4u;
  let b = a + 4u;
  let ext = mix(volumeAirData[a], volumeAirData[b], f);
  let sca0 = mix(volumeAirData[a + 1u], volumeAirData[b + 1u], f);
  let sca1 = mix(volumeAirData[a + 2u], volumeAirData[b + 2u], f);
  let scales = mix(volumeAirData[a + 3u], volumeAirData[b + 3u], f);
  return AirNode(ext, sca0, sca1, scales.x, scales.y, max(scales.z, ah.topM * 0.01));
}

fn airLit(ah: AirHeader, zM: f32, ms: f32) -> vec4f {
  let u = sqrt(clamp(zM / max(ah.topM, 1.0), 0.0, 1.0)) * f32(ah.nTz - 1u);
  let i = min(u32(u), ah.nTz - 2u);
  let f = u - f32(i);
  let e0 = mix(airScalar(ah.offEmin, i), airScalar(ah.offEmin, i + 1u), f);
  let el = asin(clamp(ms, -1.0, 1.0));
  if (el <= e0) { return vec4f(0.0); }
  let x = sqrt(min((el - e0) / max(1.5707963 - e0, 1e-6), 1.0)) * f32(ah.nTm - 1u);
  let j = min(u32(x), ah.nTm - 2u);
  let g = x - f32(j);
  let k = ah.offTsun + i * ah.nTm + j;
  let r0 = mix(volumeAirData[k], volumeAirData[k + 1u], g);
  let r1 = mix(volumeAirData[k + ah.nTm], volumeAirData[k + ah.nTm + 1u], g);
  return mix(r0, r1, f);
}

fn airPhase(ah: AirHeader, slot: u32, cosTheta: f32) -> vec4f {
  let u = sqrt(acos(clamp(cosTheta, -1.0, 1.0)) / VOL_PI) * f32(ah.nPhase - 1u);
  let i = min(u32(u), ah.nPhase - 2u);
  let f = u - f32(i);
  let k = ah.offPhase + slot * ah.nPhase + i;
  return mix(volumeAirData[k], volumeAirData[k + 1u], f);
}

fn airGroundSky(ah: AirHeader, ms: f32) -> vec4f {
  let ja = airFindAxis(ah.offAx, ah.nAx, ms);
  let j = u32(ja.x);
  return mix(volumeAirData[ah.offGd + j], volumeAirData[ah.offGd + j + 1u], ja.y);
}

fn airSkyJ(ah: AirHeader, zM: f32, ms: f32) -> vec4f {
  let iz = airFindAxis(ah.offZn, ah.nZn, zM);
  let ja = airFindAxis(ah.offAx, ah.nAx, ms);
  let i = u32(iz.x);
  let j = u32(ja.x);
  let f = iz.y;
  let g = ja.y;
  let k00 = ah.offShA + (i * ah.nAx + j) * ah.nc;
  let k01 = ah.offShA + (i * ah.nAx + j + 1u) * ah.nc;
  let k10 = ah.offShA + ((i + 1u) * ah.nAx + j) * ah.nc;
  let k11 = ah.offShA + ((i + 1u) * ah.nAx + j + 1u) * ah.nc;
  let r0 = mix(volumeAirData[k00], volumeAirData[k01], g);
  let r1 = mix(volumeAirData[k10], volumeAirData[k11], g);
  return max(mix(r0, r1, f), vec4f(0.0));
}

// source: planet-air Air::later, 4th-order spherical harmonics multiple-scattering source per metre per unit flux.
fn airLater(ah: AirHeader, zM: f32, node: AirNode, upCos: f32, ms: f32, cosPhi: f32) -> vec4f {
  if (ms <= -0.42) { return vec4f(0.0); }
  let iz = airFindAxis(ah.offZn, ah.nZn, zM);
  let ja = airFindAxis(ah.offAx, ah.nAx, ms);
  let i = u32(iz.x);
  let j = u32(ja.x);
  let f = iz.y;
  let g = ja.y;
  let w00 = (1.0 - f) * (1.0 - g);
  let w01 = (1.0 - f) * g;
  let w10 = f * (1.0 - g);
  let w11 = f * g;
  let b00 = ah.offShA + (i * ah.nAx + j) * ah.nc;
  let b01 = ah.offShA + (i * ah.nAx + j + 1u) * ah.nc;
  let b10 = ah.offShA + ((i + 1u) * ah.nAx + j) * ah.nc;
  let b11 = ah.offShA + ((i + 1u) * ah.nAx + j + 1u) * ah.nc;

  var per = array<vec4f, 5>(vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0));
  let s = sqrt(max(1.0 - upCos * upCos, 0.0));
  var c0 = 1.0;
  var c1 = cosPhi;
  var pmm = 1.0;
  var k = 0u;
  let nOrd = min(ah.nOrder, 4u);
  for (var q = 0u; q <= nOrd; q++) {
    if (q > 0u) {
      pmm *= s * sqrt(f32(2u * q - 1u) / f32(2u * q));
      if (q > 1u) {
        let t = 2.0 * cosPhi * c1 - c0;
        c0 = c1;
        c1 = t;
      }
    }
    let cq = select(select(c1, c1, q > 1u), 1.0, q == 0u);
    let wq = select(1.41421356, 1.0, q == 0u) * cq;
    var p0 = 0.0;
    var p1 = pmm;
    for (var l = q; l <= nOrd; l++) {
      let basis = p1 * wq;
      let mom = w00 * volumeAirData[b00 + k]
        + w01 * volumeAirData[b01 + k]
        + w10 * volumeAirData[b10 + k]
        + w11 * volumeAirData[b11 + k];
      per[l] += basis * mom;
      k += 1u;
      let lf = f32(l);
      let qf = f32(q);
      let den = sqrt((lf + 1.0) * (lf + 1.0) - qf * qf);
      let pNext = ((2.0 * lf + 1.0) * upCos * p1 - sqrt(max(lf * lf - qf * qf, 0.0)) * p0) / max(den, 1e-6);
      p0 = p1;
      p1 = pNext;
    }
  }

  var scattered = vec4f(0.0);
  if (node.locSca0 > 1e-20) {
    for (var l = 0u; l <= nOrd; l++) {
      scattered += (node.locSca0 * volumeAirData[ah.offScatChi + l]) * per[l];
    }
  }
  if (ah.kScat >= 2u && node.locSca1 > 1e-20) {
    for (var l = 0u; l <= nOrd; l++) {
      scattered += (node.locSca1 * volumeAirData[ah.offScatChi + 5u + l]) * per[l];
    }
  }
  return max(scattered, vec4f(0.0));
}

fn airLampFlux4(ah: AirHeader, li: u32) -> vec4f {
  return volumeAirData[ah.offLamps + li * 2u + 1u];
}

fn airLampRad(ah: AirHeader, li: u32) -> f32 {
  return volumeAirData[ah.offLamps + li * 2u].w;
}

fn airPhaseOmega(ah: AirHeader, kind: u32) -> vec4f {
  return volumeAirData[ah.offPhaseMeta + kind * 3u];
}

fn airToRgb(ah: AirHeader, light4: vec4f) -> vec3f {
  return vec3f(dot(ah.rgb0, light4), dot(ah.rgb1, light4), dot(ah.rgb2, light4));
}

fn airTransToRgb(ah: AirHeader, trans4: vec4f) -> vec3f {
  let w0 = max(dot(ah.rgb0, vec4f(1.0)), 1e-6);
  let w1 = max(dot(ah.rgb1, vec4f(1.0)), 1e-6);
  let w2 = max(dot(ah.rgb2, vec4f(1.0)), 1e-6);
  return clamp(vec3f(dot(ah.rgb0, trans4) / w0, dot(ah.rgb1, trans4) / w1, dot(ah.rgb2, trans4) / w2), vec3f(0.0), vec3f(1.0));
}

fn airMeanT4(tau: vec4f) -> vec4f {
  let small = vec4f(1.0) - 0.5 * tau + (1.0 / 6.0) * tau * tau;
  let large = (vec4f(1.0) - exp(-min(tau, vec4f(80.0)))) / max(tau, vec4f(1e-12));
  return select(large, small, tau < vec4f(1e-2));
}

// source: look.rs plates, Snell ice-plate parhelia and circumzenithal arc in 4 bands (4*pi sr^-1).
fn airPlates(ray: vec3f, sunDir: vec3f, up: vec3f) -> vec4f {
  let c = dot(ray, sunDir);
  let sz = dot(sunDir, up);
  if (c < 0.55 || c > 0.94 || sz <= 0.0) { return vec4f(0.0); }
  let dzCos = dot(ray, up);
  let ch = sqrt(max(1.0 - sz * sz, 1e-6));
  let dz = asin(clamp(dzCos, -1.0, 1.0)) - asin(clamp(sz, -1.0, 1.0));
  let rFlat = ray - up * dzCos;
  let sFlat = sunDir - up * sz;
  let rl = sqrt(max(dot(rFlat, rFlat), 1e-6));
  let da = acos(clamp(dot(rFlat, sFlat) / (rl * ch), -1.0, 1.0));
  let ns = vec4f(1.3175, 1.3143, 1.3104, 1.3078);
  var plates = vec4f(0.0);
  for (var b = 0u; b < 4u; b++) {
    let n = ns[b];
    var v = 0.0;
    let m = 0.5 * sqrt(max(n * n - sz * sz, 0.0)) / ch;
    if (m < 1.0 && abs(dz) < 0.06) {
      let a = 2.0 * asin(m) - VOL_PI / 3.0;
      let x = da - a;
      let along = select(exp(-x / 0.030), exp(-(x / 0.007) * (x / 0.007)), x < 0.0);
      v += 0.0025 * 4.0 * VOL_PI * along * exp(-(dz / 0.022) * (dz / 0.022)) / (2.0 * 0.037 * 0.039 * ch);
    }
    let u = n * n - ch * ch;
    if (u < 1.0) {
      let e = asin(sqrt(max(u, 0.0)));
      let x = asin(clamp(dzCos, -1.0, 1.0)) - e;
      v += 0.004 * 4.0 * VOL_PI * exp(-(x / 0.006) * (x / 0.006)) * smoothstep(1.5, 0.6, da) / (0.0106 * 2.0);
    }
    plates[b] = v;
  }
  return plates;
}

fn airScatterSource(
  ah: AirHeader,
  bound: VolumeBound,
  zM: f32,
  node: AirNode,
  localUp: vec3f,
  ray: vec3f,
  cloudShade: f32,
) -> vec4f {
  let upCos = dot(localUp, ray);
  let lamps = min(bound.lampCount, min(ah.lampCount, 4u));
  var src = vec4f(0.0);
  for (var li = 0u; li < lamps; li++) {
    let lamp = volumeLamps[bound.lampFirst + li];
    if (lamp.kind == 1u) { continue; }
    let sunDir = lamp.direction;
    let sunE = airLampFlux4(ah, li);
    let ms = dot(localUp, sunDir);
    let cs = dot(ray, sunDir);
    let e = airLit(ah, zM, ms);
    if (max(max(e.x, e.y), max(e.z, e.w)) > 0.0) {
      let p0 = airPhase(ah, 0u, cs);
      src += node.sca0 * p0 * (INV_FOUR_PI * cloudShade) * e * sunE;
      if (ah.kScat >= 2u) {
        let p1 = airPhase(ah, 1u, cs);
        src += node.sca1 * p1 * (INV_FOUR_PI * cloudShade) * e * sunE;
      }
    }
    if (ms > -0.42) {
      let den = sqrt(max((1.0 - ms * ms) * (1.0 - upCos * upCos), 1e-12));
      let cosPhi = clamp((cs - ms * upCos) / den, -1.0, 1.0);
      src += airLater(ah, zM, node, upCos, ms, cosPhi) * sunE;
    }
  }
  return max(src, vec4f(0.0));
}

// source: planet-air view.rs dispersed solar disc with wavelength-dependent limb darkening.
fn airSunDisc(
  ah: AirHeader,
  bound: VolumeBound,
  ray: vec3f,
  ta4: vec4f,
  cloudTrans: f32,
) -> vec4f {
  let lamps = min(bound.lampCount, min(ah.lampCount, 4u));
  var disc = vec4f(0.0);
  for (var li = 0u; li < lamps; li++) {
    let lamp = volumeLamps[bound.lampFirst + li];
    if (lamp.kind == 1u) { continue; }
    let rad = max(airLampRad(ah, li), lamp.angularRadiusRad);
    if (rad <= 0.0) { continue; }
    let cs = dot(ray, lamp.direction);
    if (cs <= 0.0) { continue; }
    let off = cross(ray, lamp.direction);
    let r2 = dot(off, off) / (rad * rad);
    if (r2 < 1.0) {
      let sunE = airLampFlux4(ah, li);
      let dark = vec4f(0.93) - 0.55 * (ah.lam - vec4f(0.39)) / 0.31;
      let intensity = (vec4f(1.0) - dark + dark * sqrt(1.0 - r2)) / (vec4f(1.0) - dark / 3.0);
      disc += cloudTrans * ta4 * sunE * intensity / (VOL_PI * rad * rad);
    }
  }
  return disc;
}

fn airSkyReflect(ah: AirHeader, bound: VolumeBound, hitM: vec3f, reflDir: vec3f) -> vec4f {
  let rM = ah.rM;
  let topM = ah.topM;
  let outerR = rM + topM;
  let localUp = normalize(hitM);
  let mu = max(dot(localUp, reflDir), 0.008);
  let tEnd = -rM * mu + sqrt(max(outerR * outerR - rM * rM * (1.0 - mu * mu), 0.0));
  var acc = vec4f(0.0);
  var tr = vec4f(1.0);
  var prevT = 0.0;
  for (var s = 0u; s < 6u; s++) {
    let f = f32(s + 1u) / 6.0;
    let nextT = tEnd * f * f;
    let dt = nextT - prevT;
    let midP = hitM + reflDir * (prevT + 0.5 * dt);
    let zM = max(airAltM(midP, localUp, rM), 0.0);
    let node = airNode(ah, zM);
    let src = airScatterSource(ah, bound, zM, node, normalize(midP), reflDir, 1.0);
    let w = node.ext * dt;
    acc += tr * src * (airMeanT4(w) * dt);
    tr *= exp(-min(w, vec4f(80.0)));
    prevT = nextT;
  }
  return acc + tr * ah.night;
}

// source: Cox & Munk (1954) slope variance; planet-clouds render.rs deep ocean reflectance WATER.
fn airSeaRadiance(
  ah: AirHeader,
  bound: VolumeBound,
  hitM: vec3f,
  ray: vec3f,
  cloudShadowTau: f32,
) -> vec4f {
  let n0 = normalize(hitM);
  let v = -ray;
  let mv = max(dot(n0, v), 0.02);
  let m2 = 0.035;
  // source: planet-air WATER deep ocean spectral reflectance interpolated at [0.429, 0.473, 0.561, 0.627] um.
  let water = vec4f(0.0419, 0.0296, 0.0101, 0.0019);
  var direct = vec4f(0.0);
  var diffuse = vec4f(VOL_PI) * ah.night;
  var glitter = vec4f(0.0);
  var thruMean = 1.0;
  let lamps = min(bound.lampCount, min(ah.lampCount, 4u));
  for (var li = 0u; li < lamps; li++) {
    let lamp = volumeLamps[bound.lampFirst + li];
    if (lamp.kind == 1u) { continue; }
    let s = lamp.direction;
    let sunE = airLampFlux4(ah, li);
    let mu0 = dot(n0, s);
    let sunAt = airLit(ah, 20.0, mu0) * sunE;
    let thru = 1.0 / (1.0 + 0.105 * cloudShadowTau * max(mu0, 0.1));
    let beam = exp(-min(cloudShadowTau * 0.55, 40.0));
    if (li == 0u) { thruMean = thru; }
    if (mu0 > 0.0) {
      direct += sunAt * (mu0 * thru);
      let hv = normalize(v + s);
      let cb = max(dot(hv, n0), 1e-3);
      let ci = clamp(dot(hv, v), 0.0, 1.0);
      let fres = 0.02 + 0.98 * pow(1.0 - ci, 5.0);
      let pr = exp(-min(((1.0 - cb * cb) / (cb * cb)) / m2, 40.0)) / (VOL_PI * m2);
      let gl = fres * pr / (4.0 * (mv + 0.03) * cb * cb * cb * cb);
      glitter += sunAt * (beam * gl);
    }
    diffuse += airGroundSky(ah, mu0) * sunE * (0.35 + 0.65 * thru);
  }
  let fs = clamp(0.02 + 0.98 * pow(1.0 - mv, 5.0) / (1.0 + 22.0 * m2 * (1.0 - mv)), 0.0, 1.0);
  var reflDir = ray - n0 * (2.0 * dot(ray, n0));
  if (dot(reflDir, n0) < 0.008) {
    reflDir = normalize(reflDir + n0 * (0.016 - dot(reflDir, n0)));
  }
  let skyRefl = airSkyReflect(ah, bound, hitM, reflDir);
  return water / VOL_PI * (direct + diffuse) * (1.0 - fs) + glitter + skyRefl * (fs * (0.30 + 0.70 * thruMean));
}
