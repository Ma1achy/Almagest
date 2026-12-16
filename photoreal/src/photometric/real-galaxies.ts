// Real, well-observed galaxies expressed through the existing parameters.
// Each galaxy is a set of literature MEASUREMENTS in physical units (with
// arXiv IDs), converted once to the scene's dimensionless parameters. Nothing
// here is fitted to the images the comparison harness uses
// (tools/real-galaxies/). There are no galaxy-id branches anywhere in the
// engine: a real galaxy is only a parameter set.
//
// Three kinds of value appear below:
//  - measured: copied from the cited paper (abstract unless noted "body");
//  - derived: a fixed conversion of measured values (geometry, mass ratios);
//  - free: no literature counterpart. Set by the class rules in FREE_BY_CLASS
//    before any comparison render, never tuned against the sheets.
// Engine-solved values (pitch request, knots, dust) are constants here so
// loading a preset costs nothing; real-galaxies.test.ts re-solves and locks
// them, so they cannot drift silently.
//
// Sky frame. The orbit camera images (right, down) with north up and east
// left. At paDeg = 0 the disc +x axis points west and +y (the near side)
// south, so the major axis lies at sky PA 90 - paDeg and the +x end at
// PA 270 - paDeg. The emitter spins about -winding z, which makes the +x end
// recede for winding +1. Arms trail by construction.
import { stellarBudget } from './physics/galaxy-model';
import { SCENE_RD } from './physics/units';
import type { GalaxyScenarioSpec } from './presets';
import type { ObsState, ProceduralGalaxyParams } from './types';

const DEG = Math.PI / 180;
const ARCSEC = DEG / 3600;

/** Literature measurements of one galaxy, in physical units. */
export interface MeasuredGalaxy {
  id: string;
  label: string;
  /** NGC (or PGC) number; also the scene seed. */
  catalogueNumber: number;
  /** J2000 centre, deg. */
  raDeg: number;
  decDeg: number;
  distanceMpc: number;
  /** Observed total B magnitude and B-V colour (comparison only). */
  totalBMag?: number;
  bMinusV?: number;
  /** Disc inclination, deg (0 = face-on). */
  inclinationDeg: number;
  /** Sky position angle of the receding major-axis end, deg N through E. */
  recedingPaDeg: number;
  /** Sky PA of the near side of the minor axis, deg. */
  nearSidePaDeg: number;
  stellarMassMsun: number;
  /** Bulge stellar mass over total stellar mass. */
  bulgeMassFraction: number;
  bulgeSersicN: number;
  bulgeReKpc: number;
  /** Share of the bulge mass in a boxy/peanut (bar) component. */
  boxyPeanutShare: number;
  discScaleLengthKpc: number;
  /** Thin-disc exponential scale height, kpc. */
  discScaleHeightKpc: number;
  /** Stellar-halo share of the total light. */
  haloLightFraction: number;
  /** Bar half-length (kpc) and the sky PA of its major axis (deg); null if unbarred. */
  bar: { halfLengthKpc: number; skyPaDeg: number } | null;
  arms: number;
  /** Measured arm pitch, deg. */
  pitchDeg: number;
  /** Star-forming or stellar rings, kpc. */
  ringsKpc: number[];
  /** Total star-formation rate and its literature range, Msun/yr. */
  sfrMsunPerYr: number;
  sfrRangeMsunPerYr: [number, number];
  /** Hydrogen mass (HI + H2, no helium), Msun. */
  hydrogenMassMsun: number;
  /** Dust mass, Msun; null when no measurement was adopted. */
  dustMassMsun: number | null;
  /** Radial metallicity gradient, dex/kpc; null when none was adopted. */
  metallicityGradientDexPerKpc: number | null;
  /** Gas-phase 12 + log(O/H) on the direct (Te) scale: [centre, dex/kpc];
   * null leaves the engine's mass-metallicity relation. */
  gasOH: readonly [number, number] | null;
  /** Outermost radius with detected HI, kpc. */
  hiExtentKpc: number;
  /** Radius where the HI warp begins, kpc; null if none measured. */
  warpOnsetKpc: number | null;
  satellites: { name: string; raDeg: number; decDeg: number }[];
  /** Free-amplitude class (see FREE_BY_CLASS). */
  armClass: 'grand' | 'multiple' | 'flocculent';
  /** Bar strength class: none, weak (SAB-like) or strong (SB-like). */
  barClass: 'none' | 'weak' | 'strong';
  /** Fields taken from the paper body or from memory and NOT re-checked
   * against the cited source in this round. Treat them as provisional. */
  unverified: (keyof MeasuredGalaxy)[];
}

/** Galaxy Zoo-like arm classes mapped onto the engine's own core presets
 * (generated/config.ts: grand-design `spiral`, `flocculent`) and the
 * multiple-arm value the Milky Way preset adopted. */
