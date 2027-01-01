// Primary review: Bland-Hawthorn & Gerhard 2016, ARA&A 54, 529,
// arXiv:1602.07702 (BHG16 below).
// source: canonicalToDiscBasis in scene/deformation.ts, winding +1 for rotation toward Galactic longitude 90 degrees at the Sun.
import * as det from '../../../../core/math/det';
import { mat3ToQuat } from '../../../../core/physics/frames/rotation';
import { SCENE_RD } from '../../../../core/physics/dynamics/units';
import type { ProceduralGalaxyParams } from '../types';
import type { ObsState } from '../obs';

export const MILKY_WAY_SCENARIO_ID = 'milky_way';

export const MILKY_WAY = {
  /** Sun to Galactic Centre, kpc. BHG16 sec. 3.2, R0 = 8.2 +- 0.1 kpc;
   * GRAVITY Collaboration 2019 (arXiv:1904.05721) 8.178 kpc. */
  r0Kpc: 8.2,
  /** Sun above the midplane, kpc. Bennett & Bovy 2019 (arXiv:1809.03507),
   * 20.8 +- 0.3 pc from Gaia vertical star counts. BHG16 sec. 3.2 gives 25 +- 5 pc. */
  zSunKpc: 0.0208,
  // source: BHG16 sec. 5.1, Table 2
  thinDisc: { scaleLengthKpc: 2.6, scaleHeightKpc: 0.3 },
  // source: BHG16 sec. 5.1, Table 2
  thickDisc: { scaleLengthKpc: 2.0, scaleHeightKpc: 0.9, localSurfaceDensityRatio: 0.12 },
  // source: BHG16 sec. 6.4
  stellarMassMsun: 5e10,
  /** The boxy, X-shaped part of the bar and the rest of it, Msun: components 1,
   * and 2 with 3, of Sormani+2022 (arXiv:2204.13114, sec. 3), a fit to the
   * star-count and velocity model of Portail+2017. Their disc holds 3.19 x
   * 10^10. BHG16's 1.4-1.7 x 10^10 for the bulge counts the inner bar with it,
   * so a bar beside that bulge would be there twice. */
  bulgeMassMsun: 1.28e10,
  barMassMsun: 0.55e10,
  /** Bulge exponential scale lengths, kpc, along the bar, across it and
   * vertically. Wegg & Gerhard 2013 (arXiv:1308.0593): axis ratios
   * 10:6.3:2.6 with a 0.70 kpc major-axis scale length. */
  bulgeScaleKpc: [0.70, 0.44, 0.18] as const,
  /** Long bar half-length, kpc. Wegg, Gerhard & Portail 2015
   * (arXiv:1504.01401), 5.0 +- 0.2 kpc; BHG16 sec. 4.4. */
  barHalfLengthKpc: 5.0,
  /** Axis ratio of the long bar in the plane: scale lengths .23 over .82 kpc
   * of its thin component, Wegg, Gerhard & Portail 2015 table 1. */
  barAxisRatio: 0.23 / 0.82,
  /** Bar major axis to the Sun-GC line, deg, near end at positive l.
   * Wegg & Gerhard 2013, 27 +- 2 deg; BHG16 sec. 4.2-4.4 adopts 27-33 deg
   * for the bulge and long bar together. */
  barAngleDeg: 27,
  /** Warp of the young disc and gas: z = 0.0152 (R - 8)^2 sin(phi + 28 deg) kpc,
   * classical Cepheids to about 20 kpc (Skowron+2019, arXiv:1806.10653,
   * eq. S3). `limit` (per scene unit^2) bends it over beyond, to about 2.2 kpc
   * at R = 28 kpc: the atomic warp's modes reach 1-2 kpc there (Levine+2006,
   * arXiv:astro-ph/0601697). */
  warp: { startKpc: 8, curvaturePerKpc: .0152, nodeDeg: -28, limit: .1 },
  /** Four arms, mean pitch about 12 deg. Reid et al. 2019 (arXiv:1910.03357)
   * Table 2 fits 9-17 deg for individual arms. The Sun lies between the
   * Sagittarius-Carina arm (inside, about 6.5-7 kpc toward the GC) and the
   * Perseus arm (outside, about 10 kpc), near the Local arm. */
  arms: 4,
  pitchDeg: 12,
  /** Stellar halo mass, Msun. Deason, Belokurov & Sanders 2019
   * (arXiv:1908.02763), 1.4 +- 0.4 x 10^9. */
  stellarHaloMassMsun: 1.4e9,
  /** Atomic hydrogen, Msun, about 8 x 10^9 (Kalberla & Kerp 2009,
   * ARA&A 47, 27); molecular hydrogen about 1 x 10^9 (Heyer & Dame 2015,
   * ARA&A 53, 583). Helium adds 36 % by mass to both. Uncertain by about
   * a factor 1.5. */
  hiMassMsun: 8e9,
  h2MassMsun: 1e9,
  heliumFactor: 1.36,
  /** Star-formation rate, Msun/yr. Licquia & Newman 2015 (arXiv:1407.1078),
   * 1.65 +- 0.19; BHG16 sec. 6.5. Chomiuk & Povich 2011 give 1.9 +- 0.4. */
  sfrMsunPerYr: 1.65,
  // source: BHG16 sec. 5.3
  metallicityGradientDexPerKpc: -0.06,
  /** Gas-phase 12 + log(O/H) = 8.78 - 0.037 R_G (kpc) from direct-method
   * H II regions at 6-17 kpc with Gaia distances, Arellano-Cordova+2020
   * (arXiv:2005.11372, Table 8): 8.48 at R0. Pilyugin+2003 (astro-ph/0302019)
   * find 8.50 at R0, and the P-method agrees with it. */
  gasOH: [8.78, -0.037] as const,
  sgrA: { lDeg: 0, bDeg: 0 },
  // source: ESO/S. Brunier panorama (eso0932a, CC BY 4.0)
  panoramaFovYDeg: 40,
} as const;

