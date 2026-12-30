// #import ../march/types.wgsl
// #import ../march/noise.wgsl

const CLOUD_HEADER_STRIDE: u32 = 8u;
const CLOUD_CLUSTER_STRIDE: u32 = 2u;
const CLOUD_PUFF_STRIDE: u32 = 2u;
const CLOUD_SHEET_STRIDE: u32 = 6u;

@group(0) @binding(9) var<storage, read> cloudHeaders: array<vec4f>;
@group(0) @binding(10) var<storage, read> cloudClusters: array<vec4f>;
@group(0) @binding(11) var<storage, read> cloudPuffs: array<vec4f>;
@group(0) @binding(12) var<storage, read> cloudSheets: array<vec4f>;
@group(0) @binding(13) var<storage, read> cloudTerrain: array<vec4f>;

fn cloudWaterPerM(heightAboveBaseM: f32) -> f32 {
  // source: planet-clouds light/field.rs water(hz) converted from 1/km to 1/m.
  let ramp = smoothstep(0.0, 1500.0, heightAboveBaseM);
  return (22.0 + 112.0 * pow(max(ramp, 0.0), 0.55)) * 1e-3;
}

fn cloudLeftDry(dry: f32, ice: f32) -> f32 {
  // source: planet-clouds light/field.rs left(dry, ice).
  let a = 1.0 - smoothstep(0.42, 0.72, dry) * (1.0 - ice);
  let b = 1.0 - 0.96 * smoothstep(0.0, 0.85, dry) * (1.0 - ice);
  return a * b;
}

fn cloudQuantile(p: f32) -> f32 {
  // source: Abramowitz & Stegun 26.2.23, planet-clouds noise.rs quantile.
  let c = clamp(p, 0.001, 0.999);
  let q = select(1.0 - c, c, c < 0.5);
  let s = select(1.0, -1.0, c < 0.5);
  let t = sqrt(-2.0 * log(q));
  return s * (t - (2.30753 + 0.27061 * t) / (1.0 + 0.99229 * t + 0.04481 * t * t));
}

fn cloudSeen(lengthM: f32, footM: f32) -> f32 {
  return smoothstep(1.6, 3.6, lengthM / max(footM, 1e-3));
}

fn cloudTangent(pointM: vec3f, east: vec3f, north: vec3f, up: vec3f, radiusM: f32) -> vec3f {
  let r = max(length(pointM), 1.0);
  let dir = pointM / r;
  let u = dot(dir, east);
  let v = dot(dir, north);
  let w = dot(dir, up);
  let horiz = sqrt(u * u + v * v);
  let arc = select(1.0, atan2(horiz, max(w, 1e-6)) / max(horiz, 1e-9), horiz > 1e-6) * radiusM;
  return vec3f(u * arc, v * arc, r - radiusM);
}

struct CloudHit {
  dropsPerM: f32,
  icePerM: f32,
  rainPerM: f32,
  roughness: f32,
  skipM: f32,
  capStepM: f32,
  normalLocal: vec3f,
  sunVisible: f32,
}

fn cloudCarvePuffs(
  q: vec3f,
  footM: f32,
  clusterFirst: u32,
  clusterCount: u32,
  freezeM: f32,
  glaciationM: f32,
) -> CloudHit {
  var hit = CloudHit(0.0, 0.0, 0.0, 0.0, 1e9, 1e9, vec3f(0.0), 1.0);
  if (clusterCount == 0u) { return hit; }

  var bestS = 0.0;
  var bestDry = 0.0;
  var bestBaseM = 1e9;
  var bestExtScale = 1.0;
  var bestScaleM = 60.0;
  var anyNear = false;
  var hasPuff = false;
  var puffGap = 1e9;

  for (var ci = 0u; ci < clusterCount; ci++) {
    let c0 = cloudClusters[(clusterFirst + ci) * CLOUD_CLUSTER_STRIDE];
    let c1 = cloudClusters[(clusterFirst + ci) * CLOUD_CLUSTER_STRIDE + 1u];
    let dc = q - c0.xyz;
    let dist = length(dc) - c0.w;
    if (dist > 0.0) {
      hit.skipM = min(hit.skipM, dist);
      continue;
    }
    anyNear = true;
    let pFirst = u32(c1.x);
    let pCount = u32(c1.y);
    let carveM = clamp(c1.z, 18.0, 160.0);
    let marginM = 3.1 * carveM + 95.0;

    for (var pi = 0u; pi < pCount; pi++) {
      let p0 = cloudPuffs[(pFirst + pi) * CLOUD_PUFF_STRIDE];
      let p1 = cloudPuffs[(pFirst + pi) * CLOUD_PUFF_STRIDE + 1u];
      let radM = p0.w;
      let squash = max(p1.x, 0.2);
      let dx = q.x - p0.x;
      let dy = q.y - p0.y;
      let dz = (q.z - p0.z) / squash;
      let l = sqrt(dx * dx + dy * dy + dz * dz);
      if (l > radM + marginM) {
        puffGap = min(puffGap, (l - (radM + marginM)) * squash);
        continue;
      }
      let horiz = sqrt(dx * dx + dy * dy);
      let stretch = select(1.0, min(squash + (1.0 - squash) * horiz / l, 1.0), l > 1e-3);
      let f = min((radM - l) * stretch, q.z - p1.z);
      if (!hasPuff) {
        bestS = f;
        bestDry = p1.y;
        bestBaseM = p1.z;
        bestExtScale = p1.w;
        bestScaleM = carveM;
        hasPuff = true;
      } else {
        // source: planet-clouds grow.rs smooth-union k = max(0.07 * r, 0.25 * cell).
        let blendK = max(0.07 * radM, 0.25 * carveM);
        let t = clamp(0.5 + 0.5 * (f - bestS) / blendK, 0.0, 1.0);
        bestS = bestS + (f - bestS) * t + blendK * t * (1.0 - t);
        bestDry += (p1.y - bestDry) * t;
        bestBaseM = min(bestBaseM, p1.z);
        bestExtScale += (p1.w - bestExtScale) * t;
        bestScaleM += (carveM - bestScaleM) * t;
      }
    }
  }

  if (!anyNear) { return hit; }
  if (!hasPuff) {
    hit.skipM = min(hit.skipM, max(puffGap, 0.0));
    return hit;
  }
  let roomM = 2.6 * bestScaleM + 80.0;
  if (bestS < -roomM) {
    hit.skipM = min(hit.skipM, -bestS - roomM);
    return hit;
  }

  let ice = select(select(0.0, 1.0, q.z >= freezeM), smoothstep(freezeM, glaciationM, q.z), glaciationM > freezeM);
  let dry = max(bestDry, 0.55 * ice);
  let hz = q.z - bestBaseM;
  if (hz < -55.0) {
    hit.skipM = min(hit.skipM, -55.0 - hz);
    return hit;
  }

  // source: planet-clouds light/field.rs Cloud::carve; skip noise deep inside opaque cores.
  if (bestS > 300.0 + 3.6 * bestScaleM && hz > 60.0 + 0.2 * bestScaleM && dry < 0.6) {
    let ext = min(cloudWaterPerM(hz) * cloudLeftDry(dry, ice) * bestExtScale, 0.14);
    hit.dropsPerM = ext * (1.0 - ice);
    hit.icePerM = ext * ice;
    hit.roughness = 1.0;
    hit.normalLocal = vec3f(0.0, 0.0, 1.0);
    return hit;
  }

  let calm = smoothstep(0.0, 250.0, hz);
  var scaleL = 3.4 * bestScaleM;
  var tBillow = 0.0;
  var fray = 0.0;
  var lost = 0.0;
  let foot = max(footM, 1.0);
  let rp = vec3f(0.8 * q.x + 0.6 * q.y, 0.8 * q.y - 0.6 * q.x, q.z);
  for (var o = 0u; o < 7u; o++) {
    let k = clamp((scaleL / foot - 2.0) / 2.4, 0.0, 1.0);
    let a = 0.36 * scaleL;
    if (k > 0.0) {
      let invL = 1.0 / scaleL;
      let sp = rp * invL + vec3f(5.1 * f32(o), 0.0, -3.3 * f32(o));
      let bDome = volBillow(sp, 907u + o * 13u);
      let nVal = volNoise(sp, 953u + o * 17u);
      tBillow += k * a * (bDome - 0.02) * 3.0;
      fray += k * a * nVal * 0.67;
    } else {
      lost += a * a;
    }
    scaleL /= 2.05;
    if (scaleL < 6.0) { break; }
  }

  let g = bestS + tBillow * (0.60 + 0.40 * calm) * (1.0 - 0.5 * dry) + 2.6 * dry * fray
    - 1.5 * dry * dry * max(bestScaleM, 50.0);
  let softM = min(8.0 + 0.35 * foot + 0.5 * sqrt(lost) + 0.4 * dry * max(bestScaleM, 50.0), 600.0);
  let edge = smoothstep(-0.7 * softM, softM, g)
    * smoothstep(-10.0, 50.0, hz + 60.0 * clamp(tBillow / max(bestScaleM, 20.0), -1.0, 1.0));
  if (edge <= 0.0) {
    hit.skipM = select(0.0, min(hit.skipM, 0.20 * roomM), bestS < -0.6 * roomM);
    return hit;
  }

  let ext = min(edge * cloudWaterPerM(hz) * (0.70 + 0.30 * smoothstep(0.0, 250.0, g)) * cloudLeftDry(dry, ice) * bestExtScale, 0.14);
  hit.dropsPerM = ext * (1.0 - ice);
  hit.icePerM = ext * ice;
  hit.roughness = 1.0 - 0.45 * ice;
  hit.normalLocal = vec3f(0.0, 0.0, 1.0);
  return hit;
}

