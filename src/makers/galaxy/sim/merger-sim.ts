import {
  MERGER_GAS_JITTER_KEY,
  MERGER_DT,
  MERGER_MAX_STEPS,
  MERGER_FUTURE_TIME,
  MERGER_F0,
  SAT_HALO_EXCESS,
  MINOR_RATIO,
  SHEET_NR,
  SHEET_NPHI,
  GAS_NR,
  GAS_NPHI,
  GAS_COLL_EVERY,
  HASH_GRID_N,
  HASH_GRID_SPAN,
  MERGER_DEFAULT_MTIME,
  MERGER_MAX_MTIME,
  MERGER_SFR_ENHANCEMENT_CAP,
  GAS_DEPLETION_TIME_MYR,
  MAX_CACHE,
  SHOCK_RATE_SCALE,
} from '../../../engine/config';
export {
  MERGER_DEFAULT_MTIME,
  MERGER_MAX_MTIME,
  MERGER_SFR_ENHANCEMENT_CAP,
  GAS_DEPLETION_TIME_MYR,
} from '../../../engine/config';
import { randF32 } from '../../../core/rng';
import { STREAM_PHOTO_VARIATION } from '../../../core/streams';
import type { MergerGalaxyType, ProceduralGalaxyParams } from '../types';

export interface MergerGalFrame {
  type: MergerGalaxyType;
  mass: number;
  bulgeFrac: number;
  aBulge: number;
  aDisc: number;
  bDisc: number;
  mHalo: number;
  aHalo: number;
  soft: number;
  rd: number;
  rmax: number;
  arms: number;
  bar: boolean;
  spinDeg: number;
  nodeDeg: number;
  cosSpinOrbit: number;
  n: [number, number, number];
  e1: [number, number, number];
  e2: [number, number, number];
}

/**
 * Per-progenitor inputs read from the scene parameters. The dynamics and the `GalaxySpec` adaptor
 * (`makers/galaxy/scene/galaxy-spec.ts`) both read them from here, so the two can never disagree about which
 * galaxy is an elliptical, how many arms it has, or its mass.
 */
export interface MergerProgenitorInputs {
  type: MergerGalaxyType;
  /** Stellar mass relative to the primary (primary = 1). */
  mass: number;
  arms: number;
  /** Bar strength in [0, 1] handed to the component emitter. */
  bar: number;
}

/**
 * Forward flow map of one disc progenitor at the evaluated time.
 *
 * The lattice is cold and regular: node (ir, ip) starts on a circular orbit of radius `rInit[ir]` at
 * label azimuth 2 pi ip / nPhi in the disc basis (e1, e2, n). Each ring is integrated twice with the
 * same integrator, once with the companion and once in the progenitor's potential alone, and `disp`
 * is the difference of the two positions relative to the progenitor's own core. A canonical point at
 * present azimuth theta on ring ir therefore has label azimuth theta - refPhase[ir]. Zero companion mass
 * gives disp = 0, so the map is the identity up to round-off (RENDERER_ARCHITECTURE.md, "Reference state").
 */
export interface MergerFlowLattice {
  gal: 0 | 1;
  nR: number;
  nPhi: number;
  /** Unperturbed ring radius at the evaluated time (sim units, increasing). */
  refR: Float64Array;
  /** Unperturbed ring phase advance since the start of the integration (rad, unwrapped). */
  refPhase: Float64Array;
  /** Unperturbed out-of-plane offset along n (sim units; zero to round-off for a cold disc). */
  refZ: Float64Array;
  /** Perturbed minus unperturbed position per node (sim units, nR * nPhi * 3). */
  disp: Float32Array;
  /** Current distance from the progenitor's core over the initial radius, per node. */
  stretch: Float32Array;
  /**
   * Material phase advance per ring (rad): the part of the ring's unperturbed rotation since the
   * tidal onset during which the ring moved as material rather than as a pattern. A canonical point
   * at azimuth theta is the material element with label azimuth theta + psi - refPhase. Zero for an
   * unperturbed disc (pattern transport: the canonical image stays put); equal to the rotation since
   * onset for a torn ring (material transport: each source rides one tracer, so tails do not slide
   * along themselves as time advances).
   */
  psi: Float64Array;
  /**
   * Relaxation per node in [0, 1]: how far the material has phase-mixed into the remnant after the
   * nuclei coalesced (bound material, over ~1.5 local orbital periods). Monotone in time. Relaxed
   * stars belong to the remnant spheroid, relaxed gas to its settled disc (`TidalMap`).
   */
  relax?: Float32Array;
}

export interface EvaluatedMergerState {
  /** Framed world-space cores (h_R units of the scene). */
  core0: [number, number, number];
  core1: [number, number, number];
  /** Cores in simulation coordinates (unframed). */
  coreSim: [[number, number, number], [number, number, number]];
  /** Exact unframed centre-of-mass `(M0*c0 + M1*c1)/(M0 + M1)` in simulation coordinates. */
  unframedBarycentre: [number, number, number];
  /** Unit orbital angular momentum vector `L_orb`. */
  orbitNormal: [number, number, number];
  sep: number;
  unframedSep: number;
  /** world = (sim - frameCentre) * scaleFactor. */
  scaleFactor: number;
  frameCentre: [number, number, number];
  gals: [MergerGalFrame, MergerGalFrame];
  /** Flow map per galaxy index; null for ellipticals (hot, moved rigidly). */
  flows: [MergerFlowLattice | null, MergerFlowLattice | null];
  /** Jacobi radius per galaxy (sim units). */
  jacobiR: [number, number];
  /**
   * Galaxy-wide star-formation enhancement from the sticky-gas shock dissipation, bounded to
   * [1, 3.5] (Ellison 2008/2013 galaxy-wide cap). 1 before the first strong interaction.
   */
  sfrEnhancement: number;
  /** Raw shock dissipation rate the enhancement is derived from (diagnostic, unbounded). */
  shockDissipation: number;
  /**
   * Gas left relative to an isolated twin of the same progenitors: exp(-integral (E - 1) dt / t_dep).
   * The burst converts this gas into stars; it never returns, so the burst decays with it.
   */
  gasFraction: number;
  /**
   * Star-formation rate relative to the isolated twin: E(t) * gasFraction (Kennicutt-Schmidt with a
   * merger-shortened depletion time). Scales the young populations' light; old light is untouched.
   */
  starburstGain: number;
  /** Simulation time since the first pericentre (negative before it; -Infinity if none yet). */
  timeSincePericentre: number;
  /**
   * `timeSincePericentre` at the preset moment (mTime = 10), independent of mTime. The emitters'
   * clock is held here across the timeline (see `buildGalaxyScene`).
   */
  presetTimeSincePericentre: number;
  periRadii: number[];
  apoRadii: number[];
  /** Simulation time since the nuclei coalesced (negative before; -Infinity if they never do). */
  timeSinceCoalescence: number;
  /**
   * Unit direction (simulation frame) of the secondary's final radial plunge onto the primary.
   * Stars released on radial orbits along it phase-wrap into interleaved shells (Quinn 1984).
   */
  plungeAxis: [number, number, number];
  /** Circular speed of the coalesced remnant (both potentials about one centre) on `remnantR`. */
  remnantVc: Float64Array;
  /** Radii (simulation units, increasing) of `remnantVc`. */
  remnantR: Float64Array;
}

/**
 * Simulation time unit in Myr, fixed so the Antennae preset's first pericentre to coalescence
 * (3.84 units) matches Privon et al. (2013), 330 Myr. Other mass ratios and orbits inherit this unit;
 * the per-mass-ratio friction fit (Boylan-Kolchin 2008) is still open.
 */
export const MERGER_TIME_UNIT_MYR = 330 / 3.84;

/** Internal evaluation options (not scene parameters). */
export interface MergerEvalOptions {
  /**
   * Switch off every cross-galaxy force (core-core gravity and friction, companion tides, gas
   * collisions between galaxies). Each progenitor then evolves in its own potential, which is the
   * zero-companion-mass invariant: every flow map is the identity to round-off.
   */
  isolate?: boolean;
}

/**
 * Rings past the stellar disc's edge, each this much wider than the last: to
 * twice that edge, where the atomic gas has thinned to nothing. Half of it lies
 * past the edge, and a point past the last ring is moved as that ring is.
 */
export const SHEET_OUTER = 8;
const SHEET_OUTER_RATIO = 1.1;
interface GalSheetMeta {
  gal: 0 | 1;
  offset: number;
  nR: number;
  nPhi: number;
  /** Initial ring radius (sim units). */
  rInit: Float64Array;
  /** Index of this sheet's first ring in the reference-ring arrays. */
  refBase: number;
}

interface GalGasMeta {
  gal: 0 | 1;
  offset: number;
  nR: number;
  nPhi: number;
}

interface CachedMergerSim {
  nTracers: number;
  nStellar: number;
  sheetsMeta: GalSheetMeta[];
  nRefRings: number;
  nSnapsChosen: number;
  nSnapsFuture: number;
  coreSnaps: Float32Array;
  posSnaps: Float32Array;
  /** Reference rings per snapshot: (in-plane radius, unwrapped phase, offset along n). */
  refSnaps: Float64Array;
  shockSnaps: Float32Array;
  /** Gas left relative to an isolated twin, exp(-excess consumption), per snapshot. */
  gasSnaps: Float32Array;
  /** Material phase advance per snapshot and reference ring (rad); see `MergerFlowLattice.psi`. */
  psiSnaps: Float64Array;
  /** Relaxation per snapshot and stellar lattice node; see `MergerFlowLattice.relax`. */
  relaxSnaps: Float32Array;
  /** Snapshots integrated so far. Later ones are integrated on first use. */
  recorded: number;
  /**
   * Continue the integration until snapshot `snap` has been recorded, or (idle-time work) until
   * `budgetMs` has passed; integration resumes exactly where it stopped.
   */
  advanceTo: (snap: number, budgetMs?: number) => void;
  /** Integration step of each snapshot. */
  snapSteps: Int32Array;
  /** Step of the first pericentre (> last step if none). */
  firstPeriStep: number;
  gals: [MergerGalFrame, MergerGalFrame];
  orbitNormal: [number, number, number];
  frameCentre: [number, number, number];
  frameScale: number;
  periRadii: number[];
  apoRadii: number[];
  /** Step at which the nuclei coalesced (> last step if never). */
  coalescedStep: number;
  /** Complete core track, 6 floats per integration step (known before any tracer is integrated). */
  coreTrack: Float32Array;
  plungeAxis: [number, number, number];
  remnantR: Float64Array;
  remnantVc: Float64Array;
}

const SIM_CACHE = new Map<string, CachedMergerSim>();

