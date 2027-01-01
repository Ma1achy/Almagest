import type { FlightFrames } from '../../../../../core/physics/frames/flight';
import { mat3ToQuat, quatSlerp, quatToRowMajorCam } from '../../../../../core/physics/frames/rotation';
import {
  CAMERA_RESPONSE_SEC, HEIGHTS_PER_SEC, cameraEye, cameraFocalPx, cameraQuaternion, cameraRotationMatrix,
  cameraScalePx, clearance, computeDistanceScaledSpeedMult, enterFlyFromOrbit, estimateNearestStructureDistanceHr, flyBy, flyFocalPx,
  type CameraState, type StructureAnchor3D,
} from '../state';

export interface FlyInputState {
  forward: number;
  right: number;
  up: number;
  roll: number;
  yawDeltaRad: number;
  pitchDeltaRad: number;
}

export function orbitDragScreenDelta(cam: CameraState, dxPx: number, dyPx: number): void {
  const paRad = (cam.paDeg * Math.PI) / 180;
  const cp = Math.cos(paRad);
  const sp = Math.sin(paRad);
  const u = cp * dxPx - sp * dyPx;
  const v = sp * dxPx + cp * dyPx;

  const nextAz = (((cam.azDeg + u * 0.36) % 360) + 540) % 360 - 180;
  const nextIncl = Math.min(Math.max(cam.inclDeg - v * 0.32, 0.0), 180.0);
  cam.azDeg = Number(nextAz.toFixed(4));
  cam.inclDeg = Number(nextIncl.toFixed(4));
}

export function panOrbitScreenDelta(cam: CameraState, dxPx: number, dyPx: number): void {
  const r = cameraRotationMatrix(cam);
  const invScale = 1.0 / (cameraScalePx(cam) * (cam.digitalZoom ?? 1));
  const ux = dxPx * invScale;
  const uy = dyPx * invScale;
  cam.panGal = [
    (cam.panGal[0] ?? 0) - ux * (r[0] ?? 1) - uy * (r[3] ?? 0),
    (cam.panGal[1] ?? 0) - ux * (r[1] ?? 0) - uy * (r[4] ?? 1),
    (cam.panGal[2] ?? 0) - ux * (r[2] ?? 0) - uy * (r[5] ?? 0),
  ];
}

export function screenPointToGalaxyTarget3D(
  cam: CameraState,
  px: number,
  py: number,
  anchors?: readonly StructureAnchor3D[],
): [number, number, number] {
  px = cam.width/2 + (px-cam.width/2)/(cam.digitalZoom ?? 1);
  py = cam.height/2 + (py-cam.height/2)/(cam.digitalZoom ?? 1);
  const r = cameraRotationMatrix(cam);
  const [ox,oy,oz] = cameraEye(cam);
  const f = cameraFocalPx(cam);
  const vx = (px - cam.width/2)/f, vy = (py - cam.height/2)/f;
  const ray = [0,1,2].map(i=>vx*r[i]!+vy*r[i+3]!-r[i+6]!);
  const norm = Math.hypot(...ray);
  const dirX=ray[0]!/norm, dirY=ray[1]!/norm, dirZ=ray[2]!/norm;
  if (anchors && anchors.length > 0) {
    let bestAnchorT = Infinity;
    let bestAnchorPos: [number, number, number] | null = null;
    const minT = cam.nearClip ?? .012;
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i]!;
      const ax = a.x - ox;
      const ay = a.y - oy;
      const az = a.z - oz;
      const tProj = ax * dirX + ay * dirY + az * dirZ;
      if (tProj <= minT) continue;
      const pxMiss = ax - tProj * dirX;
      const pyMiss = ay - tProj * dirY;
      const pzMiss = az - tProj * dirZ;
      const hitRad = Math.max(a.radius * 1.65, 0.035);
      if (pxMiss * pxMiss + pyMiss * pyMiss + pzMiss * pzMiss <= hitRad * hitRad && tProj < bestAnchorT) {
        bestAnchorT = tProj;
        bestAnchorPos = [a.x, a.y, a.z];
      }
    }
    if (bestAnchorPos) {
      return bestAnchorPos;
    }
  }

  const t0 = -(ox * dirX + oy * dirY + oz * dirZ);
  const tCenter = Math.max(t0, 0.25);
  let bestT = tCenter;
  let bestScore = -1;
  for (let k = -16; k <= 16; k++) {
    const t = tCenter + k * 0.18;
    if (t <= (cam.nearClip ?? .012)) continue;
    const gx = ox + t * dirX;
    const gy = oy + t * dirY;
    const gz = oz + t * dirZ;
    const rCyl = Math.hypot(gx, gy);
    const r3 = Math.hypot(rCyl, gz);
    const discW = Math.exp(-rCyl * 0.85) * Math.exp(-Math.abs(gz) / 0.085);
    const bulgeW = 0.65 * Math.exp(-2.2 * Math.pow(Math.max(r3, 0.02), 0.5));
    const score = discW + bulgeW;
    if (score > bestScore) {
      bestScore = score;
      bestT = t;
    }
  }
  const tClamped = Math.max(bestT,cam.nearClip ?? .012);
  return [ox + tClamped * dirX, oy + tClamped * dirY, oz + tClamped * dirZ];
}

