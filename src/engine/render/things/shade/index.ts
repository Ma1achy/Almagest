import type { Vector3 } from '../../../../core/math/vec';
import { cross, dot, scale, sub, unit } from '../../../../core/math/vec';

export const TEXELS = 1536;
// source: old engine/light/view.ts, three squares about the eye, each eight times as wide as the one before
export const HALF_M = [16, 96, 640] as const;
const DEEP_M = 2048;
const AWAY = 64;
export const SHADE_FLOATS = 16 + 4 * HALF_M.length;

export interface SunSquares { readonly x: Vector3; readonly y: Vector3; readonly z: Vector3; readonly eyeM: Vector3; readonly middlesM: readonly Vector3[] }

export function sunSquares(eyeM: Vector3, toSun: Vector3): SunSquares {
  const z = unit(toSun), x = unit(cross(Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], z)), y = cross(z, x);
  const middlesM = HALF_M.map((halfM): Vector3 => {
    const wideM = 2 * halfM / TEXELS, held = (v: Vector3) => Math.round(dot(eyeM, v) / wideM) * wideM - dot(eyeM, v);
    return [held(x), held(y), 0];
  });
  return { x, y, z, eyeM, middlesM };
}

export function shadeWords({ x, y, z, middlesM }: SunSquares, frame: number, leaf: Readonly<Vector3>): Float32Array<ArrayBuffer> {
  const out = new Float32Array(SHADE_FLOATS);
  out.set([...x, HALF_M.length, ...y, TEXELS, ...z, DEEP_M, ...leaf, frame]);
  middlesM.forEach((middle, i) => out.set([...middle, HALF_M[i]!], 16 + 4 * i));
  return out;
}

// source: OURS, shade is told no finer than one texel, so what casts it may be as much coarser
export const texelM = (square: number) => 2 * HALF_M[square]! / TEXELS;
// source: shadeShare in sample.wgsl reads a square only from 0.96 of the one within it outwards, moved by two texels at most and spread over two; its middle may lie one of its texels off
export const innerM = (square: number): number => square ? 0.96 * HALF_M[square - 1]! - 5 * texelM(square) : 0;

export const squareFocalPx = (square: number): number => AWAY * DEEP_M * TEXELS / (2 * HALF_M[square]!);
export const SQUARE_NEAR_M = (AWAY - 1) * DEEP_M;

export function squareView(s: SunSquares, square: number, rows: number, row: number, metres: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(24 * rows), middle = s.middlesM[square]!, at = 24 * row;
  const fromM = [0, 1, 2].map(i => s.eyeM[i]! + s.x[i]! * middle[0] + s.y[i]! * middle[1] + s.z[i]! * AWAY * DEEP_M) as Vector3;
  const units = scale(fromM, 1 / metres), high = units.map(Math.fround) as Vector3;
  out.set([...high, 2 / TEXELS, ...sub(units, high), -2 / TEXELS, ...s.x, squareFocalPx(square), ...scale(s.y, -1), metres, ...s.z, 0], at);
  for (let i = 0; i < rows; i++) if (i !== row) out.set([1e30, 1e30, 1e30, 2 / TEXELS, 0, 0, 0, -2 / TEXELS, ...s.x, squareFocalPx(square), ...scale(s.y, -1), metres, ...s.z, 0], 24 * i);
  return out;
}
