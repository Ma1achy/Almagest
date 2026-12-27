import { broken } from '../../../core/result';
import { randF32 } from '../../../core/random/rng';
import { Stream } from './galaxy/streams';

export const DEF = {
  seed: 7,
  stars: 9500,
  bulge: 0.2,
  bulgeSize: 0.5,
  bulgeFlat: 0.8,
  thick: 0.08,
  arms: 2,
  pitch: 18,
  armStrength: 0.8,
  armWidth: 0.35,
  flocc: 0.0,
  bar: 0.0,
  barLen: 0.45,
  ring: 0.0,
  ringR: 1.6,
  halo: 0.15,
  dust: 0.0,
  knots: 0.35,
  sparkle: 0.35,
  incl: 30,
  pa: 20,
  winding: 1,
  lines: 0.7,
  stroke: 'mixed',
  stipple: 1.0,
  outline: 0.0,
  armStyle: 'ribbons',
  barStyle: 'drawn',
  ringStyle: 'drawn',
  whole: 0,
  envelope: 0,
  nuclear: 0,
  companions: 0,
  lens: 0,
  shells: 0,
  tail: 0,
  fgstars: 0.3,
  trails: 0,
  arrow: 0,
  plates: 'ink',
  kind: 'auto',
  pen: 2.4,
  vary: 0.6,
  merger: 0,
  mRatio: 0.6,
  mPeri: 1.4,
  mStage: 1.2,
  mSpin1: 25,
  mSpin2: 40,
  mFriction: 0,
  mStars: 11000,
  mBulge: 0.2,
  mType1: 'spiral',
  mType2: 'spiral',
  mArms1: 2,
  mArms2: 2,
  mSize1: 1,
  mSize2: 1,
  mBar1: 0,
  mBar2: 0,
  mTilt: 0,
  mEcc: 1,
  mHorizon: 2,
  subject: 'galaxy',
  artefact: 'trail',
  starBright: 0.7,
  spikes: 0.7,
  starRings: 0.4,
  bleed: 0.3,
  ovStar: 0,
  ovStarD: 1.9,
  ovStarA: 40,
  ovArtefact: 'none',
  mTime: 1,
  az: 0,
  starMix: 0.6,
  dustScribble: 0.5,
  field: 0.3,
  dustLines: 0,
  bubbles: 0.4,
  streams: 0,
  distort: 0,
  rewind: 1,
  unwrap: 0,
  lensSource: 'galaxy',
  jet: 0,
  mWarp: 1,
  sersicN: 0,
  re: 0.9,
  patchy: 0,
  ringOnlyLines: 0,
  irr: 0,
  lensOn: 0,
  lensR: 1.3,
  lensSrc: 0.12,
  lensSrcA: 30,
  lensShear: 0.06,
  lensShearA: 20,
  lensSize: 0.28,
  lensStars: 6000,
  lensQ: 0.8,
  lensAngle: 0,
  lensCore: 0.05,
  lensCluster: 0,
  lensDouble: 0,
  shellsOn: 0,
  shellTime: 70,
  shellAxis: 30,
  shellStars: 6000,
  dustAuto: 0,
  bulgeAuto: 0,
  starsAuto: 0,
  cosmicAuto: 0,
  lineWorld: 0,
  strokesAuto: 0,
  thinAuto: 0,
  popAuto: 0,
  depthAuto: 0,
  lensLock: 0,
  occlAuto: 0,
  peanut: 0,
  coreAuto: 0,
  mergeAuto: 0,
  shellAuto: 0,
  lensField: 0,
  lens2R: 0,
  lens2X: 1.2,
  lens2Y: 0,
  lens2Z: 80,
  armsAuto: 0,
  skyAuto: 0,
  lensAuto: 0,
  skyLit: 0,
  skySpikes: 'hst',
  dynAuto: 0,
  orbitAuto: 0,
  discAuto: 0,
  barAuto: 0,
  barEnds: 0,
  typeAuto: 0,
  spiralLit: 0,
  mergerLit: 0,
  nbody: 0,
} as const;

type Widen<T> = T extends number ? number : T extends string ? string : T;

export type Params = { -readonly [K in keyof typeof DEF]: Widen<(typeof DEF)[K]> };

export function withDefaults(overrides: Partial<Params> = {}): Params {
  for (const k of Object.keys(overrides))
    if (!(k in DEF)) broken(`unknown parameter ${JSON.stringify(k)}`);
  return { ...DEF, ...overrides };
}

export const INNER_RING = 1.1;

// source: Buta & Combes 1996; Comerón et al. 2014 (ARRAKIS)
export function ringROf(
  P: Pick<Params, 'ringR' | 'barLen' | 'barAuto' | 'barEnds' | 'bar' | 'ring'>,
): number {
  const own = (P as { ringAt?: number }).ringAt;
  if (own !== undefined) return own;
  return (P.barEnds > 0 || P.barAuto > 0) && P.bar > 0.05 && P.ring > 0.1
    ? INNER_RING * barLenOf(P)
    : P.ringR;
}

/** The outer ring's diameter over the inner ring's: the median of Buta & Combes (1996), 2.19. */
export const OUTER_RING_RATIO = 2.19;
export const OUTER_RING_MAX = 3.2;
export const OUTER_RING_Q = 0.82;

export const OUTER_RING_ALWAYS = 0.85;
const OUTER_RING_DRAW = (1 << 24) - 1;