/** 90th-percentile ring stretch over which a ring turns from pattern to material transport. */
const RING_MATERIAL_ONSET = [1.2, 1.6] as const;
/** Nuclei closer than this many summed disc scale lengths have coalesced. */
const COALESCED_SEP_RD = 0.3;
/** Local orbital periods over which bound material phase-mixes after coalescence. */
const RELAX_PERIODS = 1.0;
/** Bound material lies within these many disc scale lengths of the remnant (relaxation fades out). */
const RELAX_BOUND_RD = [4.0, 8.0] as const;

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(Math.max(x, lo), hi);
}

/**
 * Construct galaxy disc basis `(e1, e2, n)` directly inside the orbital angular-momentum frame
 * `(i_orb, j_orb, L_orb)` so `dot(n, L_orb) === cos(spinDeg)` deterministically across ALL seeds!
 */
function discFrameInOrbitBasis(
  spinDeg: number,
  nodeDeg: number,
  iOrb: [number, number, number],
  jOrb: [number, number, number],
  lOrb: [number, number, number],
): {
  n: [number, number, number];
  e1: [number, number, number];
  e2: [number, number, number];
} {
  const s = (spinDeg * Math.PI) / 180;
  const om = (nodeDeg * Math.PI) / 180;
  const cs = Math.cos(s);
  const ss = Math.sin(s);
  const co = Math.cos(om);
  const so = Math.sin(om);

  // Line of nodes unit vector `e1` in the orbital plane:
  const e1: [number, number, number] = [
    co * iOrb[0] + so * jOrb[0],
    co * iOrb[1] + so * jOrb[1],
    co * iOrb[2] + so * jOrb[2],
  ];
  // Perpendicular vector `p_orb = L_orb x e1` in the orbital plane:
  const px = -so * iOrb[0] + co * jOrb[0];
  const py = -so * iOrb[1] + co * jOrb[1];
  const pz = -so * iOrb[2] + co * jOrb[2];

  // Tilt spin axis `n` away from `L_orb` by `spinDeg` around `e1`:
  let nx = cs * lOrb[0] + ss * px;
  let ny = cs * lOrb[1] + ss * py;
  let nz = cs * lOrb[2] + ss * pz;
  const nl = Math.max(Math.hypot(nx, ny, nz), 1e-8);
  nx /= nl;
  ny /= nl;
  nz /= nl;

  // Right-handed in-disc axis `e2 = n x e1` (so prograde `spinDeg = 0` rotates in the same sense as orbit!):
  let e2x = ny * e1[2] - nz * e1[1];
  let e2y = nz * e1[0] - nx * e1[2];
  let e2z = nx * e1[1] - ny * e1[0];
  const l2 = Math.max(Math.hypot(e2x, e2y, e2z), 1e-8);
  e2x /= l2;
  e2y /= l2;
  e2z /= l2;

  return {
    n: [nx, ny, nz],
    e1,
    e2: [e2x, e2y, e2z],
  };
}

/**
 * Evaluate exact 3-component analytical gravitational acceleration `-grad Phi_g(x - c_g)`
 * (Plummer-Hernquist bulge + 3D flattened Miyamoto-Nagai disc + truncated finite-mass Hernquist DM halo).
 */
export function accelFromGalaxy3D(
  g: MergerGalFrame,
  dx: number,
  dy: number,
  dz: number,
  haloShare: number,
  out: [number, number, number],
): void {
  const r2 = dx * dx + dy * dy + dz * dz;
  // 1. Bulge / spheroid component
  const mBulge = g.mass * g.bulgeFrac;
  const qb = r2 + g.aBulge * g.aBulge;
  const invQb = mBulge / (qb * Math.sqrt(qb));
  let ax = -dx * invQb;
  let ay = -dy * invQb;
  let az = -dz * invQb;

  // 2. Flattened 3D Miyamoto-Nagai (1975) disc component (exact vertical restoring force `-dPhi/dz'`)
  const mDisc = g.mass * (1.0 - g.bulgeFrac);
  if (mDisc > 1e-5) {
    const zPrime = dx * g.n[0] + dy * g.n[1] + dz * g.n[2];
    const rx = dx - zPrime * g.n[0];
    const ry = dy - zPrime * g.n[1];
    const rz = dz - zPrime * g.n[2];
    const R2 = rx * rx + ry * ry + rz * rz;
    const zeta = Math.sqrt(zPrime * zPrime + g.bDisc * g.bDisc);
    const bigA = g.aDisc + zeta;
    const denom = R2 + bigA * bigA;
    const invD = mDisc / (denom * Math.sqrt(denom));
    const zFac = (bigA / Math.max(zeta, 1e-5)) * zPrime;
    ax -= invD * (rx + zFac * g.n[0]);
    ay -= invD * (ry + zFac * g.n[1]);
    az -= invD * (rz + zFac * g.n[2]);
  }

  // 3. Finite-mass Hernquist (1990) dark-matter halo: `Phi_h = -M_h / (r + a_h)` -> `F ~ -M_h / r^2` at large r
  const mHaloEff = g.mHalo * haloShare;
  if (mHaloEff > 1e-5) {
    const rEff = Math.sqrt(r2 + g.soft * g.soft * 0.25);
    const rPlusA = rEff + g.aHalo;
    const invH = mHaloEff / (rEff * rPlusA * rPlusA);
    ax -= dx * invH;
    ay -= dy * invH;
    az -= dz * invH;
  }

  out[0] = ax;
  out[1] = ay;
  out[2] = az;
}

/** Exact midplane circular speed `v_c(R) = sqrt(R * |a_R(R, z'=0)|)` matching `accelFromGalaxy3D` to machine precision. */
export function circularSpeed3D(g: MergerGalFrame, r: number, haloShare = 1.0): number {
  const rSafe = Math.max(r, 0.015);
  const dx = rSafe * g.e1[0];
  const dy = rSafe * g.e1[1];
  const dz = rSafe * g.e1[2];
  const acc: [number, number, number] = [0, 0, 0];
  accelFromGalaxy3D(g, dx, dy, dz, haloShare, acc);
  const aRad = -(acc[0] * g.e1[0] + acc[1] * g.e1[1] + acc[2] * g.e1[2]);
  return Math.sqrt(Math.max(rSafe * aRad, 1e-6));
}

/** Local Hernquist dark-halo + baryon density `rho(r)` for Chandrasekhar (1943) dynamical friction. */
function localHaloBaryonDensity(g: MergerGalFrame, r: number, haloShare: number): number {
  const rs = Math.sqrt(r * r + g.soft * g.soft);
  const ah = g.aHalo;
  const ab = Math.max(g.aDisc, g.aBulge);
  const rhoHalo = ((g.mHalo * haloShare) * ah) / (2.0 * Math.PI * rs * Math.pow(rs + ah, 3));
  const rhoBar = (g.mass * ab) / (2.0 * Math.PI * rs * Math.pow(rs + ab, 3));
  return rhoHalo + rhoBar;
}

function erfApprox(x: number): number {
  const s = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1.0 / (1.0 + 0.3275911 * ax);
  const y =
    1.0 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t) *
      Math.exp(-ax * ax);
  return s * y;
}

export function isDynamicalMergerEnabled(p: ProceduralGalaxyParams): boolean {
  return Boolean(p.mergerActive);
}

/** Progenitor types, masses, arms and bars for a merger scene (single authority; see the interface). */
export function mergerProgenitorInputs(
  p: ProceduralGalaxyParams,
): [MergerProgenitorInputs, MergerProgenitorInputs] {
  const q = clamp(p.mergerMassRatio ?? 0.75, 0.08, 1.0);
  const ty1: MergerGalaxyType = p.mType1 ?? (p.bulge > 0.8 && p.arms === 0 ? 'elliptical' : 'spiral');
  const ty2: MergerGalaxyType = p.mType2 ?? ty1;
  return [
    {
      type: ty1,
      mass: 1.0,
      arms: Math.max(0, Math.round(p.mArms1 ?? (ty1 === 'spiral' ? p.arms : 0))),
      bar: clamp(p.mBar1 ?? p.bar, 0.0, 1.0),
    },
    {
      type: ty2,
      mass: q,
      arms: Math.max(0, Math.round(p.mArms2 ?? (ty2 === 'spiral' ? p.arms : 0))),
      bar: clamp(p.mBar2 ?? 0, 0.0, 1.0),
    },
  ];
}