const FREE_BY_CLASS = {
  grand: { armStrength: 0.86, armWidth: 0.28, flocc: 0.24 },
  multiple: { armStrength: 0.62, armWidth: 0.28, flocc: 0.3 },
  flocculent: { armStrength: 0.76, armWidth: 0.36, flocc: 0.78 },
} as const;
const BAR_BY_CLASS = { none: 0, weak: 0.45, strong: 0.92 } as const;

/** Thin-disc splats are Gaussian in z with sigma 0.55 thick (stellar
 * mixing 1, subsystems/diffuse-stellar.ts); the mean |z| of a Gaussian,
 * sqrt(2/pi) sigma, equals the exponential scale height. */
export const THIN_HZ_PER_THICK = 0.55 * Math.sqrt(2 / Math.PI);
/** Helium and metals over hydrogen mass (Milky Way preset, BHG16). */
export const HELIUM_FACTOR = 1.36;
/** physics/data/gas.json knotsRef: the scaling-relation median. */
export const KNOTS_NEUTRAL = 0.84;

// ---------------------------------------------------------------- M31
// Andromeda. Distance: McConnachie et al. 2005 (astro-ph/0410489), TRGB
// 785 +- 25 kpc (body, Table). Geometry: Corbelli et al. 2010
// (arXiv:0912.4133) tilted rings inside the 25 kpc warp onset, i = 77 deg,
// PA = 38 deg (body); Chemin, Carignan & Foster 2009 (arXiv:0909.3846).
// The NE half recedes and the NW side is near (dust lanes; Walterbos &
// Kennicutt 1988, A&A 198, 61, no arXiv).
export const M31: MeasuredGalaxy = {
  id: 'real_m31',
  label: 'Real · Andromeda (M31)',
  catalogueNumber: 224,
  raDeg: 10.68471, decDeg: 41.26875,
  distanceMpc: 0.785,
  inclinationDeg: 77,
  recedingPaDeg: 38,
  nearSidePaDeg: 308,
  // Sick et al. 2015 (arXiv:1410.0017): 10.3 (+2.3, -1.7) x 10^10 Msun
  // for bulge and disc within 30 kpc.
  stellarMassMsun: 10.3e10,
  // Tamm et al. 2012 (arXiv:1208.5712): 30 % of the stellar mass in the
  // bulge. Blana et al. 2018 (arXiv:1808.07494): bulge 3.09e10 Msun, 0.30
  // of the Sick et al. total.
  bulgeMassFraction: 0.30,
  // Courteau et al. 2011 (arXiv:1106.3564): Sersic n = 2.2 +- 0.3,
  // R_e = 1.0 +- 0.2 kpc, disc R_d = 5.3 +- 0.5 kpc (3.6 um), and the
  // halo 4 % of the light.
  bulgeSersicN: 2.2,
  bulgeReKpc: 1.0,
  // Blana Diaz et al. 2017 (arXiv:1612.02319): the B/P bulge holds 2/3
  // of the bulge mass, the classical bulge 1/3.
  boxyPeanutShare: 2 / 3,
  discScaleLengthKpc: 5.3,
  // Collins et al. 2011 (arXiv:1010.5276): thin disc 1.1 +- 0.2 kpc,
  // thick disc 2.8 +- 0.6 kpc (kinematic inference).
  discScaleHeightKpc: 1.1,
  haloLightFraction: 0.04,
  // Beaton et al. 2007 (astro-ph/0605239): boxy bulge isophotes at PA
  // ~50 deg, a thin bar ridge out to 1200 arcsec or more.
  bar: { halfLengthKpc: 1200 * ARCSEC * 785, skyPaDeg: 50 },
  // Nieten et al. 2006 (astro-ph/0512563): CO defines two arms with pitch
  // 7-8 deg; Kirk et al. 2015 (arXiv:1306.2913) fit 8.9 deg to GMCs.
  arms: 2,
  pitchDeg: 8,
  // Gordon et al. 2006 (astro-ph/0601314): star-forming ring at ~10 kpc.
  // Draine et al. 2014 (arXiv:1306.2304): dust rings at 5.6, 11.2 and
  // 15.1 kpc. Dalcanton et al. 2012 (arXiv:1204.0010): the 10 kpc ring
  // also holds stars older than 1 Gyr.
  ringsKpc: [5.6, 10, 15.1],
  // Ford et al. 2013 (arXiv:1303.6284) FUV + 24 um: 0.25 +- 0.05;
  // Lewis et al. 2015 (arXiv:1504.03338) CMD, 100 Myr, extrapolated: ~0.7.
  sfrMsunPerYr: 0.4,
  sfrRangeMsunPerYr: [0.25, 0.7],
  // Draine et al. 2014: M_d = 5.4e7 Msun and M_d/M_H = 0.0081, hence
  // M_H = 6.7e9 Msun. Dalcanton et al. 2015 (arXiv:1509.06988) find the
  // DL07 dust masses high by ~2.5.
  hydrogenMassMsun: 5.4e7 / 0.0081,
  dustMassMsun: 5.4e7,
  // Gregersen et al. 2015 (arXiv:1511.00006): -0.020 +- 0.004 dex/kpc
  // (RGB stars, 4-20 kpc).
  metallicityGradientDexPerKpc: -0.020,
  gasOH: null,
  // Chemin et al. 2009: rotation curve to 38 kpc. Corbelli et al. 2010:
  // tilted rings to 37 kpc, warp from 25 kpc outwards.
  hiExtentKpc: 38,
  warpOnsetKpc: 25,
  // SIMBAD J2000 positions.
  satellites: [
    { name: 'M32', raDeg: 10.67430, decDeg: 40.86528 },
    { name: 'M110', raDeg: 10.09200, decDeg: 41.68531 },
  ],
  armClass: 'multiple',
  barClass: 'weak',
  // McConnachie distance, i and PA re-checked in the Corbelli et al. body.
  unverified: ['nearSidePaDeg'],
};