fn cloudSheetEval(q: vec3f, footM: f32, sheetIndex: u32) -> CloudHit {
  var hit = CloudHit(0.0, 0.0, 0.0, 0.0, 1e9, 1e9, vec3f(0.0), 1.0);
  let b = sheetIndex * CLOUD_SHEET_STRIDE;
  let r0 = cloudSheets[b];
  let r1 = cloudSheets[b + 1u];
  let r2 = cloudSheets[b + 2u];
  let r3 = cloudSheets[b + 3u];
  let r4 = cloudSheets[b + 4u];
  let kind = u32(r0.x);

  // source: planet-clouds shapes.rs on_sphere cellular stratocumulus and mid-level sheets.
  if (kind == 0u) {
    let baseM = r0.y;
    let topM = r0.z;
    let extPerM = r0.w;
    let cover = r1.x;
    let cellM = max(r1.y, 300.0);
    let lumpy = r1.z;
    let rolls = r1.w;
    let iceShare = r2.x;
    let holes = r2.y;
    let dirSin = r2.z;
    let dirCos = r2.w;
    let seed = u32(r3.x);
    let depthM = max(topM - baseM, 40.0);
    if (q.z < baseM - 0.15 * depthM) { hit.skipM = baseM - 0.15 * depthM - q.z; return hit; }
    if (q.z > topM + 0.25 * depthM) { hit.skipM = q.z - (topM + 0.25 * depthM); return hit; }
    hit.skipM = 0.0;
    hit.capStepM = clamp(depthM * 0.28, 35.0, 420.0);

    let px = q.x + 28000.0 * volNoise(vec3f(q.x / 210000.0, q.y / 210000.0, 0.4), 341u + seed);
    let py = q.y + 28000.0 * volNoise(vec3f(q.x / 210000.0, q.y / 210000.0, 3.7), 342u + seed);
    let along = px * dirSin + py * dirCos;
    let across = py * dirSin - px * dirCos;
    var cf = 0.0;
    var miss = 0.0;
    var allW = 0.0;
    var bumpsM = 0.0;
    var gx = 0.0;
    var gy = 0.0;
    var scM = max(cellM * 4.2, 24000.0);
    var amp = 0.65;
    for (var i = 0u; i < 6u; i++) {
      let v = 1.0 - smoothstep(0.16, 0.44, footM / scM);
      allW += amp * amp;
      miss += amp * amp * (1.0 - v * v);
      if (v > 0.0) {
        let sd = 351u + 7u * i + seed;
        let wx = px + scM * 0.22 * volNoise(vec3f(px / (scM * 0.9), py / (scM * 0.9), 0.3), sd);
        let wy = py + scM * 0.22 * volNoise(vec3f(px / (scM * 0.9), py / (scM * 0.9), 4.7), sd + 1u);
        let c = volCells2d(vec2f(wx / scM, wy / scM), sd + 2u);
        let dome = 2.5 * (0.52 - c.x) + 0.7 * (smoothstep(0.0, 0.22, c.y - c.x) - 0.72);
        cf += amp * v * dome;
        if (scM < 10000.0) { bumpsM += v * min(0.07 * scM, 70.0 + 0.015 * scM) * dome; }
        if (i == 1u || i == 2u) {
          let eps = scM * 0.08;
          let cx = volCells2d(vec2f((wx + eps) / scM, wy / scM), sd + 2u);
          let cy = volCells2d(vec2f(wx / scM, (wy + eps) / scM), sd + 2u);
          let dxDome = (2.5 * (0.52 - cx.x) - 2.5 * (0.52 - c.x)) / eps;
          let dyDome = (2.5 * (0.52 - cy.x) - 2.5 * (0.52 - c.x)) / eps;
          gx += amp * v * dxDome * depthM * 0.55;
          gy += amp * v * dyDome * depthM * 0.55;
        }
      }
      scM *= 0.47;
      amp *= 0.68;
    }
    let missFrac = miss / max(allW, 1e-6);
    let band = volNoise(vec3f(along / (cellM * 26.0), across / (cellM * 6.5), 1.2), 385u + seed);
    let pocket = volFbm(vec3f(px / 95000.0, py / 95000.0, 0.5), 3u, 0.55, 391u + seed);
    let region = 0.72 * band + 0.58 * volNoise(vec3f(px / 170000.0, py / 170000.0, 2.3), 11u + seed);
    let localCov = clamp(cover + 0.46 * region - 0.42 * smoothstep(0.18, 1.10, pocket), 0.0, 0.99);
    let full = 2.6 * (localCov - 0.48);
    let openCell = (1.0 - smoothstep(-0.22, 0.45, full - 0.85 * smoothstep(0.35, 1.25, pocket))) * max(holes, 0.28);

    let cellSz = max(cellM * 3.2, 16000.0);
    let sn = 1.0 - smoothstep(0.05, 0.18, footM / cellSz);
    var wall = 0.35;
    if (sn > 0.0) {
      let cc = volCells2d(vec2f(px / cellSz, py / cellSz), 5u + seed);
      wall = 1.0 - smoothstep(0.04, 0.38, max(cc.y - cc.x, 0.0));
    }
    let rollWave = 0.5 + 0.5 * cos(6.2831853 * across / max(cellM * 1.4, 500.0) + 1.4 * band);
    let mc = 0.06 + 0.68 * min(full, 1.1) + 0.32 * cf + 0.34 * rolls * (rollWave - 0.5);
    let mo = 0.48 * full - 0.34 + (1.05 * wall - 0.40) * sn + 0.28 * cf;
    let tc = min(volSoftPositive(mc, 0.008 + 0.066 * missFrac), 1.6);
    let toVal = min(volSoftPositive(mo, 0.014 + 0.36 * (1.0 - sn)), 2.0);
    let tVal = mix(tc, toVal, openCell * 0.68);
    if (tVal <= 0.005) { return hit; }

    let zb = baseM + depthM * 0.12 * (1.0 - min(tVal, 1.0));
    let domeH = depthM * (0.22 + 0.78 * sqrt(min(tVal, 1.4))) * max(1.0 + 0.38 * cf, 0.20) + bumpsM * 0.65;
    let zt = zb + max(min(domeH, depthM * 1.15), 40.0);
    let sd = min(q.z - zb, zt - q.z);
    let softE = min(12.0 + 0.18 * footM, 0.18 * depthM);
    let edge = smoothstep(-0.6 * softE, softE, sd);
    if (edge <= 0.0) { return hit; }
    let hz = clamp((q.z - zb) / max(zt - zb, 30.0), 0.0, 1.0);
    let prof = mix(0.42, 1.40, hz);
    let kExt = min(extPerM * 0.55 * pow(tVal, 1.30) * exp(clamp(0.50 * cf, -1.0, 0.90)) * (1.0 - 0.02 * missFrac), extPerM * 1.35);
    let vExt = kExt * edge * prof;
    hit.dropsPerM = vExt * (1.0 - iceShare);
    hit.icePerM = vExt * iceShare;
    hit.roughness = 0.45 * lumpy;
    hit.normalLocal = normalize(vec3f(-gx, -gy, 1.0));
    return hit;
  }

  // source: planet-clouds shapes.rs thread, combed fibrous cirrus streaks and falling virga trails.
  if (kind == 1u) {
    let baseM = r0.y;
    let topM = r0.z;
    let extPerM = r0.w;
    let cover = r1.x;
    let cellM = max(r1.y, 400.0);
    let threads = r1.z;
    let fallM = max(r1.w, 200.0);
    let iceShare = r2.x;
    let dirSin = r2.y;
    let dirCos = r2.z;
    let trailE = r2.w;
    let trailN = r3.x;
    let seed = u32(r3.y);
    let depthM = max(topM - baseM, 60.0);
    let spanM = fallM + depthM;
    if (q.z > topM + 60.0) { hit.skipM = q.z - (topM + 60.0); return hit; }
    if (q.z < topM - spanM * 1.12) { hit.skipM = (topM - spanM * 1.12) - q.z; return hit; }
    hit.skipM = 0.0;
    hit.capStepM = clamp(depthM * 0.60, 180.0, 680.0);

    let h = max(topM - q.z, 0.0);
    let t = h / spanM;
    if (t > 1.12) { return hit; }
    let k = t * sqrt(t);
    let ko = 0.137 * f32(seed & 255u);
    let bend = volNoise(vec3f(q.x / 34000.0, q.y / 34000.0, 0.7 + ko), 44u + seed);
    let px = q.x - trailE * k + 2600.0 * bend * dirCos;
    let py = q.y - trailN * k - 2600.0 * bend * dirSin;
    let u = px * dirSin + py * dirCos;
    let v = px * dirCos - py * dirSin;
    let big = volNoise(vec3f(u / 26000.0, v / 13000.0, 1.3 + ko), 45u + seed)
      + 0.55 * volNoise(vec3f(u / 9000.0, v / 5500.0, 2.3 + ko), 46u + seed);

    var f = 0.0;
    var w = 1.0;
    var l = clamp(1.9 * cellM, 500.0, 3400.0);
    let longRatio = mix(1.6, 6.5, threads * smoothstep(0.25, 0.80, cover));
    var norm = 0.0;
    for (var o = 0u; o < 7u; o++) {
      let seen = cloudSeen(1.7 * l, footM);
      if (seen > 0.0) {
        let stretch = longRatio * (1.0 + 0.55 * f32(o) * threads);
        let nVal = volNoise(vec3f(u / (l * stretch), v / l, 0.35 * h / l + ko + 1.3 * f32(o)), 70u + seed + o * 11u);
        let strand = select(mix(nVal, 1.70 * (0.22 - abs(nVal)), 0.70 * threads), nVal, o < 2u);
        f += w * seen * strand;
      }
      norm += w * w;
      w *= 0.76;
      l *= 0.52;
    }
    let fNorm = f / sqrt(max(norm, 1e-6)) * 1.85 + 0.95 * big;
    let g = fNorm + cloudQuantile(clamp(cover, 0.03, 0.985)) * 1.35;
    let head = smoothstep(0.0, 0.20, (topM - q.z) / depthM) * smoothstep(1.0, 0.55, (topM - q.z) / spanM);
    let thin = smoothstep(1.10, 0.25, t);
    let edge = smoothstep(-0.35, 2.3, g);
    let val = extPerM * 1.35 * edge * edge * thin * max(head, 0.0) * mix(1.0, 1.35, smoothstep(0.35, 0.0, t));
    hit.dropsPerM = val * (1.0 - iceShare);
    hit.icePerM = val * iceShare;
    hit.roughness = 0.05;
    return hit;
  }

  // source: planet-clouds shapes.rs lifted, plate and stacked laminar wave saucers.
  if (kind == 2u) {
    let baseM = r0.y;
    let topM = r0.z;
    let extPerM = r0.w;
    let ampM = max(r1.x, 80.0);
    let waveLenM = max(r1.y, 1200.0);
    let centerE = r1.z;
    let centerN = r1.w;
    let halfM = max(r2.x, 800.0);
    let lackM = r2.y;
    let dirSin = r2.z;
    let dirCos = r2.w;
    let iceShare = r3.x;
    let seed = u32(r3.y);
    let dM = max(topM - baseM, 120.0);
    let loM = baseM - 0.15 * ampM;
    let hiM = topM + 1.25 * ampM;
    if (q.z < loM) { hit.skipM = loM - q.z; return hit; }
    if (q.z > hiM) { hit.skipM = q.z - hiM; return hit; }

    let dx = q.x - centerE;
    let dy = q.y - centerN;
    let along = dx * dirSin + dy * dirCos;
    let across = dy * dirSin - dx * dirCos;
    let sideLimit = 4.2 * halfM + 14000.0;
    if (abs(across) > sideLimit) { hit.skipM = abs(across) - sideLimit; return hit; }
    if (along < -2.4 * halfM) { hit.skipM = -2.4 * halfM - along; return hit; }
    let leeLimit = 4.2 * waveLenM;
    if (along > leeLimit) { hit.skipM = along - leeLimit; return hit; }
    hit.skipM = 0.0;
    hit.capStepM = clamp(dM * 0.04, 12.0, 42.0);

    let sideWob = across + 6000.0 * volNoise(vec3f(along / 40000.0, across / 22000.0, 0.5), 51u + seed);
    let side = smoothstep(4.2 * halfM + 14000.0, 1.3 * halfM + 3000.0, abs(sideWob));
    if (side <= 0.001) { return hit; }
    let upAbove = max(q.z - baseM, 0.0);
    let hump = exp(-pow(along / halfM, 2.0)) * exp(-upAbove / (0.35 * waveLenM)) * 0.9;
    let wob = 0.16 * volNoise(vec3f(across / 15000.0, 0.2, 0.9), 52u + seed)
      + 0.05 * volNoise(vec3f(across / 5000.0, along / 9000.0, 0.9), 53u + seed);
    let lee = smoothstep(-0.1 * waveLenM, 0.35 * waveLenM, along)
      * exp(-max(along, 0.0) / (4.2 * waveLenM))
      * cos(6.2831853 * ((along - 0.12 * upAbove) / waveLenM - 0.62 + wob));
    let peaks = 0.10 + 0.98 * smoothstep(-0.32, 0.42, volNoise(vec3f(across / 9000.0, 0.35 * along / waveLenM, 0.3), 56u + seed));
    let liftM = ampM * side * peaks * (hump + lee);
    let z0 = q.z - liftM;
    if (z0 < baseM - 100.0 || z0 > topM + 100.0) { return hit; }

    let leaf = volNoise(vec3f(z0 / (0.16 * max(dM, 300.0)), 0.37 * f32(seed & 63u), 0.1), 54u + seed)
      + 0.30 * volNoise(vec3f(z0 / (0.09 * max(dM, 300.0)), 0.77, 0.4 * f32(seed & 63u)), 55u + seed);
    let yLam = (z0 - baseM) / 180.0;
    let plates = mix(1.0, 1.55 * smoothstep(0.02, 0.34, abs(fract(yLam) - 0.5)) + 0.06, smoothstep(220.0, 700.0, dM));
    let edgeZ = smoothstep(baseM - 100.0, baseM + 0.12 * dM, z0) * smoothstep(topM + 100.0, topM - 0.25 * dM, z0);
    let fine = (18.0 * volNoise(vec3f(q.x / 1100.0, 0.55 * q.y / 1100.0, q.z / 550.0), 57u + seed)
      + 8.0 * volNoise(vec3f(q.x / 300.0, q.y / 300.0, q.z / 300.0), 58u + seed) * cloudSeen(300.0, footM))
      * min(ampM / 1000.0, 1.0);
    let g = (liftM - lackM * (1.0 + 0.36 * leaf + 1.3 * (1.0 - edgeZ)) + fine) / ampM;
    let val = extPerM * plates * smoothstep(0.0, 0.16, g) * min(0.35 + 1.2 * max(g, 0.0), 1.3);
    hit.dropsPerM = val * (1.0 - iceShare);
    hit.icePerM = val * iceShare;
    hit.roughness = 0.04;
    hit.normalLocal = vec3f(0.0, 0.0, 1.0);
    return hit;
  }

  // source: planet-clouds anvil.rs and shapes.rs Roof::at; Rankine half-body plume, dome, ring, knob, mammatus and rain.
  if (kind == 3u) {
    let cx = r0.y;
    let cy = r0.z;
    let baseM = r0.w;
    let topM = r1.x;
    let wideM = max(r1.y, 400.0);
    let reachM = max(r1.z, 2000.0);
    let roofShare = r1.w;
    let leanE = r2.x;
    let leanN = r2.y;
    let dirSin = r2.z;
    let dirCos = r2.w;
    let rainMmH = r3.x;
    let pouches = r3.y;
    let stopM = max(r3.z, 500.0);
    let seed = u32(r3.w);
    let freezeM = r4.x;

    let x = q.x - cx;
    let y = q.y - cy;
    let lidM = topM - 500.0;
    let depthScale = clamp((topM - baseM) / 11000.0, 0.42, 1.25);
    let anvilLo = lidM - 5500.0 * depthScale;
    let anvilHi = lidM + 1650.0;
    let horizDist = sqrt(x * x + y * y);
    let rainRad = wideM * 2.2;
    let anvilRad = min(reachM, 75000.0) * 1.15 + wideM * 4.5;
    if (q.z > anvilHi) {
      hit.skipM = q.z - anvilHi;
      return hit;
    }
    if (q.z < anvilLo) {
      if (rainMmH <= 0.05 || q.z >= freezeM) {
        hit.skipM = anvilLo - q.z;
        return hit;
      }
      if (horizDist > rainRad) {
        hit.skipM = min(anvilLo - q.z, horizDist - rainRad);
        return hit;
      }
    } else if (horizDist > anvilRad) {
      hit.skipM = horizDist - anvilRad;
      return hit;
    }
    hit.skipM = 0.0;

    if (roofShare > 0.05 && q.z > anvilLo && q.z < anvilHi) {
      let lx = leanE * topM * 0.55;
      let ly = leanN * topM * 0.55;
      let ax = x - lx;
      let ay = y - ly;
      let al = ax * dirSin + ay * dirCos;
      let ac = ax * dirCos - ay * dirSin;
      let a = wideM * 2.7;
      let rho = max(sqrt(al * al + ac * ac), 1.0);
      let th = atan2(ac, al);
      let qAng = VOL_PI - abs(th);
      let r0Rank = select(a * qAng / max(sin(qAng), 1e-4), a, qAng < 0.02);
      let csTh = cos(th);
      let snTh = sin(th);
      let sKey = f32(seed & 1023u);
      var wob = 0.0;
      let wf = array<f32, 5>(1.6, 3.7, 8.0, 17.0, 35.0);
      let wa = array<f32, 5>(0.07, 0.06, 0.030, 0.012, 0.006);
      for (var k = 0u; k < 5u; k++) {
        if (a * 2.0 / wf[k] > 1.5 * footM) {
          wob += wa[k] * volNoise(vec3f(csTh * wf[k], snTh * wf[k], sKey + 9.7 * f32(k)), 640u);
        }
      }
      let rim = pow(1.0 / pow(r0Rank, 4.0) + 1.0 / pow(reachM, 4.0), -0.25) * (1.0 + wob);
      let far = rho / max(rim, 1.0);
      if (far >= 1.60) {
        hit.skipM = max((far - 1.60) * rim * 0.65, 0.0);
      } else {
        let psi = th + ac / a;
        let down = smoothstep(-0.4 * a, 2.2 * a, al);
        let warp = 0.15 * volNoise(vec3f(psi * 2.0, rho / 30000.0, sKey + 71.0), 640u);
        var fib = 0.0;
        var tot = 0.0;
        let ws = array<f32, 5>(6000.0, 2900.0, 1400.0, 680.0, 330.0);
        var am = 1.0;
        for (var o = 0u; o < 5u; o++) {
          tot += am * am;
          let vis = clamp((ws[o] / max(footM, 10.0) - 1.6) / 1.6, 0.0, 1.0);
          if (vis > 0.0) {
            fib += am * vis * volNoise(vec3f(psi * a / ws[o], rho / (13.0 * ws[o]) + warp, sKey + 31.0 + 5.3 * f32(o)), 640u);
          }
          am *= 0.80;
        }
        let fibN = 1.49 * fib / sqrt(max(tot, 1e-6));
        let eEdge = 1.0 - far + 0.11 * fibN * down * smoothstep(0.45, 1.0, far);
        if (eEdge > -0.05) {
          let body = smoothstep(0.0, mix(0.20, 0.80, down), eEdge);
          let tau = 60.0 * exp(-pow(rho / (0.62 * a), 2.0))
            + body * (15.0 * exp(-rho / (1.7 * a)) + 7.0 * exp(-max(al, 0.0) / (0.55 * reachM)))
              * exp(clamp(0.50 * fibN * (0.25 + 0.75 * down), -1.2, 1.2));
          let ring = 110.0 * sin(rho * 0.00095 - 1.5) * exp(-rho / 16000.0)
            * smoothstep(0.45 * a, 0.90 * a, rho) * (1.0 - smoothstep(700.0, 2200.0, footM));
          var knob = 0.0;
          if (footM < 1500.0) {
            knob = (200.0 * volNoise(vec3f(al / 3100.0, ac / 3100.0, sKey + 3.0), 640u)
              + 110.0 * volNoise(vec3f(al / 1400.0, ac / 1400.0, sKey + 13.0), 640u))
              * (0.12 + 0.88 * exp(-pow(rho / (0.55 * a), 2.0))) * (1.0 - 0.6 * down);
          }
          let topOff = (-550.0 * smoothstep(0.5, 1.05, far)
            + 750.0 * exp(-pow(rho / (0.34 * a), 2.0))
            + ring + knob + 18.0 * fibN * down) * depthScale;
          let thickM = (350.0 + (3000.0 * exp(-rho / (1.25 * a)) + 1100.0 * exp(-max(al, 0.0) / (0.5 * reachM)))
            * sqrt(clamp((eEdge + 0.03) / mix(0.55, 0.40, down), 0.0, 1.0))) * 1.15 * depthScale;
          let zt = lidM + topOff;
          var zb = zt - thickM;
          let hang = pouches * smoothstep(-0.35 * a, 0.9 * a, al) * smoothstep(1.05, 0.7, far);
          if (hang > 0.02) {
            let mc = volCells2d(vec2f(x / 1250.0, y / 1250.0), 77u + seed);
            let dome = sqrt(max(1.0 - pow(mc.x / 0.62, 2.0), 0.0));
            zb -= 900.0 * depthScale * hang * dome;
          }
          let nAnvil = 0.16 * volNoise(vec3f(ax / 1700.0, ay / 1700.0, q.z / 1700.0), 650u + seed)
            + 0.07 * volNoise(vec3f(ax / 600.0, ay / 600.0, q.z / 600.0), 651u + seed) * cloudSeen(600.0, footM);
          let gAnvil = min(q.z - zb, zt - q.z) + nAnvil * min(thickM, 1500.0);
          let eAnvil = smoothstep(-50.0, 100.0 + 0.4 * footM, gAnvil);
          let anvilFade = smoothstep(0.10 * stopM, 1.20 * stopM, al);
          hit.icePerM += roofShare * anvilFade * (tau / max(thickM, 300.0)) * eAnvil;
          let veilDepth = max(zb - q.z, 0.0);
          if (veilDepth > 0.0 && veilDepth < 1600.0 * depthScale && down > 0.15 && eEdge > 0.0) {
            let veil = smoothstep(1600.0 * depthScale, 0.0, veilDepth) * smoothstep(0.0, 0.35, down)
              * smoothstep(0.0, 0.4, eEdge) * (0.5 + 0.5 * fibN);
            hit.icePerM += roofShare * 0.0012 * max(veil, 0.0);
          }
          hit.normalLocal = vec3f(0.0, 0.0, 1.0);
          hit.capStepM = min(hit.capStepM, clamp(thickM * 0.25, 80.0, 380.0));
        }
      }
    }

    if (rainMmH > 0.05 && q.z < baseM + 100.0 && q.z >= 0.0) {
      let hFall = max(baseM - q.z, 0.0);
      let pxR = x - 0.35 * wideM * dirSin + hFall * (0.22 * dirSin);
      let pyR = y - 0.35 * wideM * dirCos + hFall * (0.22 * dirCos);
      let rNorm = sqrt(pxR * pxR + pyR * pyR) / wideM;
      if (rNorm < 1.55) {
        let shaft = volNoise(vec3f(pxR / 1500.0, pyR / 1500.0, q.z * 0.00005), 660u + seed);
        let thin = volNoise(vec3f(pxR / 380.0, pyR / 380.0, q.z * 0.0001), 661u + seed) * cloudSeen(380.0, footM);
        let topFade = smoothstep(baseM + 100.0, baseM - 450.0, q.z);
        let fRain = smoothstep(1.45, 0.30, rNorm + 0.42 * shaft) * max(0.55 + 0.55 * shaft + 0.35 * thin, 0.04) * topFade;
        // source: planet-clouds shapes.rs falls_ext, translucent rain curtain beneath convective base.
        hit.rainPerM += 0.045e-3 * pow(max(rainMmH * fRain, 0.0), 0.63);
      }
    }
    return hit;
  }

  // source: seamless far-horizon cumulus field matching cloudWaterPerM beyond the near grown puff radius.
  if (kind == 4u) {
    let baseM = r0.y;
    let topM = r0.z;
    let cover = r0.w;
    let cellM = max(r1.x, 900.0);
    let fadeStartM = r1.y;
    let fadeEndM = r1.z;
    let street = r1.w;
    let dirSin = r2.x;
    let dirCos = r2.y;
    let freezeM = r2.z;
    let glaciationM = r2.w;
    let seed = u32(r3.x);
    let depthM = max(topM - baseM, 200.0);
    if (q.z < baseM - 60.0) { hit.skipM = baseM - 60.0 - q.z; return hit; }
    if (q.z > topM + 120.0) { hit.skipM = q.z - (topM + 120.0); return hit; }

    let hDist = sqrt(q.x * q.x + q.y * q.y);
    let fade = select(1.0, smoothstep(fadeStartM, fadeEndM, hDist), fadeEndM > fadeStartM);
    if (fade <= 0.001) {
      hit.skipM = max(fadeStartM - hDist, 0.0);
      return hit;
    }
    hit.skipM = 0.0;
    hit.capStepM = clamp(depthM * 0.22, 60.0, 260.0);

    let along = q.x * dirSin + q.y * dirCos;
    let across = q.y * dirSin - q.x * dirCos;
    let cluster = smoothstep(-0.55, 0.65, volNoise(vec3f(q.x / 28000.0, q.y / 28000.0, 0.4), 401u + seed));
    var rows = 1.0;
    if (street > 0.01) {
      let rw = volNoise(vec3f(along / (cellM * 7.0), across / (cellM * 1.8), 1.7), 411u + seed);
      rows = clamp(exp(0.65 * rw * street), 0.35, 2.4);
    }
    let c0 = volCells2d(vec2f(q.x / (cellM * 2.1), q.y / (cellM * 2.1)), 421u + seed);
    let c1 = volCells2d(vec2f(q.x / cellM, q.y / cellM), 431u + seed);
    let dome0 = max(0.0, 0.52 - c0.x) * 2.2;
    let dome1 = max(0.0, 0.50 - c1.x) * 2.0;
    let supply = clamp(cover * (0.45 + 1.15 * cluster) * rows, 0.0, 0.95);
    let thresh = mix(0.68, 0.14, supply);
    let mound = max(dome0, 0.72 * dome1) - thresh;
    if (mound <= -0.15) { return hit; }
    let billow = volBillow(vec3f(q.x / (cellM * 0.38), q.y / (cellM * 0.38), q.z / (cellM * 0.38)), 441u + seed) * cloudSeen(cellM * 0.38, footM);
    let hz = q.z - baseM;
    let localTop = depthM * clamp(mound * 1.85 + 0.18 * billow, 0.0, 1.05);
    let sd = min(hz, localTop - hz);
    let softM = clamp(18.0 + 0.35 * footM, 18.0, 320.0);
    let edge = smoothstep(-0.5 * softM, softM, sd) * smoothstep(-0.08, 0.14, mound + 0.25 * billow);
    if (edge <= 0.0) { return hit; }
    let ice = select(select(0.0, 1.0, q.z >= freezeM), smoothstep(freezeM, glaciationM, q.z), glaciationM > freezeM);
    let ext = min(fade * edge * cloudWaterPerM(max(hz, 0.0)) * 0.78, 0.10);
    hit.dropsPerM = ext * (1.0 - ice);
    hit.icePerM = ext * ice;
    hit.roughness = 0.85 * (1.0 - 0.4 * ice);
    hit.normalLocal = vec3f(0.0, 0.0, 1.0);
    return hit;
  }

  return hit;
}

