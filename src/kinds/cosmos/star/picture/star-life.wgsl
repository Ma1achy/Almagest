// source: src/makers/life/star-life/growth/mat.ts (matField, matDepth, MAT_HUNGER_DECKS)
const SL_MAT_THICK: f32 = 2.6;
const SL_MAT_STIR: f32 = 0.10;
const SL_MAT_UPPER: f32 = 0.4;
const SL_MAT_LATER: f32 = 1.3;
const SL_MAT_THIN: f32 = 0.22;
const SL_DECK_LOW: f32 = 1.004;
const SL_DECK_HIGH: f32 = 1.010;
const SL_FLOW_FD_STEP: f32 = 0.004;

fn sl_stream_psi(p: vec3f, seed: u32, days: f32) -> f32 {
  let q = p + vec3f(0.31, 0.17, -0.23) * (days * 0.010);
  return 0.30 * sn_noise(q * 2.6, seed)
    + 0.095 * sn_noise(q * 6.3 + vec3f(0.0, 0.0, days * 0.021), seed + 1u)
    + 0.018 * sn_noise(q * 15.0 + vec3f(days * 0.05, 0.0, 0.0), seed + 2u);
}

fn sl_advect_back(point: vec3f, sampleAt: vec3f, seed: u32, days: f32, dt: f32) -> vec3f {
  let rawEast = select(vec3f(0.0, -sampleAt.z, sampleAt.y), vec3f(-sampleAt.y, sampleAt.x, 0.0), abs(sampleAt.z) < 0.9);
  let east = normalize(rawEast);
  let north = cross(sampleAt, east);
  let centerPsi = sl_stream_psi(sampleAt, seed, days);
  let unitScale = 1.0 / sqrt(1.0 + SL_FLOW_FD_STEP * SL_FLOW_FD_STEP);
  let dPsiEast = (sl_stream_psi((sampleAt + east * SL_FLOW_FD_STEP) * unitScale, seed, days) - centerPsi) / SL_FLOW_FD_STEP;
  let dPsiNorth = (sl_stream_psi((sampleAt + north * SL_FLOW_FD_STEP) * unitScale, seed, days) - centerPsi) / SL_FLOW_FD_STEP;
  let moveEast = -dt * (dPsiNorth + 0.55 * (sampleAt.z * sampleAt.z - 0.22) * sqrt(max(1.0 - sampleAt.z * sampleAt.z, 0.0)));
  let moveNorth = dt * dPsiEast;
  return normalize(point + east * moveEast + north * moveNorth);
}

fn sl_mat_field(n: vec3f, foot: f32, matSeed: u32, days: f32, rot: f32, superSize: f32, hasSun: bool) -> f32 {
  var traced = n;
  let dt = SL_MAT_STIR / 26.0;
  for (var step = 0u; step < 26u; step++) {
    let stepDays = days - f32(step) * dt * 6.0;
    let mid = sl_advect_back(traced, traced, matSeed, stepDays, 0.5 * dt);
    traced = sl_advect_back(traced, mid, matSeed, stepDays, dt);
  }
  var value = 0.74 * sn_fbm(traced * 2.3, matSeed + 11u, 3u, 0.62)
    + 0.46 * sn_fbm(traced * 9.0, matSeed + 14u, 3u, 0.66);
  if (foot < 0.3 * superSize) {
    value += 0.15 * sn_fbm(traced * 46.0, matSeed + 17u, 3u, 0.7) * sn_smooth(0.3 * superSize, 0.1 * superSize, foot);
  }
  let starSeed = select(matSeed, u32(sun.seed), hasSun);
  let starHours = select(days * 24.0, sun.t, hasSun);
  let cellCoords = n / max(superSize, 1e-4);
  let warp = sn_noise3(cellCoords * 1.3, starSeed + 21u);
  let wallDist = sn_cells_at((cellCoords + warp * 0.22) * 0.8, starSeed + 23u, starHours / 30.0).x;
  let wallScaled = max(wallDist, 0.0) / 0.34;
  value += 0.20 * (exp(-wallScaled * wallScaled) - 0.35) * sn_smooth(1.2 * superSize, 0.4 * superSize, foot);
  if (hasSun) {
    let bVec = sn_field(n);
    let bRadial = dot(bVec, n);
    let bHoriz = length(bVec - n * bRadial);
    let absRadial = abs(bRadial);
    value += 0.30 * sn_smooth(12.0, 90.0, bHoriz) * bHoriz / (bHoriz + 1.5 * absRadial + 1.0)
      - 1.5 * sn_smooth(120.0, 700.0, absRadial);
  }
  if (rot > 0.0) {
    let jitter = sn_noise3(traced * 21.0, matSeed + 31u);
    let warped = traced + jitter * 0.018;
    let coarse = sn_cells_at(warped * 13.0, matSeed + 32u, 0.0);
    let fine = sn_cells_at(warped * 34.0, matSeed + 33u, 0.0);
    let r1 = 0.50 * coarse.z * rot;
    let r2 = 0.62 * fine.z * rot;
    let rimArg = (coarse.y - r1 - 0.07) / 0.06;
    let rim = select(0.0, 0.32 * exp(-rimArg * rimArg), coarse.z > 0.25);
    let sink1 = select(0.0, sn_smooth(r1 + 0.10, r1 - 0.06, coarse.y), coarse.z > 0.25);
    let sink2 = select(0.0, 0.85 * sn_smooth(r2 + 0.12, r2 - 0.08, fine.y), fine.z > 0.4);
    value += rot * rim - rot * 1.7 * max(sink1, sink2);
  }
  return value - 0.10 * sn_fbm(n * 5.0, matSeed + 19u, 2u, 0.6);
}