export const MILKY_WAY_KPC_PER_UNIT = MILKY_WAY.thinDisc.scaleLengthKpc / SCENE_RD;
const unit = (kpc: number) => kpc / MILKY_WAY_KPC_PER_UNIT;

export const SUN_POSITION: [number, number, number] = [unit(MILKY_WAY.r0Kpc), 0, unit(MILKY_WAY.zSunKpc)];

export function galacticDirection(lDeg: number, bDeg: number): [number, number, number] {
  const l = lDeg * Math.PI / 180, b = bDeg * Math.PI / 180;
  return [-det.cos(b) * det.cos(l), -det.cos(b) * det.sin(l), det.sin(b)];
}

// source: the tables of tools/build/tables/hipparcos.py and tools/studies/milky-way/complexes.py --plane stand on other axes: from the Galactic Centre, toward longitude 90 degrees, and north
export const fromTable = (away: number, east: number, north: number): [number, number, number] => [away, -east, north];

export function galacticQuat(lDeg: number, bDeg: number): [number, number, number, number] {
  const f = galacticDirection(lDeg, bDeg);
  const pole = Math.abs(f[2]) > 1 - 1e-9;
  const z: [number, number, number] = pole ? galacticDirection(0, 0) : [0, 0, 1];
  const along = z[0] * f[0] + z[1] * f[1] + z[2] * f[2];
  const upRaw = z.map((x, i) => x - along * f[i]!);
  const n = det.hypot(...upRaw);
  const up = upRaw.map(x => x / n);
  const right = [up[1]! * f[2] - up[2]! * f[1], up[2]! * f[0] - up[0]! * f[2], up[0]! * f[1] - up[1]! * f[0]];
  return mat3ToQuat(new Float32Array([...right, ...up.map(x => -x), ...f.map(x => -x)]));
}

export function sunPose(lDeg: number, bDeg: number, fovYDeg: number = MILKY_WAY.panoramaFovYDeg): {
  mode: 'fly'; flyPos: [number, number, number]; flyQuat: [number, number, number, number];
  flyBankRad: number; fovYDeg: number; flyVel: [number, number, number];
} {
  return {
    mode: 'fly', flyPos: [...SUN_POSITION], flyQuat: galacticQuat(lDeg, bDeg),
    flyBankRad: 0, fovYDeg, flyVel: [0, 0, 0],
  };
}

// source: BHG16 thin/thick disc heights
const THIN_HEIGHT_PER_THICK = 0.68;