fn cloudTerrainCell(first: u32, dimX: u32, ix: u32, iy: u32, slot: u32) -> vec4f {
  return cloudTerrain[first + (iy * dimX + ix) * 2u + slot];
}

// source: planet-clouds relief.rs at; quadratic B-spline height removes grid cell creases.
fn cloudTerrainSplineGround(first: u32, dimX: u32, dimY: u32, u: f32, v: f32) -> f32 {
  let ci = i32(floor(u + 0.5));
  let cj = i32(floor(v + 0.5));
  let x = u - f32(ci);
  let y = v - f32(cj);
  let wx = vec3f(0.5 * (0.5 - x) * (0.5 - x), 0.75 - x * x, 0.5 * (0.5 + x) * (0.5 + x));
  let wy = vec3f(0.5 * (0.5 - y) * (0.5 - y), 0.75 - y * y, 0.5 * (0.5 + y) * (0.5 + y));
  var z = 0.0;
  for (var qy = 0; qy < 3; qy++) {
    let iy = u32(clamp(cj + qy - 1, 0, i32(dimY) - 1));
    var row = 0.0;
    for (var qx = 0; qx < 3; qx++) {
      let ix = u32(clamp(ci + qx - 1, 0, i32(dimX) - 1));
      row += wx[qx] * cloudTerrainCell(first, dimX, ix, iy, 0u).x;
    }
    z += wy[qy] * row;
  }
  return z;
}