function buildLookAtHorizonQuat(
  fromPos: readonly [number, number, number],
  toPos: readonly [number, number, number],
  bankRad = 0,
): [number, number, number, number] {
  let fx = toPos[0] - fromPos[0];
  let fy = toPos[1] - fromPos[1];
  let fz = toPos[2] - fromPos[2];
  const fn = Math.max(Math.hypot(fx, fy, fz), 1e-8);
  fx /= fn;
  fy /= fn;
  fz /= fn;
  let r0x = -fy;
  let r0y = fx;
  let r0n = Math.hypot(r0x, r0y);
  if (r0n < 1e-5) {
    r0x = 1;
    r0y = 0;
    r0n = 1;
  }
  r0x /= r0n;
  r0y /= r0n;
  const d0x = r0y * fz;
  const d0y = -r0x * fz;
  const d0z = r0x * fy - r0y * fx;
  const cb = Math.cos(bankRad);
  const sb = Math.sin(bankRad);
  const rx = cb * r0x + sb * d0x;
  const ry = cb * r0y + sb * d0y;
  const rz = sb * d0z;
  const dx = -sb * r0x + cb * d0x;
  const dy = -sb * r0y + cb * d0y;
  const dz = cb * d0z;
  return mat3ToQuat(new Float64Array([rx, ry, rz, dx, dy, dz, -fx, -fy, -fz]));
}

export function startGoToPoint3D(
  cam: CameraState,
  targetPos: [number, number, number],
  opts?: { standoffHr?: number; durationSec?: number },
): void {
  if (cam.mode !== 'fly' || !cam.flyPos || !cam.flyQuat) {
    enterFlyFromOrbit(cam);
  }
  const startPos: [number, number, number] = [...(cam.flyPos ?? [0, -5, 4])];
  const startQuat: [number, number, number, number] = [...(cam.flyQuat ?? [0, 0, 0, 1])];
  const dx = targetPos[0] - startPos[0];
  const dy = targetPos[1] - startPos[1];
  const dz = targetPos[2] - startPos[2];
  const dist = Math.max(Math.hypot(dx, dy, dz), 1e-4);
  const standoff = opts?.standoffHr ?? Math.min(Math.max(dist * 0.16, 0.018), 0.55);
  const travel = Math.max(dist - standoff, 0.0);
  const endPos: [number, number, number] = [
    startPos[0] + (dx / dist) * travel,
    startPos[1] + (dy / dist) * travel,
    startPos[2] + (dz / dist) * travel,
  ];
  const bank = cam.flyBankRad ?? 0;
  const endQuat = buildLookAtHorizonQuat(startPos, targetPos, 0);
  const durationSec = opts?.durationSec ?? Math.min(Math.max(0.85 + 0.32 * Math.log1p(dist), 0.75), 2.2);
  cam.flyVel = [0, 0, 0];
  if (durationSec === 0) {
    cam.flyPos = endPos;
    cam.flyQuat = endQuat;
    cam.flyBankRad = 0;
    cam.goToFlight = null;
    return;
  }
  cam.goToFlight = {
    startPos,
    endPos,
    targetPos: [...targetPos],
    startQuat,
    endQuat,
    startBankRad: bank,
    elapsedSec: 0,
    durationSec,
  };
}

