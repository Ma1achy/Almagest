import keptStar from './kept-star.json';

export type V3 = [number, number, number];

export interface MagneticPole {
  readonly at: V3;
  readonly q: number;
}

export interface SurfaceMagneticField {
  readonly m: V3;
  readonly rss: number;
  readonly poles: readonly MagneticPole[];
}

export interface ArcMagneticField {
  readonly poles: readonly (readonly number[])[];
  readonly m: readonly number[];
  readonly rss: number;
  readonly twists: readonly (readonly number[])[];
}

export const KEPT_STAR_INFO = {
  radiusM: keptStar.radiusM,
  kelvin: keptStar.kelvin,
} as const;

export const KEPT_ARC_FIELD: ArcMagneticField = keptStar;

export function keptSurfaceField(): SurfaceMagneticField {
  return {
    m: [keptStar.m[0]!, keptStar.m[1]!, keptStar.m[2]!],
    rss: keptStar.rss,
    poles: keptStar.poles.map(pole => ({
      at: [pole[0]!, pole[1]!, pole[2]!],
      q: pole[3]!,
    })),
  };
}

// source: Perlin quintic 3D gradient noise and animated Voronoi supergranule network from cloud/stars-look-3 (base.h, solar.h).
const imul = Math.imul;
const toUint32 = (word: number): number => word >>> 0;
const lerp = (start: number, end: number, fraction: number): number => start + (end - start) * fraction;
const quintic = (fraction: number): number => fraction * fraction * fraction * (fraction * (fraction * 6 - 15) + 10);

function latticeHash(gridX: number, gridY: number, gridZ: number, seed: number): number {
  let state = imul(gridX, 0x8da6b343) ^ imul(gridY, 0xd8163841) ^ imul(gridZ, 0xcb1ab31f) ^ imul(seed, 0x9e3779b1);
  state ^= state >>> 15;
  state = imul(state, 0x2c1b3c6d);
  state ^= state >>> 12;
  state = imul(state, 0x297a2d39);
  return toUint32(state ^ (state >>> 15));
}

const hashUnit24 = (word: number): number => (word >>> 8) / 16777216;

function latticeGradient(
  gridX: number,
  gridY: number,
  gridZ: number,
  seed: number,
  offX: number,
  offY: number,
  offZ: number,
): number {
  const hashed = latticeHash(gridX, gridY, gridZ, seed);
  const gx = (hashed & 1023) * 2 / 1023 - 1;
  const gy = ((hashed >>> 10) & 1023) * 2 / 1023 - 1;
  const gz = ((hashed >>> 20) & 1023) * 2 / 1023 - 1;
  return gx * offX + gy * offY + gz * offZ;
}

export function starGradientNoise(posX: number, posY: number, posZ: number, seed: number): number {
  const baseX = Math.floor(posX);
  const baseY = Math.floor(posY);
  const baseZ = Math.floor(posZ);
  const fracX = posX - baseX;
  const fracY = posY - baseY;
  const fracZ = posZ - baseZ;
  const weightX = quintic(fracX);
  const weightY = quintic(fracY);
  const sliceAt = (zStep: number): number => {
    const lowY = lerp(
      latticeGradient(baseX, baseY, baseZ + zStep, seed, fracX, fracY, fracZ - zStep),
      latticeGradient(baseX + 1, baseY, baseZ + zStep, seed, fracX - 1, fracY, fracZ - zStep),
      weightX,
    );
    const highY = lerp(
      latticeGradient(baseX, baseY + 1, baseZ + zStep, seed, fracX, fracY - 1, fracZ - zStep),
      latticeGradient(baseX + 1, baseY + 1, baseZ + zStep, seed, fracX - 1, fracY - 1, fracZ - zStep),
      weightX,
    );
    return lerp(lowY, highY, weightY);
  };
  return 5.2 * lerp(sliceAt(0), sliceAt(1), quintic(fracZ));
}

