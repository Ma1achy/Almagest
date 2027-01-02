import * as det from '../../../../../core/math/det';
import { MERGER_DT, SHEET_NPHI } from './settings';
import { clamp, circularSpeed3D } from './dynamics/gravity';
import type { MergerRun } from './records';
import { gasCollisions } from './dynamics/collisions';

const RING_MATERIAL_ONSET = [1.2, 1.6] as const;
const COALESCED_SEP_RD = 0.3;
const RELAX_PERIODS = 1.0;
const RELAX_BOUND_RD = [4.0, 8.0] as const;

export function prepareSnapshots({ inputs, orbit, cores, tracers }: MergerRun) {
  const { isolate } = inputs;
  const { gals } = orbit;
  const { stepsChosen, stepsFuture, totalSteps, coreTrackPos, satHaloShare } = cores;
  const { sheetsMeta, nStellar, nRefRings, nTracers } = tracers;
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
  let coalescedStep = totalSteps + 1;
  if (!isolate) {
    const sepC = COALESCED_SEP_RD * (gals[0].rd + gals[1].rd);
    for (let k = 0; k <= totalSteps; k++) {
      const o = k * 6;
      if (det.hypot(coreTrackPos[o + 3]! - coreTrackPos[o]!, coreTrackPos[o + 4]! - coreTrackPos[o + 1]!,
        coreTrackPos[o + 5]! - coreTrackPos[o + 2]!) < sepC) {
        coalescedStep = k;
        break;
      }
    }
  }
  const plungeAxis: [number, number, number] = [1, 0, 0];
  {
    const sepAt = (k: number): number => {
      const o = k * 6;
      return det.hypot(coreTrackPos[o + 3]! - coreTrackPos[o]!, coreTrackPos[o + 4]! - coreTrackPos[o + 1]!,
        coreTrackPos[o + 5]! - coreTrackPos[o + 2]!);
    };
    const sepP = 2.5 * (gals[0].rd + gals[1].rd);
    let kP = Math.min(coalescedStep, totalSteps);
    while (kP > 0 && sepAt(kP) < sepP) kP--;
    const o = kP * 6;
    const d = [coreTrackPos[o + 3]! - coreTrackPos[o]!, coreTrackPos[o + 4]! - coreTrackPos[o + 1]!,
      coreTrackPos[o + 5]! - coreTrackPos[o + 2]!];
    const l = det.hypot(d[0]!, d[1]!, d[2]!);
    if (l > 1e-9) for (let a = 0; a < 3; a++) plungeAxis[a] = d[a]! / l;
  }
  const remnantR = new Float64Array(40);
  const remnantVc = new Float64Array(40);
  for (let k = 0; k < 40; k++) {
    const r = 0.02 * det.pow(30 / 0.02, k / 39);
    remnantR[k] = r;
    remnantVc[k] = det.hypot(circularSpeed3D(gals[0], r, 1.0), circularSpeed3D(gals[1], r, satHaloShare[totalSteps]!));
  }
  const ringPeriod = sheetsMeta.map((sm) => Array.from(sm.rInit, (r) => (2 * Math.PI * r) / circularSpeed3D(gals[sm.gal], r, 1.0)));
  const ringMaterial = new Float64Array(nRefRings);
  const ringPrevPhase = new Float64Array(nRefRings);
  const ringPsi = new Float64Array(nRefRings);
  const ringStretch = new Float64Array(SHEET_NPHI);
  return {
    snapSteps, nSnapsChosen, nSnapsTotal, nSnapsFuture, coreSnaps, posSnaps,
    refSnaps, shockSnaps, gasSnaps, psiSnaps, relaxSnaps, nodeRelax, coalescedStep,
    plungeAxis, remnantR, remnantVc, ringPeriod, ringMaterial, ringPrevPhase,
    ringPsi, ringStretch
  };
}

export function snapshotWriter(
  collisions: ReturnType<typeof gasCollisions>,
  { orbit, cores, tracers }: MergerRun,
  snapshots: ReturnType<typeof prepareSnapshots>,
) {
  const { gals } = orbit;
  const { coreTrackPos } = cores;
  const { sheetsMeta, nStellar, nRefRings, nTracers, xs, refX, refGal, refPhase } = tracers;
  const {
    coreSnaps, posSnaps, refSnaps, shockSnaps, gasSnaps, psiSnaps, relaxSnaps,
    nodeRelax, coalescedStep, ringPeriod, ringMaterial, ringPrevPhase,
    ringPsi, ringStretch
  } = snapshots;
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
      refSnaps[ro + k * 3 + 0] = det.hypot(a, b);
      refSnaps[ro + k * 3 + 1] = refPhase[k]!;
      refSnaps[ro + k * 3 + 2] = x * G.n[0] + y * G.n[1] + z * G.n[2];
    }
    shockSnaps[snapIdx] = collisions.shockRate;
    gasSnaps[snapIdx] = det.exp(-collisions.gasConsumed);
    for (const sm of sheetsMeta) {
      const c = sm.gal === 0 ? 0 : 3;
      const cx = coreTrackPos[co + c]!, cy = coreTrackPos[co + c + 1]!, cz = coreTrackPos[co + c + 2]!;
      for (let ir = 0; ir < sm.nR; ir++) {
        const k = sm.refBase + ir;
        for (let ip = 0; ip < sm.nPhi; ip++) {
          const o = (sm.offset + ir * sm.nPhi + ip) * 3;
          ringStretch[ip] = det.hypot(xs[o]! - cx, xs[o + 1]! - cy, xs[o + 2]! - cz) / sm.rInit[ir]!;
        }
        ringStretch.sort();
        const q90 = ringStretch[Math.floor(0.9 * (sm.nPhi - 1))]!;
        const u = clamp((q90 - RING_MATERIAL_ONSET[0]) / (RING_MATERIAL_ONSET[1] - RING_MATERIAL_ONSET[0]), 0, 1);
        const uc = clamp((stepK - coalescedStep) * MERGER_DT / 0.5, 0, 1);
        const m = Math.max(ringMaterial[k]!, u * u * (3 - 2 * u), uc * uc * (3 - 2 * uc));
        if (snapIdx > 0) ringPsi[k] = ringPsi[k]! + 0.5 * (m + ringMaterial[k]!) * (refPhase[k]! - ringPrevPhase[k]!);
        ringMaterial[k] = m;
        ringPrevPhase[k] = refPhase[k]!;
        psiSnaps[snapIdx * nRefRings + k] = ringPsi[k]!;
      }
    }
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
            const d = det.hypot(xs[o]! - cx, xs[o + 1]! - cy, xs[o + 2]! - cz) / rd;
            const b = clamp((RELAX_BOUND_RD[1] - d) / (RELAX_BOUND_RD[1] - RELAX_BOUND_RD[0]), 0, 1);
            nodeRelax[node] = Math.max(nodeRelax[node]!, clock * b * b * (3 - 2 * b));
          }
        }
      });
    }
    relaxSnaps.set(nodeRelax, snapIdx * nStellar);
  };
  return { recordSnap };
}
