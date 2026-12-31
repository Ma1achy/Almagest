import type { StandingWater } from '../site.ts';
import type { Land } from './render.ts';

// source: patterns/light.ts waterTable sends half of what fine scatter turns aside back up; light/optics.ts sends 0.02 of what chalk does
const CHALK_FOR_MILK = 0.5 / 0.02;
// source: ESTIMATE, a pool without a spring stands at the usual warmth of open water, 285 K, and carries as much salt as river water
const STILL_K = 285, FRESH_G_KG = 0.1, SEA_G_KG = 35;

// source: cloud/land-kinds render.ts pool, six waves from 0.9 m down whose slopes have 17.35 times the square of the first one's height as their variance; Cox and Munk 1954, the wind that gives water such slopes
const windOfWaves = (waveM: number): number => (17.35 * waveM ** 2 - 0.003) / 0.00512;

export function standingWater(land: Land, water: NonNullable<Land['water']>, liftM: number): StandingWater {
  const { open } = water, slopesMS = windOfWaves(water.wave ?? 0);
  return {
    windMS: open?.windMS ?? [Math.max(0, slopesMS), 0],
    ...open && { reachM: open.fetchM / 2, swells: open.swells, sky: open.sky },
    ...water.flat !== undefined && { tableM: water.flat + liftM },
    levelM(x, y) {
      const levelM = water.level(x, y);
      return levelM > -1e8 ? levelM + liftM : undefined;
    },
    bedM: (x, y, fp) => land.base(x, y, fp) + liftM,
    spring: {
      warmthK: water.warmthK ?? STILL_K, saltGKg: open ? SEA_G_KG : FRESH_G_KG,
      matter: { chlorophyllMgM3: open?.chlorophyllMgM3 ?? 0, cdomPerM: water.tea, siltGM3: 0, chalkPerM: CHALK_FOR_MILK * water.milk },
    },
  };
}