function buildMergerSim(p: ProceduralGalaxyParams, opts: MergerEvalOptions = {}): CachedMergerSim {
  const isolate = opts.isolate === true;
  const [in1, in2] = mergerProgenitorInputs(p);
  const q = in2.mass;
  const rp = clamp(p.mPeri ?? 0.95, 0.32, 3.2);
  const mStage = clamp(p.mStage ?? 2.4, -2.5, 16.0);
  const spin1 = p.mSpin1 ?? 25;
  const spin2 = p.mSpin2 ?? 55;
  const node1 = p.mNode1Deg ?? -28;
  const node2 = p.mNode2Deg ?? 152;
  const tiltDeg = p.mTilt ?? 22;
  const mEcc = clamp(p.mEcc ?? 1.0, 0.55, 1.45);
  const mFric = clamp(p.mFriction ?? 0.45, 0.0, 1.5);
  const ty1 = in1.type;
  const ty2 = in2.type;
  const arms1 = in1.arms;
  const arms2 = in2.arms;
  const bar1 = in1.bar > 0.35;
  const bar2 = in2.bar > 0.35;
  const bulgeParam = clamp(p.bulge ?? 0.24, 0.02, 0.95);

  // Cache the inputs actually used by the simulation. Quantizing the key
  // alone can return a different trajectory depending on evaluation order.
  // The seed is not an input: the lattice is cold and regular, so nothing is drawn at random.
  const cacheKey = JSON.stringify([
    isolate ? 1 : 0,
    q,
    rp,
    mStage,
    spin1,
    spin2,
    node1,
    node2,
    tiltDeg,
    mEcc,
    mFric,
    ty1,
    ty2,
    arms1,
    arms2,
    bar1 ? 1 : 0,
    bar2 ? 1 : 0,
    bulgeParam,
  ]);
  const hit = SIM_CACHE.get(cacheKey);
  if (hit) {
    SIM_CACHE.delete(cacheKey);
    SIM_CACHE.set(cacheKey, hit);
    return hit;
  }

  // 1. Orbital plane basis `(iOrb, jOrb, lOrb)` rotated by `tiltDeg` around world X-axis:
  const tl = (tiltDeg * Math.PI) / 180;
  const ctl = Math.cos(tl);
  const stl = Math.sin(tl);
  const iOrb: [number, number, number] = [1.0, 0.0, 0.0];
  const jOrb: [number, number, number] = [0.0, ctl, stl];
  const lOrb: [number, number, number] = [0.0, -stl, ctl];

  // 2. Build Self-Consistent 3-Component Galaxy Frames (Bulge + 3D Miyamoto-Nagai Disc + Hernquist DM Halo)
  const makeGalFrame = (gIdx: 0 | 1): MergerGalFrame => {
    const M = gIdx === 0 ? 1.0 : q;
    const ty = gIdx === 0 ? ty1 : ty2;
    const spDeg = gIdx === 0 ? spin1 : spin2;
    const ndDeg = gIdx === 0 ? node1 : node2;
    const fr = discFrameInOrbitBasis(spDeg, ndDeg, iOrb, jOrb, lOrb);
    const cosSpin =
      fr.n[0] * lOrb[0] + fr.n[1] * lOrb[1] + fr.n[2] * lOrb[2];
    // Shen et al. (2003) / IllustrisTNG observed size-mass scaling `R_d ~ M^0.33` (satellites have lower surface density
    // `Sigma ~ M / R_d^2 ~ M^0.34` and realistic Roche/Jacobi tidal stripping susceptibility!):
    const sizeScale = Math.pow(M, 0.33);
    const rd = 0.37 * sizeScale;
    const bulgeFrac =
      ty === 'elliptical'
        ? 0.92
        : ty === 'lenticular'
          ? 0.48
          : clamp(0.18 + 0.34 * bulgeParam, 0.16, 0.46);

    return {
      type: ty,
      mass: M,
      bulgeFrac,
      aBulge: (ty === 'elliptical' ? 0.44 : 0.21) * rd,
      aDisc: 0.78 * rd,
      bDisc: (ty === 'lenticular' ? 0.18 : 0.115) * rd,
      mHalo: 3.15 * M,
      aHalo: 2.85 * rd,
      soft: 0.15 * sizeScale,
      rd,
      rmax: 2.35 * sizeScale,
      arms: gIdx === 0 ? arms1 : arms2,
      bar: gIdx === 0 ? bar1 : bar2,
      spinDeg: spDeg,
      nodeDeg: ndDeg,
      cosSpinOrbit: cosSpin,
      n: fr.n,
      e1: fr.e1,
      e2: fr.e2,
    };
  };
  const gals: [MergerGalFrame, MergerGalFrame] = [makeGalFrame(0), makeGalFrame(1)];

  // 3. Exact Conservative Convolved Two-Halo Pair Potential `Psi_rel(r)` & `(E_rel, L_rel)` Initial Conditions
  //    Guarantees exact Newton-3rd-law symmetry (`M0*c0 + M1*c1 = 0`), exact target pericentre `r_min = rp` when
  //    `mFriction = 0`, and 100% gravitationally bound orbits for every mass ratio `q in [0.08, 1.0]` and `mEcc <= 1.05`!
  const mBulgePair = gals[0].mass * gals[0].bulgeFrac + gals[1].mass * gals[1].bulgeFrac;
  const aBulgePair = Math.hypot(gals[0].aBulge, gals[1].aBulge);
  const mDiscPair =
    gals[0].mass * (1.0 - gals[0].bulgeFrac) + gals[1].mass * (1.0 - gals[1].bulgeFrac);
  const aDiscPair = Math.hypot(
    gals[0].aDisc + gals[0].bDisc,
    gals[1].aDisc + gals[1].bDisc,
  );
  const mHaloPair = gals[0].mHalo + gals[1].mHalo;
  const aHaloPair = Math.hypot(gals[0].aHalo, gals[1].aHalo);
  const sHaloPair = 0.5 * Math.hypot(gals[0].soft, gals[1].soft);

  const pairPotential = (r: number): number => {
    const phiB = mBulgePair / Math.hypot(r, aBulgePair);
    const phiD = mDiscPair / Math.hypot(r, aDiscPair);
    const rEff = Math.hypot(r, sHaloPair);
    const phiH = mHaloPair / (rEff + aHaloPair);
    return phiB + phiD + phiH;
  };
  const pairRadialAccelMag = (r: number): number => {
    const qb = r * r + aBulgePair * aBulgePair;
    const qd = r * r + aDiscPair * aDiscPair;
    const rEff = Math.hypot(r, sHaloPair);
    const rPlusA = rEff + aHaloPair;
    return (
      r *
      (mBulgePair / (qb * Math.sqrt(qb)) +
        mDiscPair / (qd * Math.sqrt(qd)) +
        mHaloPair / (rEff * rPlusA * rPlusA))
    );
  };

  const vc2Peri = rp * pairRadialAccelMag(rp);
  const vEsc2Peri = 2.0 * pairPotential(rp);
  // Map `mEcc in [0.55, 1.45]` smoothly: `mEcc <= 1.05` is strictly bound (`E_rel < 0`), `mEcc > 1.25` is hyperbolic:
  const fEcc =
    mEcc <= 1.05
      ? clamp(0.16 + 0.54 * Math.pow((mEcc - 0.5) / 0.55, 1.35), 0.14, 0.72)
      : clamp(0.72 + 0.65 * (mEcc - 1.05), 0.72, 1.15);
  const vp2 = vc2Peri + fEcc * Math.max(vEsc2Peri - vc2Peri, 0.0);
  const vp = Math.sqrt(Math.max(vp2, 1e-6));
  const hOrb = rp * vp;
  const eRel = 0.5 * vp2 - pairPotential(rp);

  // Solve free turning-point apocentre `r_apo` (when bound) so initial radius `rr0` is strictly inside `[1.8*rp, 0.86*r_apo]`:
  let rr0Target = (2.0 * rp) / (1.0 + Math.cos(MERGER_F0));
  if (eRel < -1e-5) {
    let lo = rp * 1.05;
    let hi = Math.max(rr0Target * 2.5, 24.0);
    for (let it = 0; it < 28; it++) {
      const mid = 0.5 * (lo + hi);
      const vRad2Mid = 2.0 * (eRel + pairPotential(mid)) - (hOrb * hOrb) / (mid * mid);
      if (vRad2Mid > 0.0) lo = mid;
      else hi = mid;
    }
    rr0Target = Math.min(rr0Target, Math.max(rp * 1.75, 0.86 * lo));
  }
  const rr0 = rr0Target;
  const vTot2Init = Math.max(2.0 * (eRel + pairPotential(rr0)), (hOrb * hOrb) / (rr0 * rr0) * 1.04);
  const vtInit = hOrb / rr0;
  const vrInit = -Math.sqrt(Math.max(vTot2Init - vtInit * vtInit, 1e-6));

  const ox = rr0 * Math.cos(MERGER_F0);
  const oy = rr0 * Math.sin(MERGER_F0);
  // Note: `MERGER_F0 < 0` on inbound branch; radial unit vector `(cos F0, sin F0)`, tangential `(-sin F0, cos F0)` (CCW `+L_orb`):
  const ovx = vrInit * Math.cos(MERGER_F0) - vtInit * Math.sin(MERGER_F0);
  const ovy = vrInit * Math.sin(MERGER_F0) + vtInit * Math.cos(MERGER_F0);
  // Calibrated infall time `t0` from `rr0` to 1st pericentre `rp`:
  const vRadAvg = Math.max(0.58 * Math.abs(vrInit) + 0.32 * vp, 0.25);
  const t0 = (rr0 - rp) / vRadAvg;

  const MtBary = gals[0].mass + gals[1].mass;
  const muPair = (gals[0].mass * gals[1].mass) / MtBary;
  const w0 = -gals[1].mass / MtBary;
  const w1 = gals[0].mass / MtBary;

  // Place initial core state in the tilted orbital plane (`x*iOrb + y*jOrb`) with exact zero total momentum:
  const c0 = [
    w0 * (ox * iOrb[0] + oy * jOrb[0]),
    w0 * (ox * iOrb[1] + oy * jOrb[1]),
    w0 * (ox * iOrb[2] + oy * jOrb[2]),
    w0 * (ovx * iOrb[0] + ovy * jOrb[0]),
    w0 * (ovx * iOrb[1] + ovy * jOrb[1]),
    w0 * (ovx * iOrb[2] + ovy * jOrb[2]),
  ];
  const c1 = [
    w1 * (ox * iOrb[0] + oy * jOrb[0]),
    w1 * (ox * iOrb[1] + oy * jOrb[1]),
    w1 * (ox * iOrb[2] + oy * jOrb[2]),
    w1 * (ovx * iOrb[0] + ovy * jOrb[0]),
    w1 * (ovx * iOrb[1] + ovy * jOrb[1]),
    w1 * (ovx * iOrb[2] + ovy * jOrb[2]),
  ];
  const c0Init = c0.slice();
  const c1Init = c1.slice();

  const stepsChosen = clamp(Math.ceil((mStage + t0) / MERGER_DT), 12, MERGER_MAX_STEPS - 280);
  const stepsFuture = Math.min(Math.ceil(MERGER_FUTURE_TIME / MERGER_DT), MERGER_MAX_STEPS - stepsChosen);
  const totalSteps = stepsChosen + stepsFuture;

  const coreTrackPos = new Float32Array((totalSteps + 1) * 6);
  const coreTrackAcc = new Float32Array((totalSteps + 1) * 6);
  const satHaloShare = new Float32Array(totalSteps + 1);
  let curSatShare = 1.0;
  let nPeri = 0;
  let firstPeriStep = totalSteps + 1;
  const periRadii: number[] = [];
  const apoRadii: number[] = [];
  let prevSep2 = Infinity;
  let prevSep1 = Math.hypot(c1[0]! - c0[0]!, c1[1]! - c0[1]!, c1[2]! - c0[2]!);

  const writeCorePos = (k: number): void => {
    const o = k * 6;
    coreTrackPos[o + 0] = c0[0]!;
    coreTrackPos[o + 1] = c0[1]!;
    coreTrackPos[o + 2] = c0[2]!;
    coreTrackPos[o + 3] = c1[0]!;
    coreTrackPos[o + 4] = c1[1]!;
    coreTrackPos[o + 5] = c1[2]!;
    satHaloShare[k] = curSatShare;
  };

  /**
   * Momentum-conserving (`M0 * dv0 + M1 * dv1 === 0`) convolved 3-component core-core gravity
   * + Chandrasekhar (1943) dynamical friction against overlapping dark-matter & baryonic halos!
   */
  const kickCores = (stepK: number, dtStep: number): void => {
    // Isolated reference: no core-core gravity or friction, so each core drifts uniformly.
    if (isolate) return;
    const dx = c1[0]! - c0[0]!;
    const dy = c1[1]! - c0[1]!;
    const dz = c1[2]! - c0[2]!;
    const r = Math.hypot(dx, dy, dz);
    const invR = r > 1e-7 ? 1.0 / r : 0.0;
    const fRad = -muPair * pairRadialAccelMag(r) * invR;

    // Exact Newton-3rd-law conservative pair force `F_1 = -F_0` (`M_0*c_0 + M_1*c_1` conserved to <1e-7!):
    let fx1 = fRad * dx;
    let fy1 = fRad * dy;
    let fz1 = fRad * dz;

    if (mFric > 1e-5) {
      const dvx = c1[3]! - c0[3]!;
      const dvy = c1[4]! - c0[4]!;
      const dvz = c1[5]! - c0[5]!;
      const vRel2 = dvx * dvx + dvy * dvy + dvz * dvz;
      const vRel = Math.sqrt(vRel2);
      if (vRel > 1e-6) {
        const rho0 = localHaloBaryonDensity(gals[0], r, 1.0);
        const rho1 = localHaloBaryonDensity(gals[1], r, curSatShare);
        const vc0 = circularSpeed3D(gals[0], Math.max(r, 0.2));
        const vc1 = circularSpeed3D(gals[1], Math.max(r, 0.2), curSatShare);
        const sigEff = Math.max(0.7071 * Math.hypot(vc0, vc1) * 0.75, 0.22);
        const xMax = vRel / (1.41421356 * sigEff);
        const fChand = Math.max(
          erfApprox(xMax) - 1.12837917 * xMax * Math.exp(-xMax * xMax),
          0.02,
        );
        const lnLambda = Math.log(1.0 + r / Math.max(0.30 * gals[0].rd, 0.08));
        // Calibrated Chandrasekhar dynamical friction (`4*pi*G^2`, G=1 in sim units):
        // gently brakes 1st apocentre (`r_apo,2 ~ 0.42 r_apo,1`) while preserving crisp 1st-pericentre spin-orbit tails!
        const mEff1 = gals[1].mass * (1.0 + 0.55 * curSatShare);
        const mEff0 = gals[0].mass * 1.55;
        const dragCoeff =
          4.0 *
          Math.PI *
          mFric *
          0.38 *
          lnLambda *
          (mEff1 * mEff1 * rho0 + mEff0 * mEff0 * rho1 * (q * q)) *
          (fChand / Math.pow(vRel2 + 0.28, 1.5));
        // Add sub-core gaseous/stellar violent-relaxation damping ONLY after 1st pericentre when nuclei overlap (`r < 0.42 r_d`)
        const coreMergeDamp =
          nPeri >= 1 && r < 0.42 * gals[0].rd
            ? mFric * 1.45 * gals[1].mass * (1.0 - r / (0.42 * gals[0].rd))
            : 0.0;
        const totDrag = Math.min(dragCoeff + coreMergeDamp, (0.65 * gals[1].mass) / Math.max(dtStep, 1e-4));
        fx1 -= totDrag * dvx;
        fy1 -= totDrag * dvy;
        fz1 -= totDrag * dvz;
      }
    }

    const invM0 = 1.0 / gals[0].mass;
    const invM1 = 1.0 / gals[1].mass;
    const ao = stepK * 6;
    coreTrackAcc[ao + 0] = -fx1 * invM0;
    coreTrackAcc[ao + 1] = -fy1 * invM0;
    coreTrackAcc[ao + 2] = -fz1 * invM0;
    coreTrackAcc[ao + 3] = fx1 * invM1;
    coreTrackAcc[ao + 4] = fy1 * invM1;
    coreTrackAcc[ao + 5] = fz1 * invM1;
    c0[3]! -= fx1 * invM0 * dtStep;
    c0[4]! -= fy1 * invM0 * dtStep;
    c0[5]! -= fz1 * invM0 * dtStep;
    c1[3]! += fx1 * invM1 * dtStep;
    c1[4]! += fy1 * invM1 * dtStep;
    c1[5]! += fz1 * invM1 * dtStep;
  };

  writeCorePos(0);
  kickCores(0, MERGER_DT * 0.5);
  for (let st = 0; st < totalSteps; st++) {
    c0[0]! += c0[3]! * MERGER_DT;
    c0[1]! += c0[4]! * MERGER_DT;
    c0[2]! += c0[5]! * MERGER_DT;
    c1[0]! += c1[3]! * MERGER_DT;
    c1[1]! += c1[4]! * MERGER_DT;
    c1[2]! += c1[5]! * MERGER_DT;

    const curSep = Math.hypot(c1[0]! - c0[0]!, c1[1]! - c0[1]!, c1[2]! - c0[2]!);
    if (!isolate && st >= 2 && prevSep1 > 0.12) {
      if (prevSep1 < prevSep2 && prevSep1 <= curSep) {
        if (nPeri === 0) firstPeriStep = st;
        nPeri++;
        periRadii.push(prevSep1);
        curSatShare =
          q < MINOR_RATIO
            ? (1.0 + SAT_HALO_EXCESS * Math.pow(0.45, nPeri)) / (1.0 + SAT_HALO_EXCESS)
            : Math.max(0.45, Math.pow(0.76, nPeri));
      } else if (prevSep1 > prevSep2 && prevSep1 >= curSep && nPeri >= 1) {
        apoRadii.push(prevSep1);
      }
    }
    prevSep2 = prevSep1;
    prevSep1 = curSep;

    writeCorePos(st + 1);
    kickCores(st + 1, st === totalSteps - 1 ? MERGER_DT * 0.5 : MERGER_DT);
  }

  // 4. Cold regular flow lattices (one per disc progenitor) plus structured collisional gas rings.
  //    The lattice carries only the deformation map, never density, so it has no jitter and no
  //    azimuthal concentration: either would give J != I with no companion present.
  const sheetsMeta: GalSheetMeta[] = [];
  const gasMeta: GalGasMeta[] = [];
  let cursor = 0;
  let refCursor = 0;

  for (let gIdx = 0 as 0 | 1; gIdx <= 1; gIdx = (gIdx + 1) as 0 | 1) {
    const G = gals[gIdx];
    if (G.type !== 'elliptical') {
      sheetsMeta.push({
        gal: gIdx,
        offset: cursor,
        nR: SHEET_NR + SHEET_OUTER,
        nPhi: SHEET_NPHI,
        rInit: new Float64Array(SHEET_NR + SHEET_OUTER),
        refBase: refCursor,
      });
      cursor += (SHEET_NR + SHEET_OUTER) * SHEET_NPHI;
      refCursor += SHEET_NR + SHEET_OUTER;
    }
  }
  const nStellar = cursor;
  const nRefRings = refCursor;

  for (let gIdx = 0 as 0 | 1; gIdx <= 1; gIdx = (gIdx + 1) as 0 | 1) {
    const G = gals[gIdx];
    if (G.type === 'spiral') {
      gasMeta.push({ gal: gIdx, offset: cursor, nR: GAS_NR, nPhi: GAS_NPHI });
      cursor += GAS_NR * GAS_NPHI;
    }
  }
  const nTracers = cursor;

  const xs = new Float32Array(nTracers * 3);
  const vs = new Float32Array(nTracers * 3);
  const galArr = new Uint8Array(nTracers);
  const roleArr = new Uint8Array(nTracers);

  // Reference rings: one particle per lattice ring, integrated relative to its own core in the
  // progenitor's potential alone. An axisymmetric potential rotates a cold ring rigidly, so one
  // particle gives the whole ring's unperturbed state.
  const refX = new Float64Array(nRefRings * 3);
  const refV = new Float64Array(nRefRings * 3);
  const refGal = new Uint8Array(nRefRings);
  const refPhase = new Float64Array(nRefRings);
  const refPrevAng = new Float64Array(nRefRings);

  for (const sm of sheetsMeta) {
    const G = gals[sm.gal];
    const cInit = sm.gal === 0 ? c0Init : c1Init;
    const rMin = 0.06 * G.rd;
    const rMax = G.rmax * 1.04;

    for (let ir = 0; ir < sm.nR; ir++) {
      // Non-linear radial spacing: fine resolution in the inner disc, reach into the outer tidal tails.
      const fr = Math.min(ir / (SHEET_NR - 1), 1);
      const R = (rMin + (rMax - rMin) * (0.34 * fr + 0.66 * Math.pow(fr, 1.55))) * SHEET_OUTER_RATIO ** Math.max(ir - SHEET_NR + 1, 0);
      const vc = circularSpeed3D(G, R, 1.0);
      sm.rInit[ir] = R;

      const k = sm.refBase + ir;
      refGal[k] = sm.gal;
      for (let a = 0; a < 3; a++) {
        refX[k * 3 + a] = R * G.e1[a]!;
        refV[k * 3 + a] = vc * G.e2[a]!;
      }

      for (let ip = 0; ip < sm.nPhi; ip++) {
        const idx = sm.offset + ir * sm.nPhi + ip;
        const o = idx * 3;
        const th = (2.0 * Math.PI * ip) / sm.nPhi;
        const ct = Math.cos(th);
        const st = Math.sin(th);
        for (let a = 0; a < 3; a++) {
          const radDir = ct * G.e1[a]! + st * G.e2[a]!;
          const tanDir = -st * G.e1[a]! + ct * G.e2[a]!;
          xs[o + a] = cInit[a]! + R * radDir;
          vs[o + a] = cInit[3 + a]! + vc * tanDir;
        }
        galArr[idx] = sm.gal;
        roleArr[idx] = 1;
      }
    }
  }

  // Structured collisional dissipative gas rings (`role = 3`). They feed only the shock measure.
  for (const gm of gasMeta) {
    const G = gals[gm.gal];
    const cInit = gm.gal === 0 ? c0Init : c1Init;
    const rMinG = 0.08 * G.rd;
    const rMaxG = G.rmax * 1.12; // Extended HI + molecular gas disc fuels gas-rich tidal tails & TDGs!

    for (let ir = 0; ir < gm.nR; ir++) {
      const fr = (ir + 0.35) / gm.nR;
      const R = rMinG + (rMaxG - rMinG) * (0.38 * fr + 0.62 * Math.pow(fr, 1.35));
      const vc = circularSpeed3D(G, R, 1.0);
      const thickG = 0.011 * Math.sqrt(G.mass);

      for (let ip = 0; ip < gm.nPhi; ip++) {
        const localIdx = ir * gm.nPhi + ip;
        const idx = gm.offset + localIdx;
        const o = idx * 3;
        const th = (2.0 * Math.PI * ip) / gm.nPhi;
        const ct = Math.cos(th);
        const st = Math.sin(th);
        // Fixed stream key: the dynamics do not depend on the scene seed.
        const zz = (randF32(MERGER_GAS_JITTER_KEY, STREAM_PHOTO_VARIATION, 12000 + idx - nStellar, 0) - 0.5) * 2.0 * thickG;

        for (let a = 0; a < 3; a++) {
          const radDir = ct * G.e1[a]! + st * G.e2[a]!;
          const tanDir = -st * G.e1[a]! + ct * G.e2[a]!;
          xs[o + a] = cInit[a]! + R * radDir + zz * G.n[a]!;
          vs[o + a] = cInit[3 + a]! + vc * tanDir;
        }
        galArr[idx] = gm.gal;
        roleArr[idx] = 3;
      }
    }
  }

  // 5. Snapshot Buffers & Fast Flat-Array 3D Spatial-Hash Collisional Gas + Tail Self-Gravity Integrator
  const nGasTotal = gasMeta.reduce((s, gm) => s + gm.nR * gm.nPhi, 0);
  const gasStart = nStellar;
  const gasShock = new Float32Array(Math.max(nGasTotal, 1));
  const gasDens = new Float32Array(Math.max(nGasTotal, 1));
  // Exponentially smoothed shock dissipation rate (unbounded; the bounded SFR enhancement is derived
  // from it at evaluation time).
  let curShockRate = 0.0;
  // Excess gas consumed by the burst over an isolated twin, in units of the reservoir.
  let excessGasConsumed = 0.0;

  const everyChosen = Math.max(1, Math.floor(stepsChosen / 46));
  const everyFuture = Math.max(1, Math.floor(stepsFuture / 34));
  const snapSteps: number[] = [0];
  for (let st = 1; st < stepsChosen; st++) {
    if (st % everyChosen === 0) snapSteps.push(st);
  }
  snapSteps.push(stepsChosen);
  const nSnapsChosen = snapSteps.length;
  for (let st = stepsChosen + 1; st < totalSteps; st++) {
    if ((st - stepsChosen) % everyFuture === 0) snapSteps.push(st);
  }
  snapSteps.push(totalSteps);
  const nSnapsTotal = snapSteps.length;
  const nSnapsFuture = nSnapsTotal - nSnapsChosen;

  const coreSnaps = new Float32Array(nSnapsTotal * 6);
  const posSnaps = new Float32Array(nSnapsTotal * nTracers * 3);
  const refSnaps = new Float64Array(nSnapsTotal * nRefRings * 3);
  const shockSnaps = new Float32Array(nSnapsTotal);
  const gasSnaps = new Float32Array(nSnapsTotal);
  const psiSnaps = new Float64Array(nSnapsTotal * nRefRings);
  const relaxSnaps = new Float32Array(nSnapsTotal * nStellar);
  const nodeRelax = new Float32Array(nStellar);
  // Coalescence from the complete core track; relaxation clocks start there.
  let coalescedStep = totalSteps + 1;
  if (!isolate) {
    const sepC = COALESCED_SEP_RD * (gals[0].rd + gals[1].rd);
    for (let k = 0; k <= totalSteps; k++) {
      const o = k * 6;
      if (Math.hypot(coreTrackPos[o + 3]! - coreTrackPos[o]!, coreTrackPos[o + 4]! - coreTrackPos[o + 1]!,
        coreTrackPos[o + 5]! - coreTrackPos[o + 2]!) < sepC) {
        coalescedStep = k;
        break;
      }
    }
  }
  // The secondary's final plunge: the separation direction when the cores were last a few summed
  // scale lengths apart before coalescing. Fixed per encounter, so shells never change axis.
  const plungeAxis: [number, number, number] = [1, 0, 0];
  {
    const sepAt = (k: number): number => {
      const o = k * 6;
      return Math.hypot(coreTrackPos[o + 3]! - coreTrackPos[o]!, coreTrackPos[o + 4]! - coreTrackPos[o + 1]!,
        coreTrackPos[o + 5]! - coreTrackPos[o + 2]!);
    };
    const sepP = 2.5 * (gals[0].rd + gals[1].rd);
    let kP = Math.min(coalescedStep, totalSteps);
    while (kP > 0 && sepAt(kP) < sepP) kP--;
    const o = kP * 6;
    const d = [coreTrackPos[o + 3]! - coreTrackPos[o]!, coreTrackPos[o + 4]! - coreTrackPos[o + 1]!,
      coreTrackPos[o + 5]! - coreTrackPos[o + 2]!];
    const l = Math.hypot(d[0]!, d[1]!, d[2]!);
    if (l > 1e-9) for (let a = 0; a < 3; a++) plungeAxis[a] = d[a]! / l;
  }
  // Circular speed of the remnant: both potentials about one centre, the satellite halo as stripped
  // by the end of the encounter.
  const remnantR = new Float64Array(40);
  const remnantVc = new Float64Array(40);
  for (let k = 0; k < 40; k++) {
    const r = 0.02 * Math.pow(30 / 0.02, k / 39);
    remnantR[k] = r;
    remnantVc[k] = Math.hypot(circularSpeed3D(gals[0], r, 1.0), circularSpeed3D(gals[1], r, satHaloShare[totalSteps]!));
  }
  // Local orbital period per lattice ring.
  const ringPeriod = sheetsMeta.map((sm) => Array.from(sm.rInit, (r) => (2 * Math.PI * r) / circularSpeed3D(gals[sm.gal], r, 1.0)));
  // Per reference ring: the material weight so far (monotone) and the phase at the last snapshot.
  const ringMaterial = new Float64Array(nRefRings);
  const ringPrevPhase = new Float64Array(nRefRings);
  const ringPsi = new Float64Array(nRefRings);
  const ringStretch = new Float64Array(SHEET_NPHI);

  // Zero-allocation 3D spatial hash for sticky-particle gas shocks & outer-tail TDG self-gravity
  const nCells = HASH_GRID_N * HASH_GRID_N * HASH_GRID_N;
  const cellHead = new Int32Array(nCells);
  const nextGas = new Int32Array(Math.max(nGasTotal, 1));
  const cellMass = new Float32Array(nCells);
  const cellComX = new Float32Array(nCells);
  const cellComY = new Float32Array(nCells);
  const cellComZ = new Float32Array(nCells);
  cellHead.fill(-1);
  const touched = new Int32Array(Math.max(nGasTotal, 1));
  let nTouched = 0;

  const runCollisionalGasAndTailSelfGravity = (stepK: number, dtColl: number): void => {
    if (nGasTotal <= 0) return;
    const co = stepK * 6;
    const c0x = coreTrackPos[co + 0]!, c0y = coreTrackPos[co + 1]!, c0z = coreTrackPos[co + 2]!;
    const c1x = coreTrackPos[co + 3]!, c1y = coreTrackPos[co + 4]!, c1z = coreTrackPos[co + 5]!;
    const pairSep = Math.hypot(c1x - c0x, c1y - c0y, c1z - c0z);
    // Causal tidal interaction gate: zero intra-disc shear dissipation during distant pre-pericentre infall!
    const tidalActive =
      !isolate && (stepK >= firstPeriStep || pairSep < 1.85 * (gals[0].rd + gals[1].rd) * 1.35);
    const midBx = 0.5 * (c0x + c1x);
    const midBy = 0.5 * (c0y + c1y);
    const midBz = 0.5 * (c0z + c1z);

    // Clear only the cells the previous pass filled (at most one per gas particle).
    for (let k = 0; k < nTouched; k++) {
      const cid = touched[k]!;
      cellHead[cid] = -1;
      cellMass[cid] = 0;
      cellComX[cid] = 0;
      cellComY[cid] = 0;
      cellComZ[cid] = 0;
    }
    nTouched = 0;

    const invCell = HASH_GRID_N / (2.0 * HASH_GRID_SPAN);
    const hColl = 0.22;
    const hColl2 = hColl * hColl;

    // Decay shock starburst tracer on ~35 Myr exponential cooling/OB-lifetime clock
    const decay = Math.exp(-dtColl / 0.88);
    for (let g = 0; g < nGasTotal; g++) {
      gasShock[g] = gasShock[g]! * decay;
      gasDens[g] = 1.0;

      const idx = gasStart + g;
      const o = idx * 3;
      const gx = Math.floor((xs[o]! - midBx + HASH_GRID_SPAN) * invCell);
      const gy = Math.floor((xs[o + 1]! - midBy + HASH_GRID_SPAN) * invCell);
      const gz = Math.floor((xs[o + 2]! - midBz + HASH_GRID_SPAN) * invCell);
      if (gx >= 0 && gx < HASH_GRID_N && gy >= 0 && gy < HASH_GRID_N && gz >= 0 && gz < HASH_GRID_N) {
        const cid = (gz * HASH_GRID_N + gy) * HASH_GRID_N + gx;
        if (cellHead[cid] === -1) touched[nTouched++] = cid;
        nextGas[g] = cellHead[cid]!;
        cellHead[cid] = g;
        const mG = galArr[idx] === 0 ? 1.0 : q;
        cellMass[cid] = cellMass[cid]! + mG;
        cellComX[cid] = cellComX[cid]! + mG * xs[o]!;
        cellComY[cid] = cellComY[cid]! + mG * xs[o + 1]!;
        cellComZ[cid] = cellComZ[cid]! + mG * xs[o + 2]!;
      } else {
        nextGas[g] = -1;
      }
    }

    let stepShockEnergy = 0.0;
    let nuclearGasCount = 0;

    // Pairwise momentum-conserving sticky-particle gas shock dissipation + local gas density + TDG self-gravity
    for (let g = 0; g < nGasTotal; g++) {
      const idxI = gasStart + g;
      const oi = idxI * 3;
      const xi = xs[oi]!, yi = xs[oi + 1]!, zi = xs[oi + 2]!;
      const galI = galArr[idxI]!;
      const mI = galI === 0 ? 1.0 : q;

      const dCoreI =
        galI === 0
          ? Math.hypot(xi - c0x, yi - c0y, zi - c0z)
          : Math.hypot(xi - c1x, yi - c1y, zi - c1z);
      if (dCoreI < 0.24 * gals[galI]!.rd) {
        nuclearGasCount++;
      }

      const gx = Math.floor((xi - midBx + HASH_GRID_SPAN) * invCell);
      const gy = Math.floor((yi - midBy + HASH_GRID_SPAN) * invCell);
      const gz = Math.floor((zi - midBz + HASH_GRID_SPAN) * invCell);
      if (gx < 1 || gx >= HASH_GRID_N - 1 || gy < 1 || gy >= HASH_GRID_N - 1 || gz < 1 || gz >= HASH_GRID_N - 1) {
        continue;
      }

      let localNeighbors = 0.0;
      let sgAx = 0.0, sgAy = 0.0, sgAz = 0.0;
      const isOuterTail = dCoreI > 1.35 * gals[galI]!.rd;

      for (let dz = -1; dz <= 1; dz++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const cid = ((gz + dz) * HASH_GRID_N + (gy + dy)) * HASH_GRID_N + (gx + dx);
            const cM = cellMass[cid]!;
            if (isOuterTail && cM > 2.5 * mI) {
              // Coarse-cell gas self-gravity condenses stretched prograde tidal tails into bound TDG knots!
              const cmx = cellComX[cid]! / cM - xi;
              const cmy = cellComY[cid]! / cM - yi;
              const cmz = cellComZ[cid]! / cM - zi;
              const d2c = cmx * cmx + cmy * cmy + cmz * cmz + 0.025;
              const fSg = (0.0042 * cM) / (d2c * Math.sqrt(d2c));
              sgAx += cmx * fSg;
              sgAy += cmy * fSg;
              sgAz += cmz * fSg;
            }

            let h = cellHead[cid]!;
            let guard = 0;
            while (h >= 0 && guard < 18) {
              guard++;
              if (h > g) {
                const idxJ = gasStart + h;
                const oj = idxJ * 3;
                const rx = xs[oj]! - xi;
                const ry = xs[oj + 1]! - yi;
                const rz = xs[oj + 2]! - zi;
                const r2 = rx * rx + ry * ry + rz * rz;
                if (r2 < hColl2 && r2 > 1e-8) {
                  const rDist = Math.sqrt(r2);
                  const wKern = 1.0 - rDist / hColl;
                  localNeighbors += wKern;
                  gasDens[h] = gasDens[h]! + wKern;

                  const ux = rx / rDist;
                  const uy = ry / rDist;
                  const uz = rz / rDist;
                  const dvx = vs[oj]! - vs[oi]!;
                  const dvy = vs[oj + 1]! - vs[oi + 1]!;
                  const dvz = vs[oj + 2]! - vs[oi + 2]!;
                  const vNorm = dvx * ux + dvy * uy + dvz * uz;

                  // Converging supersonic gas clouds (`vNorm < -v_sound`) shock & dissipate relative normal kinetic energy!
                  const galJ = galArr[idxJ]!;
                  const interGal = galI !== galJ;
                  if ((!interGal && !tidalActive) || (interGal && isolate)) {
                    h = nextGas[h]!;
                    continue;
                  }
                  const vSound = interGal ? 0.045 : 0.24;
                  if (vNorm < -vSound) {
                    const mJ = galJ === 0 ? 1.0 : q;
                    const invMtot = 1.0 / (mI + mJ);
                    const eta = (interGal ? 0.72 : 0.42) * wKern;
                    const dvDiss = eta * (vNorm + vSound); // negative
                    vs[oi]! += mJ * invMtot * dvDiss * ux;
                    vs[oi + 1]! += mJ * invMtot * dvDiss * uy;
                    vs[oi + 2]! += mJ * invMtot * dvDiss * uz;
                    vs[oj]! -= mI * invMtot * dvDiss * ux;
                    vs[oj + 1]! -= mI * invMtot * dvDiss * uy;
                    vs[oj + 2]! -= mI * invMtot * dvDiss * uz;

                    const eShock = 0.5 * (vNorm * vNorm) * wKern * (interGal ? 3.2 : 1.1);
                    gasShock[g] = gasShock[g]! + eShock;
                    gasShock[h] = gasShock[h]! + eShock;
                    stepShockEnergy += eShock;
                  }
                }
              }
              h = nextGas[h]!;
            }
          }
        }
      }

      gasDens[g] = gasDens[g]! + localNeighbors;
      if (isOuterTail) {
        vs[oi]! += sgAx * dtColl;
        vs[oi + 1]! += sgAy * dtColl;
        vs[oi + 2]! += sgAz * dtColl;
      }
    }

    // Dissipated shock energy per unit gas plus nuclear inflow, in the old 4.8 : 6.5 weighting but
    // without the 2.2 clamp that pinned every collision at the same (saturated) value.
    const meanShock = stepShockEnergy / Math.max(nGasTotal * 0.06, 1.0);
    const nucFrac = tidalActive ? nuclearGasCount / Math.max(nGasTotal, 1) : 0.0;
    const instRate = meanShock + 1.35 * Math.max(nucFrac - 0.065, 0.0);
    curShockRate = tidalActive ? curShockRate * 0.80 + instRate * 0.20 : 0.0;
    // The burst draws on a finite reservoir: an isolated twin turns its gas into stars on the
    // depletion time, a merger at enhancement E does so E times faster, so the excess is (E - 1).
    excessGasConsumed +=
      ((sfrEnhancementFromShock(curShockRate) - 1.0) * dtColl * MERGER_TIME_UNIT_MYR) / GAS_DEPLETION_TIME_MYR;
  };

  const recordSnap = (snapIdx: number, stepK: number): void => {
    const co = stepK * 6;
    coreSnaps.set(coreTrackPos.subarray(co, co + 6), snapIdx * 6);
    posSnaps.set(xs, snapIdx * nTracers * 3);
    const ro = snapIdx * nRefRings * 3;
    for (let k = 0; k < nRefRings; k++) {
      const G = gals[refGal[k]! as 0 | 1];
      const x = refX[k * 3]!, y = refX[k * 3 + 1]!, z = refX[k * 3 + 2]!;
      const a = x * G.e1[0] + y * G.e1[1] + z * G.e1[2];
      const b = x * G.e2[0] + y * G.e2[1] + z * G.e2[2];
      refSnaps[ro + k * 3 + 0] = Math.hypot(a, b);
      refSnaps[ro + k * 3 + 1] = refPhase[k]!;
      refSnaps[ro + k * 3 + 2] = x * G.n[0] + y * G.n[1] + z * G.n[2];
    }
    shockSnaps[snapIdx] = curShockRate;
    gasSnaps[snapIdx] = Math.exp(-excessGasConsumed);
    // A ring turns from pattern to material transport once part of it is torn off. The 90th
    // percentile of its stretch is the onset measure; the weight never falls back, because torn
    // material does not rejoin the density wave. The phase it accrues as material is psi.
    for (const sm of sheetsMeta) {
      const c = sm.gal === 0 ? 0 : 3;
      const cx = coreTrackPos[co + c]!, cy = coreTrackPos[co + c + 1]!, cz = coreTrackPos[co + c + 2]!;
      for (let ir = 0; ir < sm.nR; ir++) {
        const k = sm.refBase + ir;
        for (let ip = 0; ip < sm.nPhi; ip++) {
          const o = (sm.offset + ir * sm.nPhi + ip) * 3;
          ringStretch[ip] = Math.hypot(xs[o]! - cx, xs[o + 1]! - cy, xs[o + 2]! - cz) / sm.rInit[ir]!;
        }
        ringStretch.sort();
        const q90 = ringStretch[Math.floor(0.9 * (sm.nPhi - 1))]!;
        const u = clamp((q90 - RING_MATERIAL_ONSET[0]) / (RING_MATERIAL_ONSET[1] - RING_MATERIAL_ONSET[0]), 0, 1);
        // After the nuclei coalesce no part of either disc is a density wave any more.
        const uc = clamp((stepK - coalescedStep) * MERGER_DT / 0.5, 0, 1);
        const m = Math.max(ringMaterial[k]!, u * u * (3 - 2 * u), uc * uc * (3 - 2 * uc));
        if (snapIdx > 0) ringPsi[k] = ringPsi[k]! + 0.5 * (m + ringMaterial[k]!) * (refPhase[k]! - ringPrevPhase[k]!);
        ringMaterial[k] = m;
        ringPrevPhase[k] = refPhase[k]!;
        psiSnaps[snapIdx * nRefRings + k] = ringPsi[k]!;
      }
    }
    // Bound material phase-mixes into the remnant once the nuclei have coalesced.
    if (stepK > coalescedStep) {
      const age = (stepK - coalescedStep) * MERGER_DT;
      sheetsMeta.forEach((sm, si) => {
        const c = sm.gal === 0 ? 0 : 3;
        const cx = coreTrackPos[co + c]!, cy = coreTrackPos[co + c + 1]!, cz = coreTrackPos[co + c + 2]!;
        const rd = gals[sm.gal].rd;
        for (let ir = 0; ir < sm.nR; ir++) {
          const u = clamp(age / (RELAX_PERIODS * ringPeriod[si]![ir]!), 0, 1);
          const clock = u * u * (3 - 2 * u);
          for (let ip = 0; ip < sm.nPhi; ip++) {
            const node = sm.offset + ir * sm.nPhi + ip;
            const o = node * 3;
            const d = Math.hypot(xs[o]! - cx, xs[o + 1]! - cy, xs[o + 2]! - cz) / rd;
            const b = clamp((RELAX_BOUND_RD[1] - d) / (RELAX_BOUND_RD[1] - RELAX_BOUND_RD[0]), 0, 1);
            nodeRelax[node] = Math.max(nodeRelax[node]!, clock * b * b * (3 - 2 * b));
          }
        }
      });
    }
    relaxSnaps.set(nodeRelax, snapIdx * nStellar);
  };

  // Reference-ring KDK, the same scheme and step as the perturbed tracers, in the progenitor's own
  // potential only (companion mass zero, so no tide and no indirect term).
  const refAcc: [number, number, number] = [0, 0, 0];
  const kickRef = (hStep: number): void => {
    for (let k = 0; k < nRefRings; k++) {
      const G = gals[refGal[k]! as 0 | 1];
      accelFromGalaxy3D(G, refX[k * 3]!, refX[k * 3 + 1]!, refX[k * 3 + 2]!, 1.0, refAcc);
      refV[k * 3] = refV[k * 3]! + refAcc[0] * hStep;
      refV[k * 3 + 1] = refV[k * 3 + 1]! + refAcc[1] * hStep;
      refV[k * 3 + 2] = refV[k * 3 + 2]! + refAcc[2] * hStep;
    }
  };
  const driftRef = (): void => {
    for (let k = 0; k < nRefRings; k++) {
      const G = gals[refGal[k]! as 0 | 1];
      for (let a = 0; a < 3; a++) refX[k * 3 + a] = refX[k * 3 + a]! + refV[k * 3 + a]! * MERGER_DT;
      const x = refX[k * 3]!, y = refX[k * 3 + 1]!, z = refX[k * 3 + 2]!;
      const ang = Math.atan2(
        x * G.e2[0] + y * G.e2[1] + z * G.e2[2],
        x * G.e1[0] + y * G.e1[1] + z * G.e1[2],
      );
      let d = ang - refPrevAng[k]!;
      if (d > Math.PI) d -= 2.0 * Math.PI;
      else if (d < -Math.PI) d += 2.0 * Math.PI;
      refPhase[k] = refPhase[k]! + d;
      refPrevAng[k] = ang;
    }
  };

  const a0Out: [number, number, number] = [0, 0, 0];
  const a1Out: [number, number, number] = [0, 0, 0];

  const kickTracers = (stepK: number, hStep: number): void => {
    const co = stepK * 6;
    const c0x = coreTrackPos[co + 0]!, c0y = coreTrackPos[co + 1]!, c0z = coreTrackPos[co + 2]!;
    const c1x = coreTrackPos[co + 3]!, c1y = coreTrackPos[co + 4]!, c1z = coreTrackPos[co + 5]!;
    const wSat = satHaloShare[stepK]!;

    // Exact Toomre & Toomre (1972) host-core indirect tidal consistency:
    // Guarantees `d^2x/dt^2 === d^2c_g/dt^2` at `x = c_g` (eliminating fictitious core-sloshing when Chandrasekhar
    // friction brakes the halos!), smoothly handing off (`1 / (1 + (r / 1.35 r_max)^4)`) to pure inertial gravity in outer tails!
    accelFromGalaxy3D(gals[1], c0x - c1x, c0y - c1y, c0z - c1z, wSat, a0Out);
    accelFromGalaxy3D(gals[0], c1x - c0x, c1y - c0y, c1z - c0z, 1.0, a1Out);
    const ind0x = coreTrackAcc[co + 0]! - a0Out[0];
    const ind0y = coreTrackAcc[co + 1]! - a0Out[1];
    const ind0z = coreTrackAcc[co + 2]! - a0Out[2];
    const ind1x = coreTrackAcc[co + 3]! - a1Out[0];
    const ind1y = coreTrackAcc[co + 4]! - a1Out[1];
    const ind1z = coreTrackAcc[co + 5]! - a1Out[2];
    const invBindR20 = 1.0 / Math.pow(1.35 * gals[0].rmax, 2);
    const invBindR21 = 1.0 / Math.pow(1.35 * gals[1].rmax, 2);

    for (let i = 0; i < nTracers; i++) {
      const o = i * 3;
      const x = xs[o + 0]!;
      const y = xs[o + 1]!;
      const z = xs[o + 2]!;

      const dx0 = x - c0x, dy0 = y - c0y, dz0 = z - c0z;
      const dx1 = x - c1x, dy1 = y - c1y, dz1 = z - c1z;
      accelFromGalaxy3D(gals[0], dx0, dy0, dz0, 1.0, a0Out);
      accelFromGalaxy3D(gals[1], dx1, dy1, dz1, wSat, a1Out);

      const isG1 = galArr[i] === 1;
      if (isolate) {
        // Own potential only: the zero-companion-mass reference of the flow map.
        const own = isG1 ? a1Out : a0Out;
        vs[o + 0] = vs[o + 0]! + own[0] * hStep;
        vs[o + 1] = vs[o + 1]! + own[1] * hStep;
        vs[o + 2] = vs[o + 2]! + own[2] * hStep;
        continue;
      }
      const u2Bind = isG1
        ? (dx1 * dx1 + dy1 * dy1 + dz1 * dz1) * invBindR21
        : (dx0 * dx0 + dy0 * dy0 + dz0 * dz0) * invBindR20;
      const wBind = 1.0 / (1.0 + u2Bind * u2Bind);
      const ax = a0Out[0] + a1Out[0] + wBind * (isG1 ? ind1x : ind0x);
      const ay = a0Out[1] + a1Out[1] + wBind * (isG1 ? ind1y : ind0y);
      const az = a0Out[2] + a1Out[2] + wBind * (isG1 ? ind1z : ind0z);

      let vx = vs[o + 0]! + ax * hStep;
      let vy = vs[o + 1]! + ay * hStep;
      let vz = vs[o + 2]! + az * hStep;

      // Vertical midplane radiative cooling of cold gas (`role == 3`) without circular-velocity angular-momentum injection!
      if (roleArr[i] === 3) {
        const d02 = (x - c0x) * (x - c0x) + (y - c0y) * (y - c0y) + (z - c0z) * (z - c0z);
        const d12 = (x - c1x) * (x - c1x) + (y - c1y) * (y - c1y) + (z - c1z) * (z - c1z);
        const G = d12 < d02 ? gals[1] : gals[0];
        const dMin = Math.sqrt(Math.min(d02, d12));
        if (dMin < G.rmax * 1.15) {
          const pc = Math.max(0, stepK - 1) * 6 + (d12 < d02 ? 3 : 0);
          const cc = co + (d12 < d02 ? 3 : 0);
          const invDt = stepK > 0 ? 1.0 / MERGER_DT : 0.0;
          const vCoreN =
            ((coreTrackPos[cc]! - coreTrackPos[pc]!) * G.n[0] +
              (coreTrackPos[cc + 1]! - coreTrackPos[pc + 1]!) * G.n[1] +
              (coreTrackPos[cc + 2]! - coreTrackPos[pc + 2]!) * G.n[2]) *
            invDt;
          const vnRel = vx * G.n[0] + vy * G.n[1] + vz * G.n[2] - vCoreN;
          const dampZ = 1.0 - Math.min(0.45 * hStep, 0.12);
          const dvN = vnRel * (dampZ - 1.0);
          vx += dvN * G.n[0];
          vy += dvN * G.n[1];
          vz += dvN * G.n[2];
        }
      }

      vs[o + 0] = vx;
      vs[o + 1] = vy;
      vs[o + 2] = vz;
    }
  };

  // The integration is resumable: a scene at or before the preset moment never pays for the
  // future segment, and scrubbing past it integrates only up to the snapshot it needs. Resuming
  // runs exactly the same sequence of steps, so the result does not depend on when it happens.
  let snapPtr = 0;
  let st = 0;
  if (snapSteps[snapPtr] === 0) {
    recordSnap(snapPtr++, 0);
  }
  kickTracers(0, MERGER_DT * 0.5);
  kickRef(MERGER_DT * 0.5);
  const advanceTo = (snap: number, budgetMs = Infinity): void => {
    const deadline = budgetMs < Infinity ? performance.now() + budgetMs : Infinity;
    while (snapPtr <= Math.min(snap, nSnapsTotal - 1) && st < totalSteps) {
      if (deadline < Infinity && performance.now() > deadline) break;
      for (let j = 0; j < nTracers * 3; j++) {
        xs[j] = xs[j]! + vs[j]! * MERGER_DT;
      }
      driftRef();
      const nextSt = st + 1;
      kickTracers(nextSt, nextSt === totalSteps ? MERGER_DT * 0.5 : MERGER_DT);
      kickRef(nextSt === totalSteps ? MERGER_DT * 0.5 : MERGER_DT);
      if (nextSt % GAS_COLL_EVERY === 0) {
        runCollisionalGasAndTailSelfGravity(nextSt, MERGER_DT * GAS_COLL_EVERY);
      }
      if (snapPtr < snapSteps.length && snapSteps[snapPtr] === nextSt) {
        recordSnap(snapPtr++, nextSt);
      }
      st = nextSt;
    }
    sim.recorded = snapPtr;
  };

  // Framing centre and scale at the preset's chosen moment (`mTime = 10`)
  // The core track is complete; the frame does not wait for the tracers.
  const coChosen = stepsChosen * 6;
  const w0Frame = gals[0].mass / MtBary;
  const w1Frame = gals[1].mass / MtBary;
  const midX = w0Frame * coreTrackPos[coChosen + 0]! + w1Frame * coreTrackPos[coChosen + 3]!;
  const midY = w0Frame * coreTrackPos[coChosen + 1]! + w1Frame * coreTrackPos[coChosen + 4]!;
  const midZ = w0Frame * coreTrackPos[coChosen + 2]! + w1Frame * coreTrackPos[coChosen + 5]!;
  const chosenSep = Math.hypot(
    coreTrackPos[coChosen + 3]! - coreTrackPos[coChosen + 0]!,
    coreTrackPos[coChosen + 4]! - coreTrackPos[coChosen + 1]!,
    coreTrackPos[coChosen + 5]! - coreTrackPos[coChosen + 2]!,
  );
  const frameScale = clamp(1.78 / Math.max(1.0, 0.30 * chosenSep + 0.68), 0.68, 1.78);

  const sim: CachedMergerSim = {
    nTracers,
    nStellar,
    sheetsMeta,
    nRefRings,
    nSnapsChosen,
    nSnapsFuture,
    coreSnaps,
    posSnaps,
    refSnaps,
    shockSnaps,
    gasSnaps,
    psiSnaps,
    relaxSnaps,
    recorded: snapPtr,
    advanceTo,
    snapSteps: Int32Array.from(snapSteps),
    firstPeriStep,
    gals,
    orbitNormal: lOrb,
    frameCentre: [midX, midY, midZ],
    frameScale,
    periRadii,
    apoRadii,
    coalescedStep,
    coreTrack: coreTrackPos,
    plungeAxis,
    remnantR,
    remnantVc,
  };
  if (SIM_CACHE.size >= MAX_CACHE) {
    const oldest = SIM_CACHE.keys().next().value;
    if (oldest !== undefined) SIM_CACHE.delete(oldest);
  }
  SIM_CACHE.set(cacheKey, sim);
  return sim;
}

