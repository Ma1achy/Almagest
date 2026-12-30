// #import ../../../../core/physics/light/falloff.wgsl
// #import ../../../../makers/shared/motion/law.wgsl
// #import ../../../simulate/particles/law.wgsl

struct DeformParams {
  width: u32, height: u32, skinnedVertCount: u32, clothVertCount: u32,
  waterVertCount: u32, pieceVertCount: u32, particleSlotCount: u32, particleSourceCount: u32,
  firstItem: u32, itemBatch: u32, auxFlags: u32, maxParticleSlots: u32,
  camNowOrigin: vec3f, focalPx: f32,
  camNowRight: vec3f, prevFocalPx: f32,
  camNowDown: vec3f, shutterS: f32,
  camNowBack: vec3f, dtS: f32,
  camPrevOrigin: vec3f, sunR: f32,
  camPrevRight: vec3f, sunG: f32,
  camPrevDown: vec3f, sunB: f32,
  camPrevBack: vec3f, skyLuma: f32,
}

@group(0) @binding(0) var<uniform> mot_cfg: DeformParams;
@group(0) @binding(1) var<storage, read> mot_rest: array<vec4f>;
@group(0) @binding(2) var<storage, read> mot_joints_now: array<vec4f>;
@group(0) @binding(3) var<storage, read> mot_joints_prev: array<vec4f>;
@group(0) @binding(4) var<storage, read> mot_aux_f: array<vec4f>;
@group(0) @binding(5) var<storage, read> mot_aux_u: array<u32>;
@group(0) @binding(6) var<storage, read_write> mot_deformed: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> mot_particles_out: array<vec4f>;

fn mot_to_cam_now(worldM: vec3f) -> vec3f {
  let d = worldM - mot_cfg.camNowOrigin;
  return vec3f(dot(d, mot_cfg.camNowRight), dot(d, mot_cfg.camNowDown), -dot(d, mot_cfg.camNowBack));
}

fn mot_to_cam_prev(worldM: vec3f) -> vec3f {
  let d = worldM - mot_cfg.camPrevOrigin;
  return vec3f(dot(d, mot_cfg.camPrevRight), dot(d, mot_cfg.camPrevDown), -dot(d, mot_cfg.camPrevBack));
}

fn mot_project_now(camM: vec3f) -> vec2f {
  let z = max(camM.z, 1e-4);
  return vec2f(0.5 * f32(mot_cfg.width) + mot_cfg.focalPx * camM.x / z, 0.5 * f32(mot_cfg.height) + mot_cfg.focalPx * camM.y / z);
}

fn mot_project_prev(camM: vec3f) -> vec2f {
  let z = max(camM.z, 1e-4);
  return vec2f(0.5 * f32(mot_cfg.width) + mot_cfg.prevFocalPx * camM.x / z, 0.5 * f32(mot_cfg.height) + mot_cfg.prevFocalPx * camM.y / z);
}

fn mot_particle_motion_px(camNow: vec3f, camPrev: vec3f) -> vec2f {
  if (camPrev.z > 0.05) {
    return mot_project_now(camNow) - mot_project_prev(camPrev);
  }
  let z = max(camNow.z, 0.05);
  let d = camNow - camPrev;
  return (mot_cfg.focalPx / (z * z)) * vec2f(d.x * z - camNow.x * d.z, d.y * z - camNow.y * d.z);
}

