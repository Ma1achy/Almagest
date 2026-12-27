// The Milky Way, seen from the Sun. Literature values stay in physical
// units here and convert once to the scene's dimensionless parameters.
// Primary review: Bland-Hawthorn & Gerhard 2016, ARA&A 54, 529,
// arXiv:1602.07702 (BHG16 below).
//
// Frame. The scene places the Galactic Centre (Sgr A*) at the origin and
// the Sun on +x. The renderer images (right, down, back) rows with
// right x down = back, so seen from the Sun with the north Galactic pole
// up, +y appears on the left. Galactic longitude increases to the left on
// the sky, so l = 90 deg points along +y and the NGP along +z. Rotation
// is toward l = 90 at the Sun, which is a spin about +z here; the emitter
// spins about -winding z, hence winding -1. Arms then trail by
// construction (makers/galaxy/scene/deformation.ts, canonicalToDiscBasis).
// This module stays free of the physics imports so the Playwright harness
// can share its frame; presets.ts solves the luminosity.
import { mat3ToQuat, type CameraState } from '../../../core/camera/state';
import { SCENE_RD } from '../../../core/math/dynamics-units';
import type { ObsState, ProceduralGalaxyParams } from '../types';

export const MILKY_WAY_SCENARIO_ID = 'milky_way';

export const MILKY_WAY = {
  /** Sun to Galactic Centre, kpc. BHG16 sec. 3.2, R0 = 8.2 +- 0.1 kpc;
   * GRAVITY Collaboration 2019 (arXiv:1904.05721) 8.178 kpc. */
  r0Kpc: 8.2,
  /** Sun above the midplane, kpc. Bennett & Bovy 2019 (arXiv:1809.03507),
   * 20.8 +- 0.3 pc from Gaia vertical star counts. BHG16 sec. 3.2 gives 25 +- 5 pc. */
  zSunKpc: 0.0208,
  /** Thin disc. BHG16 sec. 5.1 and Table 2: scale length 2.6 +- 0.5 kpc,
   * scale height 300 +- 50 pc. */
  thinDisc: { scaleLengthKpc: 2.6, scaleHeightKpc: 0.3 },
  /** Thick disc. BHG16 sec. 5.1 and Table 2: scale length 2.0 +- 0.2 kpc,
   * scale height 900 +- 180 pc, local surface density 12 +- 4 % of the thin
   * disc. Only the height is expressible: the engine fixes the thick-disc
   * share (1 in 5 disc splats) and its radial scale. */
  thickDisc: { scaleLengthKpc: 2.0, scaleHeightKpc: 0.9, localSurfaceDensityRatio: 0.12 },
  /** Total stellar mass, Msun. BHG16 sec. 6.4: 5 +- 1 x 10^10. */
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
  /** Radial [Fe/H] gradient of the thin disc, dex/kpc. BHG16 sec. 5.3,
   * about -0.06 from Cepheids and open clusters. */
  metallicityGradientDexPerKpc: -0.06,
  /** Gas-phase 12 + log(O/H) = 8.78 - 0.037 R_G (kpc) from direct-method
   * H II regions at 6-17 kpc with Gaia distances, Arellano-Cordova+2020
   * (arXiv:2005.11372, Table 8): 8.48 at R0. Pilyugin+2003 (astro-ph/0302019)
   * find 8.50 at R0, and the P-method agrees with it. */
  gasOH: [8.78, -0.037] as const,
  /** Galactic coordinates of the harness pointings and the default view. */
  sgrA: { lDeg: 0, bDeg: 0 },
  /** Vertical field of the ESO/S. Brunier panorama (eso0932a, CC BY 4.0)
   * crop used by the comparison sheets: the central 60 x 40 deg. */
  panoramaFovYDeg: 40,
} as const;

/** Scene units per kpc follow the thin-disc scale length (core/math/dynamics-units.ts). */
export const MILKY_WAY_KPC_PER_UNIT = MILKY_WAY.thinDisc.scaleLengthKpc / SCENE_RD;
const unit = (kpc: number) => kpc / MILKY_WAY_KPC_PER_UNIT;

/** The Sun in scene coordinates. */
export const SUN_POSITION: [number, number, number] = [unit(MILKY_WAY.r0Kpc), 0, unit(MILKY_WAY.zSunKpc)];

/** Unit vector toward Galactic (l, b) in the scene frame described above. */
export function galacticDirection(lDeg: number, bDeg: number): [number, number, number] {
  const l = lDeg * Math.PI / 180, b = bDeg * Math.PI / 180;
  return [-Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b)];
}

/** Camera rows (right, down, back) looking toward (l, b), with the north
 * Galactic pole up. At the poles the Galactic Centre is up instead. */