/** Bounded galaxy-wide SFR enhancement from a shock dissipation rate. */
export function sfrEnhancementFromShock(rate: number): number {
  return 1.0 + (MERGER_SFR_ENHANCEMENT_CAP - 1.0) * Math.tanh(Math.max(rate, 0.0) / SHOCK_RATE_SCALE);
}

/**
 * Weights of a C1 cubic through samples at non-uniform knots tau[k] (Catmull-Rom tangents
 * m_k = (f_{k+1} - f_{k-1}) / (tau_{k+1} - tau_{k-1}), one-sided at the ends), on the interval
 * [k, k + 1] at fraction t. Returns the four sample indices and weights (they sum to one). Shared by
 * the time interpolation here and the space interpolation of the flow map.
 */
export function hermiteWeights(
  k: number, t: number, tau: ArrayLike<number>, n: number,
  idx: Int32Array, w: Float64Array, dw?: Float64Array,
): void {
  const km = Math.max(k - 1, 0);
  const k1 = Math.min(k + 1, n - 1);
  const k2 = Math.min(k + 2, n - 1);
  idx[0] = km; idx[1] = k; idx[2] = k1; idx[3] = k2;
  const d = tau[k1]! - tau[k]!;
  const dl = tau[k1]! - tau[km]!;
  const dr = tau[k2]! - tau[k]!;
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  const a = dl > 0 ? d / dl : 0;
  const b = dr > 0 ? d / dr : 0;
  w[0] = -h10 * a;
  w[1] = h00 - h11 * b;
  w[2] = h01 + h10 * a;
  w[3] = h11 * b;
  if (dw) {
    // d/dtau = (d/dt) / d.
    const inv = d > 0 ? 1 / d : 0;
    const g00 = 6 * t2 - 6 * t;
    const g10 = 3 * t2 - 4 * t + 1;
    const g01 = -g00;
    const g11 = 3 * t2 - 2 * t;
    dw[0] = -g10 * a * inv;
    dw[1] = (g00 - g11 * b) * inv;
    dw[2] = (g01 + g10 * a) * inv;
    dw[3] = g11 * b * inv;
  }
}

