import { dot, unit } from '../../../../core/math/vec';
import { boltzmannJK, gravityM3KgS2, protonKg } from '../../../../core/physics/constants';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Answer, AnswerFault, Spot as Place } from '../../../../universe/address/faces';
import type { Moment } from '../../../../universe/time/clock';
import { clamp, smooth } from '../../../../universe/systems/chance';
import { starSurfaceAt, type BodyEnvironment } from '../../../../makers/cosmos/magnetism/face';
import { fieldOnGround } from '../../../../makers/cosmos/magnetism/sample';
import type { SunNow } from '../../../../makers/cosmos/magnetism/star/sun-rows';
import { studyStarAt } from '../../../../makers/cosmos/magnetism/star/model';
import type { StarSkin } from '../../../../makers/cosmos/magnetism/star/gives';
import { spotsOf } from '../sun/sunspots';
import { coronaK, FLARE_K, flaresAt, type Flare } from '../flare-law';
import { capPoints, capShare } from './cap';
import { cellHere, type Cells, type CellHere } from './granules';

export type StarEnvironment = Extract<BodyEnvironment, { kind: 'star' }>;

// source: the umbra as a share of a spot's face, the .22 of makers/cosmos/magnetism/star/surface.ts
const UMBRA_OF_SPOT = .22;
// source: ESTIMATE, the Sun's gas turns from 6000 K to corona near 2000 km, some 15 scale heights of 130 km
const CHROMOSPHERE_HEIGHTS = [10, 20] as const;
// source: ESTIMATE, mean weight of a particle of a star's cool gas, in protons
const PHOTOSPHERE_MU = 1.3;
// source: chosen here, points over a cell whose field is averaged
const FIELD_POINTS = 24;

const angle = (a: Vector3, b: Vector3) => Math.acos(clamp(dot(a, b), -1, 1));

export interface Covered { readonly umbra: number; readonly penumbra: number }

export type Loop = ReturnType<typeof starSurfaceAt>['loop'] & { readonly windFootSpeedKmS: number | null; readonly feature: string };
export interface StarSurface {
  readonly laid: SunNow | null;
  skin(spot: Place): Answer<StarSkin>;
  cellAt(direction: Vector3): Answer<CellHere & Cells>;
  loopAt(direction: Vector3): Answer<Loop>;
  flares(): readonly Flare[];
}

export function starSurface(environment: StarEnvironment, moment: Moment): StarSurface {
  const { inside, field, activity } = environment, radiusM = inside.shape.meanRadiusM, warmthK = activity.quietTemperatureK;
  const laid = field.star ? studyStarAt(inside, moment).now : null, laws = laid?.laws ?? null;
  const cells: Cells | null = laws && laws.granRms > 0 ? { sizeM: laws.gran * radiusM, lifeS: laws.granLife * 3600, contrastShare: laws.granRms, superSizeM: laws.super * radiusM } : null;
  const flowMS = inside.grid.flowMs[inside.grid.count - 1] ?? 0;
  const gravityMS2 = gravityM3KgS2 * inside.massKg / (radiusM * radiusM);
  const scaleHeightM = boltzmannJK * Math.max(warmthK, 1) / (PHOTOSPHERE_MU * protonKg * gravityMS2);
  let flares: readonly Flare[] | undefined;
  const flaresNow = () => flares ??= laid ? flaresAt({ seed: inside.faceSeed, day: Math.abs(inside.spinPeriodS), gravity: gravityMS2, axes: [] }, warmthK,
    spotsOf(laid), moment) : [];
  const nothing = (): Result<never, AnswerFault> => failed({ kind: 'nothing-there', address: inside.id, what: 'a shining stellar surface' } as const);

  const covered = (at: Vector3, cellRad: number): Covered => {
    let umbra = 0, spotted = 0;
    for (const spot of activity.spots) for (const pole of [spot.plusDir, spot.minusDir]) {
      const apart = angle(at, pole), inner = Math.sqrt(UMBRA_OF_SPOT) * spot.angularRadiusRad;
      if (apart > spot.angularRadiusRad + cellRad) continue;
      umbra += capShare(cellRad, inner, apart);
      spotted += capShare(cellRad, spot.angularRadiusRad, apart);
    }
    const all = Math.min(1, spotted), dark = Math.min(umbra, all);
    return { umbra: dark, penumbra: all - dark };
  };

  return {
    laid,
    skin(spot): Result<StarSkin, AnswerFault> {
      if (!(warmthK > 0)) return nothing();
      const heightM = spot.heightM ?? 0;
      if (!(heightM >= 0) || !(spot.cellM >= 0)) return failed({ kind: 'outside-law', law: 'stellar surface', says: 'Give a height and a cell width of nothing or more' });
      const at = unit(spot.direction) as Vector3, cellRad = Math.min(Math.PI, spot.cellM / (2 * (radiusM + heightM)));
      const dark = covered(at, cellRad), clear = 1 - dark.umbra - dark.penumbra;
      let temperatureK = warmthK * clear + (laws?.tu ?? warmthK) * dark.umbra + (laws?.tp ?? warmthK) * dark.penumbra;
      let upMS = 0;
      if (cells) {
        const { signal } = cellHere(cells, radiusM, inside.faceSeed, at, moment, spot.cellM);
        const seen = signal * clear;
        temperatureK *= Math.pow(Math.max(1 + cells.contrastShare * seen, 0.25), 0.25);
        upMS = flowMS * seen;
      }
      for (const flare of flaresNow()) temperatureK += Math.max(0, FLARE_K - temperatureK) * flare.share * capShare(cellRad, flare.size, angle(at, flare.at));
      if (heightM > 0 && laws) {
        const risen = smooth(CHROMOSPHERE_HEIGHTS[0], CHROMOSPHERE_HEIGHTS[1], heightM / scaleHeightM);
        if (risen > 0 && activity.spotCoverShare > 0) temperatureK = temperatureK ** (1 - risen) * coronaK(activity.spotCoverShare) ** risen;
        upMS *= 1 - risen;
      }
      let fieldT = 0;
      const points = capPoints(at, cellRad, FIELD_POINTS);
      for (const point of points) {
        const found = fieldOnGround(field, point, radiusM + heightM);
        if (!found.ok) return failed({ kind: 'outside-law', law: 'stellar field', says: found.error.kind });
        fieldT += found.value.magnitudeT / points.length;
      }
      return succeeded({ temperatureK, fieldT, upMS });
    },
    cellAt(direction): Result<CellHere & Cells, AnswerFault> {
      if (!cells) return failed({ kind: 'nothing-there', address: inside.id, what: 'cells of rising gas' });
      return succeeded({ ...cells, ...cellHere(cells, radiusM, inside.faceSeed, unit(direction) as Vector3, moment) });
    },
    loopAt(direction): Result<Loop, AnswerFault> {
      if (!(warmthK > 0)) return nothing();
      const { loop, windFootSpeedKmS, feature } = starSurfaceAt(inside, unit(direction) as Vector3, moment, { field, activity });
      return succeeded({ ...loop, windFootSpeedKmS, feature });
    },
    flares: flaresNow,
  };
}
