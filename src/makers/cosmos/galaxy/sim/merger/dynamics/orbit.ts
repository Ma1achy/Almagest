import * as det from '../../../../../../core/math/det';
import { MERGER_F0 } from '../settings';
import { type MergerGalFrame } from '../records';
import { clamp } from './gravity';
import { mergerInputs } from '../inputs';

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
  const cs = det.cos(s);
  const ss = det.sin(s);
  const co = det.cos(om);
  const so = det.sin(om);

  const e1: [number, number, number] = [
    co * iOrb[0] + so * jOrb[0],
    co * iOrb[1] + so * jOrb[1],
    co * iOrb[2] + so * jOrb[2],
  ];
  const px = -so * iOrb[0] + co * jOrb[0];
  const py = -so * iOrb[1] + co * jOrb[1];
  const pz = -so * iOrb[2] + co * jOrb[2];

  let nx = cs * lOrb[0] + ss * px;
  let ny = cs * lOrb[1] + ss * py;
  let nz = cs * lOrb[2] + ss * pz;
  const nl = Math.max(det.hypot(nx, ny, nz), 1e-8);
  nx /= nl;
  ny /= nl;
  nz /= nl;

  let e2x = ny * e1[2] - nz * e1[1];
  let e2y = nz * e1[0] - nx * e1[2];
  let e2z = nx * e1[1] - ny * e1[0];
  const l2 = Math.max(det.hypot(e2x, e2y, e2z), 1e-8);
  e2x /= l2;
  e2y /= l2;
  e2z /= l2;

  return {
    n: [nx, ny, nz],
    e1,
    e2: [e2x, e2y, e2z],
  };
}

export function initialOrbit(inputs: ReturnType<typeof mergerInputs>) {
  const {
    q, rp, spin1, spin2, node1, node2, tiltDeg, mEcc, ty1, ty2, arms1,
    arms2, bar1, bar2, bulgeParam
  } = inputs;
  const tl = (tiltDeg * Math.PI) / 180;
  const ctl = det.cos(tl);
  const stl = det.sin(tl);
  const iOrb: [number, number, number] = [1.0, 0.0, 0.0];
  const jOrb: [number, number, number] = [0.0, ctl, stl];
  const lOrb: [number, number, number] = [0.0, -stl, ctl];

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
    const sizeScale = det.pow(M, 0.33);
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

  const mBulgePair = gals[0].mass * gals[0].bulgeFrac + gals[1].mass * gals[1].bulgeFrac;
  const aBulgePair = det.hypot(gals[0].aBulge, gals[1].aBulge);
  const mDiscPair =
    gals[0].mass * (1.0 - gals[0].bulgeFrac) + gals[1].mass * (1.0 - gals[1].bulgeFrac);
  const aDiscPair = det.hypot(
    gals[0].aDisc + gals[0].bDisc,
    gals[1].aDisc + gals[1].bDisc,
  );
  const mHaloPair = gals[0].mHalo + gals[1].mHalo;
  const aHaloPair = det.hypot(gals[0].aHalo, gals[1].aHalo);
  const sHaloPair = 0.5 * det.hypot(gals[0].soft, gals[1].soft);

  const pairPotential = (r: number): number => {
    const phiB = mBulgePair / det.hypot(r, aBulgePair);
    const phiD = mDiscPair / det.hypot(r, aDiscPair);
    const rEff = det.hypot(r, sHaloPair);
    const phiH = mHaloPair / (rEff + aHaloPair);
    return phiB + phiD + phiH;
  };
  const pairRadialAccelMag = (r: number): number => {
    const qb = r * r + aBulgePair * aBulgePair;
    const qd = r * r + aDiscPair * aDiscPair;
    const rEff = det.hypot(r, sHaloPair);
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
  const fEcc =
    mEcc <= 1.05
      ? clamp(0.16 + 0.54 * det.pow((mEcc - 0.5) / 0.55, 1.35), 0.14, 0.72)
      : clamp(0.72 + 0.65 * (mEcc - 1.05), 0.72, 1.15);
  const vp2 = vc2Peri + fEcc * Math.max(vEsc2Peri - vc2Peri, 0.0);
  const vp = Math.sqrt(Math.max(vp2, 1e-6));
  const hOrb = rp * vp;
  const eRel = 0.5 * vp2 - pairPotential(rp);

  let rr0Target = (2.0 * rp) / (1.0 + det.cos(MERGER_F0));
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

  const ox = rr0 * det.cos(MERGER_F0);
  const oy = rr0 * det.sin(MERGER_F0);
  const ovx = vrInit * det.cos(MERGER_F0) - vtInit * det.sin(MERGER_F0);
  const ovy = vrInit * det.sin(MERGER_F0) + vtInit * det.cos(MERGER_F0);
  const vRadAvg = Math.max(0.58 * Math.abs(vrInit) + 0.32 * vp, 0.25);
  const t0 = (rr0 - rp) / vRadAvg;
  return { iOrb, jOrb, lOrb, gals, pairRadialAccelMag, ox, oy, ovx, ovy, t0 };
}
