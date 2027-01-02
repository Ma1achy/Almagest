import { succeeded } from '../../../core/result';
import type { Answer, Take } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import { ASTROPHAGE_CELL } from './constants';
import { REASON_ENGLISH } from './debug';
import { insideAt } from './flight/spark';
import { CLOTHS_FROM, PETROVA_FILTER } from './growth/filter';

export interface PetrovaVerbReport {
  readonly address: string;
  readonly moment: Moment;
  readonly wavelengthUm: number;
  readonly widthUm: number;
  readonly offBandOffsetUm: number;
  readonly lineOnly: boolean;
  readonly shellTemperatureK: number;
  readonly hueThinGreenBlueOverRed: readonly [number, number];
  readonly hueThickGreenBlueOverRed: readonly [number, number];
  readonly imaginedEnabled: boolean;
  readonly stage: string;
  readonly coverMean: number;
  readonly arcPowerOutW: number;
  readonly arcPowerBackW: number;
  readonly nearRadii: number | null;
  readonly veilBlend: number;
  readonly insideSparks01: number;
  readonly level: 'off' | 'far-arc' | 'seam-blend' | 'veils' | 'sparks-inside';
  readonly why: readonly string[];
}

export async function petrovaReport(
  take: Take,
  address: string,
  moment: Moment,
  options: { readonly lineOnly?: boolean; readonly nearRadii?: number } = {},
): Promise<Answer<PetrovaVerbReport>> {
  const living = await take('star-life');
  if (!living.ok) return living;
  const answer = await living.value.of({ address, moment });
  if (!answer.ok) return answer;
  const face = answer.value;
  const nearRadii = options.nearRadii ?? null;
  const veilBlend =
    nearRadii === null
      ? 0
      : 1 - Math.min(1, Math.max(0, (nearRadii - CLOTHS_FROM[0]) / (CLOTHS_FROM[1] - CLOTHS_FROM[0])));
  const insideSparks01 = nearRadii === null ? 0 : veilBlend * insideAt(nearRadii, 0.35);
  const level: PetrovaVerbReport['level'] =
    !face.suitability.imaginedEnabled || !(face.coverMean > 0)
      ? 'off'
      : insideSparks01 > 0.01
        ? 'sparks-inside'
        : veilBlend >= 0.999
          ? 'veils'
          : veilBlend > 0
            ? 'seam-blend'
            : 'far-arc';

  return succeeded({
    address,
    moment,
    wavelengthUm: PETROVA_FILTER.at * 1e6,
    widthUm: PETROVA_FILTER.wide * 1e6,
    offBandOffsetUm: PETROVA_FILTER.offBandOffsetM * 1e6,
    lineOnly: Boolean(options.lineOnly),
    shellTemperatureK: ASTROPHAGE_CELL.shellTemperatureK,
    hueThinGreenBlueOverRed: PETROVA_FILTER.hue.thin,
    hueThickGreenBlueOverRed: PETROVA_FILTER.hue.thick,
    imaginedEnabled: face.suitability.imaginedEnabled,
    stage: face.stage,
    coverMean: face.coverMean,
    arcPowerOutW: face.arc.petrovaPowerOutW,
    arcPowerBackW: face.arc.petrovaPowerBackW,
    nearRadii,
    veilBlend,
    insideSparks01,
    level,
    why: face.suitability.reasons.map(reason => REASON_ENGLISH[reason]),
  });
}