fn sl_mat_depth(fieldValue: f32, cut: f32, softness: f32) -> f32 {
  let s = max(softness, 1e-4);
  let a = max((fieldValue - cut) / s, 0.0);
  let core = a * a * 0.55;
  let v = max((fieldValue - cut) / s + 0.9, 0.0);
  let veil = v * v;
  return SL_MAT_THICK * (core / (1.0 + core) + 0.055 * veil / (1.0 + veil));
}

fn sl_deck_hit(o: vec3f, d: vec3f, radius: f32) -> f32 {
  let b = dot(o, d);
  let c = dot(o, o) - radius * radius;
  let disc = b * b - c;
  if (disc <= 0.0) { return -1.0; }
  let t = -b - sqrt(disc);
  return select(-1.0, t, t > 0.0);
}

fn sl_mat_through(
  rayO: vec3f,
  rayD: vec3f,
  fallbackN: vec3f,
  mu: f32,
  foot: f32,
  matSeed: u32,
  cut: f32,
  soft: f32,
  days: f32,
  rot: f32,
  superSize: f32,
  hasSun: bool,
) -> f32 {
  let t0 = sl_deck_hit(rayO, rayD, SL_DECK_LOW);
  let n0 = select(fallbackN, normalize(rayO + rayD * t0), t0 > 0.0);
  let mu0 = max(select(mu, -dot(n0, rayD), t0 > 0.0), SL_MAT_THIN);
  let t1 = sl_deck_hit(rayO, rayD, SL_DECK_HIGH);
  let n1 = select(fallbackN, normalize(rayO + rayD * t1), t1 > 0.0);
  let mu1 = max(select(mu, -dot(n1, rayD), t1 > 0.0), SL_MAT_THIN);
  let tau0 = (1.0 - SL_MAT_UPPER) * sl_mat_depth(sl_mat_field(n0, foot, matSeed, days, rot, superSize, hasSun), cut, soft) / mu0;
  let tau1 = SL_MAT_UPPER * sl_mat_depth(sl_mat_field(n1, foot, matSeed, days - SL_MAT_LATER, rot, superSize, hasSun), cut, soft) / mu1;
  return exp(-min(tau0 + tau1, 40.0));
}

fn sc_apply_star_life(
  baseNmgy: vec3f,
  b: Ball,
  d: vec3f,
  normal: vec3f,
  mu: f32,
  flags: u32,
  ax0: vec3f,
  ax1: vec3f,
  ax2: vec3f,
  h8: vec4f,
  h9: vec4f,
  h10: vec4f,
  h11: vec4f,
  h12: vec4f,
) -> vec3f {
  let coverMean = h11.w;
  if (coverMean <= 0.0) { return baseNmgy; }
  let hasSun = (flags & SC_FLAG_SUN) != 0u;
  if (hasSun) { sun_load(); }
  let localN = normalize(vec3f(dot(normal, ax0), dot(normal, ax1), dot(normal, ax2)));
  let away = b.dist / b.radius;
  let eyeCam = -b.dir * away;
  let rayO = vec3f(dot(eyeCam, ax0), dot(eyeCam, ax1), dot(eyeCam, ax2));
  let rayD = normalize(vec3f(dot(d, ax0), dot(d, ax1), dot(d, ax2)));
  let ray = b.dir * b.dist + normal * b.radius;
  let foot = length(ray) / (view.focal * b.radius);
  let matSeed = bitcast<u32>(h8.y);
  let cut = h8.z;
  let soft = h8.w;
  let days = h10.z;
  let rot = h10.w;
  let superSize = max(h12.x, 1e-3);
  let through = sl_mat_through(rayO, rayD, localN, mu, foot, matSeed, cut, soft, days, rot, superSize, hasSun);
  let cover = 1.0 - through;
  let taken = vec3f(h12.y, h12.z, h12.w);
  let warmth = vec3f(h9.w, h10.x, h10.y);
  let petrova = select(h9.xyz * cover, vec3f(0.0), (flags & SC_FLAG_THREADS) != 0u);
  return baseNmgy * (vec3f(1.0) - taken * cover) + warmth * (taken * cover) + petrova;
}