// ---------------------------------------------------------------- M33
// Triangulum. Corbelli et al. 2014 (arXiv:1409.2665, body): D = 840 kpc
// adopted; M* = 4.8e9 Msun; inner 3.6 um scale length 1.8 +- 0.1 kpc
// (Verley et al. 2007, 2009); HI mass 1.53e9 and H2 3.0e8 Msun; rotation
// curve to 23 kpc; the HI disc warps from 8 kpc outwards. U et al. 2009
// (arXiv:0909.0032) give a TRGB modulus 24.84 (0.93 Mpc). Corbelli 2007
// (arXiv:0712.3761): a pure disc with a weak central bar and no prominent
// bulge or stellar halo.
export const M33: MeasuredGalaxy = {
  id: 'real_m33',
  label: 'Real · Triangulum (M33)',
  catalogueNumber: 598,
  raDeg: 23.46204, decDeg: 30.66022,
  distanceMpc: 0.84,
  // Classical tilted-ring values (Corbelli & Schneider 1997, ApJ 479,
  // 244): i ~ 54 deg, PA ~ 22 deg with the southern half receding.
  inclinationDeg: 54,
  recedingPaDeg: 202,
  nearSidePaDeg: 112,
  stellarMassMsun: 4.8e9,
  // No measured bulge: a small nuclear component only.
  bulgeMassFraction: 0.02,
  bulgeSersicN: 1,
  bulgeReKpc: 0.3,
  boxyPeanutShare: 0,
  discScaleLengthKpc: 1.8,
  discScaleHeightKpc: 0.2,
  haloLightFraction: 0,
  // The kinematic bar (Corbelli 2007) has no measured length.
  bar: null,
  arms: 2,
  pitchDeg: 30,
  ringsKpc: [],
  // Verley et al. 2009 (A&A 493, 453): ~0.45 Msun/yr; HerM33es estimates
  // (Kramer et al. 2011, arXiv:1105.5219) are similar.
  sfrMsunPerYr: 0.45,
  sfrRangeMsunPerYr: [0.25, 0.7],
  hydrogenMassMsun: 1.53e9 + 3.0e8,
  dustMassMsun: null,
  // Bresolin 2011 (arXiv:1102.0044): small scatter about the H II gradient.
  metallicityGradientDexPerKpc: -0.04,
  gasOH: null,
  hiExtentKpc: 23,
  warpOnsetKpc: 8,
  satellites: [],
  armClass: 'flocculent',
  barClass: 'none',
  unverified: ['inclinationDeg', 'recedingPaDeg', 'nearSidePaDeg', 'bulgeMassFraction', 'bulgeReKpc',
    'discScaleHeightKpc', 'pitchDeg', 'sfrMsunPerYr', 'metallicityGradientDexPerKpc'],
};

// ---------------------------------------------------------------- LMC
// Large Magellanic Cloud. Pietrzynski et al. 2019 (arXiv:1903.08096):
// 49.59 +- 0.09 (stat) +- 0.54 (sys) kpc. van der Marel & Cioni 2001
// (astro-ph/0105339): i = 34.7 +- 6.2 deg, line of nodes 122.5 +- 8.3 deg,
// the NE side nearer. van der Marel 2001 (astro-ph/0105340): exponential
// scale length 1.3-1.5 kpc and an intrinsic ellipticity of 0.31. Harris &
// Zaritsky 2009 (arXiv:0908.1422): SFR ~0.2 Msun/yr.
export const LMC: MeasuredGalaxy = {
  id: 'real_lmc',
  label: 'Real · Large Magellanic Cloud',
  catalogueNumber: 17223,
  raDeg: 80.89375, decDeg: -69.75611,
  distanceMpc: 0.04959,
  inclinationDeg: 34.7,
  recedingPaDeg: 122.5,
  nearSidePaDeg: 32.5,
  // van der Marel et al. 2002 (AJ 124, 2639): ~2.7e9 Msun.
  stellarMassMsun: 2.7e9,
  bulgeMassFraction: 0.02,
  bulgeSersicN: 1,
  bulgeReKpc: 0.3,
  boxyPeanutShare: 0,
  discScaleLengthKpc: 1.4,
  discScaleHeightKpc: 0.4,
  haloLightFraction: 0,
  // Off-centre stellar bar, ~3 deg long at PA ~120 deg (van der Marel 2001).
  bar: { halfLengthKpc: 1.3, skyPaDeg: 120 },
  arms: 1,
  pitchDeg: 25,
  ringsKpc: [],
  sfrMsunPerYr: 0.2,
  sfrRangeMsunPerYr: [0.1, 0.4],
  // Staveley-Smith et al. 2003 (MNRAS 339, 87): HI ~4.4e8 Msun.
  hydrogenMassMsun: 4.4e8,
  dustMassMsun: null,
  metallicityGradientDexPerKpc: null,
  gasOH: null,
  hiExtentKpc: 8,
  warpOnsetKpc: null,
  satellites: [],
  armClass: 'flocculent',
  barClass: 'strong',
  unverified: ['recedingPaDeg', 'stellarMassMsun', 'bulgeMassFraction', 'discScaleHeightKpc', 'bar', 'pitchDeg',
    'hydrogenMassMsun', 'hiExtentKpc'],
};

