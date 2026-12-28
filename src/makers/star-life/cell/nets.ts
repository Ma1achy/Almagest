import type { Vec3 } from '../growth/surface-noise';
import type { Mesh } from './shell';

const { min, max } = Math;

export function smoothMin(a: number, b: number, radius: number): number {
  const h = min(1, max(0, 0.5 + 0.5 * (b - a) / radius));
  return b + (a - b) * h - radius * h * (1 - h);
}

export function makePlainMesh(positions: Float32Array, triangles: Uint32Array): Mesh {
  const weights = new Float32Array(positions.length / 3 * 4);
  for (let i = 2; i < weights.length; i += 4) weights[i] = 1;
  return { p: positions, w: weights, t: triangles };
}

// source: Surface Nets isosurface extraction over a regular 3D signed distance grid (cloud/star-life hunter.py).
export function nets(
  field: Float32Array,
  dimensions: readonly [number, number, number],
  origin: Vec3,
  step: number,
): Mesh {
  const [dimX, dimY, dimZ] = dimensions;
  const indexAt = (ix: number, iy: number, iz: number): number => (ix * dimY + iy) * dimZ + iz;
  const cellVertex = new Int32Array(field.length).fill(-1);
  const positions: number[] = [];
  const triangles: number[] = [];
  const strides = [dimY * dimZ, dimZ, 1] as const;

  for (let ix = 0; ix < dimX - 1; ix++) {
    for (let iy = 0; iy < dimY - 1; iy++) {
      for (let iz = 0; iz < dimZ - 1; iz++) {
        const base = indexAt(ix, iy, iz);
        let insideCorners = 0;
        for (let corner = 0; corner < 8; corner++) {
          const offset = (corner >> 2) * dimY * dimZ + ((corner >> 1) & 1) * dimZ + (corner & 1);
          insideCorners += Number(field[base + offset]! < 0);
        }
        if (!insideCorners || insideCorners === 8) continue;
        const cornerVals = [0, 1, 2, 3, 4, 5, 6, 7].map(
          corner => field[base + (corner >> 2) * dimY * dimZ + ((corner >> 1) & 1) * dimZ + (corner & 1)]!,
        );
        const sum = [0, 0, 0];
        let crossings = 0;
        for (let a = 0; a < 8; a++) {
          for (const bit of [1, 2, 4]) {
            const b = a | bit;
            if (b === a || (cornerVals[a]! < 0) === (cornerVals[b]! < 0)) continue;
            const frac = cornerVals[a]! / (cornerVals[a]! - cornerVals[b]!);
            sum[0]! += (a >> 2) + (bit === 4 ? frac : 0);
            sum[1]! += ((a >> 1) & 1) + (bit === 2 ? frac : 0);
            sum[2]! += (a & 1) + (bit === 1 ? frac : 0);
            crossings++;
          }
        }
        cellVertex[base] = positions.length / 3;
        positions.push(
          (ix + sum[0]! / crossings) * step + origin[0],
          (iy + sum[1]! / crossings) * step + origin[1],
          (iz + sum[2]! / crossings) * step + origin[2],
        );
      }
    }
  }

  for (let axis = 0; axis < 3; axis++) {
    const axisB = (axis + 1) % 3;
    const axisC = (axis + 2) % 3;
    const strideA = strides[axis]!;
    const strideB = strides[axisB]!;
    const strideC = strides[axisC]!;
    const low = [1, 1, 1];
    const high = dimensions.map(d => d - 1);
    low[axis] = 0;
    for (let ix = low[0]!; ix < high[0]!; ix++) {
      for (let iy = low[1]!; iy < high[1]!; iy++) {
        for (let iz = low[2]!; iz < high[2]!; iz++) {
          const base = indexAt(ix, iy, iz);
          const insideHere = field[base]! < 0;
          if (insideHere === (field[base + strideA]! < 0)) continue;
          const quad = [
            cellVertex[base]!,
            cellVertex[base - strideB]!,
            cellVertex[base - strideB - strideC]!,
            cellVertex[base - strideC]!,
          ];
          if (!insideHere) quad.reverse();
          triangles.push(quad[0]!, quad[1]!, quad[2]!, quad[0]!, quad[2]!, quad[3]!);
        }
      }
    }
  }
  return makePlainMesh(Float32Array.from(positions), Uint32Array.from(triangles));
}
