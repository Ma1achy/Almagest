fn airWeatherGrad(h: u32, x: f32, y: f32, z: f32) -> f32 {
  let a = f32(h & 1023u) * (2.0 / 1023.0) - 1.0;
  let b = f32((h >> 10u) & 1023u) * (2.0 / 1023.0) - 1.0;
  let c = f32((h >> 20u) & 1023u) * (2.0 / 1023.0) - 1.0;
  return a * x + b * y + c * z;
}

fn airWeatherNoise(p: vec3f, seed: u32) -> f32 {
  let fl = floor(p);
  let i = i32(fl.x);
  let j = i32(fl.y);
  let k = i32(fl.z);
  let f = p - fl;
  let u = noise_fade(f.x);
  let v = noise_fade(f.y);
  let q = noise_fade(f.z);
  let c000 = airWeatherGrad(lattice_weather(u32(i), u32(j), u32(k), seed), f.x, f.y, f.z);
  let c100 = airWeatherGrad(lattice_weather(u32(i + 1), u32(j), u32(k), seed), f.x - 1.0, f.y, f.z);
  let c010 = airWeatherGrad(lattice_weather(u32(i), u32(j + 1), u32(k), seed), f.x, f.y - 1.0, f.z);
  let c110 = airWeatherGrad(lattice_weather(u32(i + 1), u32(j + 1), u32(k), seed), f.x - 1.0, f.y - 1.0, f.z);
  let c001 = airWeatherGrad(lattice_weather(u32(i), u32(j), u32(k + 1), seed), f.x, f.y, f.z - 1.0);
  let c101 = airWeatherGrad(lattice_weather(u32(i + 1), u32(j), u32(k + 1), seed), f.x - 1.0, f.y, f.z - 1.0);
  let c011 = airWeatherGrad(lattice_weather(u32(i), u32(j + 1), u32(k + 1), seed), f.x, f.y - 1.0, f.z - 1.0);
  let c111 = airWeatherGrad(lattice_weather(u32(i + 1), u32(j + 1), u32(k + 1), seed), f.x - 1.0, f.y - 1.0, f.z - 1.0);
  return 3.52 * mix(mix(mix(c000, c100, u), mix(c010, c110, u), v), mix(mix(c001, c101, u), mix(c011, c111, u), v), q);
}

fn airWaveHash(k: u32) -> f32 {
  return f32(lattice_mix(k) >> 8u) * (1.0 / 16777216.0);
}

fn airDomeAt(domeOff: u32, dir: vec3f) -> vec4f {
  let el = asin(clamp(dir.z, 0.0, 1.0));
  var az = atan2(dir.y, dir.x);
  if (az < 0.0) { az += AIR_TAU; }
  let u = az / AIR_TAU * f32(AIR_DOME_NA);
  let f0 = floor(u);
  let i0 = u32(f0) % AIR_DOME_NA;
  let i1 = (i0 + 1u) % AIR_DOME_NA;
  let fu = u - f0;
  let v = sqrt(clamp(el / (0.5 * AIR_PI), 0.0, 1.0)) * f32(AIR_DOME_NE - 1u);
  let j0 = min(u32(v), AIR_DOME_NE - 2u);
  let j1 = j0 + 1u;
  let fv = clamp(v - f32(j0), 0.0, 1.0);
  let r0 = mix(airV4(domeOff + (j0 * AIR_DOME_NA + i0) * 4u), airV4(domeOff + (j0 * AIR_DOME_NA + i1) * 4u), fu);
  let r1 = mix(airV4(domeOff + (j1 * AIR_DOME_NA + i0) * 4u), airV4(domeOff + (j1 * AIR_DOME_NA + i1) * 4u), fu);
  return mix(r0, r1, fv);
}

