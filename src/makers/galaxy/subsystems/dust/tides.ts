import { type GalaxyStructureContext } from '../galaxy-field';
import { quatFromTangentAndNormal } from '../disc/rotation';

export function mergerLane(input: {
  p: GalaxyStructureContext['params'];
  u1: number;
  u2: number;
  u3: number;
  g1: number;
  g2: number;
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
}) {
  const { p, u1, u2, u3, g1, g2, densScale, tauScale, dustStr } = input;
  let { x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr, detail } = input;
  const sep = Math.max(p.mergerSep ?? 0.5, 0.35);
  const mAng = ((p.mergerAngleDeg ?? 38) * Math.PI) / 180;
  const cx = sep * Math.cos(mAng);
  const cy = sep * Math.sin(mAng);
  const cz = sep * 0.16 * Math.sin(mAng * 1.5);
  const t = 0.22 + 0.62 * u1;
  const bow = 0.22 * sep * Math.sin(Math.PI * t);
  const lat = bow + g1 * 0.14;
  x = t * cx - Math.sin(mAng) * lat;
  y = t * cy + Math.cos(mAng) * lat;
  z = t * cz + g2 * 0.055;
  const ang =
    mAng + Math.atan2(bow * Math.PI * Math.cos(Math.PI * t), sep) + (u2 - 0.5) * 0.28;
  q = quatFromTangentAndNormal(Math.cos(ang), Math.sin(ang), 0.14 * g2);
  sx = (0.075 + 0.055 * u3) * densScale;
  sy = (0.024 + 0.018 * u2) * densScale;
  sz = 0.03;
  tauV0 = (0.44 + 0.52 * u3) * dustStr * tauScale;
  logUmin = 0.96;
  gammaPdr = 0.32;
  detail = 1.36;
  return { x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr, detail };
}

export function ramPressure(input: {
  ctx: GalaxyStructureContext;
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
  const { ctx, i, u1, u2, u3, g1, g2, hzDust, densScale, tauScale, dustStr } = input;
  let { x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr } = input;
  const cRam = Math.cos(ctx.ramAngleRad);
  const sRam = Math.sin(ctx.ramAngleRad);
  if (u1 < 0.26) {
    const phi = ctx.ramAngleRad + Math.PI + (u2 - 0.5) * 1.55;
    const r = 1.02 + g1 * 0.045;
    x = r * Math.cos(phi);
    y = r * Math.sin(phi);
    z = g2 * hzDust * 0.7;
    q = quatFromTangentAndNormal(-Math.sin(phi), Math.cos(phi), 0);
    sx = 0.082 * densScale;
    sy = 0.024 * densScale;
    sz = hzDust * 0.72;
    tauV0 = (0.48 + 0.45 * u3) * dustStr * tauScale;
    logUmin = 0.92;
    gammaPdr = 0.3;
  } else {
    const tentId = i % 6;
    const latBase = ((tentId - 2.5) / 2.5) * 0.9;
    const dist = 0.45 + 3.15 * Math.pow(u2, 0.85);
    const lat =
      latBase * (1 + 0.12 * dist) + 0.1 * Math.sin(dist * 2.6 + tentId * 1.7) + g1 * 0.038;
    x = cRam * dist - sRam * lat;
    y = sRam * dist + cRam * lat;
    z = -0.14 * dist + g2 * 0.026;
    q = quatFromTangentAndNormal(cRam, sRam, -0.14);
    sx = 0.085 * densScale;
    sy = 0.024 * densScale;
    sz = 0.024;
    tauV0 = (0.28 + 0.34 * (1 - dist / 3.8)) * dustStr * tauScale;
    logUmin = 0.48;
  }
  return { x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr };
}