export function galacticQuat(lDeg: number, bDeg: number): [number, number, number, number] {
  const f = galacticDirection(lDeg, bDeg);
  const pole = Math.abs(f[2]) > 1 - 1e-9;
  const z: [number, number, number] = pole ? galacticDirection(0, 0) : [0, 0, 1];
  const along = z[0] * f[0] + z[1] * f[1] + z[2] * f[2];
  const upRaw = z.map((x, i) => x - along * f[i]!);
  const n = Math.hypot(...upRaw);
  const up = upRaw.map(x => x / n);
  // Screen right is up x forward, so longitude increases to the left.
  const right = [up[1]! * f[2] - up[2]! * f[1], up[2]! * f[0] - up[0]! * f[2], up[0]! * f[1] - up[1]! * f[0]];
  return mat3ToQuat(new Float32Array([...right, ...up.map(x => -x), ...f.map(x => -x)]));
}

/** An in-situ observer at the Sun looking toward (l, b). */
export function sunPose(lDeg: number, bDeg: number, fovYDeg: number = MILKY_WAY.panoramaFovYDeg): Partial<CameraState> {
  return {
    mode: 'fly', flyPos: [...SUN_POSITION], flyQuat: galacticQuat(lDeg, bDeg),
    flyBankRad: 0, fovYDeg, flyVel: [0, 0, 0],
  };
}

// Vertical scales. The thin disc emits at 0.55-0.68 `thick` and the thick
// disc at 1.58-2.15 `thick` (makers/galaxy/subsystems/stars/diffuse-stellar.ts and
// camera-starfield.ts). 0.68 `thick` at 300 pc gives 0.95 kpc for the
// thick disc at 2.15, so one parameter matches both BHG16 heights.
const THIN_HEIGHT_PER_THICK = 0.68;

const bulgeFraction = MILKY_WAY.bulgeMassMsun / MILKY_WAY.stellarMassMsun;
const [bx, by, bz] = MILKY_WAY.bulgeScaleKpc;
// An exponential has R_e = 1.678 h. Use the geometric mean of the two
// in-plane scale lengths; the bar supplies the in-plane elongation.
const bulgeReKpc = 1.678 * Math.sqrt(bx * by);
const gasMsun = MILKY_WAY.heliumFactor * (MILKY_WAY.hiMassMsun + MILKY_WAY.h2MassMsun);

/** Scene parameters. Every value is either converted from MILKY_WAY or
 * marked as a free amplitude with no direct literature counterpart. */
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
  // The emitter blends 0.8 of the requested pitch with 0.2 of the swing
  // pitch of the rotation curve (24.131 deg with the measured HI profile, makers/galaxy/subsystems/galaxy-field.ts).
  // This request gives the literature 12 deg (milky-way.test.ts).
  pitchDeg: (MILKY_WAY.pitchDeg - .2 * 24.131) / .8,
  // Free amplitudes: arm contrast, width and flocculence have no single
  // literature value. The Milky Way's arms are moderate, not grand design.
  armStrength: 0.62,
  armWidth: 0.28,
  flocc: 0.3,
  bar: 0.6,
  barLen: unit(MILKY_WAY.barHalfLengthKpc),
  barWidth: MILKY_WAY.barAxisRatio,
  barFraction: MILKY_WAY.barMassMsun / (MILKY_WAY.stellarMassMsun - MILKY_WAY.bulgeMassMsun),
  barAngleDeg: MILKY_WAY.barAngleDeg,
  ring: 0,
  winding: -1,
  gasFraction: gasMsun / (gasMsun + MILKY_WAY.stellarMassMsun),
  companions: 0,
  // The Sun's neighbourhood is the real sky: Hipparcos stars replace the
  // procedural ones the Sun would see brighter than V 6.5.
  solarNeighbourhood: true,
  warpStrength: MILKY_WAY.warp.curvaturePerKpc / unit(1),
  warpAngleDeg: MILKY_WAY.warp.nodeDeg,
  lopsidedM1: 0,
  // The Sun's neighbourhood: the Local Bubble (makers/galaxy/physics/data/gas/local-ism.json).
  localIsm: 1,
};

/** Free parameters chosen against the harness, not taken from literature.
 * The seed places the arms (makers/galaxy/subsystems/galaxy-field.ts, barTipAngle). */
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
  // The Sun sits in the Local Bubble (gas.json bubble*; Zucker+2022).
  localBubble: 1,
  // Molecular gas in the CMZ and a 4-6 kpc ring with a deficit between
  // (Heyer & Dame 2015 ARA&A 53 583), not the exponential of other discs.
  molecularRing: 1,
};

/** The Milky Way's own stars and dust are the scene here, so the sky
 * layers that model them as an Earth foreground would count them twice. */
export const MILKY_WAY_OBS: Partial<ObsState> = {
  enableForegroundStars: false,
  cirrusStrength: 0,
  meteringMode: 'centre',
};

/** Outside view: face-on from the north Galactic pole with the Sun below the
 * centre and l = 90 deg on the left, as in the NASA/JPL-Caltech/R. Hurt map
 * (ESO eso1339e). Orbit rows at az 90 deg are right = -y, down = +x. */
export const MILKY_WAY_OUTSIDE = { inclDeg: 0, azDeg: 90, paDeg: 0, zoom: 0.8 };
