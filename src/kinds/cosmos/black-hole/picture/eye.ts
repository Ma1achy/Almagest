import { across, cross, dot, len, scale, sub, unit, type Vector3 } from '../../../../core/math/vec';
import type { Projection } from '../../../../engine/render/picture/contract';
import type { Sight } from '../../../../engine/render/picture/projection';
import { parsecM } from '../../../../core/physics/constants';
import type { Frame } from '../../../../core/physics/frames/coordinates';
import type { SeenHole } from './seen';
import { reachRg } from '../index';
import { turned } from '../disc/distance';

export interface Window { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

export interface EyeOfHole {
  readonly centreM: Vector3;
  readonly eye: Vector3;
  readonly right: Vector3;
  readonly up: Vector3;
  readonly fwd: Vector3;
}

export function eyeOf(hole: SeenHole, sight: Sight, frame: Pick<Frame, 'unitPc'>): EyeOfHole {
  const unitM = frame.unitPc * parsecM, away = sub(hole.atM, scale(sight.eye, unitM));
  const z = unit([...hole.axis]), x = across(z), y = cross(z, x);
  const basis = [x, y, z].map(sight.camera);
  const own = (k: number, sign: number): Vector3 => [sign * basis[0]![k]!, sign * basis[1]![k]!, sign * basis[2]![k]!];
  return {
    centreM: sight.camera(away),
    eye: scale([dot(away, x), dot(away, y), dot(away, z)], -1 / hole.gravityRadiusM),
    right: own(0, 1),
    up: own(1, -1),
    fwd: own(2, 1),
  };
}

/** The part of the picture that can hold gas: a square about the hole, cut by the picture, a tenth wider for the far side bent light lifts. */
export function windowOf(centreM: Vector3, reachM: number, { width, height, focalPx }: Projection): Window | null {
  const [x, y, depth] = centreM, distance = len(centreM), whole = { x: 0, y: 0, w: width, h: height };
  const half = distance > 1.05 * reachM ? 1.1 * reachM / Math.sqrt(distance * distance - reachM * reachM) : Infinity;
  if (half > 2) return whole;
  if (depth < .05 * distance) return -depth > half * distance ? null : whole;
  const radius = half * focalPx * (distance / depth) ** 2, cx = width / 2 + x / depth * focalPx, cy = height / 2 + y / depth * focalPx;
  const x0 = Math.max(0, Math.floor(cx - radius)), y0 = Math.max(0, Math.floor(cy - radius));
  const x1 = Math.min(width, Math.ceil(cx + radius)), y1 = Math.min(height, Math.ceil(cy + radius));
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

export interface March {
  readonly window: Window;
  readonly wide: number;
  readonly high: number;
  readonly view: Float32Array<ArrayBuffer>;
  readonly units: Vector3;
}

export interface MarchSettings { readonly step: number; readonly depth: number; readonly most: number }
// source: exp/hole-disc bent-host step and depth of the old layer; `most` bounds the texels of one pass set.
export const SETTINGS: MarchSettings = { step: .35, depth: .15, most: 768 };

export function marchOf(from: EyeOfHole, window: Window, tableR: number, reach: number, units: Vector3, view: Projection, settings = SETTINGS): March {
  const texel = Math.max(1, window.w / settings.most, window.h / settings.most);
  const wide = Math.min(settings.most, Math.ceil(window.w / texel)), high = Math.min(settings.most, Math.ceil(window.h / texel));
  const r = len(from.eye), k = tableR / r, rows = new Float32Array(28);
  rows.set([...scale(from.eye, k), wide, ...from.right, high, ...from.up, texel / view.focalPx / k, ...turned(from.fwd, from.eye, k), reach, settings.step, settings.depth]);
  // source: exp/hole-disc, rays a texel 0 by how far apart they land; finest a quarter of GM/c^2.
  rows.set([...units, 0], 20);
  rows[25] = .25;
  rows[26] = (window.x + wide * texel / 2 - view.width / 2) / texel;
  rows[27] = -(window.y + high * texel / 2 - view.height / 2) / texel;
  const words = new Uint32Array(rows.buffer);
  words[18] = 0;
  words[24] = 0;
  return { window, wide, high, view: rows, units };
}

export const reachM = (hole: SeenHole) => reachRg(hole.disc) * hole.gravityRadiusM;