struct TerrainSample {
  inside: bool,
  groundM: f32,
  depthM: f32,
  eastMS: f32,
  northMS: f32,
  lidM: f32,
  slopeM: f32,
  shadowM: f32,
  rim: f32,
}

fn cloudTerrainSample(first: u32, dimX: u32, dimY: u32, originE: f32, originN: f32, sizeE: f32, sizeN: f32, eM: f32, nM: f32) -> TerrainSample {
  var res = TerrainSample(false, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, -1e4, 0.0);
  let u = (eM - originE) / max(sizeE, 1.0) * f32(dimX) - 0.5;
  let v = (nM - originN) / max(sizeN, 1.0) * f32(dimY) - 0.5;
  if (u < -0.5 || v < -0.5 || u > f32(dimX) - 0.5 || v > f32(dimY) - 0.5) { return res; }
  let uc = clamp(u, 0.0, f32(dimX) - 1.0001);
  let vc = clamp(v, 0.0, f32(dimY) - 1.0001);
  let i0 = u32(uc);
  let j0 = u32(vc);
  let i1 = min(i0 + 1u, dimX - 1u);
  let j1 = min(j0 + 1u, dimY - 1u);
  let fx = uc - f32(i0);
  let fy = vc - f32(j0);
  let a0 = cloudTerrainCell(first, dimX, i0, j0, 0u);
  let b0 = cloudTerrainCell(first, dimX, i1, j0, 0u);
  let c0 = cloudTerrainCell(first, dimX, i0, j1, 0u);
  let d0 = cloudTerrainCell(first, dimX, i1, j1, 0u);
  let s0 = mix(mix(a0, b0, fx), mix(c0, d0, fx), fy);
  let a1 = cloudTerrainCell(first, dimX, i0, j0, 1u);
  let b1 = cloudTerrainCell(first, dimX, i1, j0, 1u);
  let c1 = cloudTerrainCell(first, dimX, i0, j1, 1u);
  let d1 = cloudTerrainCell(first, dimX, i1, j1, 1u);
  let s1 = mix(mix(a1, b1, fx), mix(c1, d1, fx), fy);

  let hx = f32(dimX) * 0.5;
  let hy = f32(dimY) * 0.5;
  let edgeF = 1.0 - max(abs(uc - hx) / max(hx, 1.0), abs(vc - hy) / max(hy, 1.0));
  res.inside = true;
  res.groundM = cloudTerrainSplineGround(first, dimX, dimY, uc, vc);
  res.depthM = s0.y;
  res.eastMS = s0.z;
  res.northMS = s0.w;
  res.lidM = s1.x;
  res.slopeM = s1.y;
  res.shadowM = s1.z;
  res.rim = smoothstep(0.0, 0.14, edgeF);
  return res;
}