// source: Cox & Munk 1954; planet-air view.rs footprint-filtered waves.
fn airWavesAt(q0: vec3f, d: vec3f, n: vec3f, foot: f32, waves: f32) -> AirWaves {
  let v2 = waves + 2e-3;
  let v = -d;
  let cv = max(dot(v, n), 0.004);
  let basis = airAround(n);
  let east = basis.east;
  let north = basis.north;
  let flat = d - n * dot(d, n);
  let ahead = select(east, normalize(flat), dot(flat, flat) > 1e-12);
  let side = cross(n, ahead);
  var gx = 0.0;
  var gy = 0.0;
  var left = v2;
  let footM = foot * 1e3;
  let fx = footM / cv;
  if (fx < 1500.0) {
    let wx = q0.x * 1e3;
    let wy = q0.y * 1e3;
    let ae = dot(ahead, east);
    let an = dot(ahead, north);
    let share = v2 * 0.75 / 26.0;
    var waveLen = 90.0;
    for (var k = 0u; k < 26u; k++) {
      let th = 0.35 + 2.2 * (airWaveHash(k + 300u) - 0.5) * (0.5 + f32(k) / 26.0);
      let c = cos(th);
      let sn = sin(th);
      let along = abs(c * ae + sn * an);
      let blur = length(vec2f(along * fx, (1.0 - along) * footM)) / waveLen;
      let keep = exp(-(blur * 2.6) * (blur * 2.6));
      if (keep >= 0.02) {
        let group = 0.6 + 0.8 * airWaveHash(k + 900u);
        let ph = AIR_TAU * ((wx * c + wy * sn) / waveLen + airWaveHash(k + 100u)
          + 0.35 * airWeatherNoise(vec3f(wx / waveLen / 5.0 * group, wy / waveLen / 5.0, f32(k)), 77u));
        let amp = sqrt(2.0 * share) * (1.0 + 0.6 * airWeatherNoise(vec3f(wx / 400.0, wy / 400.0, f32(k) * 3.0), 78u));
        let sl = amp * keep * (cos(ph) + 0.25 * cos(2.0 * ph));
        gx += sl * c;
        gy += sl * sn;
        left -= share * keep * keep;
      }
      waveLen *= 0.82;
    }
  }
  left = max(left, v2 * 0.12);
  let nr = normalize(n - east * gx - north * gy);
  return AirWaves(gx, gy, left, v2, cv, east, north, ahead, side, nr);
}

// #import ../../../../core/physics/light/within/beckmann.wgsl
fn airWaveMasking(cosine: f32, meanSquareSlope: f32) -> f32 {
  let scaled = max(cosine / sqrt(meanSquareSlope * max(1.0 - cosine * cosine, 1e-9)), 0.02);
  if (scaled > 2.5) { return 0.0; }
  return beckmann_lambda(scaled);
}

fn airWaveGlitter(w: AirWaves, v: vec3f, s: vec3f, n: vec3f) -> f32 {
  let hv = normalize(s + v);
  let cb = dot(hv, n);
  let ci = max(dot(v, hv), 0.0);
  let ms = dot(n, s);
  if (ms <= -0.012 || cb <= 0.05) {
    return 0.0;
  }
  let sx = -dot(hv, w.east) / cb - w.gx;
  let sy = -dot(hv, w.north) / cb - w.gy;
  let tb = sx * sx + sy * sy;
  let pdf = airEx(-tb / w.left) / (AIR_PI * w.left);
  let f = fresnel(ci, SEA_INDEX);
  let hide = 1.0 / (1.0 + airWaveMasking(clamp(dot(v, n), 0.0, 1.0), w.v2)
    + airWaveMasking(clamp(ms, 0.0, 1.0), w.v2));
  let cb2 = cb * cb;
  return pdf * f * hide / (4.0 * w.cv * cb2 * cb2);
}