// ---------------------------------------------------------------- M81
// de Blok et al. 2008 (arXiv:0810.2100, body): D = 3.6 Mpc, i = 59.0 deg,
// kinematic PA (receding half) 330.2 deg; Table 3 diet-Salpeter disc and
// bulge masses log M = 10.84 and 10.11 (the engine uses the same diet
// Salpeter normalisation, physics/galaxy-model.ts); the central component
// is an exponential with h = 0.25 kpc. Walter et al. 2008 (THINGS,
// arXiv:0810.2125, Table): HI mass 3.64e9 Msun, SFR 1.06 Msun/yr.
const M81_DISC = 10 ** 10.84, M81_BULGE = 10 ** 10.11;
export const M81: MeasuredGalaxy = {
  id: 'real_m81',
  label: "Real · Bode's Galaxy (M81)",
  catalogueNumber: 3031,
  raDeg: 148.88822, decDeg: 69.06529,
  distanceMpc: 3.6,
  inclinationDeg: 59,
  recedingPaDeg: 330.2,
  nearSidePaDeg: 240.2,
  stellarMassMsun: M81_DISC + M81_BULGE,
  bulgeMassFraction: M81_BULGE / (M81_DISC + M81_BULGE),
  bulgeSersicN: 1,
  bulgeReKpc: 1.678 * 0.25,
  boxyPeanutShare: 0,
  discScaleLengthKpc: 2.7,
  discScaleHeightKpc: 0.3,
  haloLightFraction: 0.02,
  bar: null,
  arms: 2,
  pitchDeg: 14,
  ringsKpc: [],
  sfrMsunPerYr: 1.06,
  sfrRangeMsunPerYr: [0.4, 1.1],
  hydrogenMassMsun: 3.64e9,
  dustMassMsun: null,
  metallicityGradientDexPerKpc: null,
  gasOH: null,
  hiExtentKpc: 20,
  warpOnsetKpc: null,
  satellites: [],
  armClass: 'grand',
  barClass: 'none',
  unverified: ['nearSidePaDeg', 'discScaleLengthKpc', 'discScaleHeightKpc', 'haloLightFraction', 'pitchDeg',
    'sfrRangeMsunPerYr', 'hiExtentKpc'],
};

// ---------------------------------------------------------------- M51
// Whirlpool. McQuinn et al. 2016 (arXiv:1606.04120): TRGB 8.58 +- 0.10 Mpc.
// Colombo et al. 2014 (arXiv:1401.3759): PA = 173 +- 3 deg, i = 22 +- 5 deg.
// Leroy et al. 2008 (arXiv:0810.2556, Table 1 at 8.0 Mpc, rescaled here to
// 8.58 Mpc): log M* = 10.6, stellar scale length 2.8 kpc, log M_HI = 9.5,
// log M_H2 = 9.4 (taken to include helium), SFR 3.125 Msun/yr.
const M51_D2 = (8.58 / 8.0) ** 2;
export const M51: MeasuredGalaxy = {
  id: 'real_m51',
  label: 'Real · Whirlpool (M51 + NGC 5195)',
  catalogueNumber: 5194,
  raDeg: 202.46958, decDeg: 47.19526,
  distanceMpc: 8.58,
  inclinationDeg: 22,
  recedingPaDeg: 173,
  nearSidePaDeg: 83,
  stellarMassMsun: 10 ** 10.6 * M51_D2,
  bulgeMassFraction: 0.1,
  bulgeSersicN: 1.5,
  bulgeReKpc: 0.6,
  boxyPeanutShare: 0,
  discScaleLengthKpc: 2.8 * 8.58 / 8.0,
  discScaleHeightKpc: 0.3,
  haloLightFraction: 0.02,
  bar: null,
  arms: 2,
  pitchDeg: 20,
  ringsKpc: [],
  sfrMsunPerYr: 3.125 * M51_D2,
  sfrRangeMsunPerYr: [2.5, 4.5],
  hydrogenMassMsun: (10 ** 9.5 + 10 ** 9.4 / HELIUM_FACTOR) * M51_D2,
  dustMassMsun: null,
  metallicityGradientDexPerKpc: null,
  gasOH: null,
  hiExtentKpc: 30,
  warpOnsetKpc: null,
  // SIMBAD J2000: NGC 5195, the interacting companion.
  satellites: [{ name: 'NGC 5195', raDeg: 202.49829, decDeg: 47.26614 }],
  armClass: 'grand',
  barClass: 'none',
  unverified: ['recedingPaDeg', 'nearSidePaDeg', 'bulgeMassFraction', 'bulgeSersicN', 'bulgeReKpc',
    'discScaleHeightKpc', 'haloLightFraction', 'pitchDeg', 'sfrRangeMsunPerYr', 'hiExtentKpc'],
};

