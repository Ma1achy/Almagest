import type { StandingWater } from '../site.ts';
import type { Land } from './render.ts';

// source: patterns/light.ts waterTable sends half of what fine scatter turns aside back up; light/optics.ts sends 0.02 of what chalk does
const CHALK_FOR_MILK = 0.5 / 0.02;
// source: ESTIMATE, a pool without a spring stands at the usual warmth of open water, 285 K, and carries as much salt as river water
const STILL_K = 285, FRESH_G_KG = 0.1;

export function standingWater(land: Land, water: NonNullable<Land['water']>, liftM: number): StandingWater {
  return {
    ...water.flat !== undefined && { tableM: water.flat + liftM },
    levelM(x, y) {
      const levelM = water.level(x, y);
      return levelM > -1e8 ? levelM + liftM : undefined;
    },
    bedM: (x, y, fp) => land.base(x, y, fp) + liftM,
    spring: {
      warmthK: water.warmthK ?? STILL_K, saltGKg: FRESH_G_KG,
      matter: { chlorophyllMgM3: 0, cdomPerM: water.tea, siltGM3: 0, chalkPerM: CHALK_FOR_MILK * water.milk },
    },
  };
}
