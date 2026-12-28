import { ringSpoke } from '../lanes';
import { randF32 } from '../../../../../core/random/rng';
import { STREAM_PHOTO_VARIATION } from '../../../../../universe/stream/names';
import { quatFromTangentAndNormal } from '../disc/rotation';

export function collisionRim(input: {
  chi: number;
  seed: number;
  i: number;
  u1: number;
  u2: number;
  u3: number;
  g1: number;
  g2: number;
  hzDust: number;
  densScale: number;
  tauScale: number;
  dustStr: number;
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  q: [number, number, number, number];
  tauV0: number;
  logUmin: number;
  gammaPdr: number;
}) {
  const { chi, seed, i, u1, u2, u3, g1, g2, hzDust, densScale, tauScale, dustStr } = input;
  let { x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr } = input;
  const cxRim = 0.24;
  const cyRim = -0.09;
  const rRimBase = 2.34;
  const qRim = 0.85;
  const paRim = 0.34;
  const cPa = Math.cos(paRim);
  const sPa = Math.sin(paRim);
  const rInner = 0.56;
  if (u1 < 0.5) {
    const nSpokes = 14;
    const spIdx = i % nSpokes;
    const jAng = (randF32(seed, STREAM_PHOTO_VARIATION, 710 + spIdx, 0) - 0.5) * 0.34;
    const spCurv = 0.42 + 0.46 * randF32(seed, STREAM_PHOTO_VARIATION, 710 + spIdx, 1);
    const frac = Math.pow(u2, 0.92);
    const branchShift =
      frac > 0.45 && (i & 3) === 0 ? (frac - 0.45) * 0.26 * (i & 4 ? 1 : -1) : 0.0;
    const phiIn = (2.0 * Math.PI * spIdx) / nSpokes + jAng + branchShift;
    const phiOut = phiIn + chi * spCurv * Math.log(1.0 + 2.8 * frac) + g1 * 0.02;
    const { txS, tyS, ...position } = ringSpoke(rInner, phiIn, rRimBase, phiOut, qRim, cxRim, cyRim, cPa, sPa, chi, frac);
    ({ x, y } = position);
    z = g2 * hzDust * 0.62;
    q = quatFromTangentAndNormal(txS, tyS, 0);
    sx = 0.082 * densScale;
    sy = 0.019 * densScale;
    sz = hzDust * 0.62;
    tauV0 = (0.36 + 0.4 * u3) * dustStr * tauScale;
    logUmin = 0.58;
    gammaPdr = 0.2;
  } else if (u1 < 0.75) {
    const phi = 2.0 * Math.PI * u2;
    const r = rInner * (1.0 + 0.08 * Math.cos(2.0 * phi - 0.4)) + g1 * 0.036;
    x = r * Math.cos(phi);
    y = r * Math.sin(phi);
    z = g2 * hzDust * 0.6;
    q = quatFromTangentAndNormal(-Math.sin(phi), Math.cos(phi), 0);
    sx = 0.07 * densScale;
    sy = 0.022 * densScale;
    sz = hzDust * 0.6;
    tauV0 = (0.46 + 0.44 * u3) * dustStr * tauScale;
    logUmin = 0.72;
    gammaPdr = 0.22;
  } else {
    const phi = 2.0 * Math.PI * u2;
    const rLoc = rRimBase - 0.035 + g1 * 0.028 + 0.04 * Math.sin(3.0 * phi + 1.1);
    const lx = rLoc * Math.cos(phi);
    const ly = rLoc * qRim * Math.sin(phi);
    x = cxRim + cPa * lx - sPa * ly;
    y = cyRim + sPa * lx + cPa * ly;
    z = g2 * hzDust * 0.62;
    const dxT = -Math.sin(phi);
    const dyT = qRim * Math.cos(phi);
    q = quatFromTangentAndNormal(cPa * dxT - sPa * dyT, sPa * dxT + cPa * dyT, 0);
    sx = 0.086 * densScale;
    sy = 0.022 * densScale;
    sz = hzDust * 0.62;
    tauV0 = (0.42 + 0.48 * u3) * dustStr * tauScale;
    logUmin = 1.08;
    gammaPdr = 0.38;
  }
  return { x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr };
}
