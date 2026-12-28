import { profileMs } from '../../../../../core/tape/profile';
import {
  MERGER_DT,
  GAS_COLL_EVERY,
  MERGER_DEFAULT_MTIME,
  MERGER_MAX_MTIME,
  MERGER_SFR_ENHANCEMENT_CAP,
  GAS_DEPLETION_TIME_MYR,
  MAX_CACHE,
} from './settings';
import type { ProceduralGalaxyParams } from '../../types';
import { type MergerGalFrame, type MergerFlowLattice, type EvaluatedMergerState, type MergerEvalOptions, type CachedMergerSim } from './records';
import { clamp } from './dynamics/gravity';
import { sfrEnhancementFromShock, gasCollisions } from './dynamics/collisions';
import { timelineSample, blendCores } from './interpolation';
import { mergerInputs } from './inputs';
import { initialOrbit } from './dynamics/orbit';
import { traceCores } from './cores';
import { seedTracers } from './tracers';
import { prepareSnapshots, snapshotWriter } from './snapshots';
import { tracerSteps } from './dynamics/integration';

export { MERGER_DEFAULT_MTIME, MERGER_MAX_MTIME, MERGER_SFR_ENHANCEMENT_CAP, GAS_DEPLETION_TIME_MYR };

const SIM_CACHE = new Map<string, CachedMergerSim>();

export function isDynamicalMergerEnabled(p: ProceduralGalaxyParams): boolean {
  return Boolean(p.mergerActive);
}

function buildMergerSim(p: ProceduralGalaxyParams, opts: MergerEvalOptions = {}): CachedMergerSim {
  const inputs = mergerInputs(p, opts);
  const { cacheKey } = inputs;
  const hit = SIM_CACHE.get(cacheKey);
  if (hit) {
    SIM_CACHE.delete(cacheKey);
    SIM_CACHE.set(cacheKey, hit);
    return hit;
  }

  const orbit = initialOrbit(inputs);
  const { lOrb, gals } = orbit;

  const cores = traceCores(inputs, orbit);
  const { MtBary, stepsChosen, totalSteps, coreTrackPos, firstPeriStep, periRadii, apoRadii } = cores;

  const tracers = seedTracers(orbit, cores);
  const { sheetsMeta, nStellar, nRefRings, nTracers, xs, vs } = tracers;

  const run = { inputs, orbit, cores, tracers };
  const snapshots = prepareSnapshots(run);
  const {
    snapSteps, nSnapsChosen, nSnapsTotal, nSnapsFuture, coreSnaps, posSnaps,
    refSnaps, shockSnaps, gasSnaps, psiSnaps, relaxSnaps, coalescedStep,
    plungeAxis, remnantR, remnantVc
  } = snapshots;

  const collisions = gasCollisions(run);
  const { runCollisionalGasAndTailSelfGravity } = collisions;

  const writer = snapshotWriter(collisions, run, snapshots);
  const { recordSnap } = writer;

  const integration = tracerSteps(run);
  const { kickRef, driftRef, kickTracers } = integration;

  let snapPtr = 0;
  let st = 0;
  if (snapSteps[snapPtr] === 0) {
    recordSnap(snapPtr++, 0);
  }
  kickTracers(0, MERGER_DT * 0.5);
  kickRef(MERGER_DT * 0.5);
  const advanceTo = (snap: number, budgetMs = Infinity): void => {
    const deadline = budgetMs < Infinity ? profileMs() + budgetMs : Infinity;
    while (snapPtr <= Math.min(snap, nSnapsTotal - 1) && st < totalSteps) {
      if (deadline < Infinity && profileMs() > deadline) break;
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

export function prewarmMerger(p: ProceduralGalaxyParams, budgetMs = 4): boolean {
  const sim = buildMergerSim(p);
  const total = sim.nSnapsChosen + sim.nSnapsFuture;
  if (sim.recorded < total) sim.advanceTo(total - 1, budgetMs);
  return sim.recorded >= total;
}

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

  const rJacobi0 = Math.max(
    unframedSep * Math.pow(m0 / (3.0 * m1 + m0), 1.0 / 3.0),
    0.45 * sim.gals[0].rd,
  );
  const rJacobi1 = Math.max(
    unframedSep * Math.pow(m1 / (3.0 * m0 + m1), 1.0 / 3.0),
    0.45 * sim.gals[1].rd,
  );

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
