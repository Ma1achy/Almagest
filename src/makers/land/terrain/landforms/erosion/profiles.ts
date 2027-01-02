import { broken } from '../../../../../core/result';
import { wallRise } from '../water/channels/karst';
import { rimPool } from '../water/channels/pools';
import { crevasseDepthM } from '../water/ice/crevasses';
import { drumlinProfile } from '../water/ice/till';
import { cross, dot, len, sub, type Vector3 } from '../../../../../core/math/vec';
import { crackSpacing, JOINT_RATIO } from '../../history/laws';
import { noise, shown, smooth } from '../../noise';
import { bankRiseM } from '../../relief/bank';
import { crust, plain } from '../../relief/detail/lavafield';
import { one, train } from '../../relief/detail/sand';
import type { HeightForm } from '../gives';

export interface ReliefPart {
  readonly id: string;
  readonly seed: number;
  readonly cause: string;
  readonly ageGyr: number;
  readonly profile: keyof typeof profiles;
  readonly widthM: number;
  readonly lengthM: number;
  readonly reliefM: number;
  readonly along: Vector3;
  readonly slope?: number;
  readonly openingM: number;
}

export interface ReliefSite {
  readonly centre: Vector3;
  readonly reachM: number;
  readonly parts: readonly ReliefPart[];
}

type Profile = (x: number, y: number, part: ReliefPart, cellM: number, pool?: (depthM: number) => void) => number;

const bowl: Profile = (x, y) => Math.max(0, 1 - x * x - y * y);
// source: estimated footprint of a resistant core, outer quarter for retreat and half-length for glacial taper.
const cap: Profile = (x, y) => smooth(1, 0.75, Math.hypot(x, y));
const trough: Profile = (x, y) => (1 - y * y) * smooth(1, 0.5, Math.abs(x));
const cone: Profile = (x, y) => {
  const run = (x + 1) / 2;
  return run > 0 ? 4 * run * (1 - run) * Math.max(0, 1 - (y / run) ** 2) : 0;
};

const profiles = {
  bowl, cap, trough, cone,
  tower: (x, y, part, cellM) => {
    const radiusM = part.widthM / 2;
    // source: channels/scenes.ts karst steepness and channels/karst.ts roof cap.
    const wall = wallRise((1 - Math.hypot(x, y)) * radiusM, part.reliefM, radiusM, 5);
    return Math.min(1, wall * 1.02) * bowl(x, y, part, cellM);
  },
  crevasses: (x, y, part, cellM) => {
    const depthM = crevasseDepthM(x * part.lengthM / 2, y * part.widthM / 2, cellM, () => [1, 0, 1]);
    return cap(x, y, part, cellM) * Math.min(1, depthM / -part.reliefM);
  },
  pools: (x, y, part, cellM, pool) => {
    const spacingM = part.reliefM;
    const weight = cap(x, y, part, cellM) * shown(spacingM, cellM);
    if (!weight) return 0;
    const uphillM = -x * part.lengthM / 2;
    const slope = part.slope!;
    const sample = rimPool(y * part.widthM / 2, uphillM, spacingM, cellM, part.seed, (_, rise) => rise * slope);
    if (sample.depthM > 0) pool?.(sample.depthM * weight);
    return (sample.heightM - uphillM * slope) * weight / spacingM;
  },
  crest: (x, y, part, cellM) => {
    const wavelengthM = part.lengthM / 4;
    train(x * part.lengthM / 2, y * part.widthM / 2, wavelengthM, 1, part.seed);
    return cap(x, y, part, cellM) * one.z * shown(wavelengthM, cellM) / wavelengthM;
  },
  flow: (x, y, part, cellM) => {
    plain(x * part.lengthM / 2, y * part.widthM / 2, cellM, part.seed);
    return cap(x, y, part, cellM) * (1 + crust.h / part.reliefM);
  },
  bench: (x, y, part, cellM) => {
    const riseM = (1 - x) * Math.abs(part.reliefM);
    return (bankRiseM(part.seed, riseM, cellM) - riseM) / part.reliefM * cap(x, y, part, cellM);
  },
  joints: (x, y, part, cellM) => {
    const spacingM = crackSpacing(Math.abs(part.reliefM), JOINT_RATIO);
    const across = y * part.widthM / (2 * spacingM);
    const joint = Math.abs(across - Math.round(across));
    const widthM = Math.max(cellM, part.openingM);
    const cut = smooth(widthM, 0, joint * spacingM);
    return trough(x, y, part, cellM) * cut * (part.openingM / widthM) * shown(spacingM, cellM);
  },
  gullies: (x, y, part, cellM) => {
    // source: history/ground/surface rills, 9 m along each 2.1 m across.
    const channel = Math.abs(noise(x * part.lengthM / 18, y * part.widthM / 4.2, 0, part.seed));
    return bowl(x, y, part, cellM) * smooth(0.3, 0, channel) * shown(2.1, cellM);
  },
  streamlined: drumlinProfile,
} satisfies Record<string, Profile>;

export function reliefAt(sites: readonly ReliefSite[], d: Vector3, radiusM: number, cellM: number, trace?: HeightForm[], baseM = 0, pool?: (depthM: number) => void) {
  let totalM = baseM;
  for (const site of sites) {
    if (len(sub(d, site.centre)) * radiusM >= site.reachM) continue;
    for (const part of site.parts) {
      const { id, seed, widthM, lengthM, ageGyr, cause, along } = part;
      const visible = shown(Math.min(widthM, lengthM), cellM);
      if (!visible) continue;
      const x = dot(d, along) * radiusM * 2 / lengthM;
      if (Math.abs(x) >= 1) continue;
      const y = dot(d, cross(site.centre, along)) * radiusM * 2 / widthM;
      if (Math.abs(y) >= 1) continue;
      const beforeM = totalM;
      totalM += visible * part.reliefM * profiles[part.profile](x, y, part, cellM, pool && (depthM => pool(visible * depthM)));
      const heightChangeM = totalM - beforeM;
      if (!Number.isFinite(heightChangeM)) broken('Give ' + id + ' a finite height change in metres.');
      if (heightChangeM === 0) continue;
      trace?.push({ id, seed, why: cause, parts: [{ name: cause, heightChangeM, widthM, ageGyr }] });
    }
  }
  return totalM;
}