@compute @workgroup_size(64, 1, 1)
fn deformSkinned(@builtin(global_invocation_id) gid: vec3u) {
  let local = gid.x;
  if (local >= mot_cfg.itemBatch) { return; }
  let idx = mot_cfg.firstItem + local;
  if (idx >= mot_cfg.skinnedVertCount) { return; }

  let base = 4u * idx;
  let r0 = mot_rest[base];
  let r1 = mot_rest[base + 1u];
  let r2 = mot_rest[base + 2u];
  let r3 = mot_rest[base + 3u];
  let jointBase = bitcast<u32>(r0.w);
  let rawId = bitcast<u32>(r1.w);
  let emitterId = rawId & 0x00ffffffu;
  let vertFlags = 1u | ((rawId >> 24u) << 3u);
  let packedIdx = bitcast<u32>(r2.x);
  let w0 = r2.y;
  let w1 = r2.z;
  let w2 = r2.w;
  let w3 = max(0.0, 1.0 - w0 - w1 - w2);
  let weights = vec4f(w0, w1, w2, w3);

  var pNow = vec3f(0.0);
  var nNow = vec3f(0.0);
  var pPrev = vec3f(0.0);

  for (var k = 0u; k < 4u; k++) {
    let wt = weights[k];
    if (wt <= 0.0) { continue; }
    let jIdx = jointBase + ((packedIdx >> (8u * k)) & 255u);
    let qNow = mot_joints_now[2u * jIdx];
    let tNow = mot_joints_now[2u * jIdx + 1u];
    pNow += wt * (tNow.xyz + tNow.w * quat_turn(r0.xyz, qNow));
    nNow += wt * quat_turn(r1.xyz, qNow);

    let qPrev = mot_joints_prev[2u * jIdx];
    let tPrev = mot_joints_prev[2u * jIdx + 1u];
    pPrev += wt * (tPrev.xyz + tPrev.w * quat_turn(r0.xyz, qPrev));
  }

  let nLen = length(nNow);
  let nUnit = select(r1.xyz, nNow / nLen, nLen > 1e-7);
  let camNow = mot_to_cam_now(pNow);
  let camPrev = mot_to_cam_prev(pPrev);

  mot_deformed[base] = vec4f(camNow, bitcast<f32>(emitterId));
  mot_deformed[base + 1u] = vec4f(camPrev, r3.w);
  mot_deformed[base + 2u] = vec4f(nUnit, bitcast<f32>(vertFlags));
  mot_deformed[base + 3u] = vec4f(r3.xyz, 0.0);
}