// ---------------------------------------------------------------- NGC 4565 and M106
// Verified for both: observed B_T and (B-V)_T from RC3 (de Vaucouleurs et al.
// 1991, VizieR VII/155/rc3), comparison only. The model solves intrinsic r
// luminosity from mass and derives colours from populations and extinction.
// Nersesian et al. 2019 (DustPedia, VizieR J/A+A/624/A80, DL14 rows 540,
// 398): M*, SFR +/- 1 sigma and Md, rescaled as D^2. Companion coordinates
// from MNRAS 516, 1741 (2022), Table 1. All values checked except the
// proxies/estimates listed in unverified. Null means no value adopted.
const NEEDLE_KPC = 11900 * ARCSEC;
const NEEDLE_D2 = (11.9 / 12.0781322) ** 2;
export const NGC4565: MeasuredGalaxy = {
  id: 'real_ngc4565',
  label: 'Real · Needle Galaxy (NGC 4565)',
  catalogueNumber: 4565,
  // PASJ 78, L27 (2026), Table 1: J2000, distance and PA. NW recedes
  // (Zschaechner et al. 2012, arXiv:1210.0609).
  raDeg: 189.08658, decDeg: 25.98767,
  distanceMpc: 11.9,
  totalBMag: 10.42, bMinusV: 0.84,
  // De Looze et al. 2012, The dust energy balance in the edge-on spiral
  // galaxy NGC 4565, Table 2: inclination, stellar disc, outer bulge.
  inclinationDeg: 87.25,
  recedingPaDeg: 314,
  nearSidePaDeg: 44, // inferred from the NE dust silhouette
  stellarMassMsun: 1.025e11 * NEEDLE_D2,
  // V-band B/D = 0.47 used as a composite mass proxy. Kormendy &
  // Barentine 2010 (ApJL 715, L176): PB/T ~0.06 inside the boxy bar.
  bulgeMassFraction: 0.47 / 1.47,
  bulgeSersicN: 2.12,
  bulgeReKpc: 20.2 * NEEDLE_KPC,
  boxyPeanutShare: 1 - 0.06 / (0.47 / 1.47),
  discScaleLengthKpc: 102 * NEEDLE_KPC,
  discScaleHeightKpc: 8.2 * NEEDLE_KPC,
  haloLightFraction: 0.02,
  // Zschaechner et al. 2012 (ApJ 760, 37): bar half-length 1.25 arcmin.
  // Assume side-on projection and weak contrast. Sb arm geometry assumed.
  bar: { halfLengthKpc: 75 * NEEDLE_KPC, skyPaDeg: 134 },
  arms: 2, pitchDeg: 15,
  ringsKpc: [],
  sfrMsunPerYr: 0.9208 * NEEDLE_D2,
  sfrRangeMsunPerYr: [0.7244 * NEEDLE_D2, 1.1172 * NEEDLE_D2],
  // De Looze et al.: HI + CO-inferred H2 at 16.9 Mpc. Their diffuse
  // dust disc (223 x 2.5 arcsec) and ring (146 arcsec) are distinct.
  hydrogenMassMsun: (1.8e10 + 2.9e9) * (11.9 / 16.9) ** 2,
  dustMassMsun: 1.209e8 * NEEDLE_D2,
  metallicityGradientDexPerKpc: null,
  gasOH: null,
  // Approximate asymmetric extent and warp (Zschaechner Fig. 8).
  hiExtentKpc: 35, warpOnsetKpc: 25,
  satellites: [{ name: 'NGC 4562', raDeg: 188.89458, decDeg: 25.85036 }],
  armClass: 'multiple', barClass: 'weak',
  unverified: ['nearSidePaDeg', 'bulgeMassFraction', 'boxyPeanutShare', 'haloLightFraction',
    'bar', 'barClass', 'arms', 'armClass', 'pitchDeg', 'hiExtentKpc', 'warpOnsetKpc'],
};