const bulgeFraction = MILKY_WAY.bulgeMassMsun / MILKY_WAY.stellarMassMsun;
const [bx, by, bz] = MILKY_WAY.bulgeScaleKpc;
const bulgeReKpc = 1.678 * Math.sqrt(bx * by);
const gasMsun = MILKY_WAY.heliumFactor * (MILKY_WAY.hiMassMsun + MILKY_WAY.h2MassMsun);

export const MILKY_WAY_STRUCTURE: Partial<ProceduralGalaxyParams> = {
  kpcPerUnit: MILKY_WAY_KPC_PER_UNIT,
  bulge: bulgeFraction,
  bulgeSize: unit(bulgeReKpc),
  // Wegg & Gerhard 2013 vertical over mean in-plane scale length.
  bulgeFlat: bz / Math.sqrt(bx * by),
  // Exponential bulge profile (Wegg & Gerhard 2013).
  sersicN: 1,
  // X-shaped boxy/peanut bulge: McWilliam & Zoccali 2010, Nataf et al.
  // 2010, Wegg & Gerhard 2013. Full strength.
  bpPseudobulge: 1,
  thick: unit(MILKY_WAY.thinDisc.scaleHeightKpc) / THIN_HEIGHT_PER_THICK,
  halo: MILKY_WAY.stellarHaloMassMsun / MILKY_WAY.stellarMassMsun,
  arms: MILKY_WAY.arms,
  pitchDeg: (MILKY_WAY.pitchDeg - .2 * 24.131) / .8,
  // source: ESTIMATE, free arm amplitudes
  armStrength: 0.62,
  armWidth: 0.28,
  flocc: 0.3,
  bar: 0.6,
  barLen: unit(MILKY_WAY.barHalfLengthKpc),
  barWidth: MILKY_WAY.barAxisRatio,
  barFraction: MILKY_WAY.barMassMsun / (MILKY_WAY.stellarMassMsun - MILKY_WAY.bulgeMassMsun),
  barAngleDeg: -MILKY_WAY.barAngleDeg,
  ring: 0,
  winding: 1,
  // source: the seed below was chosen for arms and regions drawn the other way round
  hand: -1,
  gasFraction: gasMsun / (gasMsun + MILKY_WAY.stellarMassMsun),
  companions: 0,
  solarNeighbourhood: true,
  warpStrength: MILKY_WAY.warp.curvaturePerKpc / unit(1),
  warpAngleDeg: 180 - MILKY_WAY.warp.nodeDeg,
  lopsidedM1: 0,
  // source: makers/cosmos/galaxy/physics/data/gas/local-ism.json
  localIsm: 1,
};

// source: ESTIMATE, chosen against harness
export const MILKY_WAY_FREE: Partial<ProceduralGalaxyParams> = {
  // Along the Sun's azimuth this seed puts arm ridges at 6.5 kpc
  // (Sagittarius-Carina), 8.75 kpc (Local), 10.0 kpc (Perseus) and 13.6 kpc
  // (Outer), with the Sun between ridges (Reid et al. 2019, Fig. 1).
  seed: 1719,
  dust: 0.74,
  knots: 1,
  // Measured molecular share (Heyer & Dame 2015 over Kalberla & Kerp 2009)
  // and SFR (Licquia & Newman 2015): t_dep = 1.36e9 / 1.65 = 0.82 Gyr,
  // shorter than the 2.2 Gyr Leroy+2013 average of nearby discs.
  molecularFraction: MILKY_WAY.h2MassMsun / (MILKY_WAY.hiMassMsun + MILKY_WAY.h2MassMsun),
  starFormationRate: MILKY_WAY.sfrMsunPerYr,
  gasOH: MILKY_WAY.gasOH,
  // source: gas.json bubble*, Zucker+2022
  localBubble: 1,
  // Molecular gas in the CMZ and a 4-6 kpc ring with a deficit between
  // (Heyer & Dame 2015 ARA&A 53 583), not the exponential of other discs.
  molecularRing: 1,
};

export const MILKY_WAY_OBS: Partial<ObsState> = {
  enableForegroundStars: false,
  cirrusStrength: 0,
  meteringMode: 'centre',
};

// source: NASA/JPL-Caltech/R. Hurt map (ESO eso1339e)
export const MILKY_WAY_OUTSIDE = { inclDeg: 0, azDeg: 90, paDeg: 0, zoom: 0.8 };
