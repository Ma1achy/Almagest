import { seconds, steps, type Moment } from '../../../universe/time/clock';
import { TAU, chance01, dcos, dexp, dsin, ease5, mix, smoothStep, vAdd, vCross, vDot, vScale, vSub, vUnit, wander1, type Vec3 } from './det';
import type { EnvironmentSpec } from './record';
import { windCarriedDisplacement, type WindField } from './wind';

const RESTING_HEIGHT_M = 0.004;
const SEARCH_STEP_S = 0.25;

export interface FallingLeafSpec {
  lengthM: number;
  arealMassKgM2: number;
  seed: number;
}

export interface FallingLeafPose {
  posM: [number, number, number];
  forward: [number, number, number];
  up: [number, number, number];
  landed: boolean;
}

// source: Belmonte, Eisenberg & Moses 1998, Phys. Rev. Lett. 81:345 (flutter-to-tumble transition at Fr ~ 0.67); OLD-exact-minds loose.rs.
export function fallingLeafAt(
  leaf: FallingLeafSpec,
  releaseOriginM: Vec3,
  releaseMoment: Moment,
  t: Moment,
  wind: WindField,
  env: EnvironmentSpec,
): FallingLeafPose {
  const g = Math.max(0.05, env.gravityMps2);
  const rho = Math.max(0.05, env.airDensityKgM3 ?? 1.225);
  const ground = env.groundHeightM ?? (() => 0);
  const elapsedS = seconds(t - releaseMoment);

  if (elapsedS <= 0) {
    const yaw0 = TAU * chance01(leaf.seed, 'motion.leaf-yaw', 1);
    return {
      posM: [releaseOriginM[0], releaseOriginM[1], releaseOriginM[2]],
      forward: [dcos(yaw0) * 0.36, dsin(yaw0) * 0.36, -0.93],
      up: [0, 0, 1],
      landed: false,
    };
  }

  const terminalMps = Math.sqrt((2 * leaf.arealMassKgM2 * g) / (rho * 1.1)) * (0.85 + 0.3 * chance01(leaf.seed, 'motion.leaf-vt', 2));
  const tauS = terminalMps / g;
  const froude = Math.sqrt(leaf.arealMassKgM2 / (rho * Math.max(0.005, leaf.lengthM))) * (0.8 + 0.4 * chance01(leaf.seed, 'motion.leaf-fr', 3));
  const tumbleShare = smoothStep(0.6, 0.74, froude);
  const beatHz = (0.22 * terminalMps) / Math.max(0.01, leaf.lengthM);

  const freeAt = (uS: number): { pos: [number, number, number]; fwd: [number, number, number]; up: [number, number, number] } => {
    const mAt = releaseMoment + steps(uS);
    const start = 1 - dexp(-uS / Math.max(tauS, 1e-4));
    const goneS = Math.max(0, uS - tauS * start);
    const ph = TAU * (beatHz * goneS + chance01(leaf.seed, 'motion.leaf-p0', 4));
    const yaw = TAU * chance01(leaf.seed, 'motion.leaf-yaw', 1) + 0.6 * wander1(uS * 0.5, leaf.seed, 'motion.leaf-w') + 0.5 * (chance01(leaf.seed, 'motion.leaf-spin', 5) - 0.5) * uS;
    const dir: Vec3 = [dcos(yaw), dsin(yaw), 0];
    const side: Vec3 = [-dir[1], dir[0], 0];
    const active = smoothStep(0, 3 * tauS + 0.15, uS);

    const swing = vAdd(
      vScale(dir, leaf.lengthM * 1.55 * dsin(ph) * (1 - tumbleShare) * active),
      side,
      0.5 * leaf.lengthM * dcos(0.5 * ph) * active,
    );
    const glide = vScale(dir, 0.55 * terminalMps * tumbleShare * goneS);
    const zDrop = -terminalMps * goneS + 0.16 * leaf.lengthM * dcos(2 * ph) * (1 - tumbleShare) * active;
    const carried = windCarriedDisplacement(wind, releaseOriginM, releaseMoment, mAt, mix(0.4, 1.0, active));

    const pos: [number, number, number] = [
      releaseOriginM[0] + carried[0] + swing[0] + glide[0],
      releaseOriginM[1] + carried[1] + swing[1] + glide[1],
      releaseOriginM[2] + zDrop,
    ];
    const pitch = mix(0.95 * dcos(ph) * active, 0.9 * TAU * beatHz * goneS, tumbleShare);
    const cp = dcos(pitch), sp = dsin(pitch);
    const fwd: [number, number, number] = [dir[0] * cp, dir[1] * cp, -sp];
    const up = vUnit(vCross(side, fwd), [0, 0, 1]);
    return { pos, fwd, up };
  };

  const clearanceAt = (uS: number) => {
    const q = freeAt(uS).pos;
    return q[2] - ground(q[0], q[1]) - RESTING_HEIGHT_M;
  };

  let lo = 0, hi = 0;
  while (hi < elapsedS && clearanceAt(hi) > 0) { lo = hi; hi += SEARCH_STEP_S; }
  if (clearanceAt(hi) > 0 || hi > elapsedS && clearanceAt(elapsedS) > 0) {
    const now = freeAt(elapsedS);
    return { posM: now.pos, forward: now.fwd, up: now.up, landed: false };
  }
  for (let i = 0; i < 36; i++) {
    const mid = 0.5 * (lo + hi);
    if (clearanceAt(mid) > 0) lo = mid; else hi = mid;
  }
  const hit = freeAt(lo);
  const e = 0.02;
  const dzx = (ground(hit.pos[0] + e, hit.pos[1]) - ground(hit.pos[0] - e, hit.pos[1])) / (2 * e);
  const dzy = (ground(hit.pos[0], hit.pos[1] + e) - ground(hit.pos[0], hit.pos[1] - e)) / (2 * e);
  const normal = vUnit([-dzx, -dzy, 1], [0, 0, 1]);
  const settle = ease5((elapsedS - lo) / 0.22);
  const slipX = (chance01(leaf.seed, 'motion.leaf-slip', 8) - 0.5) * terminalMps * 0.1 * settle;
  const slipY = (chance01(leaf.seed, 'motion.leaf-slip', 9) - 0.5) * terminalMps * 0.1 * settle;
  const finalX = hit.pos[0] + slipX, finalY = hit.pos[1] + slipY;
  const finalZ = mix(hit.pos[2], ground(finalX, finalY) + RESTING_HEIGHT_M, settle);
  const projFwd = vUnit(vSub(hit.fwd, vScale(normal, vDot(hit.fwd, normal))), [1, 0, 0]);
  return {
    posM: [finalX, finalY, finalZ],
    forward: vUnit([mix(hit.fwd[0], projFwd[0], settle), mix(hit.fwd[1], projFwd[1], settle), mix(hit.fwd[2], projFwd[2], settle)]),
    up: vUnit([mix(hit.up[0], normal[0], settle), mix(hit.up[1], normal[1], settle), mix(hit.up[2], normal[2], settle)]),
    landed: true,
  };
}
