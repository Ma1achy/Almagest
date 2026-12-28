import { clamp, mix, smooth } from '../terrain/noise';

export interface CrustColumn {
  readonly lavaM: number;
  readonly upperCrustM: number;
  readonly lowerCrustM: number;
}

export interface StratumShares {
  readonly lava: number;
  readonly upper: number;
  readonly lower: number;
  readonly mantle: number;
}

// source: planet-elements/strata.ts (cloud/planet-elements 3ae538810) GRAIL lunar crustal thickness and isostatic compensation slope
export function crustColumn(
  elevationM: number,
  lavaThicknessM: number,
  meanCrustM = 38e3,
  isostaticSlope = 7,
  upperShare = 0.52,
): CrustColumn {
  const thicknessM = Math.max(4e3, meanCrustM + isostaticSlope * elevationM);
  return {
    lavaM: Math.max(0, lavaThicknessM),
    upperCrustM: thicknessM * upperShare,
    lowerCrustM: thicknessM * (1 - upperShare),
  };
}

// source: planet-elements/strata.ts (cloud/planet-elements 3ae538810) depth-weighted excavation integral (2x - x^2)
export function excavatedShares(column: CrustColumn, maxDepthM: number): StratumShares {
  if (!(maxDepthM > 0)) {
    return column.lavaM > 0
      ? { lava: 1, upper: 0, lower: 0, mantle: 0 }
      : { lava: 0, upper: 1, lower: 0, mantle: 0 };
  }
  const above = (depthM: number) => {
    const x = clamp(depthM / maxDepthM, 0, 1);
    return 2 * x - x * x;
  };
  const lavaTop = above(column.lavaM);
  const upperTop = above(column.lavaM + column.upperCrustM);
  const lowerTop = above(column.lavaM + column.upperCrustM + column.lowerCrustM);
  return {
    lava: lavaTop,
    upper: Math.max(0, upperTop - lavaTop),
    lower: Math.max(0, lowerTop - upperTop),
    mantle: Math.max(0, 1 - lowerTop),
  };
}

// source: planet-elements/strata.ts (cloud/planet-elements 3ae538810) stratigraphic layer weights at depth z with 15% interface blend
export function layerAtDepth(column: CrustColumn, depthM: number): StratumShares {
  const below = (boundaryM: number) => boundaryM <= 0 ? 1 : smooth(0.85, 1.15, depthM / boundaryM);
  const pastLava = below(column.lavaM);
  const pastUpper = below(column.lavaM + column.upperCrustM);
  const pastLower = below(column.lavaM + column.upperCrustM + column.lowerCrustM);
  return {
    lava: 1 - pastLava,
    upper: Math.max(0, pastLava - pastUpper),
    lower: Math.max(0, pastUpper - pastLower),
    mantle: pastLower,
  };
}

// source: Melosh (1989) simple-to-complex crater transition diameter scaling with inverse gravity
export function simpleComplexTransitionM(gravityMs2: number, icy: boolean): number {
  const safeG = Math.max(gravityMs2, 0.01);
  return (icy ? 4200 : 19000) * (1.62 / safeG);
}

// source: Croft (1985) & Melosh (1989) maximum excavation depth ~ 0.1 * transient diameter
export function excavationDepthM(diameterM: number, gravityMs2: number, icy: boolean): number {
  const transitionM = simpleComplexTransitionM(gravityMs2, icy);
  return 0.1 * diameterM / 1.2 * Math.max(diameterM / transitionM, 1) ** -0.15;
}

// source: Grieve et al. (1981) stratigraphic uplift of central peak = 0.086 * D_km^1.03 km
export const centralPeakDepthM = (diameterM: number): number =>
  86 * Math.max(0, diameterM / 1000) ** 1.03;

// source: McGetchin et al. (1973) ejecta blanket thickness and Oberbeck (1975) local mixing
export function mixCraterExcavation(
  base: StratumShares,
  column: CrustColumn,
  craterRadiusM: number,
  distanceM: number,
  craterDepthM: number,
  gravityMs2: number,
  icy: boolean,
  weight: number,
): StratumShares {
  if (!(craterRadiusM > 0 && weight > 0)) return base;
  const ratio = distanceM / craterRadiusM;
  const diameterM = 2 * craterRadiusM;
  const maxDigM = excavationDepthM(diameterM, gravityMs2, icy);
  let effect = clamp(weight, 0, 1);
  let dug: StratumShares;

  if (ratio >= 1) {
    const beyondKm = (ratio - 1) * craterRadiusM / 1000;
    const blanketM = 0.14 * craterRadiusM ** 0.74 * ratio ** -3;
    const ownShare = 1 / (1 + 0.0183 * beyondKm ** 0.87);
    effect *= blanketM / (blanketM + 1.5) * ownShare;
    dug = excavatedShares(column, maxDigM * Math.max(0.4, 1.12 / ratio));
  } else {
    const transitionM = simpleComplexTransitionM(gravityMs2, icy);
    const complex = smooth(0.8 * transitionM, 1.4 * transitionM, diameterM);
    const peak = complex * smooth(0.22, 0.10, ratio);
    const floorDepthM = Math.max(1, craterDepthM * (1 - ratio * ratio));
    const wallLayer = layerAtDepth(column, floorDepthM);
    const cavity = excavatedShares(column, 1.25 * maxDigM);
    const wallWeight = mix(0.55, 0.65 * smooth(0.6, 0.85, ratio), complex);
    dug = {
      lava: mix(cavity.lava, wallLayer.lava, wallWeight),
      upper: mix(cavity.upper, wallLayer.upper, wallWeight),
      lower: mix(cavity.lower, wallLayer.lower, wallWeight),
      mantle: mix(cavity.mantle, wallLayer.mantle, wallWeight),
    };
    if (peak > 0.01) {
      const uplifted = layerAtDepth(column, centralPeakDepthM(diameterM));
      dug = {
        lava: mix(dug.lava, uplifted.lava, peak),
        upper: mix(dug.upper, uplifted.upper, peak),
        lower: mix(dug.lower, uplifted.lower, peak),
        mantle: mix(dug.mantle, uplifted.mantle, peak),
      };
    }
  }

  return {
    lava: mix(base.lava, dug.lava, effect),
    upper: mix(base.upper, dug.upper, effect),
    lower: mix(base.lower, dug.lower, effect),
    mantle: mix(base.mantle, dug.mantle, effect),
  };
}