fn mot_cloth_pos(specBase: u32, waveBase: u32, waveCount: u32, u: f32, v: f32, timeOffS: f32) -> vec3f {
  let c0 = mot_aux_f[specBase];
  let c1 = mot_aux_f[specBase + 1u];
  let c2 = mot_aux_f[specBase + 2u];
  let c3 = mot_aux_f[specBase + 3u];
  let c4 = mot_aux_f[specBase + 4u];
  let c5 = mot_aux_f[specBase + 5u];
  let pinMode = u32(c1.w + 0.5);
  let widthM = c1.x;
  let heightM = c1.y;
  let yawRad = c1.z;
  let pitchRad = c0.w;

  let qYaw = quat_axis_angle(vec3f(0.0, 0.0, 1.0), yawRad);
  let qPitch = quat_axis_angle(vec3f(0.0, 1.0, 0.0), pitchRad);
  let rot = quat_mul(qYaw, qPitch);

  var free = v;
  if (pinMode == 1u) { free = u; }
  else if (pinMode == 2u) { free = 16.0 * u * (1.0 - u) * v * (1.0 - v); }
  else if (pinMode == 3u) { free = clamp(4.0 * min(u, 1.0 - u) * min(v, 1.0 - v), 0.0, 1.0); }

  var restLocal = vec3f((u - 0.5) * widthM, 0.0, -v * heightM);
  var pinLocal = vec3f((u - 0.5) * widthM, 0.0, 0.0);
  if (pinMode == 1u) {
    restLocal = vec3f(u * widthM, 0.0, (0.5 - v) * heightM);
    pinLocal = vec3f(0.0, 0.0, (0.5 - v) * heightM);
  } else if (pinMode >= 2u) {
    pinLocal = restLocal;
  }
  let restWorld = c0.xyz + quat_turn(restLocal, rot);
  if (free <= 1e-6) { return restWorld; }

  let pinWorld = c0.xyz + quat_turn(pinLocal, rot);
  let spanM = select(heightM, widthM, pinMode == 1u);
  let arealMass = c2.x;
  let stiffness = c2.y;
  let damping = c2.z;
  let gravity = c2.w;
  let windMean = c3.xyz;
  let airDensity = c3.w;
  let windSpeed = c4.x;
  let selfPhase = c4.y - c4.z * timeOffS;

  let weight = max(1e-3, arealMass * max(0.05, gravity));
  let meanPush = vogel_wind_push(windMean);
  let windForce = 0.5 * airDensity * meanPush;
  let totalForce = windForce + vec3f(0.0, 0.0, -weight);
  let forceMag = max(1e-4, length(totalForce));
  let drapeDir = totalForce / forceMag;
  let sheetN = quat_turn(vec3f(0.0, 1.0, 0.0), rot);

  var basePos = pinWorld + drapeDir * (free * spanM);
  if (pinMode >= 2u) {
    let wfLen = length(windForce);
    let ratio = wfLen / weight * 0.45;
    let th = (motion_exp(2.0 * min(ratio, 10.0)) - 1.0) / (motion_exp(2.0 * min(ratio, 10.0)) + 1.0);
    let wDir = select(sheetN, windForce / wfLen, wfLen > 1e-6);
    basePos = restWorld + wDir * (0.28 * spanM * th * free);
  }

  let tension = max(0.05, forceMag * spanM * 0.5 + stiffness * 12.0);
  let waveSpeed = sqrt(tension / max(1e-3, arealMass));
  let fundHz = clamp(waveSpeed / max(0.15, 2.0 * spanM), 0.35, 14.0);
  let cr = vec_cross(drapeDir, vec3f(0.0, 0.0, 1.0));
  let cr2 = vec_cross(drapeDir, vec3f(1.0, 0.0, 0.0));
  let transAxis = select(
    select(sheetN, cr2 / max(length(cr2), 1e-6), length(cr2) > 1e-6),
    cr / max(length(cr), 1e-6),
    length(cr) > 1e-6,
  );
  let travelCoord = select(v * heightM, u * widthM, pinMode == 1u);
  let crossCoord = select(u * widthM, v * heightM, pinMode == 1u);

  var flapM = 0.0;
  var liftM = 0.0;
  let wfMag = length(windForce);
  let windRatio = clamp(wfMag / (weight + 0.5 * wfMag), 0.0, 1.0);

  for (var w = 0u; w < waveCount; w++) {
    let ww0 = mot_aux_f[waveBase + 2u * w];
    let ww1 = mot_aux_f[waveBase + 2u * w + 1u];
    let modeN = f32((w % 3u) + 1u);
    let resp = oscillator_response(ww0.z, fundHz * modeN, damping);
    let gain = min(resp.x, 8.0);
    let waveNum = (MOTION_TAU * modeN) / max(0.2, 1.35 * spanM);
    let timeAng = ww1.z - ww0.z * timeOffS;
    let spatial = ww0.x * pinWorld.x + ww0.y * pinWorld.y;
    let ampSpeed = length(ww1.xy);
    let modeAmp = (0.085 * spanM * gain * ampSpeed) / (max(1.0, windSpeed) * modeN * modeN);
    let arg = spatial + waveNum * travelCoord - timeAng + ww0.w + resp.y;
    flapM += modeAmp * motion_sin(arg) * (0.85 + 0.15 * motion_cos(MOTION_PI * (crossCoord / max(0.1, spanM)) + f32(w)));
    liftM += 0.25 * modeAmp * motion_cos(arg + 0.7);
  }

  let selfWave = (MOTION_TAU * travelCoord) / max(0.15, 0.85 * spanM);
  flapM += 0.115 * spanM * windRatio * free * free * motion_sin(selfWave - selfPhase);

  let maxDeflect = max(1e-5, 0.52 * spanM * free);
  let xf = clamp((flapM * free * free) / maxDeflect, -8.0, 8.0);
  let xl = clamp((liftM * free * free) / maxDeflect, -8.0, 8.0);
  let ef = motion_exp(2.0 * xf);
  let el = motion_exp(2.0 * xl);
  let cFlap = maxDeflect * ((ef - 1.0) / (ef + 1.0));
  let cLift = 0.5 * maxDeflect * ((el - 1.0) / (el + 1.0));

  var outP = basePos + transAxis * cFlap + vec3f(0.0, 0.0, cLift);
  if (pinMode == 0u || pinMode == 1u) {
    let fromPin = outP - pinWorld;
    let dist = length(fromPin);
    if (dist > 1e-6) {
      outP = pinWorld + fromPin * ((free * spanM) / dist);
    }
  }
  return outP + c5.xyz * 0.0;
}

