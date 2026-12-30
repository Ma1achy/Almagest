import type { World, Land } from './land/ground/relief';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { HangingRock } from '../terrain/hanging';
import { EAST, NORTH, PLACE } from '../terrain/landforms/scene';
import { smooth } from '../terrain/noise';
import { standing } from '../../../core/physics/frames/stand';

export interface SiteWorld {
  site: string;
  radiusM: number;
  gravity: number;
  star?: { T: number; radius: number; flux: number };
  soil?: true;
  wet?: true;
  hot?: true;
  air?: 'earth' | 'dusty' | 'titan' | 'thick' | 'mars';
}

export interface Lie {
  mid: Vector3;
  x: Vector3;
  y: Vector3;
  reachM: number;
}

export const grows = (land: { grown?: boolean; place?: unknown } | undefined): boolean => !!land?.grown && !land.place;

function hasKind(m: object): m is { readonly kind: unknown } {
  return 'kind' in m;
}
function isSite(k: unknown): k is SiteWorld {
  return typeof k === 'object' && k !== null && 'site' in k && !('geology' in k);
}
export const siteOf = (m: unknown): SiteWorld | null => {
  const k = typeof m === 'object' && m !== null && hasKind(m) ? m.kind : m;
  return isSite(k) ? k : null;
};

const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function onPlace(l: Lie, d: Vector3, radiusM: number): { x: number; y: number; share: number } {
  if (dot(d, l.mid) <= 0) return { x: 0, y: 0, share: 0 };
  const x = dot(d, l.x) * radiusM, y = dot(d, l.y) * radiusM;
  return { x, y, share: smooth(l.reachM, 0.8 * l.reachM, Math.hypot(x, y)) };
}

export const TURN = standing(PLACE);
export function there(r: Pick<HangingRock, 'R' | 'from' | 'lies'>, x: number, y: number, z: number): Vector3 {
  const X = (x - r.from[0]) / r.R, Y = (y - r.from[1]) / r.R, g = r.lies ? 1 / Math.sqrt(1 + X * X + Y * Y) : 1, up = r.lies ? 1 : Math.sqrt(1 - X * X - Y * Y), k = g * (r.R + z);
  return [
    (PLACE[0] * up + EAST[0] * X + NORTH[0] * Y) * k,
    (PLACE[1] * up + EAST[1] * X + NORTH[1] * Y) * k,
    (PLACE[2] * up + EAST[2] * X + NORTH[2] * Y) * k,
  ];
}

export function siteGridOnly(land: Land | World) {
  const design = siteOf(land.made);
  return !!design && !design.hot && !land.datum && !land.place && !land.strewn && !land.edits?.length &&
    !land.skins?.length && !land.passages?.length && !land.reliefSites?.length;
}
