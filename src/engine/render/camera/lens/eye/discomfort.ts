import type { CandelaPerM2, Degrees, UnitInterval } from '../../../../../core/units';

export interface LampFelt { readonly lux: number; readonly fromGazeDeg: Degrees }

// source: Schmidt-Clausen & Bindels (1974), Lighting Research & Technology 6(2), as given in Abboushi et al. (2023): W = 5 - 2 log10(E / (.003 (1 + sqrt(L / .04)) angle^.46)), lux, cd/m2 and minutes of arc, tried from .17 to 90 degrees. 9 just noticeable, 5 just admissible, 1 unbearable
export function ratingOf(lamps: readonly LampFelt[], usedToCdM2: CandelaPerM2): number {
  const calm = 0.003 * (1 + Math.sqrt(Math.max(0, usedToCdM2) / 0.04));
  const felt = lamps.reduce((sum, { lux, fromGazeDeg }) => sum + lux / (calm * (60 * Math.min(90, Math.max(0.17, fromGazeDeg))) ** 0.46), 0);
  return felt > 0 ? Math.min(9, 5 - 2 * Math.log10(felt)) : 9;
}

// source: ESTIMATE: by itself an eye narrows to about half of its 9 mm. Further shut, the lit lids lie over most of a 45 degree view
const MOST_SQUINT = 0.65;

// source: ESTIMATE: no table of lid opening against the rating was found. Lids begin to narrow where glare stops being admissible and stand almost at their squint when it is unbearable; Yamin Garreton et al. (2015) found the opening to fall steadily with the light at the eye (r = -.5)
export const squintFor = (rating: number): UnitInterval => Math.min(MOST_SQUINT, Math.max(0, (5 - rating) / 4) * 0.8);

// source: Stiles-Holladay veil of a lamp at the gaze, 10 lux / degree^2
export const veilOf = (lamps: readonly LampFelt[]): CandelaPerM2 => lamps.reduce((sum, { lux, fromGazeDeg }) => sum + (10 * lux) / Math.max(1, fromGazeDeg) ** 2, 0);