@compute @workgroup_size(64, 1, 1)
fn deformCloth(@builtin(global_invocation_id) gid: vec3u) {
  let local = gid.x;
  if (local >= mot_cfg.itemBatch) { return; }
  let idx = mot_cfg.firstItem + local;
  if (idx >= mot_cfg.clothVertCount) { return; }

  let dstIdx = mot_cfg.skinnedVertCount + idx;
  let base = 4u * dstIdx;
  let r0 = mot_rest[base];
  let r1 = mot_rest[base + 1u];
  let r3 = mot_rest[base + 3u];
  let specBase = bitcast<u32>(r0.z);
  let waveBase = bitcast<u32>(r0.w);
  let waveCount = bitcast<u32>(r1.z);
  let emitterId = bitcast<u32>(r1.w);
  let u = r0.x;
  let v = r0.y;
  let du = r1.x;
  let dv = r1.y;

  let pNow = mot_cloth_pos(specBase, waveBase, waveCount, u, v, 0.0);
  let pPrev = mot_cloth_pos(specBase, waveBase, waveCount, u, v, mot_cfg.dtS);
  let pu = mot_cloth_pos(specBase, waveBase, waveCount, min(1.0, u + du), v, 0.0)
         - mot_cloth_pos(specBase, waveBase, waveCount, max(0.0, u - du), v, 0.0);
  let pv = mot_cloth_pos(specBase, waveBase, waveCount, u, min(1.0, v + dv), 0.0)
         - mot_cloth_pos(specBase, waveBase, waveCount, u, max(0.0, v - dv), 0.0);
  let nRaw = vec_cross(pv, pu);
  let nLen = length(nRaw);
  let nUnit = select(vec3f(0.0, 1.0, 0.0), nRaw / nLen, nLen > 1e-7);

  mot_deformed[base] = vec4f(mot_to_cam_now(pNow), bitcast<f32>(emitterId));
  mot_deformed[base + 1u] = vec4f(mot_to_cam_prev(pPrev), r3.w);
  mot_deformed[base + 2u] = vec4f(nUnit, bitcast<f32>(3u));
  mot_deformed[base + 3u] = vec4f(r3.xyz, 0.0);
}

fn mot_water_eval(waveBase: u32, waveCount: u32, xM: f32, yM: f32, baseZM: f32, timeOffS: f32) -> array<vec4f, 2> {
  var dx = 0.0;
  var dy = 0.0;
  var dz = 0.0;
  var dxx = 1.0;
  var dxy = 0.0;
  var dxz = 0.0;
  var dyx = 0.0;
  var dyy = 1.0;
  var dyz = 0.0;
  var steepSum = 0.0;

  for (var i = 0u; i < waveCount; i++) {
    let w0 = mot_aux_f[waveBase + 2u * i];
    let w1 = mot_aux_f[waveBase + 2u * i + 1u];
    let amp = w0.w;
    if (amp <= 0.0) { continue; }
    let kx = w0.x;
    let ky = w0.y;
    let kMag = max(1e-6, w0.z);
    let dirX = kx / kMag;
    let dirY = ky / kMag;
    let theta = kx * xM + ky * yM - (w1.z - w1.x * timeOffS) + w1.w;
    let s = motion_sin(theta);
    let c = motion_cos(theta);
    let steep = w1.y;
    let qa = steep * amp;
    let ka = kMag * amp;
    let qka = steep * ka;
    dx -= qa * dirX * s;
    dy -= qa * dirY * s;
    dz += amp * c;
    dxx -= qka * dirX * dirX * c;
    dxy -= qka * dirX * dirY * c;
    dxz -= ka * dirX * s;
    dyx -= qka * dirY * dirX * c;
    dyy -= qka * dirY * dirY * c;
    dyz -= ka * dirY * s;
    steepSum += qka * max(0.0, c);
  }

  let nRaw = vec3f(dxy * dyz - dyy * dxz, dyx * dxz - dxx * dyz, max(0.05, dxx * dyy - dxy * dyx));
  let nLen = max(length(nRaw), 1e-6);
  let foam = motion_step3(0.55, 0.95, steepSum);
  return array<vec4f, 2>(vec4f(xM + dx, yM + dy, baseZM + dz, foam), vec4f(nRaw / nLen, steepSum));
}

