import { starField } from '../../../cosmos/magnetism/star/law';
import keptStar from '../kept.json';

import type { Vec3 } from '../../../../core/physics/frames/coordinates';

export type { Vec3 };

export interface MagneticPole {
  readonly at: Vec3;
  readonly q: number;
}

export interface SurfaceMagneticField {
  readonly m: Vec3;
  readonly rss: number;
  readonly poles: readonly MagneticPole[];
}

export interface ArcMagneticField {
  readonly poles: readonly (readonly number[])[];
  readonly m: readonly number[];
  readonly rss: number;
  readonly twists: readonly (readonly number[])[];
}

export const KEPT_STAR_INFO = {
  radiusM: keptStar.radiusM,
  kelvin: keptStar.kelvin,
} as const;

export const KEPT_ARC_FIELD: ArcMagneticField = keptStar;

export function keptSurfaceField(): SurfaceMagneticField {
  return {
    m: [keptStar.m[0]!, keptStar.m[1]!, keptStar.m[2]!],
    rss: keptStar.rss,
    poles: keptStar.poles.map(pole => ({
      at: [pole[0]!, pole[1]!, pole[2]!],
      q: pole[3]!,
    })),
  };
}

export { starGradientNoise, starNoiseVector, supergranuleCellAt, supergranuleWall } from '../../../cosmos/magnetism/star/cells';

export const surfaceMagneticFieldAt = (field: SurfaceMagneticField, point: Vec3): Vec3 => starField(field, point);