fn airGround(base: u32, sea: bool, p: vec3f, d: vec3f, foot: f32, jit: f32) -> vec4f {
  let r = airHead(base, AIR_H_RADIUS_KM);
  let soil = airGroundSoil(base, sea, p);
  let u = airUp(p, r);
  let p1 = p + u * (5e-3 + 0.02 * foot);
  let q = airArc(p1, r);
  let v = -d;
  let sunCount = airHeadU32(base, AIR_H_SUN_COUNT);
  let scatCount = airHeadU32(base, AIR_H_SCAT_COUNT);
  let sunBase = base + airHeadU32(base, AIR_H_OFF_SUNS);
  let hasSolved = airHeadU32(base, AIR_H_HAS_SOLVED) != 0u;
  var fDrop = 0.0;
  var fIce = 0.0;
  var fRain = 0.0;
  if (hasSolved) {
    let phaseBase = base + airHeadU32(base, AIR_H_OFF_PHASES);
    fDrop = airV4(phaseBase + scatCount * AIR_PHASE_WORDS + 4u).y;
    fIce = airV4(phaseBase + (scatCount + 1u) * AIR_PHASE_WORDS + 4u).y;
    fRain = airV4(phaseBase + (scatCount + 3u) * AIR_PHASE_WORDS + 4u).y;
  }
  var waves = AirWaves(0.0, 0.0, 0.037, 0.037, 1.0, vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), soil.normal);
  if (soil.wet != 0u) {
    waves = airWavesAt(airArc(p, r), d, soil.normal, foot, airHead(base, AIR_H_WAVES));
  }
  var direct = vec4f(0.0);
  var diffuse = vec4f(0.0);
  var gl = vec4f(0.0);
  for (var i = 0u; i < sunCount; i++) {
    let sunOff = sunBase + i * AIR_SUN_WORDS;
    let sunD = airV3(sunOff);
    let sunRad = airWord(sunOff + 3u);
    let sunE = airV4(sunOff + 4u);
    let c = dot(soil.normal, sunD);
    let e = airSunAt(base, p, sunD) * sunE;
    if (airBmax(e) > 0.0 && (c > 0.0 || (soil.wet != 0u && c > -0.012))) {
      let seen = airGroundOver(base, p1, sunD, sunRad, foot);
      if (seen > 0.0) {
        let t = airToward(base, i, p1, q, foot, jit, false, 1e3);
        let k = seen * airEx(-t.x * (1.0 - fDrop) - t.y * (1.0 - fIce) - t.w * (1.0 - fRain) - 0.5 * t.z);
        let sharp = seen * airEx(-t.x - t.y - t.z - t.w);
        if (c > 0.0) {
          direct += e * c * k;
        }
        if (soil.wet != 0u) {
          gl += e * airWaveGlitter(waves, v, sunD, soil.normal) * sharp;
        }
      }
    }
    if (hasSolved) {
      diffuse += airGroundSky(base, dot(u, sunD)) * sunE;
    }
  }
  diffuse += AIR_PI * airV4(base + AIR_H_NIGHT);
  if (airLevelInside(base, q) > 0.0) {
    let pair = airFieldBlend(base, q, false);
    let f = pair[0];
    let c = pair[1];
    let k = (f.m1 - c.m1) * soil.normal.x + (f.m2 - c.m2) * soil.normal.y + (f.m3 - c.m3) * soil.normal.z;
    diffuse = max(diffuse + AIR_PI * (f.m0 - c.m0) - 2.0 * AIR_PI * k, vec4f(0.0));
  }
  let down = direct + diffuse;
  var reflected = vec4f(0.0);
  var fs = 0.0;
  if (soil.wet != 0u) {
    let sig = sqrt(waves.left * 0.5);
    let useDome = soil.normal.z > 0.999 && airHeadU32(base, AIR_H_HAS_DOME) != 0u;
    let domeOff = base + airHeadU32(base, AIR_H_OFF_DOME);
    let qPos = vec3f(-1.7320508, 0.0, 1.7320508);
    let qWts = vec3f(1.0 / 6.0, 2.0 / 3.0, 1.0 / 6.0);
    var back = vec4f(0.0);
    var ws = 0.0;
    var fSum = 0.0;
    for (var j1 = 0u; j1 < 3u; j1++) {
      for (var j2 = 0u; j2 < 3u; j2++) {
        let w = normalize(waves.nr + waves.ahead * (qPos[j1] * sig) + waves.side * (qPos[j2] * sig));
        let co = dot(v, w);
        if (co <= 0.001) { continue; }
        var refl = d + w * (2.0 * co);
        let rn = dot(refl, soil.normal);
        if (rn < 0.004) {
          refl = normalize(refl + soil.normal * (0.008 - 2.0 * rn));
        }
        let fr = fresnel(co, SEA_INDEX);
        let wt = qWts[j1] * qWts[j2] * co;
        ws += wt;
        fSum += wt * fr;
        if (useDome) {
          back += airDomeAt(domeOff, refl) * (wt * fr);
        }
      }
    }
    let invW = 1.0 / max(ws, 1e-6);
    fs = clamp(fSum * invW, 0.0, 1.0);
    if (useDome) {
      reflected = back * invW;
    } else {
      var amb = airV4(base + AIR_H_NIGHT) * AIR_PI;
      if (hasSolved) {
        for (var i = 0u; i < sunCount; i++) {
          let sunOff = sunBase + i * AIR_SUN_WORDS;
          amb += airGroundSky(base, dot(soil.normal, airV3(sunOff))) * airV4(sunOff + 4u);
        }
      }
      let el = clamp(dot(v, soil.normal), 0.0, 1.0);
      let kk = (0.65 + 1.4 * pow(1.0 - el, 3.0)) / AIR_PI;
      reflected = amb * (fs * kk);
    }
  }
  return soil.albedo / AIR_PI * down * (1.0 - fs) + gl + reflected;
}