@compute @workgroup_size(64, 1, 1)
fn deformWater(@builtin(global_invocation_id) gid: vec3u) {
  let local = gid.x;
  if (local >= mot_cfg.itemBatch) { return; }
  let idx = mot_cfg.firstItem + local;
  if (idx >= mot_cfg.waterVertCount) { return; }

  let dstIdx = mot_cfg.skinnedVertCount + mot_cfg.clothVertCount + idx;
  let base = 4u * dstIdx;
  let r0 = mot_rest[base];
  let r1 = mot_rest[base + 1u];
  let r2 = mot_rest[base + 2u];
  let r3 = mot_rest[base + 3u];
  let waveBase = bitcast<u32>(r0.w);
  let waveCount = bitcast<u32>(r1.x);
  let emitterId = bitcast<u32>(r1.w);

  let now = mot_water_eval(waveBase, waveCount, r0.x, r0.y, r0.z, 0.0);
  let prev = mot_water_eval(waveBase, waveCount, r0.x, r0.y, r0.z, mot_cfg.dtS);
  let foam = now[0].w;
  let col = mix(r3.xyz, r2.xyz, foam);

  mot_deformed[base] = vec4f(mot_to_cam_now(now[0].xyz), bitcast<f32>(emitterId));
  mot_deformed[base + 1u] = vec4f(mot_to_cam_prev(prev[0].xyz), r3.w);
  mot_deformed[base + 2u] = vec4f(now[1].xyz, bitcast<f32>(5u));
  mot_deformed[base + 3u] = vec4f(col, r2.w);
}

// source: src/makers/life/fauna/motion/rust/src/movement/loose.rs stone bounce-roll-slide law.
fn mot_piece_pose(pieceBase: u32, timeOffS: f32) -> array<vec4f, 2> {
  let p0 = mot_aux_f[pieceBase];
  let p1 = mot_aux_f[pieceBase + 1u];
  let p2 = mot_aux_f[pieceBase + 2u];
  let p3 = mot_aux_f[pieceBase + 3u];
  let p4 = mot_aux_f[pieceBase + 4u];
  let elapsedS = p0.w - timeOffS;
  let radiusM = max(1e-3, p1.w);
  if (elapsedS <= 0.0) {
    return array<vec4f, 2>(vec4f(p0.xyz, radiusM), vec4f(0.0, 0.0, 0.0, 1.0));
  }
  let kindCode = u32(p4.w + 0.5);
  let g = max(0.05, p4.z);
  if (kindCode == 1u) {
    let fall = max(0.2, p4.x);
    let tau = fall / g;
    let decay = motion_exp(-elapsedS / tau);
    let endV = p2.xyz - vec3f(0.0, 0.0, fall);
    let dv = p1.xyz - endV;
    let pos = p0.xyz + endV * elapsedS + dv * (tau * (1.0 - decay));
    let q = quat_axis_angle(normalize(p3.xyz + vec3f(0.0, 1e-5, 0.0)), p4.y * elapsedS);
    return array<vec4f, 2>(vec4f(pos, radiusM), q);
  }
  let n = normalize(p2.xyz);
  let keep = clamp(p4.x, 0.0, 0.92);
  let grip = max(0.05, p4.y);
  let gn = max(0.05 * g, g * n.z);
  let gVec = vec3f(0.0, 0.0, -g);
  let gt = gVec - n * dot(gVec, n);
  var vn = dot(p1.xyz, n);
  var vt = p1.xyz - n * vn;
  var pos = p0.xyz;
  var rem = elapsedS;
  var spin = vec4f(0.0, 0.0, 0.0, 1.0);
  var h = max(0.0, dot(pos - p3.xyz, n) - radiusM);

  for (var b = 0u; b < 40u; b++) {
    let air = (vn + sqrt(max(0.0, vn * vn + 2.0 * gn * h))) / gn;
    let vtLen = length(vt);
    if (rem < air) {
      let pAt = pos + vt * rem + gt * (0.5 * rem * rem) + n * (vn * rem - 0.5 * gn * rem * rem);
      let rollQ = select(vec4f(0.0, 0.0, 0.0, 1.0), quat_axis_angle(vec_cross(n, vt), (vtLen / radiusM) * rem), vtLen > 1e-6);
      return array<vec4f, 2>(vec4f(pAt, radiusM), quat_mul(rollQ, spin));
    }
    pos = pos + vt * air + gt * (0.5 * air * air) + n * (vn * air - 0.5 * gn * air * air);
    h = 0.0;
    if (vtLen > 1e-6) {
      spin = quat_mul(quat_axis_angle(vec_cross(n, vt), (vtLen / radiusM) * air), spin);
    }
    rem -= air;
    let hitSpeed = max(0.0, gn * air - vn);
    vn = hitSpeed * keep;
    vt = vt + gt * air;
    let sp = length(vt);
    if (sp > 1e-7) {
      let reduced = max(0.72 * sp, sp - 0.35 * hitSpeed * (1.0 + keep));
      vt = vt * (reduced / sp);
    }
    if (vn < 0.12) { break; }
  }
  let sp = length(vt);
  if (sp < 1e-6) {
    return array<vec4f, 2>(vec4f(pos, radiusM), spin);
  }
  let dirT = vt / sp;
  let decel = max(0.05 * g, grip * gn - dot(gt, dirT));
  let s = min(rem, sp / decel);
  let wayM = sp * s - 0.5 * decel * s * s;
  let finalPos = pos + dirT * wayM;
  let finalSpin = quat_mul(quat_axis_angle(vec_cross(n, dirT), wayM / radiusM), spin);
  return array<vec4f, 2>(vec4f(finalPos, radiusM), finalSpin);
}