const M106_KPC = 7600 * ARCSEC;
const M106_D2 = (7.6 / 7.620789565) ** 2;
export const M106: MeasuredGalaxy = {
  id: 'real_m106',
  label: 'Real · M106 (NGC 4258)',
  catalogueNumber: 4258,
  // DustPedia J2000. Humphreys et al. 2013 (arXiv:1307.6031), water masers.
  raDeg: 184.74000, decDeg: 47.30388,
  distanceMpc: 7.6,
  totalBMag: 9.10, bMinusV: 0.69,
  // Davis et al. 2017 (arXiv:1707.04001), GALEX NUV pitch and inclination.
  // Krause et al. 2007 (A&A 467, 1037), Table 1: SAB(s)bc, PA -30,
  // HI bar PA 10. SW near (MNRAS 406, 181). Ponomareva et al. 2016
  // (arXiv:1609.00378), Table 5 confirms NW receding (331 +/- 1 deg).
  inclinationDeg: 67.2,
  recedingPaDeg: 330, nearSidePaDeg: 240,
  stellarMassMsun: 5.709e10 * M106_D2,
  // Saglia et al. 2016 (ApJ 818, 47), Table 20. Light B/T as a mass
  // proxy; the classical vs pseudo classification is disputed (Davis).
  bulgeMassFraction: 0.09,
  bulgeSersicN: 2.91,
  bulgeReKpc: 17.12 * M106_KPC,
  boxyPeanutShare: 0,
  discScaleLengthKpc: 87.6 * M106_KPC,
  discScaleHeightKpc: 0.3, // thin-disc estimate
  haloLightFraction: 0.02,
  // ROSAT Observations of NGC 4258 (doi:10.1017/S025292110007158X):
  // ~3 arcmin full bar. Treat half that angular length as a proxy.
  bar: { halfLengthKpc: 90 * M106_KPC, skyPaDeg: 10 },
  arms: 2, pitchDeg: 13.2,
  ringsKpc: [],
  sfrMsunPerYr: 1.043 * M106_D2,
  sfrRangeMsunPerYr: [0.7555 * M106_D2, 1.3305 * M106_D2],
  // Ponomareva Tables 1, 6: HI at 7.31 Mpc. Krause et al. p. 1041:
  // inner H2 at 7.2 Mpc (uncertain CO conversion along the jets).
  hydrogenMassMsun: 5.55e9 * (7.6 / 7.31) ** 2 + 1e9 * (7.6 / 7.2) ** 2,
  dustMassMsun: 7.534e7 * M106_D2,
  metallicityGradientDexPerKpc: -0.010,
  // Bresolin 2011 (arXiv:1101.0369) eq. 2: R23 on the Pilyugin & Thuan
  // 2005 calibration, 8.49 - 0.011 R_kpc at 7.2 Mpc, agreeing with the four
  // auroral-line (Te) H II regions; -0.010 at 7.6 Mpc (Kudritzki+2014).
  gasOH: [8.49, -0.010],
  // HI radius at 1 Msun/pc^2 as an extent proxy (Ponomareva Table 6).
  hiExtentKpc: 35.4 / 2 * 7.6 / 7.31, warpOnsetKpc: null,
  satellites: [{ name: 'NGC 4248', raDeg: 184.45917, decDeg: 47.40928 }],
  armClass: 'grand', barClass: 'weak',
  unverified: ['bulgeMassFraction', 'boxyPeanutShare', 'discScaleHeightKpc',
    'haloLightFraction', 'bar', 'armClass'],
};

/** Measured properties the parameter set cannot express, per galaxy. */
export const INEXPRESSIBLE: Record<string, string[]> = {
  real_m31: [
    'The 10 kpc star-forming ring and the 5.6/15.1 kpc dust rings: `ring` adds a stellar ring of at most ~6 % of the disc light, at the bar resonance when barred; the gas, dust and H II follow the exponential gas profiles, not a ring.',
    'The ring radius: with a bar the ring sits at the engine resonance (ctx.rings), and `ringR` is ignored.',
    'The inner star-formation deficit (60 % of SF in the 10 kpc ring): H2 is a single exponential, so SF peaks at the centre.',
    'The offset and the split of the ring near M32.',
    'The HI warp: the engine warp bends the stellar disc from the optical edge (R25); there is no gas-only warp and no onset radius.',
    'The satellites M32 and M110: `companions` spawns generic dwarfs at random positions; there is no placed satellite.',
    'Separate thin and thick disc scale lengths and heights (one `thick`).',
    'The giant stellar stream and other halo substructure.',
    'The measured metallicity gradient: abundances follow the engine mass-metallicity prior.',
    'The measured HI mass: the engine re-derives it from the optical size, so the gas-fraction input can set the SFR (via H2) but not HI.',
  ],
  real_m33: [
    'The HI warp from 8 kpc and the outer disc (stellar scale length ~6 kpc beyond the inner 1.8 kpc disc): one exponential, one warp onset at the optical edge.',
    'The weak central bar: no measured length, and `bar` adds a stellar bar the galaxy does not show in light.',
    'The measured flat metallicity gradient and small scatter: abundances follow the engine prior.',
    'The measured HI mass and extent (1.53e9 Msun to 23 kpc): HI follows the optical size.',
  ],
  real_lmc: [
    'The intrinsic disc ellipticity (0.31) and the off-centre bar: the disc is axisymmetric and the bar is centred.',
    'The single dominant arm is drawn as an engine arm pattern, not the observed one-armed tidal structure.',
    'The tidal interaction with the SMC and the Milky Way (Magellanic Bridge and Stream).',
    'The thick, flared, warped disc (van der Marel 2004): one thickness and the optical-edge warp only.',
    'Perspective across a 10 deg field: the orbit camera is a pinhole, but the galaxy is drawn at one distance scale.',
  ],
  real_m81: [
    'The tidal HI bridges to M82 and NGC 3077: the HI is an isolated exponential disc.',
    'The interacting group itself: M82 and NGC 3077 would be separate placed galaxies.',
    'The measured HI mass (3.6e9 Msun): HI follows the optical size.',
  ],
  real_ngc4565: [
    'One bulge approximates both the boxy bar and the compact pseudobulge. Their scale heights cannot be specified separately.',
    'The narrow dust lane, molecular ring and warped outer HI layer have no independent profiles. HI mass follows optical size.',
    'NGC 4562 has no placed satellite representation.',
  ],
  real_m106: [
    'Jet-driven shocks produce the anomalous H-alpha, X-ray and radio arms (Wilson et al. 2001, ApJ 560, 689). The two stellar arms exclude these shocks. A generic AGN jet cannot trace their curved paths.',
    'The nuclear maser disc and NGC 4248 are absent. HI mass and radius follow optical size.',
  ],
  real_m51: [
    'NGC 5195: the static companion (`mergerSep`) is placed by an orbital angle, not at the measured sky position, and the tidal bridge and the arm it perturbs need the dynamical merger, whose orbit is not measured.',
    'The m = 1 and m = 3 modes (Colombo et al. 2014) and the arm-to-arm asymmetry.',
    'The measured HI mass and tidal HI tail: HI follows the optical size.',
  ],
};

