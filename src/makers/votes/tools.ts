import { failed, succeeded, type Result } from '../../core/result';
import type { Catalogue } from './decode';
import { fieldValue, type Field } from './fields';

type Cols = Catalogue['cols'];
type Test = (i: number, c: Cols) => boolean;

const col = (c: Cols, f: string, i: number): number => (c[f] as Uint8Array)[i] as number;

export const GALAXY_TYPES = {
  any: () => true,
  'a spiral': (i, c) => col(c, 'spiral', i) > 10 && col(c, 'feat', i) > 9,
  barred: (i, c) => col(c, 'bar', i) > 11,
  'edge-on': (i, c) => col(c, 'edge', i) > 12,
  smooth: (i, c) => col(c, 'smooth', i) > 12,
  merger: (i, c) => col(c, 'odd', i) > 9 && col(c, 'merger', i) > 9,
  ring: (i, c) => col(c, 'odd', i) > 9 && col(c, 'ring', i) > 10,
  irregular: (i, c) => col(c, 'odd', i) > 9 && col(c, 'irregular', i) > 9,
  'many arms': (i, c) =>
    col(c, 'spiral', i) > 10 && (col(c, 'amore', i) > 7 || col(c, 'a4', i) > 7),
  'tight arms': (i, c) => col(c, 'spiral', i) > 10 && col(c, 'tight', i) > 10,
  'loose arms': (i, c) => col(c, 'spiral', i) > 10 && col(c, 'loose', i) > 9,
} as const satisfies Record<string, Test>;

export type GalaxyType = keyof typeof GALAXY_TYPES;
export const GALAXY_TYPE_NAMES = Object.keys(GALAXY_TYPES) as GalaxyType[];

export type QueryFault =
  | { kind: 'type'; type: string; message: string }
  | { kind: 'number'; name: string; message: string }
  | { kind: 'field'; field: string; message: string }
  | { kind: 'cone'; dec: number; radiusArcsec: number; message: string };

function testOf(type: string): Result<Test, QueryFault> {
  if (!Object.hasOwn(GALAXY_TYPES, type)) return failed({ kind: 'type', type, message: `Unknown galaxy type ${type}` });
  return succeeded(GALAXY_TYPES[type as GalaxyType]);
}

export function ofType(cat: Catalogue, type: GalaxyType, limit = Infinity): Result<number[], QueryFault> {
  const test = testOf(type);
  if (!test.ok) return test;
  const f = test.value;
  const out: number[] = [];
  for (let i = 0; i < cat.n && out.length < limit; i++) if (f(i, cat.cols)) out.push(i);
  return succeeded(out);
}

/**
 * A galaxy of a type, uniformly among its matches (null if there are none).
 * @param rand a uniform [0, 1) source, e.g. `Math.random`
 */
export function randomOf(cat: Catalogue, type: GalaxyType, rand: () => number): Result<number | null, QueryFault> {
  const test = testOf(type);
  if (!test.ok) return test;
  const f = test.value;
  let count = 0;
  for (let i = 0; i < cat.n; i++) if (f(i, cat.cols)) count++;
  if (!count) return succeeded(null);
  let k = Math.min(count - 1, Math.floor(rand() * count));
  for (let i = 0; i < cat.n; i++) if (f(i, cat.cols) && k-- === 0) return succeeded(i);
  return succeeded(null);
}