fn cloudFogEval(q: vec3f, footM: f32, h4: vec4f, h5: vec4f, h6: vec4f, h7: vec4f) -> CloudHit {
  var hit = CloudHit(0.0, 0.0, 0.0, 0.0, 1e9, 1e9, vec3f(0.0), 1.0);
  let dimX = u32(h4.y);
  let dimY = u32(h4.z);
  let extPerM = h4.w;
  if (dimX == 0u || dimY == 0u || extPerM <= 0.0) { return hit; }

  let sample = cloudTerrainSample(u32(h4.x), dimX, dimY, h5.x, h5.y, h5.z, h5.w, q.x, q.y);
  if (sample.inside && sample.shadowM > -5000.0) {
    // source: planet-clouds relief.rs lit; solar disc width smooth shadow transition.
    hit.sunVisible = smoothstep(-12.0, 30.0, q.z - sample.shadowM);
  }
  if (!sample.inside) {
    let farSeaStartN = h7.x;
    let farSeaDepthM = h7.y;
    if (farSeaDepthM <= 0.0 || q.y <= farSeaStartN) { return hit; }
  }

  // source: planet-clouds fog.rs Fog::deep; common free surface intersects finer spline ground.
  var groundM = max(sample.groundM, 0.0);
  var depthM = 0.0;
  if (sample.inside) {
    let deepestM = 2.5 * sample.depthM + 20.0 * smoothstep(0.0, 20.0, sample.depthM);
    let resolvedM = clamp(sample.lidM - groundM, 0.0, deepestM);
    depthM = resolvedM * smoothstep(0.0, max(0.10 * sample.slopeM, 0.5), sample.depthM);
  }
  let farSeaStartN = h7.x;
  let farSeaDepthM = h7.y;
  if (farSeaDepthM > 0.0 && q.y > farSeaStartN) {
    let seaBlend = smoothstep(farSeaStartN, farSeaStartN + 1200.0, q.y);
    depthM = max(depthM, farSeaDepthM * seaBlend);
    groundM = select(0.0, groundM * (1.0 - seaBlend), sample.inside);
  }
  if (depthM < 0.8) {
    hit.skipM = max((q.z - groundM - 80.0) * 0.55, 0.0);
    return hit;
  }

  let roofCapM = groundM + 1.45 * depthM + 8.0;
  if (q.z > roofCapM) {
    hit.skipM = (q.z - roofCapM) * 0.70;
    return hit;
  }
  let upM = q.z - groundM;
  if (upM < -20.0) {
    hit.skipM = 0.0;
    return hit;
  }
  hit.skipM = 0.0;
  hit.capStepM = clamp(depthM * 0.07, 2.5, 16.0);

  // source: planet-clouds fog.rs ext; two-phase flow advection, rolling billow top and wispy tear.
  let windE = select(h6.z, sample.eastMS, sample.inside);
  let windN = select(h6.w, sample.northMS, sample.inside);
  let spFlow = sqrt(windE * windE + windN * windN);
  let sizeM = clamp(depthM * 2.4, 35.0, 1000.0);
  let lifeH = 0.075;
  let clockH = h6.y;
  let ag = fract(clockH / lifeH);
  var tBillow = 0.0;
  var wisp = 0.0;
  var lost = 0.0;
  for (var phIdx = 0u; phIdx < 2u; phIdx++) {
    let ph = select(fract(ag + 0.5), ag, phIdx == 0u);
    let wRaw = select(abs(2.0 * ag - 1.0), 1.0 - abs(2.0 * ag - 1.0), phIdx == 0u);
    if (wRaw < 0.02) { continue; }
    let w = sqrt(wRaw);
    let id = fract(floor(clockH / lifeH + select(0.5, 0.0, phIdx == 0u)) * 0.37 + select(0.5, 0.0, phIdx == 0u));
    let shiftS = -(ph - 0.5) * lifeH * 3600.0;
    let advE = q.x + windE * shiftS;
    let advN = q.y + windN * shiftS;
    var sM = 1100.0;
    var am = 1.0;
    for (var o = 0u; o < 8u; o++) {
      let fit = smoothstep(2.2, 0.9, sM / sizeM);
      if (fit > 0.0) {
        let k = clamp((sM / max(footM, 0.5) - 1.6) / 2.4, 0.0, 1.0) * fit;
        if (k <= 0.0) {
          lost += w * w * am * am;
        } else {
          let sp = vec3f(
            (advE * 0.8 + advN * 0.6) / sM + 7.3 * f32(o) + 11.0 * id,
            (advN * 0.8 - advE * 0.6) / sM,
            max(upM, 0.0) / sM + 3.1 * f32(o),
          );
          let bVal = volBillow(sp, 820u + o * 19u);
          let nVal = volNoise(sp, 860u + o * 23u);
          let big = smoothstep(0.12, 0.40, sM / sizeM);
          tBillow += w * k * am * mix(nVal * 0.85, bVal * 1.9, big);
          wisp += w * k * am * nVal * (1.0 - big);
        }
        am *= mix(1.0, 0.60, fit);
      }
      sM /= 2.1;
    }
  }

  let relH = max(upM, 0.0) / max(depthM, 1.0);
  let topM = depthM * (1.0 + 0.27 * tBillow * (0.60 + 0.50 * smoothstep(0.4, 4.0, spFlow))) - 4.0;
  let softM = 0.045 * depthM + 4.0 + 0.50 * footM + 0.12 * depthM * sqrt(lost);
  let roof = smoothstep(-softM, softM * 0.5, topM - upM);
  if (roof <= 0.0) { return hit; }

  let thick = smoothstep(4.0, 55.0, depthM);
  let tear = clamp(1.0 + 1.5 * (wisp + 0.5 * tBillow) * smoothstep(0.15, 1.0, relH), 0.03, 2.2);
  let rim = select(1.0, sample.rim, sample.inside && !(farSeaDepthM > 0.0 && q.y > farSeaStartN));
  let wet = extPerM * (0.10 + 0.90 * thick) * roof * tear * (0.62 + 0.55 * clamp(relH, 0.0, 1.0)) * rim;
  let iceShare = h6.x;
  hit.dropsPerM = wet * (1.0 - iceShare);
  hit.icePerM = wet * iceShare;
  hit.roughness = 0.65;

  let epsM = max(sizeM * 0.10, footM * 1.5);
  let nxP = volBillow(vec3f(((q.x + epsM) * 0.8 + q.y * 0.6) / sizeM, (q.y * 0.8 - (q.x + epsM) * 0.6) / sizeM, max(upM, 0.0) / sizeM), 820u);
  let nxM = volBillow(vec3f(((q.x - epsM) * 0.8 + q.y * 0.6) / sizeM, (q.y * 0.8 - (q.x - epsM) * 0.6) / sizeM, max(upM, 0.0) / sizeM), 820u);
  let nyP = volBillow(vec3f((q.x * 0.8 + (q.y + epsM) * 0.6) / sizeM, ((q.y + epsM) * 0.8 - q.x * 0.6) / sizeM, max(upM, 0.0) / sizeM), 820u);
  let nyM = volBillow(vec3f((q.x * 0.8 + (q.y - epsM) * 0.6) / sizeM, ((q.y - epsM) * 0.8 - q.x * 0.6) / sizeM, max(upM, 0.0) / sizeM), 820u);
  let slopeScale = 0.35 * depthM / max(2.0 * epsM, 1.0);
  hit.normalLocal = normalize(vec3f(-(nxP - nxM) * slopeScale, -(nyP - nyM) * slopeScale, 1.0));
  return hit;
}