/** Galaxy-specific engine-solved constants. real-galaxies.test.ts checks
 * that each still reproduces its target, so a model change shows up there.
 * Regenerate with tools/real-galaxies/solve.ts. M31 asks for the lowest
 * pitch request on the engine's 8.7 deg floor (requests below 4.5 deg all
 * give the floor). */
export const SOLVED: Record<string, { pitchRequestDeg: number; gasFraction: number; dust: number }> = {
  real_m31: { pitchRequestDeg: 4.5, gasFraction: 0.02249, dust: 0.8951 },
  real_m33: { pitchRequestDeg: 29.787, gasFraction: 0.44506, dust: 0.72 },
  real_lmc: { pitchRequestDeg: 23.685, gasFraction: 0.49042, dust: 0.72 },
  real_m81: { pitchRequestDeg: 10.987, gasFraction: 0.06732, dust: 0.72 },
  real_ngc4565: { pitchRequestDeg: 12.353, gasFraction: 0.04996, dust: 1.5662 },
  real_m106: { pitchRequestDeg: 9.64, gasFraction: 0.08959, dust: 1.3442 },
  real_m51: { pitchRequestDeg: 18.211, gasFraction: 0.2928, dust: 0.72 },
};

/** Projected sky offset of (ra, dec) from the galaxy centre: east and north, arcsec. */
export function skyOffsetArcsec(g: MeasuredGalaxy, raDeg: number, decDeg: number): [number, number] {
  const d0 = g.decDeg * DEG, d = decDeg * DEG, da = (raDeg - g.raDeg) * DEG;
  const cosc = Math.sin(d0) * Math.sin(d) + Math.cos(d0) * Math.cos(d) * Math.cos(da);
  const east = Math.cos(d) * Math.sin(da) / cosc;
  const north = (Math.cos(d0) * Math.sin(d) - Math.sin(d0) * Math.cos(d) * Math.cos(da)) / cosc;
  return [east / ARCSEC, north / ARCSEC];
}

/** Disc orientation: winding and orbit paDeg from the measured near and receding sides. */
export function discOrientation(g: MeasuredGalaxy): { winding: 1 | -1; paDeg: number } {
  const wrap = (a: number) => ((a % 360) + 360) % 360;
  // Near side 90 deg clockwise of the receding end (PA - 90): winding +1.
  const plus = Math.abs(wrap(g.nearSidePaDeg - (g.recedingPaDeg - 90))) < 1e-6;
  if (!plus && Math.abs(wrap(g.nearSidePaDeg - (g.recedingPaDeg + 90))) > 1e-6) {
    throw new RangeError(`${g.id}: near side must lie on the minor axis`);
  }
  return plus ? { winding: 1, paDeg: wrap(270 - g.recedingPaDeg) } : { winding: -1, paDeg: wrap(90 - g.recedingPaDeg) };
}

