import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { cross, scale, unit } from '../../../core/math/vec';
import type { WaterReading } from '../../../makers/land/waters/face';
import type { Relief } from './ground/triangles';
import type { Group } from './space';

type Ice = Pick<WaterReading, 'surfacePresent' | 'stillLevelM' | 'figureRiseM' | 'iceThicknessM' | 'iceCarriesKg' | 'iceGrip'>;

export function iceFloor(relief: Relief, water: Ice, atM: Vec3, reachM: number, massKg: number): Group | undefined {
  if (!water.surfacePresent || !(water.iceCarriesKg >= massKg)) return undefined;
  const direction = unit(atM), up = relief.plumb?.(direction).up ?? direction;
  const topM = relief.radiusM + (water.figureRiseM ?? 0) + water.stillLevelM;
  const thinnestM = Math.hypot(...atM) < topM - water.iceThicknessM ? 0 : reachM;
  const halfM = Math.max(water.iceThicknessM, thinnestM) / 2;
  const east = unit(cross(Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], up));
  const top = scale(direction, topM);
  const c: Vec3 = [top[0] - halfM * up[0], top[1] - halfM * up[1], top[2] - halfM * up[2]];
  return { name: 'ice', c, r: Math.hypot(2 * reachM, 2 * reachM, halfM), shapes: [
    { form: 'box', what: 'ice', stuff: 'bubbly ice', grip: water.iceGrip, c, turn: [east, cross(up, east), up], half: [2 * reachM, 2 * reachM, halfM] },
  ] };
}