export function zoomOrbitAtScreenPoint(
  cam: CameraState,
  factor: number,
  px: number,
  py: number,
  anchors?: readonly StructureAnchor3D[],
): void {
  if (!(factor > 0 && Number.isFinite(factor))) return;
  cam.orbitDistance ??= flyFocalPx(cam)/cameraScalePx(cam);
  const distance = cam.orbitDistance;
  const focal = cameraFocalPx(cam);
  const r = cameraRotationMatrix(cam);
  const target = screenPointToGalaxyTarget3D(cam, px, py, anchors);
  const back = [r[6]!, r[7]!, r[8]!];
  const depth = distance - back.reduce((sum, b, i) => sum + b * (target[i]! - cam.panGal[i]!), 0);
  const near = cam.nearClip ?? 0.012;
  if (depth <= near) return;
  const next = Math.max(near, depth / factor);
  const displayedFocal = focal * (cam.digitalZoom ?? 1);
  const dx = (px - cam.width / 2) * next / displayedFocal;
  const dy = (py - cam.height / 2) * next / displayedFocal;
  cam.panGal = target.map((x,i) => x - dx*r[i]! - dy*r[i+3]!) as typeof cam.panGal;
  cam.orbitDistance = next;
  cam.zoom = focal / (next * cam.baseScale256 * (Math.min(cam.width,cam.height) / 256));
}

