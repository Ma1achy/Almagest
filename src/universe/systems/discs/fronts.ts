import * as det from '../../../core/math/det';
import { condensates, freezeK, type Condensate } from '../orbits/condensation';

type Line = `${Condensate}LineAu`;
const keys = Object.fromEntries(condensates.map(phase => [phase, `${phase}LineAu`])) as Record<Condensate, Line>;
export const lineKey = (phase: Condensate) => keys[phase];
type Fronts = Record<Line, number>;
type DiscProfile = { scaleAu: number; settlingAu: number };

// source: integral of the exponential similarity profile from radiusAu to the settling limit.
export function outside(disc: DiscProfile, radiusAu: number) {
  return Math.max(0, det.exp(-radiusAu / disc.scaleAu) - det.exp(-disc.settlingAu / disc.scaleAu));
}

export function fronts(disc: DiscProfile, waterLineAu: number) {
  const lines = {} as Fronts, outer = {} as Record<Condensate, number>;
  const supply = outside(disc, waterLineAu);
  for (const phase of condensates) {
    // source: birth-disc irradiation law, T proportional to inverse square root of distance.
    const radiusAu = waterLineAu * det.whole(freezeK.water / freezeK[phase], 2);
    lines[lineKey(phase)] = radiusAu;
    outer[phase] = supply ? outside(disc, Math.max(waterLineAu, radiusAu)) / supply : 0;
  }
  return { ...lines, outer };
}