/**
 * Evaluate the cached two-galaxy integration at timeline coordinate `params.mTime`
 * (`mTime = 10.0` => the preset's exact chosen `mStage`) as cores plus one flow map per disc
 * progenitor. Nothing here is a density: emitters own the light, the map only moves it.
 *
 * Snapshots are blended with a C1 cubic in simulation time, so the cores, the reference rings and
 * every lattice node move with continuous velocity as the timeline plays: no kink at a snapshot.
 */
/**
 * Integrate the encounter's timeline for about `budgetMs` (the whole of it, in slices short enough
 * that an edit arriving meanwhile is never queued behind one). Returns true once every snapshot is
 * recorded. Idle-time work: a later scrub anywhere on the timeline then evaluates a warm
 * simulation. Resuming is exact, so this changes no result.
 */
export function prewarmMerger(p: ProceduralGalaxyParams, budgetMs = 4): boolean {
  const sim = buildMergerSim(p);
  const total = sim.nSnapsChosen + sim.nSnapsFuture;
  if (sim.recorded < total) sim.advanceTo(total - 1, budgetMs);
  return sim.recorded >= total;
}

/** Snapshots and C1 weights of the timeline coordinate `mTime` (see `evaluateDynamicalMerger`). */
function timelineSample(sim: CachedMergerSim, mTime: number) {
  const n1 = sim.nSnapsChosen;
  const n2 = sim.nSnapsFuture;
  const nSnaps = n1 + n2;
  // Continuous snapshot coordinate u: [0, n1 - 1] up to the preset moment, then the future.
  let u = n1 - 1;
  if (mTime < MERGER_DEFAULT_MTIME - 1e-3 && n1 > 1) {
    u = clamp(mTime / MERGER_DEFAULT_MTIME, 0.0, 1.0) * (n1 - 1);
  } else if (mTime > MERGER_DEFAULT_MTIME + 1e-3 && n2 > 0) {
    u = n1 - 1 + clamp((mTime - MERGER_DEFAULT_MTIME) / (MERGER_MAX_MTIME - MERGER_DEFAULT_MTIME), 0.0, 1.0) * n2;
  }
  u = Math.min(u, nSnaps - 1);
  const s0 = Math.min(Math.floor(u), nSnaps - 1);
  const s1 = Math.min(s0 + 1, nSnaps - 1);
  const alpha = u - s0;
  const idx = new Int32Array(4);
  const wt = new Float64Array(4);
  hermiteWeights(s0, alpha, sim.snapSteps, nSnaps, idx, wt);
  return { n1, s0, s1, alpha, idx, wt };
}

