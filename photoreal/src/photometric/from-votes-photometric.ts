import { absolutePitchOffset, stellarBudget, USE_GALAXY_POTENTIAL } from './physics/galaxy-model';
import { smoothstep01, tierBudgets } from './subsystems/galaxy-field';
import type {
  ArtefactOverlayMode,
  ObsState,
  ProceduralGalaxyParams,
  QualityTierId,
} from './types';

export interface Gz2CatalogExtras {
  q?: number;
  pa?: number;
  wind?: number;
  conc?: number;
  r90?: number;
  gr?: number;
  z?: number;
  fdev?: number;
}

export type Gz2OddFeature =
  | 'ring'
  | 'lens'
  | 'disturbed'
  | 'irregular'
  | 'other'
  | 'merger'
  | 'dust';

export interface MappedGz2Scenario {
  params: ProceduralGalaxyParams;
  cameraPatch: {
    inclDeg: number;
    azDeg: number;
    paDeg: number;
    zoom: number;
  };
  obsPatch: Partial<ObsState>;
  odd: Gz2OddFeature | null;
}

/** Deterministic Mulberry32 PRNG matching Ma1achy/Rosse src/extras/from-votes.ts. */
export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(Math.max(x, lo), hi);
}

/** GZ2 asks about presence, not torque. A smooth incidence gate admits
 * weak bars first. Mass and independent seed lanes broaden both priors.
 * Optional deprojected A2 and length are soft constraints in image replays. */
export function votedBar(p: ProceduralGalaxyParams, incidence: number, a2?: number, extent?: number) {
  const budget = stellarBudget(p);
  const logMass = Math.log10(budget.stellarMass);
  const mass = smoothstep01(9.2, 11.1, logMass);
  const draw = mulberry32(p.seed ^ 0x67ac12);
  const support = a2 === undefined ? .5 : smoothstep01(.04, .25, a2);
  const gate = smoothstep01(.31, .51, incidence);
  const strong = smoothstep01(.51, .97, incidence);
  // An optical oval constrains trapping independently of whether
  // classifiers agree that the bar is visible.
  const noise = draw() - .5;
  const bar = gate * (a2 === undefined
    ? .45 + .32 * strong + .08 * mass + .09 * noise
    : .425 + .018 * strong + .03 * mass + .09 * support + .04 * noise
      + .135 * smoothstep01(.08, .38, budget.bulgeLight));
  // Do not scale the full bar by an unusually extended outer disc.
  // Blend the dimensionless length with a sublinear mass-size prior
  // when a physical scale is supplied. Keep independent length scatter.
  const size = smoothstep01(9, 11.7, logMass);
  const scatter = draw() - .5;
  const relative = .49 + .14 * size + .17 * strong + .21 * scatter;
  const kpc = (1.5 + 4.8 * size + 1.8 * strong) * (1 + .36 * scatter);
  const length = p.kpcPerUnit && p.kpcPerUnit > 0
    ? .45 * relative + .55 * clamp(kpc / p.kpcPerUnit, .33, 1.1)
    : relative;
  const observed = extent === undefined ? length : clamp(extent, .28, 1.42);
  return { bar, barLen: .42 + gate * (.13 * length + .87 * observed - .42) };
}

/**
 * Map a full 30-column raw Galaxy Zoo 2 `_fraction` row (+ optional SDSS photo measurements)
 * into complete 3DGRT photometric galaxy parameters, camera geometry, and observation overlays.
 * Strictly rejects `_debiased` and `_flag` columns per project scientific hygiene rules.
 */
