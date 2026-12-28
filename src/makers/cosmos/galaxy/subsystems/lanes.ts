import type { GalaxyStructureContext } from './disc-pattern';

export function dustLane(p: GalaxyStructureContext['params'], lx: number, ly: number, lz: number) {
  const laneTilt = p.prolate ? 1.34 : 1.24 + 0.18 * Math.min(p.warpStrength ?? 0.35, 1.0);
  const ct = Math.cos(laneTilt);
  const st = Math.sin(laneTilt);
  const x = lx;
  const y = ct * ly - st * lz;
  const z = st * ly + ct * lz;
  return { x, y, z, ct, st };
}

export function ringSpoke(
  rInner: number, phiIn: number, rRimBase: number, phiOut: number, qRim: number,
  cxRim: number, cyRim: number, cPa: number, sPa: number, chi: number, frac: number,
) {
  const pInX = rInner * Math.cos(phiIn);
  const pInY = rInner * Math.sin(phiIn);
  const lxOut = rRimBase * Math.cos(phiOut);
  const lyOut = rRimBase * qRim * Math.sin(phiOut);
  const pOutX = cxRim + cPa * lxOut - sPa * lyOut;
  const pOutY = cyRim + sPa * lxOut + cPa * lyOut;
  const bow = chi * 0.22 * Math.sin(Math.PI * frac);
  const dxS = pOutX - pInX;
  const dyS = pOutY - pInY;
  const lenS = Math.max(Math.hypot(dxS, dyS), 0.2);
  const x = pInX + frac * dxS - (dyS / lenS) * bow;
  const y = pInY + frac * dyS + (dxS / lenS) * bow;
  const txS = dxS - (dyS / lenS) * bow * Math.PI * Math.cos(Math.PI * frac);
  const tyS = dyS + (dxS / lenS) * bow * Math.PI * Math.cos(Math.PI * frac);
  return { x, y, txS, tyS };
}