/** Framed world-space cores at the snapshot step `snapSteps[i]`, blended with weights `wt`. */
function blendCores(sim: CachedMergerSim, idx: Int32Array, wt: Float64Array): number[] {
  const raw = [0, 0, 0, 0, 0, 0];
  for (let j = 0; j < 4; j++) {
    const k = sim.snapSteps[idx[j]!]! * 6;
    for (let a = 0; a < 6; a++) raw[a] = raw[a]! + wt[j]! * sim.coreTrack[k + a]!;
  }
  return raw;
}

/**
 * The two framed cores at `params.mTime` only. The core track is complete once the encounter is
 * built, so this never integrates the tracers: callers that only place the nuclei (extinction
 * volume, lensing) must not pay for (or block on) the flow maps of a cold scrub.
 */
export function evaluateMergerCores(p: ProceduralGalaxyParams): {
  core0: [number, number, number]; core1: [number, number, number]; gals: [MergerGalFrame, MergerGalFrame];
} {
  const sim = buildMergerSim(p);
  const { idx, wt } = timelineSample(sim, p.mTime ?? MERGER_DEFAULT_MTIME);
  const raw = blendCores(sim, idx, wt);
  const sc = sim.frameScale, fc = sim.frameCentre;
  const framed = (o: number): [number, number, number] =>
    [(raw[o]! - fc[0]) * sc, (raw[o + 1]! - fc[1]) * sc, (raw[o + 2]! - fc[2]) * sc];
  return { core0: framed(0), core1: framed(3), gals: sim.gals };
}

