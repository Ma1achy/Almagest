import { MASS_NORMALIZATION, stellarML, discAge } from '../physics/galaxy-model';
import { stellarLight } from '../scene/populations';
import { SCENE_RD } from '../physics/units';
import { randF32 } from '../../rosse-core/rng';
import { STREAM_PHOTO_STELLAR, STREAM_PHOTO_VARIATION } from '../../rosse-core/streams';
import { SplatArchetype, SplatComponent } from '../types';
import {
  BAR_TIP_R,
  barHook,
  barTipRadius,
  spiralArmAngleAtR,
  barHookDeriv,
  boxMullerF32,
  evalBarSweptGap,
  evalDiscWarpZ,
  evalSpiralPotentialResponse,
  evalSpiralResponse,
  evalTngStellarPopulation,
  quatFromTangentAndNormal,
  smoothstep01,
  type GalaxyStructureContext,
} from './galaxy-field';
import type { SplatBufferWriter } from './writer';

export interface MgeShell15 {
  /** 3D/2D Gaussian dispersion sigma_k in units of h_R. */
  sigma: number;
  /** Fraction of total spheroid luminosity carried by shell k (sums to 1.0). */
  lumFrac: number;
}

const MGE_CACHE = new Map<string, MgeShell15[]>();

/** Ciotti & Bertin (1999) asymptotic Sersic b_n constant. */
export function ciottiSersicBn(n: number): number {
  const nc = Math.min(Math.max(n, 0.6), 10.0);
  return (
    2.0 * nc -
    1.0 / 3.0 +
    4.0 / (405.0 * nc) +
    46.0 / (25515.0 * nc * nc) +
    131.0 / (1148175.0 * nc * nc * nc)
  );
}

/**
 * Solve a 15-component 3D Multi-Gaussian Expansion (Cappellari 2002) matching the projected
 * 2D Sersic (or Core-Sersic) surface-brightness profile I(R) to < 1.6% max relative error
 * across 0.005 .. 6.0 R_e for any continuous Sersic index n in [0.7, 8.0].
 */
export function solveSersicMge15(
  sersicN: number,
  rEff: number,
  coreBreak = 0.0,
): MgeShell15[] {
  const n = Math.min(Math.max(sersicN, 0.7), 8.0);
  const re = Math.max(rEff, 0.05);
  const cb = Math.min(Math.max(coreBreak, 0.0), 0.85);
  const key = `${n}:${re}:${cb}`;
  const cached = MGE_CACHE.get(key);
  if (cached) return cached;

  const K = 15;
  const sigMin = 0.0028 * Math.pow(n, -0.78) * re;
  const sigMax = (1.15 + 1.25 * n) * re;
  const gamma = n < 1.8 ? Math.max(0.75, 0.78 + 0.22 * ((n - 1.0) / 0.8)) : 1.0;
  const sigmas = new Float64Array(K);
  for (let k = 0; k < K; k++) {
    const u = Math.pow(k / (K - 1), gamma);
    sigmas[k] = sigMin * Math.pow(sigMax / sigMin, u);
  }

  const M = 128;
  const rGrid = new Float64Array(M);
  const target = new Float64Array(M);
  const bn = ciottiSersicBn(n);
  const rb = 0.045 * re * cb;
  for (let i = 0; i < M; i++) {
    const r = 0.003 * re * Math.pow(6.2 / 0.003, i / (M - 1));
    rGrid[i] = r;
    const rCore = rb > 1e-6 ? Math.hypot(r, rb) : r;
    target[i] = Math.exp(-bn * (Math.pow(rCore / re, 1.0 / n) - 1.0));
  }

  const A = new Float64Array(M * K);
  const colScale = new Float64Array(K);
  for (let k = 0; k < K; k++) {
    const s2 = sigmas[k]! * sigmas[k]!;
    let norm2 = 0.0;
    for (let i = 0; i < M; i++) {
      const r2 = rGrid[i]! * rGrid[i]!;
      const v = Math.exp((-0.5 * r2) / s2) / (2.0 * Math.PI * s2 * Math.max(target[i]!, 1e-30));
      A[i * K + k] = v;
      norm2 += v * v;
    }
    const invN = 1.0 / Math.max(Math.sqrt(norm2), 1e-30);
    colScale[k] = invN;
    for (let i = 0; i < M; i++) A[i * K + k] = A[i * K + k]! * invN;
  }

  const y = new Float64Array(K);
  const AtA = new Float64Array(K * K);
  const At1 = new Float64Array(K);
  for (let k = 0; k < K; k++) {
    let s1 = 0.0;
    for (let i = 0; i < M; i++) s1 += A[i * K + k]!;
    At1[k] = s1;
    for (let j = 0; j < K; j++) {
      let s = 0.0;
      for (let i = 0; i < M; i++) s += A[i * K + k]! * A[i * K + j]!;
      AtA[k * K + j] = s;
    }
    AtA[k * K + k] = AtA[k * K + k]! + 1e-11;
  }

  for (let it = 0; it < 2800; it++) {
    for (let k = 0; k < K; k++) {
      let r = At1[k]!;
      for (let j = 0; j < K; j++) {
        if (j !== k) r -= AtA[k * K + j]! * y[j]!;
      }
      const next = Math.max(0.0, r / AtA[k * K + k]!);
      y[k] = Math.max(0.0, y[k]! + 1.35 * (next - y[k]!));
    }
  }

  const L = new Float64Array(K);
  let lSum = 0.0;
  for (let k = 0; k < K; k++) {
    L[k] = y[k]! * colScale[k]!;
    lSum += L[k]!;
  }
  const invLSum = 1.0 / Math.max(lSum, 1e-30);
  const out: MgeShell15[] = [];
  for (let k = 0; k < K; k++) {
    out.push({ sigma: sigmas[k]!, lumFrac: L[k]! * invLSum });
  }
  if (MGE_CACHE.size > 64) {
    const first = MGE_CACHE.keys().next().value;
    if (first !== undefined) MGE_CACHE.delete(first);
  }
  MGE_CACHE.set(key, out);
  return out;
}

export function evalMgeSurfaceBrightness(
  shells: readonly MgeShell15[],
  r: number,
  normaliseAtRe?: number,
): number {
  const evalRaw = (rad: number): number => {
    const r2 = rad * rad;
    let sum = 0.0;
    for (const sh of shells) {
      const s2 = sh.sigma * sh.sigma;
      sum += (sh.lumFrac / (2.0 * Math.PI * s2)) * Math.exp((-0.5 * r2) / s2);
    }
    return sum;
  };
  const val = evalRaw(r);
  if (normaliseAtRe !== undefined && normaliseAtRe > 0) {
    return val / Math.max(evalRaw(normaliseAtRe), 1e-30);
  }
  return val;
}

function emitMgeSpheroid3D(opts: {
  writer: SplatBufferWriter;
  seed: number;
  idBase: number;
  nSplats: number;
  totalLum: number;
  cx: number;
  cy: number;
  cz: number;
  rEff: number;
  sersicN: number;
  qFlat: number;
  prolate: boolean;
  coreBreak: number;
  boxyA4: number;
  baseAngleRad: number;
  twistDeg: number;
  bpPeanut?: number;
  component: number;
}): void {
  const {
    writer,
    seed,
    idBase,
    nSplats,
    totalLum,
    cx,
    cy,
    cz,
    rEff,
    sersicN,
    qFlat,
    prolate,
    coreBreak,
    boxyA4,
    baseAngleRad,
    twistDeg,
    component,
  } = opts;
  const bp = opts.bpPeanut ?? 0;
  if (nSplats <= 0 || totalLum <= 1e-10) return;

  const shells = solveSersicMge15(sersicN, rEff, coreBreak);
  const K = shells.length;
  const counts = new Int32Array(K);
  // A reference n=2 quadrature fixes the shell IDs even as the
  // Sérsic fit changes. Each shell still carries its actual fitted flux.
  for (let i = 0; i < nSplats; i++) {
    const k = i < K ? (i + 10) % K :
      Math.min(K - 1, Math.floor(K * Math.sqrt((i - K + .5) / (nSplats - K))));
    counts[k]!++;
  }

  let activeLumFrac = 0.0;
  for (let k = 0; k < K; k++) {
    if (counts[k]! > 0) activeLumFrac += shells[k]!.lumFrac;
  }
  const lumNorm = 1.0 / Math.max(activeLumFrac, 1e-12);
  // Zero-deadzone generalized superellipsoid exponent c_exp = 2.0 - 5.5 * boxyA4 (2.0 === exact ellipsoid!)
  const superEllipDetail =
    Math.abs(boxyA4) > 1e-5 ? Math.min(Math.max(2.0 - 5.5 * boxyA4, 1.62), 2.52) : 0.0;


  for (let k = 0; k < K; k++) {
    const m = counts[k]!;
    if (m <= 0) continue;
    const sh = shells[k]!;
    const shellLum = totalLum * sh.lumFrac * lumNorm;
    const lumEach = shellLum / m;

    const qClamped = Math.min(Math.max(qFlat, 0.22), 1.0);
    const axA = sh.sigma;
    const axB = prolate ? sh.sigma * qClamped : sh.sigma * (0.92 + 0.08 * qClamped);
    const axC = prolate ? sh.sigma * qClamped * 0.96 : sh.sigma * qClamped;

    const twistRad = ((twistDeg * (k / Math.max(K - 1, 1) - 0.35)) * Math.PI) / 180;
    const paShell = baseAngleRad + twistRad;
    const cPa = Math.cos(paShell);
    const sPa = Math.sin(paShell);
    const qShell = quatFromTangentAndNormal(cPa, sPa, 0, 0, 0, 1);

    const logR = Math.log10(Math.max(sh.sigma / Math.max(rEff, 0.06), 0.04));
    const spheroid = component === SplatComponent.BULGE || component === SplatComponent.HALO;
    const baseLogZ = spheroid ? 0 : Math.min(Math.max(0.16 - 0.26 * logR, -1.25), 0.24);
    const baseLogAge = spheroid ? 10 : Math.min(Math.max(9.98 - 0.08 * Math.max(logR, -0.5), 9.65), 10.12);

    if (m === 1) {
      const id = idBase + k * 512;
      writer.emit({
        x: cx,
        y: cy,
        z: cz,
        sx: Math.max(axA, 0.0025),
        sy: Math.max(axB, 0.0025),
        sz: Math.max(axC, 0.0025),
        qx: qShell[0],
        qy: qShell[1],
        qz: qShell[2],
        qw: qShell[3],
        lum1e6Lsun: lumEach,
        u0: baseLogAge,
        u1: baseLogZ,
        tauV0: 0,
        microDetail: superEllipDetail,
        dustOrNeb: 0,
        clsId: 0,
        component,
        archetype: SplatArchetype.DIFFUSE_STELLAR,
        seedId: id,
      });
      continue;
    }

    const beta = m < 8 ? 0.84 : m < 24 ? 0.72 : 0.62;
    const posStd = Math.sqrt(Math.max(1.0 - beta * beta, 0.0));
    const rawOff = new Float64Array(m * 3);

    for (let j = 0; j < m; j++) {
      if (j % 2 === 1) {
        rawOff[j * 3 + 0] = -rawOff[(j - 1) * 3 + 0]!;
        rawOff[j * 3 + 1] = -rawOff[(j - 1) * 3 + 1]!;
        rawOff[j * 3 + 2] = -rawOff[(j - 1) * 3 + 2]!;
      } else if (j === m - 1) {
        rawOff[j * 3 + 0] = 0;
        rawOff[j * 3 + 1] = 0;
        rawOff[j * 3 + 2] = 0;
      } else {
        const sId = idBase + k * 512 + j;
        rawOff[j * 3 + 0] = boxMullerF32(
          randF32(seed, STREAM_PHOTO_STELLAR, sId, 0),
          randF32(seed, STREAM_PHOTO_STELLAR, sId, 1),
        );
        rawOff[j * 3 + 1] = boxMullerF32(
          randF32(seed, STREAM_PHOTO_STELLAR, sId, 2),
          randF32(seed, STREAM_PHOTO_STELLAR, sId, 3),
        );
        rawOff[j * 3 + 2] = boxMullerF32(
          randF32(seed, STREAM_PHOTO_STELLAR, sId, 4),
          randF32(seed, STREAM_PHOTO_STELLAR, sId, 5),
        );
      }
    }

    let vx = 0;
    let vy = 0;
    let vz = 0;
    for (let j = 0; j < m; j++) {
      vx += rawOff[j * 3 + 0]! * rawOff[j * 3 + 0]!;
      vy += rawOff[j * 3 + 1]! * rawOff[j * 3 + 1]!;
      vz += rawOff[j * 3 + 2]! * rawOff[j * 3 + 2]!;
    }
    const nx = posStd / Math.max(Math.sqrt(vx / m), 0.35);
    const ny = posStd / Math.max(Math.sqrt(vy / m), 0.35);
    const nz = posStd / Math.max(Math.sqrt(vz / m), 0.35);

    const subSx = Math.max(axA * beta, 0.003);
    const subSy = Math.max(axB * beta, 0.003);
    const subSz = Math.max(axC * beta, 0.003);
    const bpGate = bp > 1e-3 ? bp * Math.exp(-Math.pow(sh.sigma / Math.max(1.35 * rEff, 0.12), 2)) : 0.0;

    for (let j = 0; j < m; j++) {
      const id = idBase + k * 512 + j;

      const lx = rawOff[j * 3 + 0]! * nx * axA;
      const ly = rawOff[j * 3 + 1]! * ny * axB;
      let lz = rawOff[j * 3 + 2]! * nz * axC;
      // Smooth 3D B/P X-shaped peanut modulation on inner bulge MGE shells (works even when bar == 0!)
      if (bpGate > 1e-4) {
        const xb = Math.abs(lx) / Math.max(0.55 * rEff, 0.08);
        const lobe = bpGate * xb * xb * Math.exp(-0.55 * xb * xb);
        lz = lz * (1.0 + 0.55 * lobe) + Math.tanh(lz / Math.max(axC * 0.5, 0.02)) * 0.22 * rEff * lobe;
      }
      const wx = cx + cPa * lx - sPa * ly;
      const wy = cy + sPa * lx + cPa * ly;
      const wz = cz + lz;
      const uJit = randF32(seed, STREAM_PHOTO_STELLAR, id, 6);

      writer.emit({
        x: wx,
        y: wy,
        z: wz,
        sx: subSx,
        sy: subSy,
        sz: subSz * (1.0 + 0.22 * bpGate),
        qx: qShell[0],
        qy: qShell[1],
        qz: qShell[2],
        qw: qShell[3],
        lum1e6Lsun: lumEach,
        u0: spheroid ? baseLogAge : Math.min(10.12, baseLogAge + (uJit - 0.5) * 0.12),
        u1: spheroid ? baseLogZ : Math.min(0.24, Math.max(-1.35, baseLogZ + (uJit - 0.5) * 0.08)),
        tauV0: 0,
        microDetail: superEllipDetail,
        dustOrNeb: 0,
        clsId: 0,
        component,
        archetype: SplatArchetype.DIFFUSE_STELLAR,
        seedId: id,
      });
    }
  }
}