/** In-plane bar angle (deg from the disc +x axis) whose projection lies at the measured sky PA. */
export function barInPlaneDeg(g: MeasuredGalaxy): number {
  if (!g.bar) return 0;
  const { winding } = discOrientation(g);
  // The +x end is the receding end for winding +1, the approaching end
  // for -1. The near side (+y) is at receding - 90 deg for +1 and +90 for -1.
  const xPa = winding > 0 ? g.recedingPaDeg : g.recedingPaDeg + 180;
  const yPa = winding > 0 ? g.recedingPaDeg - 90 : g.recedingPaDeg + 90;
  // Sky offsets (east, north) of unit in-plane x and y.
  const e = (pa: number, s: number) => [Math.sin(pa * DEG) * s, Math.cos(pa * DEG) * s];
  const ex = e(xPa, 1), ey = e(yPa, Math.cos(g.inclinationDeg * DEG));
  const target = [Math.sin(g.bar.skyPaDeg * DEG), Math.cos(g.bar.skyPaDeg * DEG)];
  // Solve ex cos t + ey sin t parallel to the target (an axis, so mod 180).
  const cross = (a: number[], b: number[]) => a[0]! * b[1]! - a[1]! * b[0]!;
  const t = Math.atan2(-cross(ex, target), cross(ey, target));
  const deg = t / DEG;
  return ((deg + 90) % 180 + 180) % 180 - 90;
}

/** Scene parameters converted from the measurements, before luminosity. */
export function realGalaxyStructure(g: MeasuredGalaxy): Partial<ProceduralGalaxyParams> {
  const kpcPerUnit = g.discScaleLengthKpc / SCENE_RD;
  const unit = (kpc: number) => kpc / kpcPerUnit;
  const solved = SOLVED[g.id]!;
  const { winding } = discOrientation(g);
  return {
    kpcPerUnit,
    seed: g.catalogueNumber,
    bulge: g.bulgeMassFraction,
    bulgeSize: unit(g.bulgeReKpc),
    // Free: no single measured 3D flattening for these composite bulges.
    bulgeFlat: 0.7,
    sersicN: g.bulgeSersicN,
    bpPseudobulge: g.boxyPeanutShare,
    thick: unit(g.discScaleHeightKpc) / THIN_HZ_PER_THICK,
    halo: g.haloLightFraction,
    arms: g.arms,
    pitchDeg: solved.pitchRequestDeg,
    ...FREE_BY_CLASS[g.armClass],
    bar: g.bar ? BAR_BY_CLASS[g.barClass] : 0,
    barLen: g.bar ? unit(g.bar.halfLengthKpc) : 0.55,
    barAngleDeg: barInPlaneDeg(g),
    // Free amplitude: the stellar ring the engine can draw (see INEXPRESSIBLE).
    ring: g.ringsKpc.length ? 0.6 : 0,
    ringR: g.ringsKpc.length ? unit(g.ringsKpc[Math.floor(g.ringsKpc.length / 2)]!) : 1,
    nRings: 1,
    winding,
    // Solved so the engine SFR (H2 mass over the depletion time) equals
    // the measured SFR. The input cannot also set the HI mass: the engine
    // re-derives it from the optical size (physics/gas/profiles.ts,
    // coupledDisc), see INEXPRESSIBLE.
    gasFraction: solved.gasFraction,
    // Neutral activity: knotsRef in physics/data/gas.json, no offset from
    // the scaling-relation medians.
    knots: KNOTS_NEUTRAL,
    // Solved so the engine dust mass equals the measured dust mass; the
    // engine reference (physics/data/gas.json dustRef) when none is adopted.
    dust: solved.dust,
    ...(g.gasOH ? { gasOH: g.gasOH } : {}),
    warpStrength: 0,
    lopsidedM1: 0,
    companions: 0,
  };
}

/** Solve the r-band luminosity that gives the measured stellar mass through
 * the engine's own mass-to-light ratio (physics/galaxy-model.ts). */
export function withMeasuredMass(p: ProceduralGalaxyParams, stellarMassMsun: number): ProceduralGalaxyParams {
  const lightPerMass = p.intrinsicLum1e6LsunR * 1e6 / stellarBudget(p).stellarMass;
  return { ...p, intrinsicLum1e6LsunR: stellarMassMsun * lightPerMass / 1e6 };
}

/** The observer is on Earth at the measured distance, with no redshift. */
export function realGalaxyObs(g: MeasuredGalaxy): Partial<ObsState> {
  return { distanceMpc: g.distanceMpc, redshiftZ: 0 };
}

export function realGalaxyCamera(g: MeasuredGalaxy) {
  return { inclDeg: g.inclinationDeg, azDeg: 0, paDeg: discOrientation(g).paDeg, zoom: 1 };
}

export const REAL_GALAXIES: readonly MeasuredGalaxy[] = [M31, M33, LMC, M81, M51, NGC4565, M106];

/** Scenario specs, built with presets.ts's base and observation helpers. */
export function realGalaxyScenarios(
  base: (overrides: Partial<ProceduralGalaxyParams>) => ProceduralGalaxyParams,
  obs: (overrides: Partial<ObsState>) => Partial<ObsState>,
): GalaxyScenarioSpec[] {
  return REAL_GALAXIES.map(g => ({
    id: g.id,
    family: 'rosse_galaxies',
    label: g.label,
    params: withMeasuredMass(base(realGalaxyStructure(g)), g.stellarMassMsun),
    camera: realGalaxyCamera(g),
    obsPatch: obs(realGalaxyObs(g)),
  }));
}
