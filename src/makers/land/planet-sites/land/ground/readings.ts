import { acos, exp, whole } from '../../../../../core/math/det';
import { WATER_VAPOUR } from '../../../../../core/physics/matter/vapour';
import type { Vector3 } from '../../../../../core/math/vec';
import { clamp, dot } from '../../../terrain/noise';
import { heatOf, plateNode, plateVelocityMmYr, PLATE_ROW } from '../../living/crust';
import { daylight, readAt, readKnownAt } from '../../living/globe';
import { DEEP_M, type Forming, type Living, type IncisedSheet } from '../../living/ground/relief';
import { growing } from '../../living/ground/growing';
import { livingMatter, type LivingMatter } from '../../living/ground/soils';
import { hasPlants, wet } from '../../wet';
import type { Planet } from '../../living/record';
import type { Sheet, World } from './relief';

const LEVEL: Vector3 = [0, 0, 0];
export function formingReading(w: Forming, up: Vector3, page: Sheet, index: number, cellM: number, out: LivingMatter) {
  livingMatter(w, up, page as IncisedSheet, index, LEVEL, cellM, out);
  return { waterDepthM: waterDepthOn(page, index) };
}

export function waterDepthAt(h: number, freshCode: number): number {
  if (h < 0) return -h;
  if (freshCode <= 0.02) return 0;
  if (freshCode < 0.5) return 0.5 * (freshCode / 0.5);
  return DEEP_M * whole(2 * freshCode - 1, 2);
}

const waterDepthOn = (page: Sheet, index: number) => waterDepthAt((page.reliefM ?? page.h)[index]!, (page as IncisedSheet).water[index]!);

export function lifeIndexAt(
  p: Planet | undefined, d: Vector3, warmthK: number, waterDepthM: number,
  rainMYr: number, wood: number, grass: number,
): number {
  if (!p || p.giant) return 0;
  if (p.pressure < WATER_VAPOUR.triplePressurePa || warmthK < 250 || warmthK > 395) return 0;
  const liquid = wet(p) && (waterDepthM > 0 || rainMYr > 0.02 || warmthK >= 268 && warmthK <= 370);
  if (!liquid) return 0;
  if (hasPlants(p) && daylight(p, d) > 0.05) {
    if (wood > 0.15) return 3;
    if (grass > 0.05) return 2;
  }
  return 1;
}

export function crustHeatWm2(w: World, d: Vector3): number | undefined {
  if (w.living?.globe.crust) return readAt(w.living.globe.crust.heat, w.living.globe.crust.n, d);
  if (!w.living && w.inside.shields.length > 0) {
    const base = heatOf({ gravity: w.gravity, age: w.oldestGyr });
    let boost = 0;
    for (const v of w.inside.swells) {
      const ang = acos(clamp(dot(d, v.at), -1, 1)) / v.wide;
      boost += 0.5 * exp(-(ang * ang));
    }
    for (const v of w.inside.shields) {
      const ang = acos(clamp(dot(d, v.at), -1, 1)) / v.radius;
      boost += 2.5 * exp(-(ang * ang));
    }
    return base * (1 + boost);
  }
  return undefined;
}

export function livingReading(living: Living, radiusM: number, up: Vector3, page: Sheet, index: number, rise: Vector3, cellM: number) {
  const incised = page as IncisedSheet;
  const climate = growing(living, up, incised, index, rise, cellM);
  const waterDepthM = waterDepthOn(page, index);
  const flowM3S = incised.flowM3S[index]!;
  const { crust } = living.globe;
  if (!crust) return { climate, waterDepthM, flowM3S };
  const node = plateNode(crust.n, up);
  const velocityMmYr = plateVelocityMmYr(crust, radiusM, up);
  return { climate, waterDepthM, flowM3S, plate: {
    index: crust.plate[node]!, count: crust.plates.length / PLATE_ROW, velocityMmYr,
    floorAgeMyr: crust.floorAge[node]! >= 0 ? readKnownAt(crust.floorAge, crust.n, up) : NaN,
  } };
}
