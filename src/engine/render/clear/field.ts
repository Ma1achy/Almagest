import { latticeWater } from '../../../core/random/lattice.twin';

// source: Perlin (2002) quintic fade and 3D gradient lattice noise using src/core/random/lattice.twin.ts.
function fadeQuintic(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function gradDot(word: number, x: number, y: number, z: number): number {
  const h = word & 15;
  const u = h < 8 ? x : y;
  const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
}

export function clearNoise3(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fadeQuintic(fx);
  const uy = fadeQuintic(fy);
  const uz = fadeQuintic(fz);
  let acc = 0;
  for (let q = 0; q < 8; q++) {
    const ox = q & 1;
    const oy = (q >> 1) & 1;
    const oz = q >> 2;
    const h = latticeWater((ix + ox) | 0, (iy + oy) | 0, (iz + oz) | 0, seed | 0);
    const g = gradDot(h, fx - ox, fy - oy, fz - oz);
    const wx = ox ? ux : 1 - ux;
    const wy = oy ? uy : 1 - uy;
    const wz = oz ? uz : 1 - uz;
    acc += wx * wy * wz * g;
  }
  return acc;
}

export function clearNoise2(x: number, y: number, seed: number): number {
  return clearNoise3(x, y, 0.37, seed);
}