export function indexOfObjid(cat: Catalogue, id: bigint): number {
  let lo = 0;
  let hi = cat.n - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const v = cat.objid[mid] as bigint;
    if (v === id) return mid;
    if (v < id) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

/** The difference of two right ascensions in degrees, across 0/360: in [-180, 180). */
export function raDiff(a: number, b: number): number {
  return ((((a - b) % 360) + 540) % 360) - 180;
}

/** The galaxy nearest a position (degrees), by v21's flat metric (RA scaled by cos Dec). */
export function nearest(
  cat: Catalogue,
  ra: number,
  dec: number,
): { index: number; arcsec: number } | null {
  if (!Number.isFinite(ra) || !Number.isFinite(dec)) return null;
  let best = -1;
  let bd = 1e9;
  const cd = Math.cos((dec * Math.PI) / 180);
  for (let k = 0; k < cat.n; k++) {
    const dx = raDiff(cat.ra[k] as number, ra) * cd;
    const dy = (cat.dec[k] as number) - dec;
    const d = dx * dx + dy * dy;
    if (d < bd) {
      bd = d;
      best = k;
    }
  }
  return best < 0 ? null : { index: best, arcsec: Math.sqrt(bd) * 3600 };
}

export const FIND_RADIUS_ARCSEC = 60;

export type FindResult =
  | { kind: 'galaxy'; index: number }
  | { kind: 'none'; message: string }
  | { kind: 'help'; message: string };

/** v21's `findGalaxy(text)`: a DR7 object id (15 to 20 digits), or "RA, Dec" in degrees. */
export function find(cat: Catalogue, text: string): FindResult {
  const t = text.trim();
  const m = t.match(/^(-?\d+(?:\.\d+)?)[\s,]+(-?\d+(?:\.\d+)?)$/);
  if (/^\d{15,20}$/.test(t)) {
    const i = indexOfObjid(cat, BigInt(t));
    return i >= 0
      ? { kind: 'galaxy', index: i }
      : { kind: 'none', message: 'No Galaxy Zoo 2 galaxy with that DR7 objid.' };
  }
  if (m) {
    const n = nearest(cat, +(m[1] as string), +(m[2] as string));
    return n && n.arcsec < FIND_RADIUS_ARCSEC
      ? { kind: 'galaxy', index: n.index }
      : { kind: 'none', message: 'No Galaxy Zoo 2 galaxy within 1 arcminute of that position.' };
  }
  return {
    kind: 'help',
    message: 'Type a DR7 objid, or RA and Dec in degrees, like 184.5356, -1.0641.',
  };
}

export interface Criterion {
  field: Field;
  min?: number;
  max?: number;
}

export interface Query {
  type?: GalaxyType;
  where?: Criterion[];
  /** A cone: within `radiusArcsec` of (ra, dec), degrees. */
  cone?: { ra: number; dec: number; radiusArcsec: number };
  offset?: number;
  limit?: number;
}

export interface QueryResult {
  indices: Uint32Array;
  total: number;
}

export function filter(cat: Catalogue, q: Query): Result<QueryResult, QueryFault> {
  const type = q.type === undefined ? undefined : testOf(q.type);
  if (type && !type.ok) return type;
  const numbers: [string, number | undefined][] = [
    ['offset', q.offset],
    ['limit', q.limit],
    ['cone.ra', q.cone?.ra],
    ['cone.dec', q.cone?.dec],
    ['cone.radiusArcsec', q.cone?.radiusArcsec],
    ...(q.where ?? []).flatMap((c): [string, number | undefined][] => [
      [`${c.field} min`, c.min],
      [`${c.field} max`, c.max],
    ]),
  ];
  for (const [name, v] of numbers)
    if (v !== undefined && !Number.isFinite(v)) return failed({ kind: 'number', name, message: `${name} must be a finite number` });
  for (const c of q.where ?? [])
    if (!Object.hasOwn(cat.cols, c.field)) return failed({ kind: 'field', field: c.field, message: `Unknown field ${c.field}` });
  if (q.cone && !(q.cone.radiusArcsec >= 0 && Math.abs(q.cone.dec) <= 90))
    return failed({ kind: 'cone', ...q.cone, message: 'The cone needs a radius of at least 0 and a declination within 90 degrees' });
  const test = type?.value;
  const where = q.where ?? [];
  const cone = q.cone;
  const cd = cone ? Math.cos((cone.dec * Math.PI) / 180) : 1;
  const r2 = cone ? (cone.radiusArcsec / 3600) ** 2 : 0;
  const offset = q.offset ?? 0;
  const limit = q.limit ?? 100;
  const page: number[] = [];
  let total = 0;
  scan: for (let i = 0; i < cat.n; i++) {
    if (test && !test(i, cat.cols)) continue;
    if (cone) {
      const dx = raDiff(cat.ra[i] as number, cone.ra) * cd;
      const dy = (cat.dec[i] as number) - cone.dec;
      if (dx * dx + dy * dy > r2) continue;
    }
    for (const c of where) {
      const v = fieldValue(cat, c.field, i);
      if (
        v === undefined ||
        (c.min !== undefined && v < c.min) ||
        (c.max !== undefined && v > c.max)
      )
        continue scan;
    }
    if (total >= offset && page.length < limit) page.push(i);
    total++;
  }
  return succeeded({ indices: Uint32Array.from(page), total });
}