// Precomputed 64-point monotone lookup table of radial half-period P(a) for O(1) continuous shell solving!
const SHELL_P_TAB_N = 64;
const SHELL_A_MIN = 0.25;
const SHELL_A_MAX = 5.6;
const SHELL_P_TAB = (() => {
  const tab = new Float64Array(SHELL_P_TAB_N);
  const rc2 = 0.3;
  for (let k = 0; k < SHELL_P_TAB_N; k++) {
    const a = SHELL_A_MIN + ((SHELL_A_MAX - SHELL_A_MIN) * k) / (SHELL_P_TAB_N - 1);
    let sum = 0.0;
    const N = 96;
    for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N;
      const r = a * (1.0 - (1.0 - u) * (1.0 - u));
      const dr = (a * 2.0 * (1.0 - u)) / N;
      sum += dr / Math.sqrt(Math.max(Math.log((a * a + rc2) / (r * r + rc2)), 1e-9));
    }
    tab[k] = 2.0 * sum;
  }
  return tab;
})();

/** Continuous C1 turning-point apocentre radius r_apo(m, t_shell) with ZERO Math.round quantization! */
function solveContinuousShellApocentre(mRung: number, shellTimeCont: number): number {
  const targetP = Math.min(Math.max(shellTimeCont, 16.0), 170.0) / Math.max(mRung, 1);
  if (targetP <= SHELL_P_TAB[0]!) return SHELL_A_MIN;
  if (targetP >= SHELL_P_TAB[SHELL_P_TAB_N - 1]!) return SHELL_A_MAX;
  let lo = 0;
  let hi = SHELL_P_TAB_N - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (SHELL_P_TAB[mid]! <= targetP) lo = mid;
    else hi = mid;
  }
  const p0 = SHELL_P_TAB[lo]!;
  const p1 = SHELL_P_TAB[hi]!;
  const frac = (targetP - p0) / Math.max(p1 - p0, 1e-9);
  return SHELL_A_MIN + ((SHELL_A_MAX - SHELL_A_MIN) * (lo + frac)) / (SHELL_P_TAB_N - 1);
}

// Decoupled counter-based RNG ID bases so slider changes NEVER teleport downstream components!
const ID_BULGE = 0;
const ID_HALO = 100000;
const ID_BAR = 200000;
const ID_RING = 300000;
const ID_DISC = 400000;
const ID_COLL_RING = 500000;
const ID_POLAR_RING = 600000;
const ID_JET = 700000;
const ID_SHELLS = 800000;
const ID_STREAMS = 850000;
const ID_OUTER_TAIL = 900000;
const ID_DWARFS = 950000;
const ID_STATIC_MERGER = 1000000;