@compute @workgroup_size(64, 1, 1)
fn deformPieces(@builtin(global_invocation_id) gid: vec3u) {
  let local = gid.x;
  if (local >= mot_cfg.itemBatch) { return; }
  let idx = mot_cfg.firstItem + local;
  if (idx >= mot_cfg.pieceVertCount) { return; }

  let dstIdx = mot_cfg.skinnedVertCount + mot_cfg.clothVertCount + mot_cfg.waterVertCount + idx;
  let base = 4u * dstIdx;
  let r0 = mot_rest[base];
  let r1 = mot_rest[base + 1u];
  let r3 = mot_rest[base + 3u];
  let pieceBase = bitcast<u32>(r0.w);
  let emitterId = bitcast<u32>(r1.w);

  let now = mot_piece_pose(pieceBase, 0.0);
  let prev = mot_piece_pose(pieceBase, mot_cfg.dtS);
  let pNow = now[0].xyz + quat_turn(r0.xyz * now[0].w, now[1]);
  let nNow = quat_turn(r1.xyz, now[1]);
  let pPrev = prev[0].xyz + quat_turn(r0.xyz * prev[0].w, prev[1]);

  mot_deformed[base] = vec4f(mot_to_cam_now(pNow), bitcast<f32>(emitterId));
  mot_deformed[base + 1u] = vec4f(mot_to_cam_prev(pPrev), r3.w);
  mot_deformed[base + 2u] = vec4f(normalize(nNow), bitcast<f32>(1u));
  mot_deformed[base + 3u] = vec4f(r3.xyz, 0.0);
}