export function evaluateDynamicalMerger(
  p: ProceduralGalaxyParams,
  opts: MergerEvalOptions = {},
): EvaluatedMergerState {
  const sim = buildMergerSim(p, opts);
  const { n1, s0, s1, alpha, idx, wt } = timelineSample(sim, p.mTime ?? MERGER_DEFAULT_MTIME);
  sim.advanceTo(idx[3]!);

  const b0 = 1.0 - alpha;
  const sc = sim.frameScale;
  const fcx = sim.frameCentre[0];
  const fcy = sim.frameCentre[1];
  const fcz = sim.frameCentre[2];

  const coreAt = (snap: number, gal: 0 | 1): [number, number, number] => {
    const o = snap * 6 + gal * 3;
    return [sim.coreSnaps[o]!, sim.coreSnaps[o + 1]!, sim.coreSnaps[o + 2]!];
  };
  const raw = blendCores(sim, idx, wt);
  const [rawC0x, rawC0y, rawC0z, rawC1x, rawC1y, rawC1z] = raw as [number, number, number, number, number, number];

  const m0 = sim.gals[0].mass;
  const m1 = sim.gals[1].mass;
  const invMt = 1.0 / (m0 + m1);
  const unframedBarycentre: [number, number, number] = [
    (m0 * rawC0x + m1 * rawC1x) * invMt,
    (m0 * rawC0y + m1 * rawC1y) * invMt,
    (m0 * rawC0z + m1 * rawC1z) * invMt,
  ];
  const unframedSep = Math.max(
    Math.hypot(rawC1x - rawC0x, rawC1y - rawC0y, rawC1z - rawC0z),
    0.04,
  );

  const c0: [number, number, number] = [
    (rawC0x - fcx) * sc,
    (rawC0y - fcy) * sc,
    (rawC0z - fcz) * sc,
  ];
  const c1: [number, number, number] = [
    (rawC1x - fcx) * sc,
    (rawC1y - fcy) * sc,
    (rawC1z - fcz) * sc,
  ];
  const sep = Math.hypot(c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2]);

  // Jacobi / Roche tidal radii `r_J,0` and `r_J,1` in unframed sim units
  const rJacobi0 = Math.max(
    unframedSep * Math.pow(m0 / (3.0 * m1 + m0), 1.0 / 3.0),
    0.45 * sim.gals[0].rd,
  );
  const rJacobi1 = Math.max(
    unframedSep * Math.pow(m1 / (3.0 * m0 + m1), 1.0 / 3.0),
    0.45 * sim.gals[1].rd,
  );

  // Displacement is taken at each bracketing snapshot exactly and then blended, so the snapshot
  // interpolation of orbiting positions (which cuts chords) never leaks into the map.
  const flows: [MergerFlowLattice | null, MergerFlowLattice | null] = [null, null];
  for (const sm of sim.sheetsMeta) {
    const G = sim.gals[sm.gal];
    const nVerts = sm.nR * sm.nPhi;
    const disp = new Float32Array(nVerts * 3);
    const stretch = new Float32Array(nVerts);
    const refR = new Float64Array(sm.nR);
    const refPhase = new Float64Array(sm.nR);
    const refZ = new Float64Array(sm.nR);
    const psi = new Float64Array(sm.nR);
    const relax = new Float32Array(nVerts);
    for (let j = 0; j < 4; j++) {
      const snap = idx[j]!;
      const w = wt[j]!;
      if (w === 0) continue;
      const core = coreAt(snap, sm.gal);
      const ro = snap * sim.nRefRings * 3;
      const po = snap * sim.nTracers * 3;
      for (let ir = 0; ir < sm.nR; ir++) {
        const k = sm.refBase + ir;
        const rr = sim.refSnaps[ro + k * 3]!;
        const ph = sim.refSnaps[ro + k * 3 + 1]!;
        const rz = sim.refSnaps[ro + k * 3 + 2]!;
        refR[ir] = refR[ir]! + w * rr;
        refPhase[ir] = refPhase[ir]! + w * ph;
        refZ[ir] = refZ[ir]! + w * rz;
        psi[ir] = psi[ir]! + w * sim.psiSnaps[snap * sim.nRefRings + k]!;
        for (let ip = 0; ip < sm.nPhi; ip++) {
          const node = ir * sm.nPhi + ip;
          const o = (sm.offset + node) * 3;
          const th = (2.0 * Math.PI * ip) / sm.nPhi + ph;
          const ct = Math.cos(th);
          const st = Math.sin(th);
          let r2 = 0.0;
          for (let a = 0; a < 3; a++) {
            const rel = sim.posSnaps[po + o + a]! - core[a]!;
            const ref = rr * (ct * G.e1[a]! + st * G.e2[a]!) + rz * G.n[a]!;
            disp[node * 3 + a] = disp[node * 3 + a]! + w * (rel - ref);
            r2 += rel * rel;
          }
          stretch[node] = stretch[node]! + (w * Math.sqrt(r2)) / Math.max(sm.rInit[ir]!, 1e-4);
          relax[node] = relax[node]! + w * sim.relaxSnaps[snap * sim.nStellar + sm.offset + node]!;
        }
      }
    }
    for (let k = 0; k < nVerts; k++) relax[k] = clamp(relax[k]!, 0, 1);
    flows[sm.gal] = { gal: sm.gal, nR: sm.nR, nPhi: sm.nPhi, refR, refPhase, refZ, disp, stretch, psi, relax };
  }

  const shockDissipation = Math.max(0.0, sim.shockSnaps[s0]! * b0 + sim.shockSnaps[s1]! * alpha);
  const gasFraction = sim.gasSnaps[s0]! * b0 + sim.gasSnaps[s1]! * alpha;
  const sfrEnhancement = sfrEnhancementFromShock(shockDissipation);
  const stepNow = sim.snapSteps[s0]! * b0 + sim.snapSteps[s1]! * alpha;
  const lastStep = sim.snapSteps[sim.snapSteps.length - 1]!;
  const timeSincePericentre =
    sim.firstPeriStep > lastStep ? -Infinity : (stepNow - sim.firstPeriStep) * MERGER_DT;
  const presetTimeSincePericentre =
    sim.firstPeriStep > lastStep ? -Infinity : (sim.snapSteps[n1 - 1]! - sim.firstPeriStep) * MERGER_DT;

  return {
    core0: c0,
    core1: c1,
    coreSim: [
      [rawC0x, rawC0y, rawC0z],
      [rawC1x, rawC1y, rawC1z],
    ],
    unframedBarycentre,
    orbitNormal: sim.orbitNormal,
    sep,
    unframedSep,
    scaleFactor: sc,
    frameCentre: sim.frameCentre,
    gals: sim.gals,
    flows,
    jacobiR: [rJacobi0, rJacobi1],
    sfrEnhancement,
    shockDissipation,
    gasFraction,
    starburstGain: sfrEnhancement * gasFraction,
    timeSincePericentre,
    presetTimeSincePericentre,
    periRadii: sim.periRadii,
    apoRadii: sim.apoRadii,
    timeSinceCoalescence: sim.coalescedStep > lastStep ? -Infinity : (stepNow - sim.coalescedStep) * MERGER_DT,
    plungeAxis: sim.plungeAxis,
    remnantR: sim.remnantR,
    remnantVc: sim.remnantVc,
  };
}
