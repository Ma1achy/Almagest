import { smoothstep01 } from '../../../../core/math/smooth';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { steps, window, type Moment } from '../../../../universe/time/clock';
import { snCellsAt, snNoise, snNoise3 } from '../../../../makers/cosmos/magnetism/star/noise.twin';

export interface Cells { readonly sizeM: number; readonly lifeS: number; readonly contrastShare: number; readonly superSizeM: number }
export interface CellHere { readonly id: number; readonly signal: number; readonly relief: number }

const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);

// source: Stein & Nordlund, ApJ 499, 914 (1998); Trampedach et al., ApJ 769, 18 (2013); cloud/stars-look-3 stars-look/more.h `cell_flux`, as in a frame of the DKIST
export function granuleAtClock(cells: Cells, radiusM: number, seed: number, direction: Vector3, clockHalf: number, cellM = 0): CellHere {
  const g = cells.sizeM / radiusM;
  const foot = cellM / (2 * radiusM);
  const fade = Math.exp(-((foot / (0.55 * g)) ** 2));
  if (fade < 0.01) return { id: 0, signal: 0, relief: 0 };
  const invG = 1 / g;
  const px = direction[0] * invG, py = direction[1] * invG, pz = direction[2] * invG;
  const baseSeed = ((seed >>> 0) % 4096) + 11;
  const fine = Math.exp(-((foot / (0.12 * g)) ** 2));
  const wRaw = snNoise3([px * 0.55, py * 0.55, pz * 0.55], baseSeed + 1);
  const wx = wRaw[0]! * 0.20, wy = wRaw[1]! * 0.20, wz = wRaw[2]! * 0.20;
  const v1 = snNoise3([px * 2.1 + wx, py * 2.1 + wy, pz * 2.1 + wz], baseSeed + 2);
  let qx = px + wx + v1[0]! * 0.085, qy = py + wy + v1[1]! * 0.085, qz = pz + wz + v1[2]! * 0.085;
  if (fine > 0.02) {
    const v2 = snNoise3([px * 6.3, py * 6.3, pz * 6.3], baseSeed + 3);
    qx += v2[0]! * 0.022 * fine;
    qy += v2[1]! * 0.022 * fine;
    qz += v2[2]! * 0.022 * fine;
  }
  const n0 = snNoise([px * 0.7, py * 0.7, pz * 0.7], baseSeed + 5);
  const n1 = snNoise([px * 2.7 + wx * 3.0, py * 2.7 + wy * 3.0, pz * 2.7 + wz * 3.0], baseSeed + 6);
  const n2 = snNoise([px * 7.1, py * 7.1, pz * 7.1], baseSeed + 7);
  const n3 = snNoise([px * 1.7, py * 1.7, pz * 1.7], baseSeed + 8);
  const n4 = snNoise([px * 0.23, py * 0.23, pz * 0.23], baseSeed + 9);
  const cell = snCellsAt([qx * 0.80, qy * 0.80, qz * 0.80], baseSeed + 4, clockHalf);
  const wall = cell[0]!, dist = cell[1]!, id = cell[2]!, phase = cell[3]!;
  const lane = 0.115 + 0.13 * (0.5 + 0.5 * clamp(n0, -1, 1)) ** 2, inside = Math.max(wall, 0);
  const upflow = 1 - Math.exp(-((inside / lane) ** 2));
  const brake = smoothstep01(0.60, 0.85, phase) * (id > 0.5 ? 1 : 0) * Math.exp(-((dist / 0.13) ** 2)) * 0.45;
  const plateau = 0.78 + 0.24 * id - brake + 0.10 * n1 + 0.06 * fine * n2;
  const enthalpy = upflow * plateau + (1 - upflow) * (0.16 + 0.10 * n3);
  const meso = 0.10 * n4;
  return { id, signal: fade * ((enthalpy - 0.5854) / 0.3017 + meso), relief: upflow * (1 - brake) };
}

export function cellHere(cells: Cells, radiusM: number, seed: number, direction: Vector3, moment: Moment, cellM = 0): CellHere {
  const clockHalf = window(moment, steps(2 * cells.lifeS * 65536)).share * 65536;
  return granuleAtClock(cells, radiusM, seed, direction, clockHalf, cellM);
}

export const resolvedShare = (featureM: number, cellM: number): number => 1 / Math.hypot(1, cellM / featureM);
