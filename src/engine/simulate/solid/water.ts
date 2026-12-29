import type { Ground } from './ground/triangles';
import { along, dot, len, mul, type Vector3 } from './geometry/vec';

export interface WaterFace { distanceM: number; at: Vector3; normal: Vector3; fromBelow: boolean }

const HAIR_M = 1e-4, HALVINGS = 60;

export function waterOver(ground: Ground, d: Vector3): number | undefined {
  const levelM = ground.relief.water?.(d);
  return levelM !== undefined && levelM > ground.height(d) ? levelM : undefined;
}

export function waterMet(ground: Ground, from: Vector3, dir: Vector3, freeWayM: number, reachBelowM = 0): WaterFace | undefined {
  if (!ground.relief.water || !(freeWayM > 0)) return undefined;
  const R = ground.relief.radiusM + reachBelowM, placeAt = (t: number) => along(from, dir, t), wayTo = (p: Vector3) => mul(p, 1 / len(p));
  const depth = (t: number): number => { const p = placeAt(t), levelM = waterOver(ground, wayTo(p)); return levelM === undefined ? -Infinity : R + levelM - len(p); };
  const met = (t: number, fromBelow: boolean): WaterFace => { const at = placeAt(t), up = wayTo(at); return { distanceM: t, at, normal: fromBelow ? mul(up, -1) : up, fromBelow }; };
  const lowest = Math.max(0, Math.min(-dot(from, dir), freeWayM)), start = depth(0);
  const below = Math.abs(start) < HAIR_M ? dot(from, dir) < 0 : start > 0;
  const other = (below ? [freeWayM] : [lowest, freeWayM]).find(t => t > HAIR_M && (depth(t) > 0) !== below);
  if (other === undefined) return undefined;
  let here = 0, there = other;
  for (let n = 0; n < HALVINGS && there - here > Number.EPSILON * there; n++) {
    const middle = (here + there) / 2;
    if (depth(middle) > 0 === below || middle < HAIR_M) here = middle; else there = middle;
  }
  return met(there, below);
}
