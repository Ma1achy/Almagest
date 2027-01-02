import * as det from '../../../../../core/math/det';
import { MERGER_GAS_JITTER_KEY, SHEET_NR, SHEET_NPHI, GAS_NR, GAS_NPHI } from './settings';
import { randF32 } from '../../../../../core/random/rng';
import { STREAM_PHOTO_VARIATION } from '../../../../../universe/stream/names';
import { type GalSheetMeta, type GalGasMeta } from './records';
import { circularSpeed3D } from './dynamics/gravity';
import { initialOrbit } from './dynamics/orbit';
import { traceCores } from './cores';

export const SHEET_OUTER = 8;
const SHEET_OUTER_RATIO = 1.1;

export function seedTracers(orbit: ReturnType<typeof initialOrbit>, cores: ReturnType<typeof traceCores>) {
  const { gals } = orbit;
  const { c0Init, c1Init } = cores;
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
      const fr = Math.min(ir / (SHEET_NR - 1), 1);
      const R = (rMin + (rMax - rMin) * (0.34 * fr + 0.66 * det.pow(fr, 1.55))) * det.pow(SHEET_OUTER_RATIO, Math.max(ir - SHEET_NR + 1, 0));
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
        const ct = det.cos(th);
        const st = det.sin(th);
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

  for (const gm of gasMeta) {
    const G = gals[gm.gal];
    const cInit = gm.gal === 0 ? c0Init : c1Init;
    const rMinG = 0.08 * G.rd;
    const rMaxG = G.rmax * 1.12;

    for (let ir = 0; ir < gm.nR; ir++) {
      const fr = (ir + 0.35) / gm.nR;
      const R = rMinG + (rMaxG - rMinG) * (0.38 * fr + 0.62 * det.pow(fr, 1.35));
      const vc = circularSpeed3D(G, R, 1.0);
      const thickG = 0.011 * Math.sqrt(G.mass);

      for (let ip = 0; ip < gm.nPhi; ip++) {
        const localIdx = ir * gm.nPhi + ip;
        const idx = gm.offset + localIdx;
        const o = idx * 3;
        const th = (2.0 * Math.PI * ip) / gm.nPhi;
        const ct = det.cos(th);
        const st = det.sin(th);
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

  const nGasTotal = gasMeta.reduce((s, gm) => s + gm.nR * gm.nPhi, 0);
  const gasStart = nStellar;
  const gasShock = new Float32Array(Math.max(nGasTotal, 1));
  const gasDens = new Float32Array(Math.max(nGasTotal, 1));
  return {
    sheetsMeta, nStellar, nRefRings, nTracers, xs, vs, galArr, roleArr,
    refX, refV, refGal, refPhase, refPrevAng, nGasTotal, gasStart, gasShock,
    gasDens
  };
}