export function stepFlyCamera(
  cam: CameraState,
  input: FlyInputState,
  dtSec: number,
  anchors?: readonly StructureAnchor3D[],
  frames?: FlightFrames,
  boost = 1,
): boolean {
  if (cam.mode !== 'fly') return false;
  const dt = Math.min(Math.max(dtSec, 0), 0.1);
  const hasManualInput =
    Math.abs(input.forward) > 1e-5 ||
    Math.abs(input.right) > 1e-5 ||
    Math.abs(input.up) > 1e-5 ||
    Math.abs(input.roll) > 1e-7 ||
    Math.abs(input.yawDeltaRad) > 1e-7 ||
    Math.abs(input.pitchDeltaRad) > 1e-7;

  if (hasManualInput && cam.goToFlight) {
    cam.goToFlight = null;
  }

  if (cam.goToFlight) {
    const g = cam.goToFlight;
    g.elapsedSec = Math.min(g.elapsedSec + dt, g.durationSec);
    const u = Math.min(Math.max(g.elapsedSec / Math.max(g.durationSec, 1e-3), 0), 1);
    const sQuintic = u * u * u * (10 - 15 * u + 6 * u * u);
    const dsDu = 30 * u * u * (1 - 2 * u + u * u);
    const invDur = 1.0 / Math.max(g.durationSec, 1e-3);
    const dx = g.endPos[0] - g.startPos[0];
    const dy = g.endPos[1] - g.startPos[1];
    const dz = g.endPos[2] - g.startPos[2];
    cam.flyPos = [
      g.startPos[0] + dx * sQuintic,
      g.startPos[1] + dy * sQuintic,
      g.startPos[2] + dz * sQuintic,
    ];
    cam.flyVel = [dx * dsDu * invDur, dy * dsDu * invDur, dz * dsDu * invDur];
    const uRot = Math.min(1, u * 1.25);
    const sRot = uRot * uRot * (3 - 2 * uRot);
    cam.flyQuat = quatSlerp(g.startQuat, g.endQuat, sRot);
    cam.flyBankRad = g.startBankRad * (1 - sRot);
    if (u >= 1.0 - 1e-5) {
      cam.goToFlight = null;
      cam.flyVel = [0, 0, 0];
    }
    return true;
  }

  const r = quatToRowMajorCam(cameraQuaternion(cam));

  let rx = r[0] ?? 1;
  let ry = r[1] ?? 0;
  let rz = r[2] ?? 0;
  let dx = r[3] ?? 0;
  let dy = r[4] ?? 1;
  let dz = r[5] ?? 0;
  let bx = r[6] ?? 0;
  let by = r[7] ?? 0;
  let bz = r[8] ?? 1;

  let moved = false;
  const rollAngle = -input.roll * 1.85 * dt;
  const yaw = -input.yawDeltaRad;
  const pitch = input.pitchDeltaRad;

  if (Math.abs(yaw) > 1e-7 || Math.abs(pitch) > 1e-7 || Math.abs(rollAngle) > 1e-7) {
    moved = true;

    if (!cam.freeZeroGFly) {
      let fx = -bx;
      let fy = -by;
      let fz = -bz;
      let bank = (cam.flyBankRad ?? 0) + rollAngle;
      if (bank > Math.PI) bank -= 2 * Math.PI;
      if (bank < -Math.PI) bank += 2 * Math.PI;
      cam.flyBankRad = bank;

      if (Math.abs(yaw) > 1e-7) {
        const cy = Math.cos(yaw);
        const sy = Math.sin(yaw);
        const nfx = cy * fx + sy * rx;
        const nfy = cy * fy + sy * ry;
        const nfz = cy * fz + sy * rz;
        const fn = Math.max(Math.hypot(nfx, nfy, nfz), 1e-9);
        fx = nfx / fn;
        fy = nfy / fn;
        fz = nfz / fn;
      }
      if (Math.abs(pitch) > 1e-7) {
        let r0x = -fy;
        let r0y = fx;
        const r0z = 0;
        let r0n = Math.hypot(r0x, r0y);
        if (r0n < 1e-5) {
          r0x = 1;
          r0y = 0;
          r0n = 1;
        }
        r0x /= r0n;
        r0y /= r0n;
        const d0x = r0y * fz;
        const d0y = -r0x * fz;
        const d0z = r0x * fy - r0y * fx;
        const cb = Math.cos(bank);
        const sb = Math.sin(bank);
        const curDx = -sb * r0x + cb * d0x;
        const curDy = -sb * r0y + cb * d0y;
        const curDz = -sb * r0z + cb * d0z;

        const cp = Math.cos(pitch);
        const sp = Math.sin(pitch);
        let nfx = cp * fx + sp * curDx;
        let nfy = cp * fy + sp * curDy;
        let nfz = cp * fz + sp * curDz;
        const fn = Math.max(Math.hypot(nfx, nfy, nfz), 1e-9);
        nfx /= fn;
        nfy /= fn;
        nfz /= fn;
        const maxZ = Math.sin((89.3 * Math.PI) / 180);
        if (Math.abs(nfz) <= maxZ || Math.abs(nfz) < Math.abs(fz)) {
          fx = nfx;
          fy = nfy;
          fz = nfz;
        }
      }

      let r0x = -fy;
      let r0y = fx;
      let r0n = Math.hypot(r0x, r0y);
      if (r0n < 1e-5) {
        r0x = 1;
        r0y = 0;
        r0n = 1;
      }
      r0x /= r0n;
      r0y /= r0n;
      const d0x = r0y * fz;
      const d0y = -r0x * fz;
      const d0z = r0x * fy - r0y * fx;
      const cb = Math.cos(bank);
      const sb = Math.sin(bank);
      rx = cb * r0x + sb * d0x;
      ry = cb * r0y + sb * d0y;
      rz = sb * d0z;
      dx = -sb * r0x + cb * d0x;
      dy = -sb * r0y + cb * d0y;
      dz = cb * d0z;
      bx = -fx;
      by = -fy;
      bz = -fz;
    } else {
      if (Math.abs(yaw) > 1e-7) {
        const cy = Math.cos(yaw);
        const sy = Math.sin(yaw);
        const nrx = cy * rx + sy * bx;
        const nry = cy * ry + sy * by;
        const nrz = cy * rz + sy * bz;
        bx = -sy * rx + cy * bx;
        by = -sy * ry + cy * by;
        bz = -sy * rz + cy * bz;
        rx = nrx;
        ry = nry;
        rz = nrz;
      }
      if (Math.abs(pitch) > 1e-7) {
        const cp = Math.cos(pitch);
        const sp = Math.sin(pitch);
        const ndx = cp * dx + sp * bx;
        const ndy = cp * dy + sp * by;
        const ndz = cp * dz + sp * bz;
        bx = -sp * dx + cp * bx;
        by = -sp * dy + cp * by;
        bz = -sp * dz + cp * bz;
        dx = ndx;
        dy = ndy;
        dz = ndz;
      }
      if (Math.abs(rollAngle) > 1e-7) {
        const cr = Math.cos(rollAngle);
        const sr = Math.sin(rollAngle);
        const nrx = cr * rx + sr * dx;
        const nry = cr * ry + sr * dy;
        const nrz = cr * rz + sr * dz;
        dx = -sr * rx + cr * dx;
        dy = -sr * ry + cr * dy;
        dz = -sr * rz + cr * dz;
        rx = nrx;
        ry = nry;
        rz = nrz;
      }

      const rn = Math.max(Math.hypot(rx, ry, rz), 1e-9);
      rx /= rn;
      ry /= rn;
      rz /= rn;
      const dotRD = rx * dx + ry * dy + rz * dz;
      dx -= dotRD * rx;
      dy -= dotRD * ry;
      dz -= dotRD * rz;
      const dn = Math.max(Math.hypot(dx, dy, dz), 1e-9);
      dx /= dn;
      dy /= dn;
      dz /= dn;
      bx = ry * dz - rz * dy;
      by = rz * dx - rx * dz;
      bz = rx * dy - ry * dx;
    }

    cam.flyQuat = mat3ToQuat(new Float64Array([rx, ry, rz, dx, dy, dz, bx, by, bz]));
  }

  const fIn = input.forward;
  const leftIn = -input.right;
  const uIn = input.up;
  const hasThrust = Math.abs(fIn) > 1e-5 || Math.abs(leftIn) > 1e-5 || Math.abs(uIn) > 1e-5;
  const curVel = cam.flyVel ?? [0, 0, 0];
  const curSpeed2 = curVel[0] * curVel[0] + curVel[1] * curVel[1] + curVel[2] * curVel[2];
  const refSpeed = Math.min(1, cam.flySpeed ?? 1.8);
  const stopSpeed2 = 1e-10 * refSpeed * refSpeed;

  if (hasThrust || curSpeed2 > stopSpeed2 * 1e-2) {
    const pos = cam.flyPos ?? [0, -5, 4];
    let targetVx = 0;
    let targetVy = 0;
    let targetVz = 0;

    if (hasThrust) {
      let vx = fIn * -bx + leftIn * rx + uIn * -dx;
      let vy = fIn * -by + leftIn * ry + uIn * -dy;
      let vz = fIn * -bz + leftIn * rz + uIn * -dz;
      const vn = Math.hypot(vx, vy, vz);
      if (vn > 1.0) {
        vx /= vn;
        vy /= vn;
        vz /= vn;
      }
      const autoScale = cam.autoDistanceSpeed ?? true;
      const distFactor = autoScale && !frames?.solid?.length
        ? computeDistanceScaledSpeedMult(estimateNearestStructureDistanceHr(pos, anchors))
        : 1.0;
      const effSpeed = Math.min((cam.flySpeed ?? 1.8) * distFactor, autoScale ? HEIGHTS_PER_SEC * clearance(cam, frames) : Infinity) * boost;
      targetVx = vx * effSpeed;
      targetVy = vy * effSpeed;
      targetVz = vz * effSpeed;
    }

    const tau = hasThrust ? CAMERA_RESPONSE_SEC : 0.115;
    const blend = dt > 0 ? 1.0 - Math.exp(-dt / tau) : 1.0;
    let nvx = curVel[0] + (targetVx - curVel[0]) * blend;
    let nvy = curVel[1] + (targetVy - curVel[1]) * blend;
    let nvz = curVel[2] + (targetVz - curVel[2]) * blend;

    if (!hasThrust && nvx * nvx + nvy * nvy + nvz * nvz < stopSpeed2) {
      nvx = 0;
      nvy = 0;
      nvz = 0;
    } else {
      moved = true;
    }

    cam.flyVel = [nvx, nvy, nvz];
    if (moved) {
      flyBy(cam, [nvx * dt, nvy * dt, nvz * dt], frames);
    }
  }
  return moved;
}
