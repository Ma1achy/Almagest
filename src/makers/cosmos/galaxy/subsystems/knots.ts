import * as det from '../../../../core/math/det';
import { randF32 } from '../../../../core/random/rng';
import { STREAM_PHOTO_KNOTS } from '../../../../universe/stream/names';
import { boxMullerF32 } from './disc/rotation';
import type { GalaxyStructureContext } from './disc-pattern';

export function knotDraws(seed: number, id: number) {
  const u1 = randF32(seed, STREAM_PHOTO_KNOTS, id, 1);
  const u2 = randF32(seed, STREAM_PHOTO_KNOTS, id, 2);
  const g1 = boxMullerF32(
    randF32(seed, STREAM_PHOTO_KNOTS, id, 3),
    randF32(seed, STREAM_PHOTO_KNOTS, id, 4),
  );
  const g2 = boxMullerF32(
    randF32(seed, STREAM_PHOTO_KNOTS, id, 5),
    randF32(seed, STREAM_PHOTO_KNOTS, id, 6),
  );
  const g3 = boxMullerF32(
    randF32(seed, STREAM_PHOTO_KNOTS, id, 7),
    randF32(seed, STREAM_PHOTO_KNOTS, id, 8),
  );
  return { u1, u2, g1, g2, g3 };
}

export function rimBead(i: number, seed: number) {
  const qRim = 0.85;
  const paRim = 0.34;
  const cPa = det.cos(paRim);
  const sPa = det.sin(paRim);
  const beadIdx = i % 18;
  const beadCenter = ((beadIdx + 0.5) / 18.0) * 2.0 * Math.PI + 0.09 * det.sin(beadIdx * 2.7 + seed);
  return { qRim, cPa, sPa, beadCenter };
}

export function polarKnot(
  p: GalaxyStructureContext['params'], i: number, u1: number, u2: number,
  g1: number, g2: number, g3: number,
) {
  const tilt = ((p.polarTiltDeg ?? 84) * Math.PI) / 180;
  const ct = det.cos(tilt);
  const st = det.sin(tilt);
  const r = 1.48 + 0.84 * u2 + g1 * 0.045;
  const armP = (i % 2) * Math.PI + 3.2 * det.log(Math.max(r / 1.5, 0.2));
  const phi = u1 < 0.70 ? armP + g2 * 0.18 : 2 * Math.PI * u1;
  const ly = r * det.sin(phi);
  const lz = 0.06 * (r - 1.5) * det.sin(phi) + g3 * 0.024;
  const x = r * det.cos(phi);
  const y = ct * ly - st * lz;
  const z = st * ly + ct * lz;
  return { x, y, z, ct, st, phi };
}

export function barEllipse(ctx: GalaxyStructureContext) {
  const p = ctx.params;
  const bLen = Math.max(p.barLen, 0.25);
  const cB = det.cos(ctx.barAngleRad);
  const sB = det.sin(ctx.barAngleRad);
  const aX2 = ctx.rings?.x2 ?? 0.22 * bLen;
  const bX2 = 0.80 * aX2;
  return { bLen, cB, sB, aX2, bX2 };
}