/**
 * With `spiralLit` (ADR 0130), the share of ringed galaxies (`ring` > 0.1) that also have an outer
 * ring. ARRAKIS (Comerón et al. 2014, arXiv:1312.0866) finds inner rings in 35% of disc galaxies
 * and outer rings in 16%, so about 0.46 of a ringed galaxy's chances; barred galaxies are 1.7
 * times as likely to have an outer ring and 1.3 times an inner one (so ×1.3 given a ring), and
 * outer rings are mostly early types (−1 ≤ T ≤ 4). Bar strength and bulge weight the 0.46:
 * 0.46 · (0.85 + 0.3·bar) · (0.7 + 0.6·min(1, bulge/0.4)), 0.27 for an unbarred, bulgeless disc
 * to 0.69 for a strongly barred early type.
 */
export function outerRingRate(P: Pick<Params, 'bar' | 'bulge'>): number {
  const bar = Math.min(1, Math.max(0, P.bar));
  const early = Math.min(1, Math.max(0, P.bulge / 0.4));
  return 0.46 * (0.85 + 0.3 * bar) * (0.7 + 0.6 * early);
}

/**
 * With `spiralLit` (ADR 0130), the radius of a ringed galaxy's outer ring, or 0 for none. Real
 * outer rings lie at about 2.2 times the inner ring (Buta & Combes 1996), elongated across the bar
 * (R1) or along it (R2) (Comerón et al. 2014); the sampler (stipple.ts, stipple.wgsl) draws the
 * same radius. Which ringed galaxies have one is drawn from the seed at `outerRingRate`, except
 * that a galaxy whose ring is its subject (`ring` ≥ 0.85, the 'Ringed' preset) always does.
 */
export function outerRingOf(
  P: Pick<Params, 'ringR' | 'barLen' | 'barAuto' | 'barEnds' | 'bar' | 'ring' | 'bulge' | 'seed'> &
    Partial<Pick<Params, 'spiralLit' | 'merger'>>,
): number {
  if (!((P.spiralLit ?? 0) > 0) || !(P.ring > 0.1) || P.merger) return 0;
  if (
    P.ring < OUTER_RING_ALWAYS &&
    randF32(P.seed >>> 0, Stream.ringKnots, OUTER_RING_DRAW, 0) >= outerRingRate(P)
  )
    return 0;
  return Math.min(Math.fround(ringROf(P) * Math.fround(OUTER_RING_RATIO)), OUTER_RING_MAX);
}

/**
 * The bar's semi-major axis in scale lengths. v21's slider (0.2–0.9, 0.45 by default) is a third to
 * a half of a real bar's, which is 1–1.7 scale lengths (Erwin 2005: about 1.2–1.5); with `barAuto`
 * (ADR 0109) it is scaled by 2.6 and held to 1.7, which puts the default bar at 1.2 and leaves the
 * arms, which start at its end, and the ring (at about 1.2 times it) where a real galaxy has them.
 */
export function barLenOf(P: Pick<Params, 'barLen' | 'barAuto'>): number {
  return P.barAuto > 0 ? Math.min(1.7, P.barLen * 2.6) : P.barLen;
}

export const BAR_TIP_Y = 0.28;
export const BAR_HOOK_U = 0.7;
export const BAR_TIP_R = Math.hypot(1, BAR_TIP_Y);
export const BAR_TIP_PHASE = Math.atan(BAR_TIP_Y);
export function barHook(u: number): number {
  const t = (u - BAR_HOOK_U) / (1 - BAR_HOOK_U);
  return u > BAR_HOOK_U ? BAR_TIP_Y * t * t * t * t : 0;
}

/**
 * The arms' pitch angle in degrees. v21's slider reaches 60 and a preset 38, where real late
 * spirals (Sc, Sd) are 20–30; with `discAuto` (ADR 0108) it is held to 30.
 */
export function pitchOf(
  P: Pick<Params, 'pitch' | 'discAuto'> & Partial<Pick<Params, 'spiralLit' | 'bulge' | 'bar'>>,
): number {
  const p = P.discAuto > 0 ? Math.min(P.pitch, 30) : P.pitch;
  if (!((P.spiralLit ?? 0) > 0)) return p;
  const [lo, hi] = pitchBand(P.bulge ?? 0.2, (P.bar ?? 0) > 0.05);
  return Math.min(hi, Math.max(lo, p));
}

/**
 * With `spiralLit` (ADR 0130), the pitch a spiral of this bulge can have: real pitch angles fall
 * from about 26° to 10° from late to early types (Sd to Sa) and with central concentration, with a
 * scatter of about 7° within a type (Kennicutt 1981; Yu & Ho 2019, arXiv:1812.06010), and bars
 * loosen them a little (Yu & Ho 2019). The band is the type's mean ± about one scatter, so only a
 * pitch real spirals of that type do not have is moved. `bulge` stands for the type: about 0.3 is
 * an Sa, 0.2 an Sb, 0.1 an Sc and 0.05 or less an Sd.
 */
export function pitchBand(bulge: number, barred: boolean): [number, number] {
  const late = 1 - Math.min(1, Math.max(0, bulge) / 0.3);
  const bar = barred ? 3 : 0;
  return [5 + 10 * late + bar, 17 + 11 * late + bar];
}

// source: de Grijs 1998 (astro-ph/9804337); Kregel et al. 2002
export function discAspectOf(bulge: number): number {
  return Math.min(9.5, Math.max(4, 9.5 - 18 * Math.max(0, bulge)));
}

export function armStrengthOf(P: Pick<Params, 'armStrength' | 'discAuto'>): number {
  return P.discAuto > 0 ? Math.min(P.armStrength, 0.5) : P.armStrength;
}