export function fromVotesPhotometricFull(
  row: Record<string, number>,
  seed = 7,
  intrinsicLum1e6LsunR = 24000,
  extras: Gz2CatalogExtras = {},
  qualityTier: QualityTierId = 'desktop_96k',
): MappedGz2Scenario {
  for (const k of Object.keys(row)) {
    if (k.includes('_debiased') || k.includes('_flag')) {
      throw new Error(`Disqualified GZ2 vote variant ${k}: raw '_fraction' columns only.`);
    }
  }

  const frac = (q: string, a: string, def = 0): number => {
    const v = row[`${q}_${a}_fraction`];
    return v !== undefined && Number.isFinite(v) ? clamp(v, 0, 1) : def;
  };

  // Full 30-answer raw GZ2 vote vector (Willett et al. 2013 Table 2)
  const v = {
    smooth: frac('t01_smooth_or_features', 'a01_smooth', 0.25),
    feat: frac('t01_smooth_or_features', 'a02_features_or_disk', 0.7),
    star: frac('t01_smooth_or_features', 'a03_star_or_artifact', 0.0),
    edge: frac('t02_edgeon', 'a04_yes', 0.0),
    bar: frac('t03_bar', 'a06_bar', 0.0),
    spiral: frac('t04_spiral', 'a08_spiral', 0.5),
    b0: frac('t05_bulge_prominence', 'a10_no_bulge', 0.1),
    b1: frac('t05_bulge_prominence', 'a11_just_noticeable', 0.4),
    b2: frac('t05_bulge_prominence', 'a12_obvious', 0.35),
    b3: frac('t05_bulge_prominence', 'a13_dominant', 0.15),
    odd: frac('t06_odd', 'a14_yes', 0.0),
    round: frac('t07_rounded', 'a16_completely_round', 0.4),
    between: frac('t07_rounded', 'a17_in_between', 0.4),
    cigar: frac('t07_rounded', 'a18_cigar_shaped', 0.2),
    ring: frac('t08_odd_feature', 'a19_ring', 0.0),
    lens: frac('t08_odd_feature', 'a20_lens_or_arc', 0.0),
    disturbed: frac('t08_odd_feature', 'a21_disturbed', 0.0),
    irregular: frac('t08_odd_feature', 'a22_irregular', 0.0),
    other: frac('t08_odd_feature', 'a23_other', 0.0),
    merger: frac('t08_odd_feature', 'a24_merger', 0.0),
    dust: frac('t08_odd_feature', 'a38_dust_lane', 0.0),
    bround: frac('t09_bulge_shape', 'a25_rounded', 0.5),
    bboxy: frac('t09_bulge_shape', 'a26_boxy', 0.2),
    bnone: frac('t09_bulge_shape', 'a27_no_bulge', 0.3),
    tight: frac('t10_arms_winding', 'a28_tight', 0.3),
    medium: frac('t10_arms_winding', 'a29_medium', 0.45),
    loose: frac('t10_arms_winding', 'a30_loose', 0.25),
    a1: frac('t11_arms_number', 'a31_1', 0.0),
    a2: frac('t11_arms_number', 'a32_2', 0.65),
    a3: frac('t11_arms_number', 'a33_3', 0.15),
    a4: frac('t11_arms_number', 'a34_4', 0.1),
    amore: frac('t11_arms_number', 'a36_more_than_4', 0.05),
    acant: frac('t11_arms_number', 'a37_cant_tell', 0.05),
  };

  const budgets = tierBudgets(qualityTier);
  const rr = mulberry32(seed * 101 + 9);
  const qIn = clamp(extras.q ?? 0.76, 0.12, 1.0);
  const paIn = Math.round(extras.pa ?? 18);
  const winding: 1 | -1 =
    extras.wind !== undefined && Math.abs(extras.wind) > 0.06
      ? extras.wind > 0
        ? 1
        : -1
      : seed % 2 === 1
        ? 1
        : -1;

  const cB = extras.conc !== undefined ? clamp((extras.conc - 2.15) / 1.2, 0, 1) : 0.4;
  const red = extras.gr !== undefined ? clamp((extras.gr - 0.55) / 0.4, 0, 1) : 0.42;
  const fdev = extras.fdev ?? 0.4;

  const params: ProceduralGalaxyParams = {
    seed,
    nStellar: budgets.nStellarMacro,
    nDustEmit: budgets.nDustMacro,
    nFgStars: 0,
    bulge: 0.22,
    bulgeSize: 0.28,
    bulgeFlat: 0.78,
    sersicN: 2.2,
    thick: 0.1,
    stellarMixing: 1,
    halo: 0.06,
    arms: 2,
    pitchDeg: 18,
    armStrength: 0.8,
    armWidth: 0.28,
    flocc: 0.22,
    bar: 0.0,
    barLen: 0.85,
    barAngleDeg: 20,
    ring: 0.0,
    ringR: 1.15,
    nRings: 1,
    dust: 0.65 * (1.0 - 0.55 * red),
    knots: 0.12 + 0.72 * (1.0 - red),
    intrinsicLum1e6LsunR,
    photometricLit: true,
    scaffoldOnly: false,
    unrestricted: false,
    qualityTier,
    winding,
    vary: Number((0.42 + 0.4 * rr()).toFixed(2)),
  };

  let inclDeg = 32;
  const azDeg = 18;
  let zoom = 1.12;
  const obsPatch: Partial<ObsState> = {
    enableLensing: false,
    artefactMode: 'none',
    ccdBleed: 0,
  };

  const oddKeys: Gz2OddFeature[] = [
    'ring',
    'lens',
    'disturbed',
    'irregular',
    'other',
    'merger',
    'dust',
  ];
  const odd: Gz2OddFeature | null =
    v.odd > 0.48
      ? oddKeys.reduce((best, k) => (v[k] > v[best] ? k : best), 'ring' as Gz2OddFeature)
      : null;

  // Task 01 Branch A: Star or artefact
  if (v.star > v.smooth && v.star > v.feat) {
    const isStar = rr() < 0.7;
    const arts: ArtefactOverlayMode[] = ['trail', 'ghost', 'cosmic'];
    params.subjectMode = isStar ? 'star' : 'artefact';
    params.starSubjectBright = Number((0.48 + 0.48 * rr()).toFixed(2));
    params.nDustEmit = 0;
    obsPatch.artefactMode = isStar ? 'none' : arts[Math.floor(rr() * 3)]!;
    obsPatch.ccdBleed = rr() < 0.5 ? Number((0.3 + 0.45 * rr()).toFixed(2)) : 0;
    return {
      params,
      cameraPatch: { inclDeg: 20, azDeg: 0, paDeg: paIn, zoom: 1.0 },
      obsPatch,
      odd: null,
    };
  }

  // Task 01 Branch B: Smooth Early-Type Elliptical (Task 07: round / in-between / cigar!)
  if (v.smooth >= v.feat && v.smooth >= v.star && v.edge < 0.45 && v.spiral < 0.45) {
    const cc = extras.conc ?? 2.95;
    const rSum = Math.max(v.round + v.between + v.cigar, 1e-5);
    const isCigar = v.cigar / rSum > 0.45;
    const qEll = isCigar
      ? clamp(0.32 + 0.14 * (1 - v.cigar / rSum), 0.3, 0.48)
      : clamp(0.94 * (v.round / rSum) + 0.72 * (v.between / rSum) + 0.38 * (v.cigar / rSum), 0.45, 0.96);
    const smoothDust = v.odd > 0.45 && v.dust > 0.35 ? 0.75 : 0.0;
    params.arms = 0;
    params.armStrength = 0.0;
    params.bulge = 0.92;
    params.bulgeSize = clamp(0.75 / Math.max(cc / 2.8, 0.7), 0.46, 0.85);
    params.bulgeFlat = qEll;
    params.prolate = isCigar;
    params.sersicN = clamp(2.4 + (cc - 2.2) * 2.1, 2.2, 5.2);
    params.halo = 0.14;
    params.knots = 0.0;
    params.dust = smoothDust;
    params.nDustEmit = smoothDust > 0.02 ? Math.round(budgets.nDustMacro * 0.45) : 0;
    params.gcSwarm = 0.68;
    inclDeg = isCigar ? 86 : 68;
  } else if (v.edge > 0.5) {
    // Task 02: Edge-on disc + Task 09 bulge shape (rounded / boxy / none)
    const bs = Math.max(v.bround + v.bboxy + v.bnone, 1e-5);
    const qe = Math.sqrt(Math.max(0, (qIn * qIn - 0.12 * 0.12) / (1 - 0.12 * 0.12)));
    inclDeg = Math.max(84.5, Math.round((Math.acos(clamp(qe, 0, 1)) * 180) / Math.PI));
    params.thick = clamp(0.16 * qIn, 0.055, 0.13);
    params.bulge = clamp((0.6 * (0.42 * v.bround + 0.34 * v.bboxy + 0.03 * v.bnone)) / bs + 0.15 * cB, 0.04, 0.55);
    params.bulgeSize = 0.24 + 0.18 * cB;
    params.bpPseudobulge = clamp((v.bboxy / bs) * 0.95, 0, 0.95);
    if (params.bpPseudobulge > 0.3) {
      params.bar = Math.max(params.bar, 0.65);
      params.barLen = 0.95;
    }
    params.dust = v.dust > 0.25 ? 1.05 : 0.75 + 0.3 * (1 - red);
    params.arms = 2;
    params.warpStrength = 0.28;
    zoom = 1.22;
  } else {
    // Face-on / inclined featured disc: Task 03 Bar, Task 04 Spiral, Task 05 Bulge, Task 10 Pitch, Task 11 Arms
    const q0 = 0.15;
    const cInc = Math.sqrt(Math.max(0, (qIn * qIn - q0 * q0) / (1 - q0 * q0)));
    inclDeg = extras.q !== undefined ? Math.round((Math.acos(clamp(cInc, 0, 1)) * 180) / Math.PI) : 30;
    const bsum = Math.max(v.b0 + v.b1 + v.b2 + v.b3, 1e-5);
    const vb = (0.04 * v.b0 + 0.16 * v.b1 + 0.34 * v.b2 + 0.58 * v.b3) / bsum;
    params.bulge = clamp(0.62 * vb + 0.18 * cB + 0.08 * fdev, 0.03, 0.68);
    params.bulgeSize = .075 + .14 * cB;
    params.sersicN = 1.6 + 1.8 * params.bulge;
    Object.assign(params, votedBar(params, v.bar));
    params.bpPseudobulge = Math.max(0, params.bar - .35);

    if (v.spiral > 0.35) {
      params.armStrength = clamp(0.56 + 0.36 * v.spiral, 0.35, 0.92);
      const armCandidates: [number | 'cant', number][] = [
        [1, v.a1],
        [2, v.a2],
        [3, v.a3],
        [4, v.a4],
        [6, v.amore],
        ['cant', v.acant],
      ];
      armCandidates.sort((a, b) => b[1] - a[1]);
      const topArm = armCandidates[0]?.[0] ?? 2;
      if (topArm === 'cant') {
        params.arms = 4;
        params.flocc = 0.78;
        params.armWidth = 0.38;
      } else {
        params.arms = topArm;
        params.flocc = topArm >= 5 ? 0.52 : 0.2 + 0.25 * v.acant;
        params.armWidth = .14 + .14 * params.flocc;
      }
      const ws = Math.max(v.tight + v.medium + v.loose, 1e-5);
      params.pitchDeg = Math.round((10.5 * v.tight + 19.5 * v.medium + 33.5 * v.loose) / ws);
    } else {
      params.arms = 0;
      params.armStrength = 0.0;
      params.knots *= 0.3;
      params.dust *= 0.45;
    }
  }

  // Task 08 Odd features
  if (odd === 'ring' || v.ring > 0.42) {
    params.ring = Math.max(params.ring, clamp(0.55 + 0.42 * v.ring, 0.55, 0.95));
    params.ringR = params.bar > 0.3 ? Math.max(params.barLen * 1.06, 1.25) : 1.38;
    params.armStrength = Math.min(params.armStrength, 0.55);
  }
  if (odd === 'merger' && v.merger > 0.45) {
    params.mergerActive = true;
    params.mergerMassRatio = red > 0.6 ? 0.78 : 0.65 + 0.3 * rr();
    params.mPeri = 1.05 + 0.5 * rr();
    params.mStage = 1.15 + 1.45 * rr();
    params.mSpin1 = Math.round(15 + 45 * rr());
    params.mSpin2 = Math.round(35 + 115 * rr());
    params.mTilt = Math.round(18 + 38 * rr());
    params.mType1 = red > 0.65 ? 'elliptical' : 'spiral';
    params.mType2 = red > 0.65 ? 'elliptical' : rr() < 0.75 ? 'spiral' : 'elliptical';
    params.mArms1 = params.arms;
    // The vote describes the host. Give an unresolved spiral secondary
    // its own stable multiplicity without consuming the scenario RNG.
    const draw = mulberry32(seed ^ 0x79b9)();
    params.mArms2 = params.mType2 === 'spiral' ? (draw < .6 ? 2 : draw < .8 ? 3 : draw < .95 ? 4 : 1) : 0;
    params.mFriction = 0.45;
    zoom = 0.92;
  }
  if (odd === 'disturbed' || v.disturbed > 0.45) {
    if (params.bulge > 0.78 && params.arms === 0) {
      params.tidalShells = 0.85;
      params.shellTime = 68;
      params.streamStrength = 0.65;
    } else {
      params.outerTail = 0.75;
      params.lopsidedM1 = 0.35;
    }
  }
  if (odd === 'irregular' || v.irregular > 0.48) {
    params.irregularMode = 0.88;
    params.arms = 0;
    params.bulge = Math.min(params.bulge, 0.04);
    params.knots = 0.92;
    params.lopsidedM1 = 0.52;
    params.clumpVdi = 0.45;
  }
  if (odd === 'lens' && v.lens > 0.45) {
    obsPatch.enableLensing = true;
    obsPatch.einsteinRadius = 1.35;
    obsPatch.enableLensedSource = true;
    obsPatch.lensMode = 'single';
  }
  if (odd === 'dust' || v.dust > 0.45) {
    params.dust = Math.max(params.dust, 0.92);
  }

  // Winding votes constrain an absolute angle, unlike a fresh disc preset.
  if (USE_GALAXY_POTENTIAL && params.arms > 0) params.pitchOffsetDeg = absolutePitchOffset(params);
  return {
    params,
    cameraPatch: { inclDeg, azDeg, paDeg: paIn, zoom },
    obsPatch,
    odd,
  };
}

/**
 * 10 Canonical Peak-Vote Galaxy Zoo 2 Atlas Archetypes from Ma1achy/Rosse `docs/img/manifest.json`
 * (real SDSS DR7 `objid`, `(ra, dec)`, `seed`, and consensus raw `_fraction` vote vectors).
 */
export interface Gz2ArchetypeRecord {
  id: string;
  label: string;
  objid: string;
  ra: number;
  dec: number;
  seed: number;
  extras: Gz2CatalogExtras;
  votesRaw: Record<string, number>;
}

export { GZ2_PEAK_VOTE_ARCHETYPES } from './generated/config';
