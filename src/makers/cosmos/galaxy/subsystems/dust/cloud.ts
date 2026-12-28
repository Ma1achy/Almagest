import { randF32 } from '../../../../../core/random/rng';
import { STREAM_PHOTO_DUST } from '../../../../../universe/stream/names';
import { evalBarSweptGap, smoothstep01, type GalaxyStructureContext } from '../galaxy-field';
import { boxMullerF32, quatFromTangentAndNormal } from '../disc/rotation';
import { evalYoungMidplaneZ } from '../disc/warp';

export function gmcColumn(seed: number, x: number, y: number, z: number): number {
  const variance = (3 - 2.3) * Math.LN2;
  let logColumn = 0;
  for (let level = 0; level < 3; level++) {
    const frequency = 4 * 2 ** level;
    const px = x * frequency;
    const py = y * frequency;
    const pz = z * frequency;
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    const iz = Math.floor(pz);
    let sum = 0;
    let norm = 0;
    for (let corner = 0; corner < 8; corner++) {
      const dx = corner & 1;
      const dy = (corner >> 1) & 1;
      const dz = corner >> 2;
      const w =
        (1 - Math.abs(px - ix - dx)) * (1 - Math.abs(py - iy - dy)) * (1 - Math.abs(pz - iz - dz));
      const key = ((ix + dx) & 1023) | (((iy + dy) & 1023) << 10) | (((iz + dz) & 1023) << 20);
      const gaussian = boxMullerF32(
        randF32(seed, STREAM_PHOTO_DUST, key, 12 + 2 * level),
        randF32(seed, STREAM_PHOTO_DUST, key, 13 + 2 * level),
      );
      sum += w * gaussian;
      norm += w * w;
    }
    logColumn += Math.sqrt(variance / norm) * sum - variance / 2;
  }
  return Math.exp(0.18 * logColumn);
}

export function coldCloud(input: {
  ctx: GalaxyStructureContext;
  p: GalaxyStructureContext['params'];
  chi: number;
  seed: number;
  i: number;
  id: number;
  u1: number;
  u2: number;
  u3: number;
  g1: number;
  g2: number;
  useColumn: boolean;
  hzColdGmc: number;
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
  detail: number;
  gradient: number;
  midplane: number | undefined;
  diffuse: boolean;
}) {
  const { ctx, p, chi, seed, i, id, u1, u2, u3, g1, g2, useColumn, hzColdGmc,
    densScale, tauScale, dustStr } = input;
  let { x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr, detail, gradient,
    midplane, diffuse } = input;
  const r = Math.min(
    0.05 - (Math.log(Math.max(u1, 1e-5)) + Math.log(Math.max(u2, 1e-5))) * 0.4,
    2.45,
  );
  const outerTaper = 1.0 - smoothstep01(1.78, 2.44, r);
  const phi = 2.0 * Math.PI * u3;
  const corrZ = 0.012 * Math.sin(3.0 * phi + r * 2.5);
  x = r * Math.cos(phi);
  y = r * Math.sin(phi);
  const baseZ = evalYoungMidplaneZ(ctx, r, phi) + corrZ;
  const gap = evalBarSweptGap(ctx, x, y);
  const knotsCont = Math.min(Math.max(p.knots, 0.0), 1.2);
  const isChimneySlot = i % 7 === 0 && r < 2.25;

  if (isChimneySlot && knotsCont > 1e-3 && r > 0.34) {
    // source: ESTIMATE, hand-set Parker chimney heights
    const signZ = g2 >= 0 ? 1 : -1;
    const wChim = smoothstep01(0.0, 0.35, knotsCont) * smoothstep01(0.34, 0.72, r);
    const hPillar =
      wChim * (0.042 + 0.13 * Math.min(Math.abs(g2), 1.6) * 0.6) * (0.7 + 0.5 * knotsCont);
    z = baseZ + signZ * hPillar + (1.0 - wChim) * g2 * hzColdGmc * 0.8;
    const tang = phi + chi * (Math.PI * 0.5 - 0.45) + (u2 - 0.5) * 0.42;
    const tx =
      (1.0 - 0.55 * wChim) * Math.cos(tang) +
      0.55 * wChim * (0.45 * Math.cos(tang) + 0.18 * g1);
    const ty =
      (1.0 - 0.55 * wChim) * Math.sin(tang) +
      0.55 * wChim * (0.45 * Math.sin(tang) + 0.18 * g2);
    const tz = 0.62 * wChim * signZ;
    q = quatFromTangentAndNormal(tx, ty, tz, 1, 0, 0);
    sx = (0.068 + 0.042 * u2) * densScale;
    sy = (0.036 + 0.02 * (1.0 - 0.3 * wChim)) * densScale;
    sz = (hzColdGmc * 1.15 + wChim * 0.024) * densScale;
    tauV0 = (0.15 + 0.18 * u1) * dustStr * tauScale * Math.exp(-0.28 * r) * outerTaper * gap;
  } else {
    if (useColumn) {
      diffuse = randF32(seed, STREAM_PHOTO_DUST, id, 11) < 0.8;
      midplane = baseZ - (diffuse ? 0.5 * corrZ : 0);
    } else z = baseZ + g2 * hzColdGmc * 0.82;
    const shearPitch = 0.44 + 0.42 * u2 + (u1 - 0.5) * 0.36;
    const tang = phi + chi * (Math.PI * 0.5 - shearPitch);
    q = quatFromTangentAndNormal(Math.cos(tang), Math.sin(tang), 0);
    sx = (0.125 + 0.072 * Math.min(r, 2.0) * 0.45) * densScale;
    sy = (0.058 + 0.038 * Math.min(r, 2.0) * 0.45) * densScale;
    sz = hzColdGmc * 0.88;
    const cTurbIa = Math.min(Math.exp(0.36 * g1 - 0.065), 2.3);
    tauV0 =
      (0.14 + 0.17 * u1) *
      cTurbIa *
      dustStr *
      tauScale *
      Math.exp(-0.32 * r) *
      outerTaper *
      gap;
  }
  logUmin = 0.22;
  if (useColumn) gradient = 0.17;
  else logUmin -= 0.17 * r;
  gammaPdr = 0.07;
  detail = 1.38;
  return { x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr, detail, gradient,
    midplane, diffuse };
}