export function starNoiseVector(point: V3, frequency: number, seed: number): V3 {
  const sx = point[0] * frequency;
  const sy = point[1] * frequency;
  const sz = point[2] * frequency;
  return [
    starGradientNoise(sx, sy, sz, seed),
    starGradientNoise(sx + 31.7, sy + 5.1, sz, seed + 7),
    starGradientNoise(sx, sy + 47.3, sz + 11.9, seed + 13),
  ];
}

export interface SupergranuleCell {
  readonly wall: number;
  readonly distance: number;
  readonly id: number;
}

export function supergranuleCellAt(posX: number, posY: number, posZ: number, seed: number, cellClock: number): SupergranuleCell {
  const cellX = Math.floor(posX);
  const cellY = Math.floor(posY);
  const cellZ = Math.floor(posZ);
  let nearest = 9;
  let second = 9;
  let nearestDistance = 0;
  let nearestId = 0;
  for (let dx = -1; dx < 2; dx++) {
    for (let dy = -1; dy < 2; dy++) {
      for (let dz = -1; dz < 2; dz++) {
        const gx = cellX + dx;
        const gy = cellY + dy;
        const gz = cellZ + dz;
        const phase = cellClock + hashUnit24(latticeHash(gx, gy, gz, seed));
        const generation = Math.floor(phase);
        const siteHash = latticeHash(gx, gy, gz, toUint32(seed + 31 + imul(generation, 977)));
        const secondHash = toUint32(imul(siteHash, 0x9e3779b1) ^ (siteHash >>> 13));
        const centerDist = Math.hypot(
          gx + hashUnit24(siteHash) - posX,
          gy + hashUnit24(toUint32(imul(siteHash, 0x2c1b3c6d))) - posY,
          gz + hashUnit24(toUint32(imul(secondHash, 0x297a2d39))) - posZ,
        );
        const pulse = Math.max(Math.sin(3.14159265 * (phase - generation)), 0) ** 0.6;
        const shiftedDist = centerDist - 0.42 * pulse * (0.45 + 0.75 * hashUnit24(secondHash)) + 0.3;
        if (shiftedDist < nearest) {
          second = nearest;
          nearest = shiftedDist;
          nearestDistance = centerDist;
          nearestId = hashUnit24(toUint32(imul(secondHash, 0x8da6b343)));
        } else if (shiftedDist < second) {
          second = shiftedDist;
        }
      }
    }
  }
  return { wall: second - nearest, distance: nearestDistance, id: nearestId };
}

export const supergranuleWall = (posX: number, posY: number, posZ: number, seed: number, cellClock: number): number =>
  supergranuleCellAt(posX, posY, posZ, seed, cellClock).wall;

// source: potential-field source-surface magnetic vector B(p) with dipole m, source surface rss, and subsurface active-region monopoles.
export function surfaceMagneticFieldAt(field: SurfaceMagneticField, point: V3): V3 {
  const radiusSq = point[0] ** 2 + point[1] ** 2 + point[2] ** 2;
  const radius = Math.sqrt(radiusSq);
  const dipoleRadial = 3 * (point[0] * field.m[0] + point[1] * field.m[1] + point[2] * field.m[2]) / (radiusSq * radiusSq * radius);
  const dipoleTerm = 1 / (radiusSq * radius) - 1 / field.rss ** 3;
  let bx = point[0] * dipoleRadial - field.m[0] * dipoleTerm;
  let by = point[1] * dipoleRadial - field.m[1] * dipoleTerm;
  let bz = point[2] * dipoleRadial - field.m[2] * dipoleTerm;
  for (const pole of field.poles) {
    const dx = point[0] - pole.at[0];
    const dy = point[1] - pole.at[1];
    const dz = point[2] - pole.at[2];
    const distSq = dx * dx + dy * dy + dz * dz;
    const weight = pole.q / (distSq * Math.sqrt(distSq));
    bx += weight * dx;
    by += weight * dy;
    bz += weight * dz;
  }
  return [bx, by, bz];
}