@compute @workgroup_size(64, 1, 1)
fn evaluateParticles(@builtin(global_invocation_id) gid: vec3u) {
  let local = gid.x;
  if (local >= mot_cfg.itemBatch) { return; }
  let idx = mot_cfg.firstItem + local;
  if (idx >= mot_cfg.particleSlotCount || idx >= mot_cfg.maxParticleSlots) { return; }

  let sourceCount = mot_cfg.particleSourceCount;
  var srcIdx = 0u;
  for (var s = 0u; s < sourceCount; s++) {
    let spStart = mot_aux_u[s * 4u];
    let spLen = mot_aux_u[s * 4u + 1u];
    if (idx >= spStart && idx < spStart + spLen) {
      srcIdx = s;
      break;
    }
  }

  let spanBase = srcIdx * 4u;
  let localK = idx - mot_aux_u[spanBase];
  let firstLo = mot_aux_u[spanBase + 2u];
  let firstHi = mot_aux_u[spanBase + 3u];
  let wordTableOff = sourceCount * 4u;
  let wordsBase = wordTableOff + srcIdx * 8u;
  let timingBase = wordTableOff + sourceCount * 8u + srcIdx * 9u;
  let cfgBase = mot_cfg.auxFlags + srcIdx * 12u;

  var cfg: array<f32, 46>;
  for (var c = 0u; c < 46u; c++) {
    let v4 = mot_aux_f[cfgBase + (c >> 2u)];
    cfg[c] = v4[c & 3u];
  }
  var words: array<u32, 8>;
  for (var w = 0u; w < 8u; w++) {
    words[w] = mot_aux_u[wordsBase + w];
  }
  var timing: array<u32, 9>;
  for (var t = 0u; t < 9u; t++) {
    timing[t] = mot_aux_u[timingBase + t];
  }

  let gridExp = timing[4u];
  var gridStepS = 1.0;
  if (gridExp < 32u) { gridStepS = 1.0 / f32(1u << (32u - gridExp)); }
  else if (gridExp > 32u) { gridStepS = f32(1u << (gridExp - 32u)); }

  let strideGroup = max(words[3u], 1u);
  let slotIndex = localK * strideGroup;
  let info = particle_slot_timing(words[0u], firstLo, firstHi, slotIndex, timing, gridStepS);
  let numLo = particle_add32(firstLo, slotIndex);
  let numHi = particle_add32(firstHi, select(0u, 1u, numLo < firstLo));
  let st = particle_evaluate(cfg, words, numLo, numHi, info[0u], info[1u], gridStepS, info[2u], info[3u]);

  let outBase = 4u * idx;
  if (st[0u] < 0.5) {
    mot_particles_out[outBase] = vec4f(0.0);
    mot_particles_out[outBase + 1u] = vec4f(0.0);
    mot_particles_out[outBase + 2u] = vec4f(0.0, 0.0, 0.0, st[13u]);
    mot_particles_out[outBase + 3u] = vec4f(0.0);
    return;
  }

  let posNow = vec3f(st[3u], st[4u], st[5u]);
  let velNow = vec3f(st[6u], st[7u], st[8u]);
  let posPrev = posNow - velNow * mot_cfg.dtS;
  let camNow = mot_to_cam_now(posNow);
  let camPrev = mot_to_cam_prev(posPrev);
  let distM = length(camNow);
  let radM = max(1e-4, 0.5 * st[9u]);
  let motionPx = mot_particle_motion_px(camNow, camPrev);

  let rgba = words[4u];
  let alb = vec3f(
    f32(rgba & 255u) / 255.0,
    f32((rgba >> 8u) & 255u) / 255.0,
    f32((rgba >> 16u) & 255u) / 255.0,
  );
  let alpha = f32((rgba >> 24u) & 255u) / 255.0;
  let areaM2 = MOTION_PI * radM * radM;
  let invDist2 = point_irradiance(vec3f(1.0), max(distM, 0.0028209479)).x;
  let sunLight = vec3f(mot_cfg.sunR, mot_cfg.sunG, mot_cfg.sunB);
  let reflFlux = alb * alpha * (sunLight + vec3f(mot_cfg.skyLuma)) * areaM2 * invDist2;
  let emitW = st[11u];
  let emitFlux = alb * (emitW * invDist2);
  let totalIrrad = reflFlux + emitFlux;

  mot_particles_out[outBase] = vec4f(camNow, radM);
  mot_particles_out[outBase + 1u] = vec4f(totalIrrad, bitcast<f32>(1u));
  mot_particles_out[outBase + 2u] = vec4f(motionPx, distM, st[13u]);
  mot_particles_out[outBase + 3u] = vec4f(emitFlux, bitcast<f32>(words[6u]));
}
