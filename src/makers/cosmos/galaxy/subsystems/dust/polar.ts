import { type GalaxyStructureContext } from '../galaxy-field';
import { quatFromTangentAndNormal } from '../disc/rotation';

export function polarLane(input: {
  p: GalaxyStructureContext['params'];
  i: number;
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
}) {
  const { p, i, u1, u2, u3, g1, g2, densScale, tauScale, dustStr } = input;
  let { x, y, z, sx, sy, sz, q, tauV0, logUmin } = input;
  const tilt = ((p.polarTiltDeg ?? 84) * Math.PI) / 180;
  const r = 1.42 + 0.92 * u2 + g1 * 0.04;
  const armP = (i % 2) * Math.PI + 3.2 * Math.log(Math.max(r / 1.5, 0.2));
  const phi = u1 < 0.65 ? armP + g2 * 0.22 : 2 * Math.PI * u1;
  const warpPol = 0.06 * (r - 1.5) * Math.sin(phi);
  const ly = r * Math.sin(phi);
  const lz = warpPol + g2 * 0.02;
  x = r * Math.cos(phi);
  y = Math.cos(tilt) * ly - Math.sin(tilt) * lz;
  z = Math.sin(tilt) * ly + Math.cos(tilt) * lz;
  q = quatFromTangentAndNormal(
    -Math.sin(phi),
    Math.cos(tilt) * Math.cos(phi),
    Math.sin(tilt) * Math.cos(phi),
    0,
    -Math.sin(tilt),
    Math.cos(tilt),
  );
  sx = 0.088 * densScale;
  sy = 0.026 * densScale;
  sz = 0.018;
  tauV0 = (0.34 + 0.38 * u3) * dustStr * tauScale;
  logUmin = 0.32;
  return { x, y, z, sx, sy, sz, q, tauV0, logUmin };
}