fn volumeMedium(pointM: vec3f, footM: f32, boundIndex: u32) -> VolumeMedium {
  let bound = volumeBounds[boundIndex];
  let hBase = bound.recordFirst;
  let h0 = cloudHeaders[hBase];
  let h1 = cloudHeaders[hBase + 1u];
  let h2 = cloudHeaders[hBase + 2u];
  let h3 = cloudHeaders[hBase + 3u];
  let h4 = cloudHeaders[hBase + 4u];
  let h5 = cloudHeaders[hBase + 5u];
  let h6 = cloudHeaders[hBase + 6u];
  let h7 = cloudHeaders[hBase + 7u];

  let east = h0.xyz;
  let radiusM = h0.w;
  let north = h1.xyz;
  let freezeM = h1.w;
  let up = h2.xyz;
  let glaciationM = h2.w;

  let q = cloudTangent(pointM, east, north, up, radiusM);

  var dropsPerM = 0.0;
  var icePerM = 0.0;
  var rainPerM = 0.0;
  var roughSum = 0.0;
  var weightSum = 0.0;
  var normalAcc = vec3f(0.0);
  var skipM = 1e9;
  var capStepM = 1e9;

  let puffHit = cloudCarvePuffs(q, footM, u32(h3.x), u32(h3.y), freezeM, glaciationM);
  skipM = min(skipM, puffHit.skipM);
  capStepM = min(capStepM, puffHit.capStepM);
  let puffW = puffHit.dropsPerM + puffHit.icePerM;
  if (puffW > 0.0) {
    dropsPerM += puffHit.dropsPerM;
    icePerM += puffHit.icePerM;
    roughSum += puffW * puffHit.roughness;
    normalAcc += puffHit.normalLocal * puffW;
    weightSum += puffW;
  }

  let sheetFirst = u32(h3.z);
  let sheetCount = u32(h3.w);
  for (var si = 0u; si < sheetCount; si++) {
    let sh = cloudSheetEval(q, footM, sheetFirst + si);
    skipM = min(skipM, sh.skipM);
    capStepM = min(capStepM, sh.capStepM);
    let sw = sh.dropsPerM + sh.icePerM + sh.rainPerM;
    if (sw > 0.0) {
      dropsPerM += sh.dropsPerM;
      icePerM += sh.icePerM;
      rainPerM += sh.rainPerM;
      roughSum += sw * sh.roughness;
      normalAcc += sh.normalLocal * sw;
      weightSum += sw;
    }
  }

  let fogHit = cloudFogEval(q, footM, h4, h5, h6, h7);
  skipM = min(skipM, fogHit.skipM);
  capStepM = min(capStepM, fogHit.capStepM);
  let fogW = fogHit.dropsPerM + fogHit.icePerM;
  if (fogW > 0.0) {
    dropsPerM += fogHit.dropsPerM;
    icePerM += fogHit.icePerM;
    roughSum += fogW * fogHit.roughness;
    normalAcc += fogHit.normalLocal * fogW;
    weightSum += fogW;
  }

  let totalPerM = dropsPerM + icePerM + rainPerM;
  var result: VolumeMedium;
  result.emissionPerM = vec3f(0.0);
  result.sunVisible = fogHit.sunVisible;
  if (totalPerM <= 1e-8) {
    result.extinctionPerM = vec3f(0.0);
    result.scatteringPerM = vec3f(0.0);
    result.phaseG = h7.z;
    result.phaseBackG = -0.32 * h7.z;
    result.phaseBackWeight = 0.24;
    result.stepHintM = select(select(0.0, -capStepM, capStepM < 1e8), skipM, skipM > 0.0 && skipM < 1e8 && capStepM >= 1e8);
    result.roughness = 0.0;
    result.surfaceNormal = vec3f(0.0);
    result.iceShare = 0.0;
    result.rainShare = 0.0;
    return result;
  }

  let iceFrac = icePerM / totalPerM;
  let rainFrac = rainPerM / totalPerM;
  let phaseG = mix(mix(h7.z, h7.w, iceFrac), 0.90, rainFrac);
  // source: conservative visible single-scatter albedo of water/ice droplets (~0.99998) and translucent rain (~0.996).
  let albedo = mix(0.99998, 0.996, rainFrac);
  result.extinctionPerM = vec3f(totalPerM);
  result.scatteringPerM = vec3f(totalPerM * albedo);
  result.phaseG = phaseG;
  result.phaseBackG = -0.30 * phaseG;
  result.phaseBackWeight = mix(0.24, 0.12, iceFrac);
  result.stepHintM = select(0.0, -capStepM, capStepM < 1e8);
  result.roughness = roughSum / max(weightSum, 1e-8);
  let hasNorm = dot(normalAcc, normalAcc) > 1e-10;
  let nLocal = select(vec3f(0.0, 0.0, 1.0), normalize(normalAcc), hasNorm);
  result.surfaceNormal = select(vec3f(0.0), normalize(east * nLocal.x + north * nLocal.y + up * nLocal.z), hasNorm);
  result.iceShare = iceFrac;
  result.rainShare = rainFrac;
  return result;
}
