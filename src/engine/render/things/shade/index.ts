import type { Vector3 } from '../../../../core/math/vec';
import { add, cross, dot, scale, sub, unit } from '../../../../core/math/vec';

export const TEXELS = 1536;
// source: old engine/light/view.ts, three squares about the eye, each eight times as wide as the one before
export const HALF_M = [16, 96, 640] as const;
const DEEP_M = 2048;
const AWAY = 64;
export const SHADE_FLOATS = 16 + 4 * HALF_M.length + 8;
export const LAMP_FACES = 6;
// source: OURS, a lamp that stands near throws the shades of things on the six faces about it; `light` is its row among the lights of the frame
export interface ShadeLamp { readonly fromEyeM: Vector3; readonly wideM: number; readonly light: number }

export interface SunSquares { readonly x: Vector3; readonly y: Vector3; readonly z: Vector3; readonly eyeM: Vector3; readonly middlesM: readonly Vector3[] }

export function sunSquares(eyeM: Vector3, toSun: Vector3): SunSquares {
  const z = unit(toSun), x = unit(cross(Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], z)), y = cross(z, x);
  const middlesM = HALF_M.map((halfM): Vector3 => {
    const texelM = 2 * halfM / TEXELS, held = (v: Vector3) => Math.round(dot(eyeM, v) / texelM) * texelM - dot(eyeM, v);
    return [held(x), held(y), 0];
  });
  return { x, y, z, eyeM, middlesM };
}

export function shadeWords({ x, y, z, middlesM }: SunSquares, frame: number, leaf: Readonly<Vector3>, lamp?: ShadeLamp): Float32Array<ArrayBuffer> {
  const out = new Float32Array(SHADE_FLOATS);
  out.set([...x, HALF_M.length, ...y, TEXELS, ...z, DEEP_M, ...leaf, frame]);
  middlesM.forEach((middle, i) => out.set([...middle, HALF_M[i]!], 16 + 4 * i));
  if (lamp) out.set([...lamp.fromEyeM, lamp.wideM], 16 + 4 * HALF_M.length);
  if (lamp) new Uint32Array(out.buffer)[20 + 4 * HALF_M.length] = lamp.light;
  return out;
}

export const squareFocalPx = (square: number): number => AWAY * DEEP_M * TEXELS / (2 * HALF_M[square]!);
export const SQUARE_NEAR_M = (AWAY - 1) * DEEP_M;

export function squareView(s: SunSquares, square: number, rows: number, row: number, metres: number): Float32Array<ArrayBuffer> {
  const middle = s.middlesM[square]!;
  const fromM = [0, 1, 2].map(i => s.eyeM[i]! + s.x[i]! * middle[0] + s.y[i]! * middle[1] + s.z[i]! * AWAY * DEEP_M) as Vector3;
  return viewOf(fromM, s, squareFocalPx(square), rows, row, metres);
}

export const LAMP_FOCAL_PX = TEXELS / 2;
export function lampView({ eyeM }: SunSquares, { fromEyeM }: ShadeLamp, face: number, rows: number, row: number, metres: number): Float32Array<ArrayBuffer> {
  const axis = face >> 1, side = 1 - 2 * (face & 1), along = (k: number, size: number): Vector3 => [0, 1, 2].map(i => i === k % 3 ? size : 0) as Vector3;
  return viewOf(add(eyeM, fromEyeM), { x: along(axis + 1, 1), y: along(axis + 2, -side), z: along(axis, -side) }, LAMP_FOCAL_PX, rows, row, metres);
}

function viewOf(fromM: Vector3, { x, y, z }: Pick<SunSquares, 'x' | 'y' | 'z'>, focalPx: number, rows: number, row: number, metres: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(24 * rows), units = scale(fromM, 1 / metres), high = units.map(Math.fround) as Vector3;
  for (let i = 0; i < rows; i++) {
    const [at, rest]: [Vector3, Vector3] = i === row ? [high, sub(units, high) as Vector3] : [[1e30, 1e30, 1e30], [0, 0, 0]];
    out.set([...at, 2 / TEXELS, ...rest, -2 / TEXELS, ...x, focalPx, ...scale(y, -1), metres, ...z, 0], 24 * i);
  }
  return out;
}
