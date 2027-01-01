import type { Vector3 } from '../../../../core/math/vec';
import { add, cross, dot, scale, sub, unit } from '../../../../core/math/vec';

export const TEXELS = 1536;
// source: old engine/light/view.ts, three squares about the eye, each eight times as wide as the one before
export const HALF_M = [16, 96, 640] as const;
const DEEP_M = 2048;
const AWAY = 64;
export const LAMP_FACES = 6;
// source: sample.wgsl ShadeView, its leaf and two lights, then a matrix, four numbers and two ways for each square
export const HEAD = 20, SQUARE = 28;
export const SHADE_FLOATS = HEAD + SQUARE * (HALF_M.length + LAMP_FACES);
// source: OURS, a lamp that stands near throws the shades of things on the six faces about it; `light` is its row among the lights of the frame
export interface ShadeLamp { readonly fromEyeM: Vector3; readonly wideM: number; readonly light: number }

export interface SunSquares { readonly x: Vector3; readonly y: Vector3; readonly z: Vector3; readonly eyeM: Vector3; readonly middlesM: readonly Vector3[] }

export function sunSquares(eyeM: Vector3, toSun: Vector3): SunSquares {
  const z = unit(toSun), x = unit(cross(Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], z)), y = cross(z, x);
  const middlesM = HALF_M.map((halfM): Vector3 => {
    const wideM = 2 * halfM / TEXELS, held = (v: Vector3) => Math.round(dot(eyeM, v) / wideM) * wideM - dot(eyeM, v);
    return [held(x), held(y), 0];
  });
  return { x, y, z, eyeM, middlesM };
}

interface Seen { readonly rows: readonly Vector3[]; readonly moved: readonly [x: number, y: number, depth: number, far: number]; readonly texelM: number; readonly wide: number; readonly edge: number; readonly fades: number; readonly across: Vector3; readonly down: Vector3 }
const SUN_LOOKS = 5, LAMP_LOOKS = 8, NO_LAMP = 0xffffffff;
function squareSeen({ x, y, z, middlesM }: SunSquares, i: number): Seen {
  const halfM = HALF_M[i]!, [mx, my, mz] = middlesM[i]!;
  return { rows: [scale(x, 1 / halfM), scale(y, 1 / halfM), scale(z, 0.5 / DEEP_M), [0, 0, 0]], moved: [-mx / halfM, -my / halfM, 0.5 - 0.5 * mz / DEEP_M, 1],
    texelM: 2 * halfM / TEXELS, wide: 0.75 * Math.SQRT2 / TEXELS, edge: 0.96, fades: 1, across: scale(x, -halfM / DEEP_M), down: scale(y, halfM / DEEP_M) };
}
function faceSeen({ fromEyeM, wideM }: ShadeLamp, face: number): Seen {
  const { x, y, z } = faceAxes(face), rows: readonly Vector3[] = [x, y, [0, 0, 0], scale(z, -1)];
  const [mx, my, , far] = rows.map(row => -dot(row, fromEyeM)) as [number, number, number, number];
  return { rows, moved: [mx, my, wideM, far], texelM: 2 / TEXELS, wide: 1.5 / TEXELS, edge: 1, fades: 0, across: [0, 0, 0], down: [0, 0, 0] };
}
export function shadeWords(squares: SunSquares, frame: number, leaf: Readonly<Vector3>, lamp?: ShadeLamp): Float32Array<ArrayBuffer> {
  const out = new Float32Array(SHADE_FLOATS), words = new Uint32Array(out.buffer), count = HALF_M.length;
  out.set(leaf);
  words[3] = frame;
  out.set([...squares.z, 0], 4);
  words.set([0, 0, count, SUN_LOOKS], 8);
  if (lamp) out.set([...lamp.fromEyeM, 1], 12);
  words.set([lamp?.light ?? NO_LAMP, count, count + LAMP_FACES, LAMP_LOOKS], 16);
  const seen = [...HALF_M.map((_, i) => squareSeen(squares, i)), ...lamp ? Array.from({ length: LAMP_FACES }, (_, face) => faceSeen(lamp, face)) : []];
  seen.forEach(({ rows, moved, texelM, wide, edge, fades, across, down }, i) => {
    for (let column = 0; column < 4; column++) for (let row = 0; row < 4; row++) out[HEAD + SQUARE * i + 4 * column + row] = column < 3 ? rows[row]![column]! : moved[row]!;
    out.set([texelM, wide, edge, fades, ...across, 0, ...down, 0], HEAD + SQUARE * i + 16);
  });
  return out;
}

// source: OURS, shade is told no finer than one texel, so what casts it may be as much coarser
export const texelM = (square: number) => 2 * HALF_M[square]! / TEXELS;
// source: shadeShare in sample.wgsl reads a square only from 0.8 of the one within it outwards, moved by two texels at most and spread over two; its middle may lie one of its texels off
export const innerM = (square: number): number => square ? 0.8 * HALF_M[square - 1]! - 5 * texelM(square) : 0;

export const squareFocalPx = (square: number): number => AWAY * DEEP_M * TEXELS / (2 * HALF_M[square]!);
export const SQUARE_NEAR_M = (AWAY - 1) * DEEP_M;

export function squareView(s: SunSquares, square: number, rows: number, row: number, metres: number): Float32Array<ArrayBuffer> {
  const middle = s.middlesM[square]!;
  const fromM = [0, 1, 2].map(i => s.eyeM[i]! + s.x[i]! * middle[0] + s.y[i]! * middle[1] + s.z[i]! * AWAY * DEEP_M) as Vector3;
  return viewOf(fromM, s, squareFocalPx(square), rows, row, metres);
}

export const LAMP_FOCAL_PX = TEXELS / 2;
export function lampView({ eyeM }: SunSquares, { fromEyeM }: ShadeLamp, face: number, rows: number, row: number, metres: number): Float32Array<ArrayBuffer> {
  return viewOf(add(eyeM, fromEyeM), faceAxes(face), LAMP_FOCAL_PX, rows, row, metres);
}
function faceAxes(face: number): Pick<SunSquares, 'x' | 'y' | 'z'> {
  const axis = face >> 1, side = 1 - 2 * (face & 1), along = (k: number, size: number): Vector3 => [0, 1, 2].map(i => i === k % 3 ? size : 0) as Vector3;
  return { x: along(axis + 1, 1), y: along(axis + 2, -side), z: along(axis, -side) };
}

function viewOf(fromM: Vector3, { x, y, z }: Pick<SunSquares, 'x' | 'y' | 'z'>, focalPx: number, rows: number, row: number, metres: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(24 * rows), units = scale(fromM, 1 / metres), high = units.map(Math.fround) as Vector3;
  for (let i = 0; i < rows; i++) {
    const [at, rest]: [Vector3, Vector3] = i === row ? [high, sub(units, high) as Vector3] : [[1e30, 1e30, 1e30], [0, 0, 0]];
    out.set([...at, 2 / TEXELS, ...rest, -2 / TEXELS, ...x, focalPx, ...scale(y, -1), metres, ...z, 0], 24 * i);
  }
  return out;
}