export function emitDiffuseStellarSubsystem(
  writer: SplatBufferWriter,
  ctx: GalaxyStructureContext,
  nBudget: number,
  totalStellarLum1e6LsunR: number,
  exactBudgetMode = false,
  light = { ...stellarLight(ctx.params, ctx), diffuse: 1, field: 0, resolved: 0, ob: 0, hii: 0, gc: 0, agn: 0 },
): ((index: number) => boolean) | undefined {
  let fieldSlot: ((index: number) => boolean) | undefined;
  if (nBudget <= 0 || totalStellarLum1e6LsunR <= 1e-10) return;
  const p = ctx.params;
  if (p.subjectMode === 'star' || p.subjectMode === 'artefact') return;
  const seed = p.seed >>> 0;

  // =========================================================================
  // Single-Host Compositional Mode: Zero-Deadzone, Zero-Cliff, Decoupled IDs!
  // =========================================================================
  const sepVal = Math.max(p.mergerSep ?? 0, 0);
  const compVal = Math.min(Math.max(p.companions ?? 0, 0), 1.0);
  const jetVal = Math.min(Math.max(p.jetStrength ?? 0, 0), 1.0);
  const shellVal = Math.min(Math.max(p.tidalShells ?? 0, 0), 1.0);
  const streamVal = Math.min(Math.max(p.streamStrength ?? 0, 0), 1.0);
  const tailVal = Math.min(Math.max(p.outerTail ?? 0, 0), 1.0);
  const polarVal = Math.min(Math.max(p.polarRing ?? 0, 0), 1.0);
  const collVal = Math.min(Math.max(p.collisionalRing ?? 0, 0), 1.0);

  // Smooth C1 luminosity shares from 0.000 (ZERO 0.02 / 0.03 / 0.15 step deadzones!)
  const bulgeShare = light.bulgeLight / light.diffuse;
  const field = light.field / light.diffuse;
  const available = 1 - bulgeShare - field;
  const fStaticMerger = available * smoothstep01(0.0, 0.45, sepVal) * 0.32 * Math.min(p.mergerMassRatio ?? 0.55, 1.0);
  const fDwarfComps = available * 0.085 * compVal;
  const fJet = available * 0.058 * jetVal;
  const fShells = available * 0.12 * shellVal;
  const fStreams = available * 0.085 * streamVal;
  const fOuterTail = available * 0.075 * tailVal;
  const fPolar = available * 0.16 * polarVal;
  const fColl = available * 0.24 * collVal;

  const hostShare = Math.max(
    available - fStaticMerger - fDwarfComps - fJet - fShells - fStreams - fOuterTail - fPolar - fColl,
    0,
  );

  const isPureIrregular = (p.irregularMode ?? 0) > 0.35;
  const rawBulge = light.bulgeFraction;
  const rawHalo = ctx.wEllip + (1 - ctx.wEllip) * Math.min(Math.max(p.halo, 0), .35);
  const barSuppression = 1.0 - smoothstep01(0.78, 0.96, rawBulge);
  const barVal = Math.min(Math.max(p.bar, 0), 1.0);
  const trapping = smoothstep01(.1, .9, barVal);
  // The raw, unversioned inputs retain their original cold orbit family.
  // Interpolate within each slot so the edit never swaps populations.
  const mixing = Math.max(0, Math.min(1, p.stellarMixing ?? 0));
  const mix = (cold: number, mixed: number) => (1 - mixing) * cold + mixing * mixed;
  // An even transverse displacement bends the two ends in the same
  // direction on the sky. Carry it into the launching stellar streams.
  const bend = mixing * .20 * (1 - smoothstep01(.75, .94, barVal)) * ctx.wBar * Math.cos(ctx.arms[0]!.beat)
    * smoothstep01(0, .34, p.vary ?? .42);
  const innerRing = Math.min(Math.max(p.ring, 0), 1);
  // One requested ring populates the inner resonance only. An
  // additional complete OLR ring fills the gaps between spiral packets.
  const outerRing = p.outerRing ?? innerRing * smoothstep01(1, 2, p.nRings);
  const nuclearRing = p.nuclearRing ?? 0;
  const ringVal = Math.min(1, innerRing + .54 * outerRing + .15 * nuclearRing);
  // Fraction of the remaining diffuse disc, including trapped stars.
  const rawBar = barVal * (.37 - .10 * barVal + .10 * trapping) * barSuppression;
  const rawRing = ringVal * 0.062 * (1.0 - rawBulge) * barSuppression;
  const wBulge = bulgeShare;
  const wHalo = hostShare * rawHalo;
  const wBar = hostShare * (1 - rawHalo) * rawBar;
  const wRing = hostShare * (1 - rawHalo) * rawRing;
  const wDisc = hostShare - wHalo - wBar - wRing;

  // Debit actual SSP mass for the bar and rings, in solar units per
  // unit diffuse r light. Unresolved camera tracers use an effective
  // M/L, not a second draw of the host mass. OB/HII are a young SSP
  // quadrature and AGN continuum carries no stellar mass.
  const tracerML = stellarML(light.fieldAge, 0);
  let discMass = ((1 - light.bulgeLight) * light.discML - (light.resolved + light.field) * tracerML
    - MASS_NORMALIZATION * (.045 * light.ob + .02 * light.hii) - stellarML(10, 0) * light.gc) / light.diffuse
    - wHalo * stellarML(10, 0) - (available - hostShare) * light.discML;

  // Splat capacity allocation:
  // - exactBudgetMode (small unit-test budgets <= 1800): exact sum === nBudget!
  // - interactive quality tiers: FIXED component pools with rank-gated entrance fade (ZERO disc reshuffling!)
  let nBulge = 0;
  let nHalo = 0;
  let nBarMax = 0;
  let nRingMax = 0;
  let nDisc = 0;
  let nCollMax = 0;
  let nPolarMax = 0;
  let nJetMax = 0;
  let nShellMax = 0;
  let nStreamMax = 0;
  let nTailMax = 0;
  let nDwarfPerSat = 0;
  let nCompMax = 0;

  if (exactBudgetMode) {
    const alloc = (w: number): number => Math.max(0, Math.round(nBudget * w));
    nBulge = alloc(wBulge);
    nHalo = alloc(wHalo);
    nBarMax = alloc(wBar);
    nRingMax = alloc(wRing);
    nPolarMax = alloc(fPolar);
    nCollMax = alloc(fColl);
    nJetMax = alloc(fJet);
    nShellMax = alloc(fShells);
    nStreamMax = alloc(fStreams);
    nTailMax = alloc(fOuterTail);
    const nDwarfTot = alloc(fDwarfComps);
    nDwarfPerSat = Math.floor(nDwarfTot / 3);
    nCompMax = alloc(fStaticMerger);
    const used =
      nBulge +
      nHalo +
      nBarMax +
      nRingMax +
      nPolarMax +
      nCollMax +
      nJetMax +
      nShellMax +
      nStreamMax +
      nTailMax +
      nDwarfPerSat * 3 +
      nCompMax;
    nDisc = Math.max(0, nBudget - used);
    if (wDisc + field <= 1e-5 && nDisc > 0) {
      nBulge += nDisc;
      nDisc = 0;
    }
  } else {
    const sc = nBudget / 8400;
    // 15-shell 3D depth-stratified Cappellari MGE spheroids (<1.6% exact Sersic profile error with 3.4x lower full-screen overdraw)
    nBulge = wBulge > 1e-5 ? Math.max(48, Math.round(220 * sc)) : 0;
    nHalo = wHalo > 1e-5 ? Math.max(32, Math.round(64 * sc)) : 0;
    nDisc = wDisc + field > 1e-5 ? Math.max(128, Math.round(2200 * sc)) : 0;
    nBarMax = Math.max(32, Math.round(640 * sc));
    nRingMax = Math.max(32, Math.round(520 * sc));
    nCollMax = Math.max(32, Math.round(720 * sc));
    nPolarMax = Math.max(32, Math.round(520 * sc));
    nJetMax = Math.max(24, Math.round(280 * sc));
    nShellMax = Math.max(32, Math.round(720 * sc));
    nStreamMax = Math.max(32, Math.round(480 * sc));
    nTailMax = Math.max(24, Math.round(360 * sc));
    nDwarfPerSat = Math.max(16, Math.round(120 * sc));
    nCompMax = Math.max(32, Math.round(820 * sc));
  }

  // 1. 15-Shell Analytic 3D MGE Bulge / Elliptical Spheroid (smooth rEff & B/P X-peanut even at bar=0!)
  if (nBulge > 0 && wBulge > 1e-6) {
    const rEff = Math.max(p.bulgeSize * (1.0 + 0.45 * ctx.wEllip), 0.06);
    emitMgeSpheroid3D({
      writer,
      seed,
      idBase: ID_BULGE,
      nSplats: nBulge,
      totalLum: totalStellarLum1e6LsunR * wBulge,
      cx: 0,
      cy: 0,
      cz: 0,
      rEff,
      sersicN: p.sersicN,
      qFlat: p.bulgeFlat,
      prolate: Boolean(p.prolate),
      coreBreak: p.coreBreak ?? 0,
      boxyA4: p.boxyA4 ?? 0,
      baseAngleRad: ctx.barAngleRad,
      twistDeg: p.isophoteTwistDeg ?? 0,
      bpPeanut: (p.bpPseudobulge ?? 0) * (1.0 - 0.65 * ctx.wBar),
      component: SplatComponent.BULGE,
    });
  }

  // 2. Extended Stellar Halo / cD Intracluster Light (ICL) Envelope (smooth gcSwarm ICL transition!)
  if (nHalo > 0 && wHalo > 1e-6) {
    const wIcl = smoothstep01(0.0, 0.65, p.gcSwarm ?? 0);
    emitMgeSpheroid3D({
      writer,
      seed: (seed ^ 0x9e3779b9) >>> 0,
      idBase: ID_HALO,
      nSplats: nHalo,
      totalLum: totalStellarLum1e6LsunR * wHalo,
      cx: 0,
      cy: 0,
      cz: 0,
      rEff: 1.75 + 0.90 * wIcl,
      sersicN: 1.6 + 0.80 * wIcl,
      qFlat: Math.max(p.bulgeFlat * 0.95, 0.52),
      prolate: Boolean(p.prolate),
      coreBreak: 0.25,
      boxyA4: (p.boxyA4 ?? 0) * 0.5,
      baseAngleRad: ctx.barAngleRad + 0.18,
      twistDeg: (p.isophoteTwistDeg ?? 0) * 0.5,
      component: SplatComponent.HALO,
    });
  }

  // 3. Ferrers Stellar Bar + High-Contrast Azimuthal Ansae Handles + x2 ILR Nuclear Stellar Ring + 3D B/P X-Buckling!
  if (nBarMax > 0 && wBar > 1e-6 && (exactBudgetMode || barVal > 1e-4)) {
    const gBar = exactBudgetMode ? 1.0 : Math.pow(barVal, 0.65);
    const nBarEff = gBar * nBarMax;
    const nBarActive = exactBudgetMode ? nBarMax : Math.min(nBarMax, Math.ceil(nBarEff));
    if (nBarActive > 0) {
      const bLen = Math.max(p.barLen, 0.25);
      const cB = Math.cos(ctx.barAngleRad);
      const sB = Math.sin(ctx.barAngleRad);
      const chi = ctx.winding;
      const bp = p.bpPseudobulge ?? 0;
      const aX2 = ctx.rings?.x2 ?? 0.17 * bLen;
      const stellarExtent = ctx.rings ? 1 : 1.25;
      const bX2 = 0.76 * aX2;
      const qRad = p.quenchRadius ?? 0;
      const x2Unquenched = 1.0 - smoothstep01(0.05, 0.30, qRad);

      let wMaxSum = 0.0;
      // The two apocentres need not be equally populated. Phase mixing
      // weakens the handles without changing the bar luminosity.
      const imbalance = mixing * .16 * Math.sin(ctx.arms[0]!.beat) * smoothstep01(0, .45, p.vary ?? .42);
      const fAnsae = mix(.97, .68) * barVal * (0.5 + 0.5 * rawBulge);
      const coords = new Float32Array(nBarActive * 11);
      // The phase-mixed bar is smooth. Independent Poisson draws leave
      // bright groups of old orbits, especially above the midplane. Use
      // a randomly translated R3 lattice for position along the bar and
      // both normal variates. Its prefix is independent of the live pool.
      const shifts = [0,1,2].map(j => randF32(seed, STREAM_PHOTO_STELLAR, ID_BAR, j));
      const alpha = 1 / 1.2207440846057596; // reciprocal root of x^4 = x+1

      for (let i = 0; i < nBarActive; i++) {
        const id = ID_BAR + i;
        const uMode = randF32(seed, STREAM_PHOTO_STELLAR, id, 6);
        const isX2Nuc = !exactBudgetMode && uMode < .09;
        const u = 2 * ((shifts[0]! + i*alpha) % 1) - 1;
        const au = Math.abs(u);
        // Flat inner profile, steep outer taper and apocentre crowding at the ansae.
        // Uniform steps in x undersample the long curved apocentre.
        // Convert line density to dx with the hook arc-length Jacobian.
        const hookDerivative = barHookDeriv(au);
        const arcLength = Math.hypot(1, hookDerivative);
        const wItem = isX2Nuc
          ? (p.nuclearBar ?? 0) * (0.35 + 0.65 * x2Unquenched)
          : (arcLength * (1 - mix(.48, .55) * au ** 6) +
            fAnsae * Math.exp(-Math.pow((au - 0.90) / 0.075, 2))) *
            (1 + imbalance * u * smoothstep01(.62, .90, au));
        const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nBarEff - i, 0.0), 1.0);
        wMaxSum += entrance * wItem;

        const radius = Math.sqrt(-2 * Math.log(Math.max(1e-7,(shifts[1]! + i*alpha**2) % 1)));
        const angle = 2 * Math.PI * ((shifts[2]! + i*alpha**3) % 1);
        const gLat = radius * Math.cos(angle);
        const gZ = radius * Math.sin(angle);
        const uJit = randF32(seed, STREAM_PHOTO_STELLAR, id, 5);
        const baseHz = Math.max(p.thick * 0.72, 0.020);
        const o = i * 11;

        if (isX2Nuc) {
          // Independently oriented secondary bar inside the ILR
          const th = (seed % 181) * Math.PI / 180;
          const lx = aX2 * stellarExtent * u * Math.cos(th) - gLat * .16 * bX2 * Math.sin(th);
          const ly = aX2 * stellarExtent * u * Math.sin(th) + gLat * .16 * bX2 * Math.cos(th);
          const ltx = -bX2 * Math.sin(th);
          const lty = aX2 * Math.cos(th);
          coords[o + 0] = cB * lx - sB * ly;
          coords[o + 1] = sB * lx + cB * ly;
          coords[o + 2] = gZ * baseHz * 0.55;
          coords[o + 3] = Math.max(0.046 * bLen, 0.020);
          coords[o + 4] = Math.max(0.026 * bLen, 0.014);
          coords[o + 5] = Math.max(baseHz * 0.55, 0.014);
          coords[o + 6] = cB * ltx - sB * lty;
          coords[o + 7] = sB * ltx + cB * lty;
          coords[o + 8] = (7.85 + 1.15 * uJit) * x2Unquenched + 9.75 * (1.0 - x2Unquenched);
          coords[o + 9] = wItem;
          coords[o + 10] = 0.0; // standard ellipsoid on x2 ring
        } else {
          const hookLocal = chi * Math.sign(u || 1) * barHook(au) * bLen;
          const hookSlope = chi * hookDerivative + 2 * bend * u;
          const lx = u * bLen;
          // A broad, boxy inner orbital family gives way to a thinner
          // outer bar. Compress the Gaussian wings only inside the lens.
          const lens = 1 - smoothstep01(.34, .68, au);
          const barHalfWidth = bLen * (Math.max(.04, Math.min(.25, p.barWidth ?? .066)) + .016 * lens);
          const ly = barHalfWidth * (gLat + lens * (1.6 * Math.tanh(.85 * gLat) - gLat)) + hookLocal + bLen * bend * u * u;

          const xBuckle = au / 0.46;
          const peanutLobe = bp * xBuckle * xBuckle * Math.exp(-0.68 * xBuckle * xBuckle);
          // Marginalise the vertical distribution on either side of
          // the plane. For g ~ |N(0,1)|, t = tanh(1.65g), the moments
          // below are integrals over the positive half-normal. Keep
          // the two lobes and put the within-lobe variance into the
          // kernel instead of sampling a few isolated high-z orbits.
          const a = baseHz * (1 + .85 * peanutLobe);
          const b = bLen * .24 * peanutLobe;
          const mean = .79788456*a + .69647806*b;
          const variance = a*a + 2*.70409088*a*b + .57327826*b*b - mean*mean;
          const lz = gZ < 0 ? -mean : mean;

          const x = cB * lx - sB * ly;
          const y = sB * lx + cB * ly;
          // Blend orientation in ansae zone (|u| > 0.80) toward azimuthal handle arc!
          const wAnsaeArc = smoothstep01(0.78, 0.94, au) * 0.48;
          const barTx = cB - sB * hookSlope;
          const barTy = sB + cB * hookSlope;
          const phiWorld = Math.atan2(y, x);
          const arcTx = -Math.sign(u) * chi * Math.sin(phiWorld);
          const arcTy = Math.sign(u) * chi * Math.cos(phiWorld);
          const isAnsa = smoothstep01(0.76, 0.92, au);
          const barAge = uMode > .95 ? 9.1 + .4 * uJit
            : 9.9 - .21 * au + .28 * (uJit - .5);

          coords[o + 0] = x;
          coords[o + 1] = y;
          coords[o + 2] = lz;
          coords[o + 3] = Math.max((0.071 - 0.025 * isAnsa) * bLen, 0.032);
          coords[o + 4] = Math.max((0.035 * (1.0 - 0.22 * au) + 0.012 * isAnsa) * bLen, 0.022);
          coords[o + 5] = Math.hypot(Math.max(baseHz * (.72 + .9 * peanutLobe), .018), Math.sqrt(variance));
          coords[o + 6] = barTx * (1.0 - wAnsaeArc) + arcTx * wAnsaeArc;
          coords[o + 7] = barTy * (1.0 - wAnsaeArc) + arcTy * wAnsaeArc;
          coords[o + 8] = barAge;
          coords[o + 9] = wItem;
          coords[o + 10] = 2.26; // boxy generalized superellipsoid norm
        }
      }

      // Effective abundance of the mixed inner population, used in
      // both the mass debit and the emitted spectrum.
      const barLogZ = -.1;
      const totBarLum = totalStellarLum1e6LsunR * wBar;
      const denomBar = Math.max(wMaxSum, 1e-12);
      for (let i = 0; i < nBarActive; i++) {
        const o = i * 11;
        const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nBarEff - i, 0.0), 1.0);
        const lum = entrance * ((totBarLum * (coords[o + 9] ?? 1)) / denomBar);
        if (lum <= 1e-9) continue;
        discMass -= lum * stellarML(coords[o + 8]!, barLogZ) / totalStellarLum1e6LsunR;
        const qBar = quatFromTangentAndNormal(coords[o + 6] ?? cB, coords[o + 7] ?? sB, 0);

        writer.emit({
          x: coords[o + 0] ?? 0,
          y: coords[o + 1] ?? 0,
          z: coords[o + 2] ?? 0,
          sx: coords[o + 3] ?? 0.06,
          sy: coords[o + 4] ?? 0.035,
          sz: coords[o + 5] ?? 0.024,
          qx: qBar[0],
          qy: qBar[1],
          qz: qBar[2],
          qw: qBar[3],
          lum1e6Lsun: lum,
          u0: coords[o + 8] ?? 9.7,
          u1: barLogZ,
          tauV0: 0,
          microDetail: coords[o + 10] ?? 2.26,
          dustOrNeb: 0,
          clsId: (coords[o + 8] ?? 9.7) < 8.6 ? 1 : 0,
          component: SplatComponent.BAR,
          archetype: SplatArchetype.DIFFUSE_STELLAR,
          seedId: ID_BAR + i,
        });
      }
    }
  }

  // 4. Inner Resonance Ring + Fixed-Slot Smoothly Faded R1/R2 Outer Lindblad Resonance Ring!
  if (nRingMax > 0 && wRing > 1e-6 && (exactBudgetMode || ringVal > 1e-4)) {
    const gRing = 1;
    const nRingEff = gRing * nRingMax;
    const nRingActive = exactBudgetMode ? nRingMax : Math.min(nRingMax, Math.ceil(nRingEff));
    if (nRingActive > 0) {
      const rBarRef = Math.max(p.barLen, 0.25) * BAR_TIP_R;
      const rInnerBase = 0.38 * (1.0 - ctx.wBar) + ctx.wBar * Math.max(p.ringR, rBarRef);
      const rInnerSmooth = Math.max(p.ringR, 0.28) * (1.0 - ctx.wBar) + rInnerBase * ctx.wBar;
      // Unbarred and unrestricted rings remain hand-placed.
      const resonances = !p.unrestricted && barVal > 0 ? ctx.rings : null;
      const slots = Math.min(8, Math.max(1, Math.ceil(p.nRings)));
      const slot = (i: number) => p.unrestricted ? smoothstep01(i % slots, i % slots + 1, p.nRings) : i % 3 === 2 ? .78 * outerRing :
        i % 9 === 1 ? .7 * nuclearRing : 1.12 * innerRing;
      const cB = Math.cos(ctx.barAngleRad);
      const sB = Math.sin(ctx.barAngleRad);
      const isR1Perp = (seed & 1) === 0;
      const totRingLum = totalStellarLum1e6LsunR * wRing;

      // Active entrance-weighted normalization so ring conserves 100.00% of `totRingLum`!
      let ringWActive = 0.0;
      for (let i = 0; i < nRingActive; i++) {
        const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nRingEff - i, 0.0), 1.0);
        ringWActive += entrance * slot(i);
      }
      const denomRing = Math.max(ringWActive, 1e-12);

      for (let i = 0; i < nRingActive; i++) {
        const id = ID_RING + i;
        const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nRingEff - i, 0.0), 1.0);
        const lum = entrance * totRingLum * slot(i) / denomRing;
        if (lum <= 1e-9) continue;
        const outer = !p.unrestricted && i % 3 === 2;
        const nucleus = !p.unrestricted && i % 9 === 1;
        const rMajor = nucleus ? (resonances?.x2 ?? .17 * rBarRef) : outer
          ? (resonances?.outer ?? Math.min(rInnerSmooth * 2.19, 3.25))
          : (resonances?.inner ?? rInnerSmooth * (p.unrestricted ? 1 + .52 * (i % slots) : 1));
        const qAxis = outer ? 0.82 : 1.0 - 0.12 * ctx.wBar;
        const aEll = outer && isR1Perp ? rMajor * qAxis : rMajor;
        const bEll = outer && isR1Perp ? rMajor : rMajor * qAxis;

        const th = 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_STELLAR, id, 0);
        const gR = boxMullerF32(
          randF32(seed, STREAM_PHOTO_STELLAR, id, 1),
          randF32(seed, STREAM_PHOTO_STELLAR, id, 2),
        );
        const gZ = boxMullerF32(
          randF32(seed, STREAM_PHOTO_STELLAR, id, 3),
          randF32(seed, STREAM_PHOTO_STELLAR, id, 4),
        );
        const radSpread = 1.0 + gR * (outer ? 0.055 : 0.062);
        const lx = aEll * radSpread * Math.cos(th);
        const ly = bEll * radSpread * Math.sin(th);
        const x = cB * lx - sB * ly;
        const y = sB * lx + cB * ly;
        const r = Math.hypot(x, y);
        const phi = Math.atan2(y, x);
        const hzRing = Math.max(p.thick * 0.46, 0.015);
        const z = evalDiscWarpZ(ctx, r, phi) + gZ * hzRing;

        const ltx = -aEll * Math.sin(th);
        const lty = bEll * Math.cos(th);
        const qT = quatFromTangentAndNormal(cB * ltx - sB * lty, sB * ltx + cB * lty, 0);
        const [logAge, logZ] = evalTngStellarPopulation(
          ctx,
          r,
          Math.abs(gZ) * p.thick,
          outer ? 0.45 : 0.68,
          randF32(seed, STREAM_PHOTO_STELLAR, id, 5),
        );

        discMass -= lum * stellarML(logAge, logZ) / totalStellarLum1e6LsunR;
        writer.emit({
          x,
          y,
          z,
          sx: (nucleus ? .052 : .118) * Math.sqrt(rMajor),
          sy: 0.052 * Math.sqrt(rMajor),
          sz: hzRing,
          qx: qT[0],
          qy: qT[1],
          qz: qT[2],
          qw: qT[3],
          lum1e6Lsun: lum,
          u0: logAge,
          u1: logZ,
          tauV0: 0,
          microDetail: 0,
          dustOrNeb: 0,
          clsId: 1,
          component: SplatComponent.RING,
          archetype: SplatArchetype.DIFFUSE_STELLAR,
          seedId: id,
        });
      }
    }
  }

  // 5. Pour-Imani (2016) Dual-Population Thin + Thick Exponential Stellar Disc + Buta Bar-Swept Cavity!
  if (nDisc > 0 && wDisc + field > 1e-6) {
    const aStr = Math.min(Math.max(p.armStrength, 0), 1) * smoothstep01(0, 1, p.arms);
    const rotation = randF32(seed, STREAM_PHOTO_VARIATION, 57, 0);
    const offset = randF32(seed, STREAM_PHOTO_VARIATION, 57, 1);
    const dWeights = new Float64Array(nDisc);
    const dRec = new Float32Array(nDisc * 12);
    // Reserve a fixed thin-disc lane for the unresolved field. Keep the
    // thick (0) and spiral segment (1) lanes in the mass solve.
    const isField = (i: number) => field > 0 && i % 5 === 3;
    let fieldSum = 0, fieldMass = 0, dWSum = 0, thinMass = 0, thickMass = 0;
    const lop = p.lopsidedM1 ?? 0;
    const vdi = p.clumpVdi ?? 0;
    const ram = Math.min(Math.max(p.ramPressure ?? 0, 0), 1.0);

    const nIrrCenters = 7;
    const irrCenters: [number, number, number, number][] = [];
    if (isPureIrregular) {
      for (let c = 0; c < nIrrCenters; c++) {
        const rr = 0.25 + 1.55 * randF32(seed, STREAM_PHOTO_VARIATION, 700 + c, 0);
        const aa = 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, 700 + c, 1);
        const zz = (randF32(seed, STREAM_PHOTO_VARIATION, 700 + c, 2) - 0.5) * 0.35;
        const rad = 0.22 + 0.38 * randF32(seed, STREAM_PHOTO_VARIATION, 700 + c, 3);
        irrCenters.push([rr * Math.cos(aa), rr * Math.sin(aa), zz, rad]);
      }
    }

    // Fixed thick tracer IDs, variable mass per tracer (Yoachim & Dalcanton).
    const lowMass = 1 / (1 + (light.stellarMass / 1e10) ** .68);
    const massMetallicity = .24 * Math.tanh(Math.log10(light.stellarMass) - 10.4);
    const thickLight = .065 + .21 * lowMass;
    const breakRadius = p.discBreakRadius === undefined
      ? 2.15 + .88 * randF32(seed, STREAM_PHOTO_VARIATION, 59, 0)
      : Math.max(1.2, Math.min(4, p.discBreakRadius));
    const slope = p.discBreak ?? 1.05 + .75 * Math.sin(seed * 1.33);
    const densScale = Math.pow(Math.max(nDisc, 256) / 4400, -0.24);
    const mScale = p.arms > 2 ? 2.0 / Math.sqrt(p.arms * 2) : 1.0;

    const armCount = Math.max(1, Math.min(ctx.armsEff, p.arms));
    const whole = Math.floor(armCount);
    const blend = smoothstep01(whole, whole + 1, armCount);
    const start = .24 + ctx.wBar * (barTipRadius(ctx) - .24);
    const wave = p.scaffoldOnly ? 0 : aStr;
    const focus = smoothstep01(0, .45, wave);
    // Follow the requested narrow-arm width in the cross-stream
    // kernel as well as the scatter of its centres.
    const narrow = 1 - smoothstep01(.09, .21, p.armWidth);
    const sharpen = mix(.38 + .29 * narrow, .28 + .17 * narrow) * wave * (1 - smoothstep01(.23, .26, p.armWidth));
    // A spiral shock can crowd cold orbits without a Ferrers bar.
    // Keep the trapped fraction for the cavity and the ansae alone.
    // Shorter azimuthal wavelengths lose more contrast to smoothing.
    const multi = smoothstep01(2, 3, p.arms);
    const shock = trapping + (1 - trapping) * (.48 + .38 * multi) * focus * (1 - .8 * ctx.wFlocc);
    // A coherent m=1 response in the underlying disc, distinct from
    // the editable radial distortion. Grow towards the outer disc
    // (Rix & Zaritsky 1995). Normalize each light pool after weighting.
    const m1 = wave * (1 - .55 * multi) * smoothstep01(0, .55, p.vary ?? .42)
      * (.19 + .11 * randF32(seed, STREAM_PHOTO_VARIATION, 59, 1));
    const direction = ctx.arms[0]!.beat;
    // Reuse the exact angular residuals for the broad and narrow wakes.
    const residuals: number[] = [];
    const transient = mixing * smoothstep01(0, .38, p.vary ?? .42) * (1 - .6 * multi);
    for (let i = 0; i < nDisc; i++) {
      const id = ID_DISC + i;
      const isThick = !isPureIrregular && i % 5 === 0;
      const u1 = Math.max(randF32(seed, STREAM_PHOTO_STELLAR, id, 0), 1e-6);
      const u2 = Math.max(randF32(seed, STREAM_PHOTO_STELLAR, id, 1), 1e-6);
      // A randomly shifted low-discrepancy sequence covers the smooth
      // exponential without shot-noise holes. Invert (1+x) exp(-x) = 1-u
      // in log space. The sequence is independent of the live pool size.
      // Decimating the same R2 sequence every fifth point aliases
      // the third angular harmonic. Give each lane a translated net.
      const lane = i % 5;
      const sample = (i - lane) / 5;
      const u = (offset + .2 * lane + sample * .7548776662466927) % 1;
      const t = Math.max(1e-10, -Math.log(1 - .998 * u));
      let radius = t + Math.sqrt(2 * t);
      for (let j = 0; j < 3; ++j) radius -= (radius - Math.log1p(radius) - t) * (1 + radius) / radius;
      let r = radius * SCENE_RD * (isThick ? 1.16 : .92);
      let phi = 2 * Math.PI * ((rotation + .4 * lane + sample * .5698402909980532) % 1);

      // Importance sample narrow features directly. One fixed substream
      // traces the wave and another follows independently sheared short
      // arcs. Fade their light, never reassign an ID on a flocc edit.
      const segment = !isPureIrregular && i % 5 === 1 && wave > 0;
      let knot = 0;
      let segmentWeight = 0, segmentPitch = ctx.tanPitch, width = 1, crest = 0;
      if (segment) {
        const originalR = r, originalPhi = phi;
        const scatter = boxMullerF32(u1, u2);
        if (i % 10 === 1) {
          const arc = ctx.flocWavelets[Math.floor(i / 10) % ctx.flocWavelets.length]!;
          const along = (u - .5) * 3 * arc.dPhiHalf;
          segmentPitch = arc.tanPitchLocal;
          phi = arc.phi0 + along;
          r = arc.r0 * Math.exp(ctx.winding * along * segmentPitch + .055 * scatter);
          segmentWeight = (.15 + 1.6 * ctx.wFlocc) * arc.amp * r * Math.exp(1.65 - r / SCENE_RD);
        } else {
          // Start the trapped stream at the ansae. A shifted exponential
          // in distance along the arm gives finite launch density.
          r = start + .38 * radius + barVal * (.46 * t - .38 * radius);
          const pick = randF32(seed, STREAM_PHOTO_STELLAR, id, 7);
          const k = Math.floor(pick * whole);
          const angle = spiralArmAngleAtR(ctx, k, r);
          const other = blend ? Math.floor(pick * (whole + 1)) : k;
          const next = other === k ? angle : spiralArmAngleAtR(ctx, other, r);
          const phase = (1 - blend) * ctx.arms[k]!.beat + blend * ctx.arms[other]!.beat;
          // Interference of two sheared modes. At a crest the same
          // stream narrows and carries younger, more luminous stars.
          const compression = Math.sin(9*r + phase) + .75 * Math.sin(17*r - 2*phase);
          // A slow one-sided mode changes the run of pitch and
          // crowding over a longer arc than the short shocks.
          const azimuth = angle + blend * (next - angle);
          const beat = (1 - .6 * multi) * Math.sin(azimuth - direction - ctx.winding * 1.65 * (r - start));
          const envelope = smoothstep01(start, start + .5, r);
          width = 1 - .22 * compression + .16 * beat * envelope;
          crest = smoothstep01(.15, 1.6, compression);
          phi = azimuth + ctx.winding * envelope * ((.28 - .15 * shock) * beat * mScale + .065 * compression)
            + scatter * width * (.055 + .29 * p.armWidth);
          segmentPitch *= (1 - blend) * ctx.arms[k]!.pitchMult + blend * ctx.arms[other]!.pitchMult;
          // The coherent launch precedes the shearing packets. Match the
          // tangent of barWindingCpu and keep both ends populated.
          const launch = barVal * (1 - smoothstep01(start, start + .38, r));
          // Finite associations ride on top of the continuous stream.
          // Interference gives uneven spacings. Leave the hook tangent
          // and the underlying old stream intact at launch.
          const distance = r - start;
          const packets = Math.sin(78 * distance + phase + Math.sin(32 * distance))
            + .68 * Math.sin(121 * distance - phase);
          knot = shock * focus * smoothstep01(.01, .07, distance)
            * smoothstep01(.18, 1.15, packets);
          // Compress the distribution of centres without shortening
          // the parent stream. The old population bridges the gaps.
          phi -= .82 * knot * scatter * width * (.055 + .29 * p.armWidth);
          crest += (1 - crest) * knot;
          // A knot is denser and younger, not a smaller kernel: compact
          // associations are drawn as OB clusters with member stars, and
          // a shrunken packet would be one isolated puff of their light.
          segmentPitch *= 1 - .5 * launch;
          // The short waves modulate a longer, one-sided mode. Suppress
          // the continuous stream on the weak side between associations.
          const outerStream = trapping * envelope;
          // A sheared segment loses coherence over a few tenths of Rd.
          // Use a separate phase per arm and fade through the old wake.
          const packet = Math.sin(14 * distance + 2 * phase + .85 * Math.sin(9 * r - phase));
          const loss = transient * envelope * smoothstep01(-.25, .82, packet);
          phi += bend * Math.cos(azimuth - ctx.barAngleRad) * (1 - envelope);
          phi += transient * (.21 * packet * envelope
            + .28 * launch * Math.sin(phase) * smoothstep01(0, .11, distance));
          const weak = .5 - .5 * Math.cos(azimuth - direction - ctx.winding * 3 * distance);
          // Finite coherence length on both sides. Let the strong
          // arm disperse too, with independent phases for each arm.
          const gap = smoothstep01(-.25, .8, Math.sin(19 * distance + phase)
            + .45 * Math.sin(33 * distance - phase));
          const occupancy = smoothstep01(-.8, .75, packets);
          // In an asymmetric disc the recurrent shocks also lose phase
          // coherence between launch and the outer envelope. Move the
          // associations with their parent stream, including bright knots.
          const drift = trapping * Math.min(1, lop * 3) * smoothstep01(.05, .4, distance);
          phi += drift * (.21 * Math.sin(17 * distance + phase) + .13 * scatter);
          const disperse = outerStream * gap * (1 - knot);
          width *= 1 + 1.4 * disperse + .7 * loss;
          phi += .16 * disperse * scatter;
          phi += ctx.winding * outerStream * .065 * Math.sin(31 * distance + phase);
          segmentWeight = .30 * (1 - .76 * loss) * (1 - .83 * disperse) * (1 - ctx.wFlocc) * (1.28 + .68 * compression * (1 - launch) + launch * mix(1.45, .62 + .54 * Math.cos(phase)))
            * (1 - .81 * beat * envelope)
            * (1 + outerStream * ((2.8 * occupancy + .52) * (1 - .79 * weak) - 1));
        }
        r = originalR + focus * (r - originalR);
        phi = originalPhi + focus * (phi - originalPhi);
      }

      if (lop > 0) {
        r *= 1.0 + lop * 0.42 * Math.tanh(r) * Math.cos(phi - 0.6);
      }

      const gZ = boxMullerF32(
        randF32(seed, STREAM_PHOTO_STELLAR, id, 3),
        randF32(seed, STREAM_PHOTO_STELLAR, id, 4),
      );
      // Zero [0.04..0.06] thickness clamp deadzone!
      // Cold associations are compact vertically too. Otherwise a
      // projected knot becomes a streak along the minor axis.
      const zThick = isThick ? Math.max(p.thick * mix(2.15, 1.58), 0.045)
        : Math.max(p.thick * mix(.68, .55) * (1 - mix(.8, .69) * knot), .015);
      const flare = 1 + mix(.16 * Math.max(r - 1.5, 0), .38 * smoothstep01(1.45, 2.65, r));
      let x = r * Math.cos(phi);
      let y = r * Math.sin(phi);
      let z = evalDiscWarpZ(ctx, r, phi) + gZ * zThick * flare;

      if (isPureIrregular && irrCenters.length > 0 && i % 4 !== 0) {
        const cc = irrCenters[i % irrCenters.length]!;
        const gx = boxMullerF32(u1, randF32(seed, STREAM_PHOTO_STELLAR, id, 6));
        const gy = boxMullerF32(u2, randF32(seed, STREAM_PHOTO_STELLAR, id, 7));
        x = cc[0] + gx * cc[3];
        y = cc[1] + gy * cc[3];
        z = cc[2] + gZ * cc[3] * 0.52;
        r = Math.hypot(x, y);
        phi = Math.atan2(y, x);
      }

      const sp =
        segment || isThick || isPureIrregular
          ? { ridge: segment ? .68 * focus : 0, spurRidge: 0, nearestArm: 0, tangentAngle: phi + ctx.winding * (Math.PI * .5 - (segment ? Math.atan(segmentPitch) : 0)) }
          : evalSpiralResponse(ctx, r, phi, 0, residuals);
      const uPop = randF32(seed, STREAM_PHOTO_STELLAR, id, 5);
      const armBoost = isThick ? 0 : Math.min(sp.ridge + 0.5 * sp.spurRidge, 1.0) * aStr;
      let [logAge, logZ] = evalTngStellarPopulation(
        ctx,
        r,
        isThick ? p.thick * 2.0 : Math.abs(gZ) * zThick,
        isPureIrregular ? 0.65 : (segment ? .08 + 2.15 * crest : .32) * armBoost,
        uPop,
      );
      // Keep the vertical gradient. Add a smooth abundance decline
      // across the outer disc, weaker for radially mixed barred discs.
      const outer = smoothstep01(1.6, 3.4, r / SCENE_RD) * (.38 - .12 * trapping);
      const enrichment = isThick ? 0 : .21 * Math.min(Math.abs(gZ) * zThick / Math.max(p.thick, .02), 1.2);
      logZ = Math.min(.25, Math.max(-1.45, logZ + enrichment + massMetallicity - .24 * Math.min(r, 2) - outer));
      // Inflow after pericentre replenishes the inner disc, not detached material.
      const inflow = smoothstep01(0, 90, p.stellarTimeMyr ?? 0) * (1 - smoothstep01(.35, 1.3, r));
      logAge -= inflow * light.activity * (1.72 - uPop);
      if (!isThick && !segment) logAge += trapping * light.activity * .54 * (uPop - .5);
      // Outer discs turn up in age beyond the star-forming edge.
      logAge += .45 * smoothstep01(breakRadius * SCENE_RD, (breakRadius + 2) * SCENE_RD, r) * (1 - smoothstep01(9.5, 10, logAge));
      // Post-cloud stars disperse on a shorter clock than the mixed
      // disc. Keep a young tail only near a compression maximum, fading
      // into the older arm downstream and inside quenched regions.
      const emerging = crest * crest * focus * light.activity * smoothstep01(.3, .9, uPop);
      logAge += emerging * (8.1 - logAge) * smoothstep01(p.quenchRadius ?? 0, (p.quenchRadius ?? 0) + .25, r);
      if (isThick) {
        // Yoachim & Dalcanton (2006) / TNG50: high-|z| thick stellar discs are strictly old (>5.5 Gyr) metal-poor Pop II!
        logAge = Math.max(logAge, 9.74 + 0.28 * uPop);
        logZ = Math.min(logZ, -0.32);
      }
      if ((vdi > 1e-3 || isPureIrregular) && !isThick) {
        const boost = Math.max(vdi, p.irregularMode ?? 0);
        logAge = Math.max(7.25, logAge - 1.2 * boost);
        logZ = Math.max(-1.05, logZ - 0.45 * boost);
      }

      // Buta (2017) bar-swept kidney-bean cavity evacuation & age quenching beside the bar shaft!
      // Old phase-mixed stars partially fill the star formation desert.
      const barGap = isThick || isPureIrregular ? 1 : .85 + .15 * evalBarSweptGap(ctx, x, y);
      logAge += Math.min(Math.max(0, 10.05 - logAge), .36 * (1 - barGap));

      // Physics fix (Jellyfish JW100 / ESO 137-001): ICM ram pressure acts ONLY on collisional ISM gas
      // (newly formed <80 Myr stars born in stripped gas), leaving the old golden stellar disc symmetric!
      const youngGasBorn = 1.0 - smoothstep01(7.65, 8.25, logAge);
      if (ram > 1e-4 && youngGasBorn > 1e-3 && !isThick && r > 1.05) {
        const cRam = Math.cos(ctx.ramAngleRad);
        const sRam = Math.sin(ctx.ramAngleRad);
        const windDot = Math.cos(phi - ctx.ramAngleRad);
        const effRam = ram * youngGasBorn;
        if (windDot < 0) {
          const comp = 1.0 - 0.22 * effRam * Math.min((r - 1.05) * 0.6, 1.0) * -windDot;
          x *= comp;
          y *= comp;
        } else {
          const tail = effRam * 0.92 * Math.pow(Math.max(r - 0.98, 0), 1.25) * windDot;
          x += cRam * tail;
          y += sRam * tail;
          z -= 0.14 * tail;
        }
      }

      // Mix the old density wave with shorter-lived, sheared segments.
      // The same local compression changes the width and the SSP age.
      const armNarrow = armBoost;
      let normW = 1;
      if (segment) {
        // Old orbit crowding strengthens outside the bar. The stars
        // survive downstream, even where the shock no longer forms OB
        // associations. Keep these segments broader than the birth sites.
        const crowding = .22 + .28 * smoothstep01(start, start + .65, r)
          + (4.15 - 1.52 * barVal) * smoothstep01(2.6 * SCENE_RD, 3.25 * SCENE_RD, r)
          + .62 * barVal + 1.5 * (shock - trapping) * (1 - smoothstep01(1.3, 1.9, r));
        normW = barGap * (1 - focus + wave * segmentWeight * crowding * (1 + 1.25 * knot));
      } else if (!isThick && !isPureIrregular) {
        const pot = evalSpiralPotentialResponse(ctx, r, phi, residuals);
        // Cold stars accumulate in a broader wake around the shock.
        // Normalize with the rest of the disc, including the interarm deficit.
        const response = shock * wave * smoothstep01(start - .15, start + .35, r);
        normW *= 1 + response * (2.1 * pot - .72);
        const packet = .72 + .28 * Math.sin(12*r + 3*phi + seed);
        const young = 1 - smoothstep01(8.35, 9.45, logAge);
        const ridge = sp.ridge * packet + 1.25 * sp.spurRidge;
        normW *= barGap * (1 + aStr * (.12 * pot +
          (.12 + .18 * young + .55 * ctx.wFlocc + (isField(i) ? .25 * trapping : 0)) * ridge));
      }

      const f = segment ? focus : 0;
      // Smaller smoothing lengths reveal the non-axisymmetric
      // response in the cold disc without thinning the thick sheet.
      const cold = isThick || isPureIrregular ? 0 : shock * light.activity;
      const outerCold = narrow * smoothstep01(.75, 1.5, r);
      const smoothing = (1 - cold * (isField(i) ? .41 : .28))
        * (1 - outerCold * (isThick || isPureIrregular ? 0 : mix(.42, .24) * wave));
      const sx = f * (1 - mix(.32, .18) * outerCold) * (.099 + .065 * r)
        + (1 - f) * smoothing * Math.min((.082 + .058 * r) * densScale, .36);
      const syBase = (.074 + .055 * r) * (1 - .30 * armNarrow);
      const sy = f * width * (.035 + .021 * r) * (1 - sharpen * smoothstep01(.45, 1.2, r)) +
        (1 - f) * smoothing * Math.min(Math.max(syBase * densScale * mScale, .025), .32);
      const sz = Math.max(zThick * 0.76, 0.015);

      const edge = Math.max(0, Math.min(9, r / SCENE_RD) - breakRadius);
      normW *= (isThick ? 5 * thickLight : 1.25 * (1 - thickLight)) *
        Math.exp(-(isThick ? 0 : slope) * edge * edge / (.26 + edge));
      // Confine the cold response to the star-forming disc. The hotter
      // sheet extends further and has a shallower taper.
      const rim = trapping * focus * smoothstep01(2.65, 3.85, r / SCENE_RD);
      normW *= 1 - rim * (isThick ? .36 : segment ? .87 : .55);
      // Bar trapping depletes the inner cold disc. Redistribute
      // the same light through the existing population normalizers.
      if (!isThick && !isPureIrregular) {
        const swept = trapping *
          (1 - smoothstep01(.78, 1.26, r / Math.max(.25, p.barLen)));
        normW *= 1 - (isField(i) ? .99 : .39) * swept;
      }
      if (!isPureIrregular && m1 > 0) {
        const phase = phi - direction;
        const response = Math.sin(phase) + .36 * Math.sin(3 * phase - ctx.winding * 7 * r);
        normW *= 1 - m1 * smoothstep01(.65, 2.25, r / SCENE_RD) * response;
      }
      // A displaced outer disc crowds orbits on one side. Apply
      // the same dipole to packets and field before mass normalization.
      if (lop > 0 && !isPureIrregular) {
        const tide = Math.min(1, lop) * smoothstep01(1.3, 2.9, r / SCENE_RD);
        normW *= 1 + tide * (segment ? .98 : .68) * Math.cos(phi - .6);
      }
      let ml: number;
      if (isField(i)) {
        // Recently dispersed stars form over a longer radial scale
        // than the mass-bearing disc. Their birth abundance follows
        // the midplane. Suppress the youngest tail inside the bar.
        const inner = 1 - smoothstep01(1, breakRadius, r / SCENE_RD);
        // A spread in dissolution ages keeps the bright tail of the
        // luminosity function even when the mean approaches 1 Gyr.
        logAge = light.fieldAge + light.activity * (.32 * inner + .72 * (uPop - .5));
        logZ = Math.max(-1.45, Math.min(.25, .08 + massMetallicity - .35 * Math.min(r, 2) - outer));
        fieldSum += normW;
        ml = stellarML(logAge, logZ);
        fieldMass += normW * ml;
      } else {
        ml = stellarML(logAge, logZ);
        dWSum += normW;
        if (isThick) thickMass += normW * ml;
        else thinMass += normW * ml;
      }
      dRec[i * 12 + 11] = ml;
      dWeights[i] = normW;
      const o = i * 12;
      dRec[o + 0] = x;
      dRec[o + 1] = y;
      dRec[o + 2] = z;
      dRec[o + 3] = sx;
      dRec[o + 4] = sy;
      dRec[o + 5] = sz;
      dRec[o + 6] = sp.tangentAngle;
      dRec[o + 7] = logAge;
      dRec[o + 8] = logZ;
      // Sign: arm class. Magnitude above one: the segment's share of
      // young associations, rendered as clumps rather than one smooth
      // kernel (a stellar complex is an aggregate, not a Gaussian).
      dRec[o + 9] = (armNarrow > 0.25 ? 1 : -1) * (1 + f);
      dRec[o + 10] = id;
    }

    // Solve the mean age of the thin component once, preserving the
    // radial M/L ratios and every light weight. Extreme handmade mixes
    // saturate at the oldest/youngest available SSP.
    if (fieldSum) discMass += (light.field + light.resolved) / light.diffuse * (tracerML - fieldMass / fieldSum);
    const target = discMass * dWSum / Math.max(wDisc, 1e-9) - thickMass;
    let scaleML = Math.max(.01, target / Math.max(1e-9, thinMass));
    // Low-Z old populations can hit the age ceiling. Reallocate their
    // excess mass among the unsaturated stars, preserving relative M/L.
    for (let pass = 0; pass < 4 && scaleML > 1; pass++) {
      let capped = 0, free = thinMass;
      for (let i = 0; i < nDisc; i++) {
        if (isField(i) || (!isPureIrregular && i % 5 === 0)) continue;
        const ml = dRec[12*i + 11]!;
        const limit = stellarML(10.15, dRec[12*i + 8]!);
        if (scaleML * ml > limit) {
          capped += dWeights[i]! * limit;
          free -= dWeights[i]! * ml;
        }
      }
      if (free <= 1e-6 * thinMass || target - capped <= 1.00001 * scaleML * free) break;
      scaleML = (target - capped) / free;
    }
    // A tiny exact budget may have no field slot. Fold that share back in.
    const discScale = totalStellarLum1e6LsunR * (wDisc + (fieldSum ? 0 : field)) / Math.max(dWSum, 1e-8);
    const fieldStart = writer.count;
    if (fieldSum) fieldSlot = index => index >= fieldStart && index < fieldStart + nDisc && isField(index - fieldStart);
    const fieldScale = fieldSum ? totalStellarLum1e6LsunR * field / fieldSum : 0;
    for (let i = 0; i < nDisc; i++) {
      const o = i * 12;
      const unresolved = isField(i);
      const lum = (unresolved ? fieldScale : discScale) * dWeights[i]!;
      const ang = dRec[o + 6] ?? 0;
      const q = quatFromTangentAndNormal(Math.cos(ang), Math.sin(ang), 0);

      writer.emit({
        x: dRec[o + 0] ?? 0,
        y: dRec[o + 1] ?? 0,
        z: dRec[o + 2] ?? 0,
        sx: dRec[o + 3] ?? 0.1,
        sy: dRec[o + 4] ?? 0.08,
        sz: dRec[o + 5] ?? 0.03,
        qx: q[0],
        qy: q[1],
        qz: q[2],
        qw: q[3],
        lum1e6Lsun: lum,
        u0: unresolved || (i % 5 === 0 && !isPureIrregular) ? dRec[o+7]! : discAge(scaleML * dRec[o+11]!, dRec[o+8]!),
        u1: dRec[o + 8] ?? 0.0,
        tauV0: 0,
        microDetail: Math.abs(dRec[o + 9] ?? 1) - 1,
        // Leaky-HII Diffuse Ionised Gas (DIG) Balmer emission on young <20 Myr arm sheets (zero added splat width!)
        dustOrNeb: !unresolved && (dRec[o + 7] ?? 9.5) < 7.3 ? 0.22 : 0,
        clsId: (dRec[o + 9] ?? -1) > 0 ? 1 : 0,
        component: SplatComponent.DISC,
        archetype: SplatArchetype.DIFFUSE_STELLAR,
        seedId: dRec[o + 10] ?? i,
      });
    }
  }

  // 6. Off-Centre Eccentric Collisional Ring + Irregular Branching Spokes + Bullet Intruder (Cartwheel ESO 350-40!)
  if (nCollMax > 0 && fColl > 1e-6 && (exactBudgetMode || collVal > 1e-4)) {
    const gColl = exactBudgetMode ? 1.0 : Math.pow(collVal, 0.65);
    const nEff = gColl * nCollMax;
    const nActive = exactBudgetMode ? nCollMax : Math.min(nCollMax, Math.ceil(nEff));
    const totCollLum = totalStellarLum1e6LsunR * fColl;

    // Reserve 8% of collisional budget for the off-centre compact bullet intruder galaxy at (-2.25, +0.96, +0.34)
    const nIntruder = Math.min(Math.max(12, Math.round(nCollMax * 0.08)), Math.floor(nActive * 0.25));
    const nRingPool = Math.max(1, nCollMax - nIntruder);
    const nRingActive = Math.max(0, nActive - nIntruder);
    if (nIntruder > 0 && nActive >= nIntruder) {
      emitMgeSpheroid3D({
        writer,
        seed: (seed + 35040) >>> 0,
        idBase: ID_COLL_RING + 45000,
        nSplats: nIntruder,
        totalLum: totCollLum * 0.08 * gColl,
        cx: -2.25,
        cy: 0.96,
        cz: 0.34,
        rEff: 0.19,
        sersicN: 2.6,
        qFlat: 0.76,
        prolate: false,
        coreBreak: 0,
        boxyA4: 0,
        baseAngleRad: -0.4,
        twistDeg: 0,
        component: SplatComponent.BULGE,
      });
    }

    // Off-centre impact geometry (Lynds & Toomre 1976; Appleton & Struck-Marcell 1996):
    // Outer ring centre displaced by (+0.24, -0.09) relative to golden S0 nucleus + inner ring, elliptically compressed (q = 0.85)!
    const cxRim = 0.24;
    const cyRim = -0.09;
    const rRimBase = 2.34;
    const qRim = 0.85;
    const paRim = 0.34;
    const cPa = Math.cos(paRim);
    const sPa = Math.sin(paRim);
    const rInner = 0.56;
    const nSpokes = 14;
    // Irregular seeded spoke base azimuths + bifurcation weights (zero clockwork 40-deg symmetry!)
    const spokeAngles = new Float64Array(nSpokes);
    const spokeCurv = new Float64Array(nSpokes);
    for (let s = 0; s < nSpokes; s++) {
      const jAng = (randF32(seed, STREAM_PHOTO_VARIATION, 710 + s, 0) - 0.5) * 0.34;
      spokeAngles[s] = (2.0 * Math.PI * s) / nSpokes + jAng;
      spokeCurv[s] = 0.42 + 0.46 * randF32(seed, STREAM_PHOTO_VARIATION, 710 + s, 1);
    }

    const lumEach = (totCollLum * 0.92) / nRingPool;
    for (let i = 0; i < nRingActive; i++) {
      const id = ID_COLL_RING + i;
      const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nEff - (nIntruder + i), 0.0), 1.0);
      const uType = randF32(seed, STREAM_PHOTO_STELLAR, id, 0);
      const g1 = boxMullerF32(
        randF32(seed, STREAM_PHOTO_STELLAR, id, 1),
        randF32(seed, STREAM_PHOTO_STELLAR, id, 2),
      );
      const gZ = boxMullerF32(
        randF32(seed, STREAM_PHOTO_STELLAR, id, 3),
        randF32(seed, STREAM_PHOTO_STELLAR, id, 4),
      );
      const uPhi = randF32(seed, STREAM_PHOTO_STELLAR, id, 5);
      const uClump = randF32(seed, STREAM_PHOTO_STELLAR, id, 6);

      let wx = 0;
      let wy = 0;
      let wz = gZ * 0.022;
      let logAge = 7.15;
      let sx = 0.095;
      let sy = 0.032;
      let tang = 0;
      let wMod = 1.0;

      if (uType < 0.56) {
        // Beaded asymmetric outer shock rim: 18 starburst super-complexes + crescent compression on (+X, -Y) impact side!
        const beadIdx = Math.floor(uPhi * 18.0);
        const beadCenter = ((beadIdx + 0.5) / 18.0) * 2.0 * Math.PI + 0.09 * Math.sin(beadIdx * 2.7 + seed);
        const phi = uClump < 0.68 ? beadCenter + g1 * 0.065 : 2.0 * Math.PI * uPhi;
        // Asymmetric shock front: razor-sharp outer cliff (`0.018`) vs trailing aging interior wake (`0.22`)!
        const dr = g1 > 0 ? g1 * 0.018 : -Math.abs(g1) * 0.16 * Math.pow(uClump, 0.7);
        const rLoc = rRimBase + dr + 0.04 * Math.sin(3.0 * phi + 1.1);
        const lx = rLoc * Math.cos(phi);
        const ly = rLoc * qRim * Math.sin(phi);
        wx = cxRim + cPa * lx - sPa * ly;
        wy = cyRim + sPa * lx + cPa * ly;
        const dxT = -Math.sin(phi);
        const dyT = qRim * Math.cos(phi);
        tang = Math.atan2(sPa * dxT + cPa * dyT, cPa * dxT - sPa * dyT);
        logAge = 6.45 + 2.45 * Math.max(-dr, 0.0);
        // Azimuthal crescent enhancement + dark dust notch gaps
        const crescent = 1.0 + 0.36 * Math.cos(phi - 0.55);
        const notch = 0.55 + 0.65 * Math.max(Math.sin(phi * 9.0 + Math.cos(phi * 4.0)), -0.35);
        wMod = crescent * notch;
        sx = 0.092;
        sy = dr > -0.03 ? 0.022 : 0.045;
      } else if (uType < 0.75) {
        // Warm golden-ivory inner S0 ring centered near primary nucleus (0, 0)
        const phi = 2.0 * Math.PI * uPhi;
        const r = rInner * (1.0 + 0.08 * Math.cos(2.0 * phi - 0.4)) + g1 * 0.048;
        wx = r * Math.cos(phi);
        wy = r * Math.sin(phi);
        tang = phi + Math.PI * 0.5;
        logAge = 9.38 + 0.25 * (uClump - 0.5);
        sx = 0.095;
        sy = 0.044;
      } else {
        // Irregular, narrow, branching wagon-wheel filaments connecting inner S0 ring (0,0) to eccentric outer rim!
        const spIdx = i % nSpokes;
        const frac = Math.pow(uPhi, 0.92);
        const branchShift = frac > 0.45 && (i & 3) === 0 ? (frac - 0.45) * 0.26 * ((i & 4) ? 1 : -1) : 0.0;
        const phiIn = spokeAngles[spIdx]! + branchShift;
        const phiOut = phiIn + ctx.winding * spokeCurv[spIdx]! * Math.log(1.0 + 2.8 * frac) + g1 * 0.024;
        const pInX = rInner * Math.cos(phiIn);
        const pInY = rInner * Math.sin(phiIn);
        const lxOut = rRimBase * Math.cos(phiOut);
        const lyOut = rRimBase * qRim * Math.sin(phiOut);
        const pOutX = cxRim + cPa * lxOut - sPa * lyOut;
        const pOutY = cyRim + sPa * lxOut + cPa * lyOut;
        // Curved logarithmic-like interpolation between inner S0 ring and eccentric outer rim
        const bow = ctx.winding * 0.22 * Math.sin(Math.PI * frac);
        const dxS = pOutX - pInX;
        const dyS = pOutY - pInY;
        const lenS = Math.max(Math.hypot(dxS, dyS), 0.2);
        wx = pInX + frac * dxS - (dyS / lenS) * bow;
        wy = pInY + frac * dyS + (dxS / lenS) * bow;
        const txS = dxS - (dyS / lenS) * bow * Math.PI * Math.cos(Math.PI * frac);
        const tyS = dyS + (dxS / lenS) * bow * Math.PI * Math.cos(Math.PI * frac);
        tang = Math.atan2(tyS, txS);
        logAge = 8.15 + 1.15 * (1.0 - frac);
        sx = 0.098;
        sy = 0.022;
        wMod = 0.75 + 0.55 * Math.sin(frac * 9.5 + spIdx);
      }

      const q = quatFromTangentAndNormal(Math.cos(tang), Math.sin(tang), 0);
      writer.emit({
        x: wx,
        y: wy,
        z: wz,
        sx,
        sy,
        sz: 0.022,
        qx: q[0],
        qy: q[1],
        qz: q[2],
        qw: q[3],
        lum1e6Lsun: entrance * lumEach * wMod,
        u0: Math.min(logAge, 9.85),
        u1: -0.25,
        tauV0: 0,
        microDetail: 0,
        dustOrNeb: 0.0,
        clsId: logAge < 8.0 ? 1 : 0,
        component: SplatComponent.RING,
        archetype: SplatArchetype.DIFFUSE_STELLAR,
        seedId: id,
      });
    }
  }

  // 7. Orthogonal Polar Ring with 2-Arm Self-Gravitating Spiral Wave (NGC 4650A, rank-gated from 0.00!)
  if (nPolarMax > 0 && fPolar > 1e-6 && (exactBudgetMode || polarVal > 1e-4)) {
    const gPol = exactBudgetMode ? 1.0 : Math.pow(polarVal, 0.65);
    const nEff = gPol * nPolarMax;
    const nActive = exactBudgetMode ? nPolarMax : Math.min(nPolarMax, Math.ceil(nEff));
    const tilt = ((p.polarTiltDeg ?? 84) * Math.PI) / 180;
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);

    let polWMax = 0.0;
    for (let i = 0; i < nPolarMax; i++) {
      const id = ID_POLAR_RING + i;
      const phi = 2 * Math.PI * randF32(seed, STREAM_PHOTO_STELLAR, id, 0);
      const r = 1.45 + 0.92 * randF32(seed, STREAM_PHOTO_STELLAR, id, 1);
      polWMax += 1.0 + 0.62 * Math.cos(2.0 * (phi - 3.2 * Math.log(r / 1.5)));
    }
    const totPolLum = totalStellarLum1e6LsunR * fPolar;

    for (let i = 0; i < nActive; i++) {
      const id = ID_POLAR_RING + i;
      const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nEff - i, 0.0), 1.0);
      const phi = 2 * Math.PI * randF32(seed, STREAM_PHOTO_STELLAR, id, 0);
      const r = 1.45 + 0.92 * randF32(seed, STREAM_PHOTO_STELLAR, id, 1);
      const gZ = boxMullerF32(
        randF32(seed, STREAM_PHOTO_STELLAR, id, 2),
        randF32(seed, STREAM_PHOTO_STELLAR, id, 3),
      );
      const wave = 1.0 + 0.62 * Math.cos(2.0 * (phi - 3.2 * Math.log(r / 1.5)));
      const warpPol = 0.06 * (r - 1.5) * Math.sin(phi);
      const lx = r * Math.cos(phi);
      const ly = r * Math.sin(phi);
      const lz = warpPol + gZ * 0.05;
      const x = lx;
      const y = ct * ly - st * lz;
      const z = st * ly + ct * lz;
      const q = quatFromTangentAndNormal(-Math.sin(phi), ct * Math.cos(phi), st * Math.cos(phi), 0, -st, ct);

      writer.emit({
        x,
        y,
        z,
        sx: 0.16,
        sy: 0.075,
        sz: 0.038,
        qx: q[0],
        qy: q[1],
        qz: q[2],
        qw: q[3],
        lum1e6Lsun: entrance * ((totPolLum * wave) / Math.max(polWMax, 1e-8)),
        u0: 7.35 + 0.85 * randF32(seed, STREAM_PHOTO_STELLAR, id, 4) - 0.32 * (wave - 1.0),
        u1: -0.35,
        tauV0: 0,
        microDetail: 0,
        dustOrNeb: 0.0,
        clsId: 1,
        component: SplatComponent.RING,
        archetype: SplatArchetype.DIFFUSE_STELLAR,
        seedId: id,
      });
    }
  }

  // 8. M87 Relativistic Synchrotron Jet (Gamma = 5 Beaming + HST-1 + Knot A + Symmetric Outer Radio Lobes!)
  if (nJetMax > 0 && fJet > 1e-6 && (exactBudgetMode || jetVal > 1e-4)) {
    const gJet = exactBudgetMode ? 1.0 : Math.pow(jetVal, 0.60);
    const nEff = gJet * nJetMax;
    const nActive = exactBudgetMode ? nJetMax : Math.min(nJetMax, Math.ceil(nEff));
    if (nActive > 0) {
      const totJetLum = totalStellarLum1e6LsunR * fJet;
      const azJet = randF32(seed, STREAM_PHOTO_VARIATION, 800, 0) * Math.PI * 2.0;
      const tiltJet = ((p.jetTiltDeg ?? 18) * Math.PI) / 180;
      const dx = Math.sin(tiltJet) * Math.cos(azJet);
      const dy = Math.sin(tiltJet) * Math.sin(azJet);
      const dz = Math.cos(tiltJet);
      const e1x = -Math.sin(azJet);
      const e1y = Math.cos(azJet);
      const e1z = 0;
      const e2x = dy * e1z - dz * e1y;
      const e2y = dz * e1x - dx * e1z;
      const e2z = dx * e1y - dy * e1x;
      const jetLenBase = 1.55 + 1.40 * ctx.wEllip;
      const jetLen = jetLenBase * (0.22 + 0.98 * Math.pow(jetVal, 0.58));
      // M87 shock knots: HST-1 (0.07), D (0.21), E/F (0.36), Knot A Mach disk (0.52), B (0.65), C (0.77)
      const knotFracs = [0.07, 0.21, 0.36, 0.52, 0.65, 0.77];

      let jWMaxSum = 0.0;
      const jRecs = new Float32Array(nActive * 8);

      for (let i = 0; i < nJetMax; i++) {
        const id = ID_JET + i;
        const isLobe = i % 5 === 4; // 20% symmetric decelerated sub-relativistic outer buoyant cocoons!
        const isCounter = !isLobe && i % 5 === 3;
        const sgn = isLobe ? (i % 2 === 0 ? 1.0 : -1.0) : isCounter ? -1.0 : 1.0;
        const u1 = randF32(seed, STREAM_PHOTO_STELLAR, id, 0);
        const u2 = randF32(seed, STREAM_PHOTO_STELLAR, id, 1);
        const u3 = randF32(seed, STREAM_PHOTO_STELLAR, id, 2);

        const kIdx = i % knotFracs.length;
        const isKnot = !isLobe && !isCounter && i % 4 === 0;
        const t = isLobe
          ? 0.80 + 0.36 * u1
          : isKnot
            ? knotFracs[kIdx]! + (u1 - 0.5) * 0.024
            : 0.04 + 0.82 * Math.pow(u1, 0.86);

        // Relativistic Gamma = 5 (beta = 0.98, theta_LOS ~ 19 deg) -> counter-jet optical beam weight ~ 0.008!
        // Decelerated outer lobes (beta < 0.15) are unbeamed (symmetric ~0.42 on both sides)
        const knotBoost = isKnot ? (kIdx === 0 ? 3.4 : kIdx === 3 ? 3.8 : 2.3) : 1.0;
        const w = isLobe
          ? 0.42 * (1.15 - 0.4 * (t - 0.8))
          : (isCounter ? 0.012 : 1.0) * knotBoost * (0.72 + 0.85 * (1.0 - 0.55 * t));
        jWMaxSum += w;

        if (i < nActive) {
          const rho = isLobe
            ? 0.16 + 0.24 * (t - 0.78)
            : isKnot
              ? kIdx === 0
                ? 0.010
                : 0.016 + 0.022 * t
              : 0.013 + 0.042 * t + 0.14 * Math.pow(t, 4);
          const helixAng = u2 * Math.PI * 2.0 + 4.8 * t;
          const rad = rho * jetLen * Math.sqrt(u3);
          // Gentle ICM subsonic sloshing bend (t^3) on outer buoyant cocoons
          const bend = 0.11 * jetLen * Math.pow(Math.max(t - 0.5, 0), 2.4);
          const x =
            sgn * dx * t * jetLen +
            (e1x * Math.cos(helixAng) + e2x * Math.sin(helixAng)) * rad +
            e1x * bend;
          const y =
            sgn * dy * t * jetLen +
            (e1y * Math.cos(helixAng) + e2y * Math.sin(helixAng)) * rad +
            e1y * bend;
          const z =
            sgn * dz * t * jetLen +
            (e1z * Math.cos(helixAng) + e2z * Math.sin(helixAng)) * rad +
            e2z * bend * 0.5;

          const o = i * 8;
          jRecs[o + 0] = x;
          jRecs[o + 1] = y;
          jRecs[o + 2] = z;
          jRecs[o + 3] = isLobe
            ? 0.16 * Math.max(jetLen * 0.45, 0.5)
            : isKnot
              ? kIdx === 0
                ? 0.018
                : 0.042
              : 0.085 + 0.09 * Math.pow(t, 3);
          jRecs[o + 4] = isLobe
            ? 0.13 * Math.max(jetLen * 0.45, 0.5)
            : isKnot
              ? kIdx === 0
                ? 0.012
                : 0.022
              : 0.018 + 0.075 * Math.pow(t, 4);
          jRecs[o + 5] = sgn;
          jRecs[o + 6] = w;
          jRecs[o + 7] = isLobe ? 7.15 : 6.40;
        }
      }

      const denomJ = Math.max(jWMaxSum, 1e-12);
      for (let i = 0; i < nActive; i++) {
        const o = i * 8;
        const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nEff - i, 0.0), 1.0);
        const lum = entrance * ((totJetLum * (jRecs[o + 6] ?? 1)) / denomJ);
        if (lum <= 1e-9) continue;
        const sgn = jRecs[o + 5] ?? 1;
        const qJ = quatFromTangentAndNormal(sgn * dx, sgn * dy, sgn * dz, e1x, e1y, e1z);
        writer.emit({
          x: jRecs[o + 0] ?? 0,
          y: jRecs[o + 1] ?? 0,
          z: jRecs[o + 2] ?? 0,
          sx: jRecs[o + 3] ?? 0.07,
          sy: jRecs[o + 4] ?? 0.025,
          sz: jRecs[o + 4] ?? 0.025,
          qx: qJ[0],
          qy: qJ[1],
          qz: qJ[2],
          qw: qJ[3],
          lum1e6Lsun: lum,
          u0: jRecs[o + 7] ?? 6.42,
          u1: -0.45,
          tauV0: 0,
          microDetail: 0.95,
          dustOrNeb: 0.06,
          clsId: 2,
          component: SplatComponent.HALO,
          archetype: SplatArchetype.AGN_OUTFLOW,
          seedId: ID_JET + i,
        });
      }
    }
  }

  // 9A. NGC 474 Filled 3D Spherical-Cap Turning-Point Caustic Shells (Quinn 1984: smooth interior plateau + razor-sharp outer cliff!)
  if (nShellMax > 0 && fShells > 1e-6 && (exactBudgetMode || shellVal > 1e-4)) {
    const gSh = exactBudgetMode ? 1.0 : Math.pow(shellVal, 0.65);
    const nEff = gSh * nShellMax;
    const nActive = exactBudgetMode ? nShellMax : Math.min(nShellMax, Math.ceil(nEff));
    if (nActive > 0) {
      const tCont = p.shellTime ?? 68.0;
      // Concentrate splat density onto 7 well-separated interleaved Quinn rungs (~200+ splats per cap -> zero scratchy gaps!)
      const activeRungIds = [2, 3, 4, 5, 7, 9, 12];
      const nFixedRungs = activeRungIds.length;
      const rungRadii = new Float64Array(nFixedRungs);
      const rungEnv = new Float64Array(nFixedRungs);
      for (let k = 0; k < nFixedRungs; k++) {
        const rApo = solveContinuousShellApocentre(activeRungIds[k]!, tCont);
        rungRadii[k] = rApo;
        rungEnv[k] =
          smoothstep01(0.45, 0.85, rApo) * (1.0 - smoothstep01(3.45, 4.65, rApo));
      }

      const shellAxisRad = ((p.shellAxisDeg ?? 28) * Math.PI) / 180;
      const totShellLum = totalStellarLum1e6LsunR * fShells;

      let shWMax = 0.0;
      for (let i = 0; i < nShellMax; i++) {
        const mIdx = i % nFixedRungs;
        const uPileEst = randF32(seed, STREAM_PHOTO_STELLAR, ID_SHELLS + i, 0);
        const uRimEst = randF32(seed, STREAM_PHOTO_STELLAR, ID_SHELLS + i, 1);
        const openH = 0.64 + 0.26 * Math.min(rungRadii[mIdx]! / 3.5, 1.0);
        const thC = openH * Math.pow(uRimEst, 0.44);
        const capTap = Math.max(Math.pow(Math.cos((0.5 * Math.PI * thC) / openH), 0.55), 0.12);
        shWMax += rungEnv[mIdx]! * (1.30 - 0.58 * uPileEst) * capTap;
      }
      const denomSh = Math.max(shWMax, 1e-8);

      for (let i = 0; i < nActive; i++) {
        const id = ID_SHELLS + i;
        const mIdx = i % nFixedRungs;
        const env = rungEnv[mIdx]!;
        if (!exactBudgetMode && env <= 1e-4) continue;
        const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nEff - i, 0.0), 1.0);
        const rApo = rungRadii[mIdx]!;
        // Strictly alternate opposing sides (+1 / -1) across consecutive rungs with gentle triaxial precession!
        const side = mIdx % 2 === 0 ? 1.0 : -1.0;
        const precAx = shellAxisRad + 0.28 * Math.sin(1.9 * mIdx + 0.6);
        const cAx = Math.cos(precAx);
        const sAx = Math.sin(precAx);
        const openHalf = 0.64 + 0.26 * Math.min(rApo / 3.5, 1.0);

        // Filled 3D cap interior `[0.74 * rApo .. rApo]` with `(rApo - r)^(-1/2)` turning-point cliff pile-up at `uPile -> 0`!
        const uPile = randF32(seed, STREAM_PHOTO_STELLAR, id, 0);
        const drFrac = 0.26 * Math.pow(uPile, 2.15);
        const r = rApo * (1.0 - drFrac);
        const uRim = randF32(seed, STREAM_PHOTO_STELLAR, id, 1);
        const thetaCap = openHalf * Math.pow(uRim, 0.44);
        const phiCap = 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_STELLAR, id, 2);

        const sinTh = Math.sin(thetaCap);
        const lx = side * Math.cos(thetaCap);
        const ly = sinTh * Math.cos(phiCap);
        const lz = sinTh * Math.sin(phiCap) * 0.84;
        const wx = cAx * lx - sAx * ly;
        const wy = sAx * lx + cAx * ly;
        const wz = lz;

        const q = quatFromTangentAndNormal(-wy, wx, 0, wx, wy, wz);
        const capTaper = Math.max(Math.pow(Math.cos((0.5 * Math.PI * thetaCap) / openHalf), 0.55), 0.12);
        const lum =
          entrance *
          ((totShellLum * Math.max(env, exactBudgetMode ? 1e-4 : 0)) / denomSh) *
          (1.30 - 0.58 * uPile) *
          capTaper;
        // Razor-thin radial thickness right at the outer turning-point cliff (`drFrac < 0.03`), broader smooth fill inside!
        const szRadial = Math.max((0.016 + 0.085 * drFrac) * Math.sqrt(rApo), 0.011);

        writer.emit({
          x: r * wx,
          y: r * wy,
          z: r * wz,
          sx: 0.30 * Math.sqrt(rApo),
          sy: 0.28 * Math.sqrt(rApo),
          sz: szRadial,
          qx: q[0],
          qy: q[1],
          qz: q[2],
          qw: q[3],
          lum1e6Lsun: lum,
          u0: 9.88,
          u1: -0.52,
          tauV0: 0,
          microDetail: 0,
          dustOrNeb: 0,
          clsId: 0,
          component: SplatComponent.SHELL,
          archetype: SplatArchetype.DIFFUSE_STELLAR,
          seedId: id,
        });
      }
    }
  }

  // 9B. Dual 3D Kupper Tidal Streams (slim coherent arcs — zero fat foreshortened grey blimp!)
  if (nStreamMax > 0 && fStreams > 1e-6 && (exactBudgetMode || streamVal > 1e-4)) {
    const gSt = exactBudgetMode ? 1.0 : Math.pow(streamVal, 0.65);
    const nEff = gSt * nStreamMax;
    const nActive = exactBudgetMode ? nStreamMax : Math.min(nStreamMax, Math.ceil(nEff));
    if (nActive > 0) {
      const orbits = [0, 1].map((q) => {
        const R0 = 2.25 + 1.15 * randF32(seed, STREAM_PHOTO_VARIATION, 840 + q, 0);
        const span = 2.35 + 1.45 * randF32(seed, STREAM_PHOTO_VARIATION, 840 + q, 1);
        const a0 = 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, 840 + q, 2);
        const tilt = 0.28 + 0.55 * randF32(seed, STREAM_PHOTO_VARIATION, 840 + q, 3);
        const mu = Math.cbrt(
          Math.pow(10, -4.1 + 1.15 * randF32(seed, STREAM_PHOTO_VARIATION, 840 + q, 4)),
        );
        return { R0, span, a0, tilt, mu };
      });
      const forceSingle = p.streamCount === 1;
      const wOrb1 = forceSingle ? 0.0 : p.streamCount === 2 ? 1.0 : smoothstep01(0.15, 0.65, streamVal);
      const totStreamLum = totalStellarLum1e6LsunR * fStreams;

      let stWMax = 0.0;
      for (let i = 0; i < nStreamMax; i++) {
        const orbIdx = forceSingle ? 0 : i % 2;
        const tEst = randF32(seed, STREAM_PHOTO_STELLAR, ID_STREAMS + i, 0) * 2.0 - 1.0;
        const endTaper = Math.cos(0.5 * Math.PI * tEst * 0.92);
        stWMax += (orbIdx === 0 ? 1.0 : wOrb1) * endTaper;
      }
      const denomSt = Math.max(stWMax, 1e-8);

      for (let i = 0; i < nActive; i++) {
        const id = ID_STREAMS + i;
        const orbIdx = forceSingle ? 0 : i % 2;
        const orbW = orbIdx === 0 ? 1.0 : wOrb1;
        if (!exactBudgetMode && orbW <= 1e-4) continue;
        const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nEff - i, 0.0), 1.0);
        const orb = orbits[orbIdx]!;
        const t = randF32(seed, STREAM_PHOTO_STELLAR, id, 0) * 2.0 - 1.0;
        const gLat = boxMullerF32(
          randF32(seed, STREAM_PHOTO_STELLAR, id, 1),
          randF32(seed, STREAM_PHOTO_STELLAR, id, 2),
        );
        const gLift = boxMullerF32(
          randF32(seed, STREAM_PHOTO_STELLAR, id, 3),
          randF32(seed, STREAM_PHOTO_STELLAR, id, 4),
        );
        const halfW = Math.max(0.45 * orb.R0 * orb.mu, 0.022);
        const tidalOff = (1.5 * orb.R0 * orb.mu) / Math.cbrt(2.0);
        const ang = orb.a0 + orb.span * 0.55 * t;
        const R =
          orb.R0 +
          Math.sign(t) * Math.min(1.0, Math.abs(t) / 0.14) * tidalOff +
          gLat * halfW * 0.48;
        const yOrb = R * Math.sin(ang);
        const zOrb = gLift * halfW * 0.42;
        const cT = Math.cos(orb.tilt);
        const sT = Math.sin(orb.tilt);
        const wx = R * Math.cos(ang);
        const wy = yOrb * cT - zOrb * sT;
        const wz = yOrb * sT + zOrb * cT;
        const q = quatFromTangentAndNormal(-Math.sin(ang), Math.cos(ang) * cT, Math.cos(ang) * sT);
        const endTaper = Math.cos(0.5 * Math.PI * t * 0.92);
        const lum =
          entrance * ((totStreamLum * Math.max(orbW, exactBudgetMode ? 1e-4 : 0)) / denomSt) * endTaper;

        writer.emit({
          x: wx,
          y: wy,
          z: wz,
          sx: 0.15,
          sy: Math.min(Math.max(halfW * 0.85, 0.020), 0.042),
          sz: Math.min(Math.max(halfW * 0.72, 0.018), 0.036),
          qx: q[0],
          qy: q[1],
          qz: q[2],
          qw: q[3],
          lum1e6Lsun: lum,
          u0: 9.78,
          u1: -0.92,
          tauV0: 0,
          microDetail: 0,
          dustOrNeb: 0,
          clsId: 0,
          component: SplatComponent.STREAM,
          archetype: SplatArchetype.DIFFUSE_STELLAR,
          seedId: id,
        });
      }
    }
  }

  // 9C. Swept Asymmetric Outer Tidal Tail (`outerTail > 0`, rank-gated smooth from 0.00!)
  if (nTailMax > 0 && fOuterTail > 1e-6 && (exactBudgetMode || tailVal > 1e-4)) {
    const gTl = exactBudgetMode ? 1.0 : Math.pow(tailVal, 0.65);
    const nEff = gTl * nTailMax;
    const nActive = exactBudgetMode ? nTailMax : Math.min(nTailMax, Math.ceil(nEff));
    const tailStartAng = 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, 920, 0);
    const lumEach = (totalStellarLum1e6LsunR * fOuterTail) / Math.max(nTailMax, 1);
    for (let i = 0; i < nActive; i++) {
      const id = ID_OUTER_TAIL + i;
      const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nEff - i, 0.0), 1.0);
      const fj = randF32(seed, STREAM_PHOTO_STELLAR, id, 0);
      const gLat = boxMullerF32(
        randF32(seed, STREAM_PHOTO_STELLAR, id, 1),
        randF32(seed, STREAM_PHOTO_STELLAR, id, 2),
      );
      const R3 = 2.05 + 2.95 * fj;
      const t3 = tailStartAng + ctx.winding * 1.65 * fj;
      const wx = R3 * Math.cos(t3) + gLat * 0.11 * (0.4 + fj);
      const wy = R3 * Math.sin(t3) + 0.55 * fj * fj + gLat * 0.11 * (0.4 + fj);
      const wz = 0.38 * fj * (1.1 - 0.4 * fj) + gLat * 0.05;
      const q = quatFromTangentAndNormal(-Math.sin(t3), Math.cos(t3) + 0.35 * fj, 0.15);

      writer.emit({
        x: wx,
        y: wy,
        z: wz,
        sx: 0.19 + 0.12 * fj,
        sy: 0.080 + 0.045 * fj,
        sz: 0.050,
        qx: q[0],
        qy: q[1],
        qz: q[2],
        qw: q[3],
        lum1e6Lsun: entrance * lumEach * (1.25 - 0.65 * fj),
        u0: 8.75 + 0.85 * fj,
        u1: -0.28,
        tauV0: 0,
        microDetail: 0,
        dustOrNeb: 0,
        clsId: 1,
        component: SplatComponent.TIDAL,
        archetype: SplatArchetype.DIFFUSE_STELLAR,
        seedId: id,
      });
    }
  }

  // 10. Nearby 3D Dwarf Satellite Companions (`companions` [0..1]: 3 staggered smooth satellites, zero 0.30/0.65 jump!)
  if (nDwarfPerSat > 0 && fDwarfComps > 1e-6 && (exactBudgetMode || compVal > 1e-4)) {
    const satEnvs = [
      smoothstep01(0.0, 0.25, compVal),
      smoothstep01(0.22, 0.55, compVal),
      smoothstep01(0.50, 0.85, compVal),
    ];
    const baseSatLum = (totalStellarLum1e6LsunR * 0.085) / 3.0;
    for (let s = 0; s < 3; s++) {
      const env = exactBudgetMode ? 1.0 : satEnvs[s]!;
      if (env <= 1e-4) continue;
      const rSat = 3.2 + 1.8 * randF32(seed, STREAM_PHOTO_VARIATION, 950 + s, 0);
      const aSat = 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, 950 + s, 1);
      const zSat = (randF32(seed, STREAM_PHOTO_VARIATION, 950 + s, 2) - 0.5) * 1.6;
      const reSat = 0.16 + 0.12 * randF32(seed, STREAM_PHOTO_VARIATION, 950 + s, 3);
      emitMgeSpheroid3D({
        writer,
        seed: (seed + 31337 * (s + 1)) >>> 0,
        idBase: ID_DWARFS + s * 10000,
        nSplats: nDwarfPerSat,
        totalLum: exactBudgetMode ? (totalStellarLum1e6LsunR * fDwarfComps) / 3.0 : baseSatLum * env,
        cx: rSat * Math.cos(aSat),
        cy: rSat * Math.sin(aSat),
        cz: zSat,
        rEff: reSat,
        sersicN: 1.5 + 1.2 * (s % 2),
        qFlat: 0.72,
        prolate: false,
        coreBreak: 0,
        boxyA4: 0,
        baseAngleRad: aSat + 0.5,
        twistDeg: 0,
        component: SplatComponent.BULGE,
      });
    }
  }

  // 11. Static Companion Fallback (`mergerSep > 0` when dynamical KDK merger is not active)
  if (nCompMax > 0 && fStaticMerger > 1e-6 && (exactBudgetMode || sepVal > 1e-4)) {
    const gComp = exactBudgetMode ? 1.0 : smoothstep01(0.0, 0.45, sepVal);
    const nEff = gComp * nCompMax;
    const nActive = exactBudgetMode ? nCompMax : Math.min(nCompMax, Math.ceil(nEff));
    if (nActive > 0) {
      const lumTotComp = totalStellarLum1e6LsunR * fStaticMerger;
      const sep = Math.max(sepVal, 0.35);
      const mAng = ((p.mergerAngleDeg ?? 38) * Math.PI) / 180;
      const cx = sep * Math.cos(mAng);
      const cy = sep * Math.sin(mAng);
      const cz = sep * 0.16 * Math.sin(mAng * 1.5);
      const compScale = Math.sqrt(Math.min(Math.max(p.mergerMassRatio ?? 0.55, 0.15), 1.0)) * 0.78;
      const tiltC = 0.58;
      const cT = Math.cos(tiltC);
      const sT = Math.sin(tiltC);

      const nCompBulge = Math.max(8, Math.min(nActive, Math.round(nCompMax * 0.22)));
      emitMgeSpheroid3D({
        writer,
        seed: (seed + 4039) >>> 0,
        idBase: ID_STATIC_MERGER,
        nSplats: nCompBulge,
        totalLum: lumTotComp * 0.26,
        cx,
        cy,
        cz,
        rEff: 0.28 * compScale,
        sersicN: 2.6,
        qFlat: 0.78,
        prolate: false,
        coreBreak: 0,
        boxyA4: 0,
        baseAngleRad: mAng,
        twistDeg: 0,
        component: SplatComponent.BULGE,
      });

      const nRemMax = Math.max(1, nCompMax - nCompBulge);
      const nRemAct = Math.max(0, nActive - nCompBulge);
      const lumEach = (lumTotComp * 0.74) / nRemMax;
      for (let i = 0; i < nRemAct; i++) {
        const id = ID_STATIC_MERGER + 10000 + i;
        const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nEff - (nCompBulge + i), 0.0), 1.0);
        const uMode = randF32(seed, STREAM_PHOTO_STELLAR, id, 0);
        if (uMode < 0.18) {
          const s = randF32(seed, STREAM_PHOTO_STELLAR, id, 1);
          const gLat = boxMullerF32(
            randF32(seed, STREAM_PHOTO_STELLAR, id, 2),
            randF32(seed, STREAM_PHOTO_STELLAR, id, 3),
          );
          const bow = 0.24 * sep * Math.sin(Math.PI * s);
          const px = -Math.sin(mAng);
          const py = Math.cos(mAng);
          const q = quatFromTangentAndNormal(
            cx + px * bow * Math.cos(Math.PI * s),
            cy + py * bow * Math.cos(Math.PI * s),
            cz,
          );
          writer.emit({
            x: s * cx + px * (bow + gLat * 0.12),
            y: s * cy + py * (bow + gLat * 0.12),
            z: s * cz + gLat * 0.055,
            sx: 0.18,
            sy: 0.080,
            sz: 0.050,
            qx: q[0],
            qy: q[1],
            qz: q[2],
            qw: q[3],
            lum1e6Lsun: entrance * lumEach * 0.95,
            u0: 8.35,
            u1: -0.15,
            tauV0: 0,
            microDetail: 0,
            dustOrNeb: 0,
            clsId: 1,
            component: SplatComponent.TIDAL,
            archetype: SplatArchetype.DIFFUSE_STELLAR,
            seedId: id,
          });
        } else if (uMode < 0.48) {
          const isTail1 = i % 2 === 0;
          const s = randF32(seed, STREAM_PHOTO_STELLAR, id, 1);
          const gLat = boxMullerF32(
            randF32(seed, STREAM_PHOTO_STELLAR, id, 2),
            randF32(seed, STREAM_PHOTO_STELLAR, id, 3),
          );
          const baseX = isTail1 ? 0 : cx;
          const baseY = isTail1 ? 0 : cy;
          const baseZ = isTail1 ? 0 : cz;
          const launch = isTail1 ? mAng + Math.PI * 0.85 : mAng - 0.22;
          const sweep = launch + (isTail1 ? 1.55 : -1.45) * Math.pow(s, 0.85);
          const rad = (0.65 + 3.85 * Math.pow(s, 1.08)) * (isTail1 ? 1.0 : 0.92);
          const q = quatFromTangentAndNormal(
            -Math.sin(sweep),
            Math.cos(sweep),
            (isTail1 ? 0.22 : -0.26) * (1 - 0.5 * s),
          );

          writer.emit({
            x: baseX + rad * Math.cos(sweep) + gLat * 0.11 * (0.4 + s),
            y: baseY + rad * Math.sin(sweep) + gLat * 0.11 * (0.4 + s),
            z: baseZ + (isTail1 ? 0.55 : -0.62) * s * (1.2 - 0.5 * s) + gLat * 0.055,
            sx: 0.19 + 0.13 * s,
            sy: 0.082 + 0.050 * s,
            sz: 0.055,
            qx: q[0],
            qy: q[1],
            qz: q[2],
            qw: q[3],
            lum1e6Lsun: entrance * lumEach * (1.15 - 0.55 * s),
            u0: 8.65 + 0.90 * s,
            u1: -0.25,
            tauV0: 0,
            microDetail: 0,
            dustOrNeb: 0,
            clsId: 1,
            component: SplatComponent.TIDAL,
            archetype: SplatArchetype.DIFFUSE_STELLAR,
            seedId: id,
          });
        } else {
          const u1 = Math.max(randF32(seed, STREAM_PHOTO_STELLAR, id, 1), 1e-5);
          const u2 = Math.max(randF32(seed, STREAM_PHOTO_STELLAR, id, 2), 1e-5);
          const r = Math.min(-(Math.log(u1) + Math.log(u2)) * 0.48 * compScale, 2.4 * compScale);
          const phi = 2 * Math.PI * randF32(seed, STREAM_PHOTO_STELLAR, id, 3);
          const gZ = boxMullerF32(
            randF32(seed, STREAM_PHOTO_STELLAR, id, 4),
            randF32(seed, STREAM_PHOTO_STELLAR, id, 5),
          );
          const m = Math.max(0, p.mArms2 ?? p.arms);
          const mode = Math.floor(m);
          const blend = smoothstep01(mode, mode + 1, m);
          const angle = phi - ctx.winding * Math.log(r / compScale + .18) / ctx.tanPitch;
          const armW = .5 + .5 * p.armStrength * ((mode ? (1 - blend) * Math.cos(mode * angle) : 0)
            + blend * Math.cos((mode + 1) * angle));
          const lx = r * Math.cos(phi);
          const ly = r * Math.sin(phi);
          const lz = gZ * 0.045 * compScale;
          const q = quatFromTangentAndNormal(
            -Math.sin(phi),
            cT * Math.cos(phi),
            sT * Math.cos(phi),
            0,
            -sT,
            cT,
          );

          writer.emit({
            x: cx + lx,
            y: cy + cT * ly - sT * lz,
            z: cz + sT * ly + cT * lz,
            sx: 0.12 * compScale,
            sy: 0.072 * compScale,
            sz: 0.034 * compScale,
            qx: q[0],
            qy: q[1],
            qz: q[2],
            qw: q[3],
            lum1e6Lsun: entrance * lumEach * (0.65 + 0.7 * armW),
            u0: 8.55 - 0.9 * armW,
            u1: -0.08,
            tauV0: 0,
            microDetail: 0,
            dustOrNeb: 0,
            clsId: armW > 0.6 ? 1 : 0,
            component: SplatComponent.DISC,
            archetype: SplatArchetype.DIFFUSE_STELLAR,
            seedId: id,
          });
        }
      }
    }
  }
  return fieldSlot;
}
