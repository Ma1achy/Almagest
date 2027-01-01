import { axisOf } from '../../../../core/math/geometry/cube';
import { cross, dot, len, unit, type Vector3 } from '../../../../core/math/vec';
import { smooth } from '../../../../makers/land/terrain/noise';

export type Row = readonly [number, number, number, number];

// source: OURS, so far from the edge of a face of the world do the waves of its neighbour come in, longer than the patches of all but the longest waves
const MEETING_M = 4096;

export interface Chart { readonly atM: readonly [number, number]; readonly along: Vector3; readonly across: Vector3; readonly grows: Row }

const axes = (face: number) => { const a = axisOf(face); return [a, (a + 1) % 3, (a + 2) % 3] as const; };

export function chartOn(face: number, pointM: Vector3, radiusM: number): Chart {
  const [a, b, c] = axes(face), up = unit(pointM), away = Math.abs(up[a]!), sign = Math.sign(up[a]!);
  const guide: Vector3 = [0, 0, 0];
  guide[b] = 1;
  const along = unit(guide.map((x, i) => x - up[b]! * up[i]!) as Vector3), across = cross(up, along);
  // source: the slope of u = d_b / |d_a| along a step t over the ground, (t_b |d_a| - d_b t_a sign) / d_a^2
  const grows = (t: Vector3, side: number) => (t[side]! * away - up[side]! * sign * t[a]!) / (away * away) * radiusM / len(pointM);
  return { atM: [radiusM * up[b]! / away, radiusM * up[c]! / away], along, across, grows: [grows(along, b), grows(along, c), grows(across, b), grows(across, c)] };
}

export function besideFace(face: number, way: Vector3): number {
  const [, b, c] = axes(face), beside = Math.abs(way[b]!) >= Math.abs(way[c]!) ? b : c;
  return 2 * beside + Number(way[beside]! < 0);
}

export function besideShare(face: number, beside: number, way: Vector3, radiusM: number): number {
  const fromEdgeM = radiusM * (1 - Math.max(0, way[axisOf(beside)]! * (beside & 1 ? -1 : 1)) / Math.abs(way[axisOf(face)]!));
  return 0.5 * (1 - smooth(0, Math.min(MEETING_M, 0.1 * radiusM), fromEdgeM));
}

export const placeRow = ({ atM: [x, y] }: Chart): Row => [Math.floor(x), Math.floor(y), x - Math.floor(x), y - Math.floor(y)];
export const turnBetween = (from: Chart, to: Chart): readonly [cos: number, sin: number] => [dot(from.along, to.along), dot(from.along, to.across)];
