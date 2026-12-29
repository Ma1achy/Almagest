import { DEEPEST } from '../../core/math/geometry/cube';
import { isPlace } from '../../universe/address/index';
import { groundPart, starPart, thingPart, WITHIN } from '../../universe/address/place-key';
import { BORN } from '../../universe/systems/stars/remnant';
import type { GalaxyAt } from '../../universe/address/index';
import { galaxyKey, isAddress, isCrowd, type StarAt } from '../place/where';
import { broken } from '../../core/result';

export type ChangeScope = 'galaxy' | 'star' | 'body' | 'ground' | 'thing';

export interface GroundTileId {
  face: number;
  level: number;
  i: number;
  j: number;
}

export interface ChangeAddress {
  galaxy: GalaxyAt;
  star?: StarAt;
  body?: string;
  ground?: GroundTileId;
  thing?: string;
}

export const ADDED_PREFIX = '#';

export function addedId(n: number): string {
  if (!Number.isSafeInteger(n) || n < 1) broken('an added id is numbered from 1 up');
  return ADDED_PREFIX + n;
}

export const isAddedId = (id: string): boolean => /^#[1-9]\d*$/.test(id);

export function soundGalaxy(g: unknown): g is GalaxyAt {
  if (!g || typeof g !== 'object') return false;
  if ('cell' in g) {
    const a = g as { level?: unknown; cell?: unknown; path?: unknown };
    return Number.isSafeInteger(a.level) && (a.level as number) >= 6 && (a.level as number) <= 12
      && Array.isArray(a.cell) && a.cell.length === 3 && a.cell.every(Number.isSafeInteger)
      && Array.isArray(a.path) && a.path.length >= 1 && a.path.length <= 5 && a.path.every(Number.isSafeInteger);
  }
  const s = g as { scene?: unknown; seed?: unknown };
  return typeof s.scene === 'string' && s.scene.length > 0 && s.scene.length <= 40
    && Number.isSafeInteger(s.seed) && (s.seed as number) >= 0;
}

export function soundChangeStar(s: unknown): s is StarAt {
  if (!s || typeof s !== 'object') return false;
  const x = s as Partial<StarAt>;
  return Number.isSafeInteger(x.seed) && x.seed! >= 0
    && Array.isArray(x.at) && x.at.length === 3 && x.at.every(v => typeof v === 'number' && Number.isFinite(v))
    && (x.light === undefined || typeof x.light === 'number' && Number.isFinite(x.light) && x.light > 0)
    && typeof x.age === 'number' && Number.isFinite(x.age) && x.age > 0 && x.age <= 14
    && typeof x.metals === 'number' && Number.isFinite(x.metals) && Math.abs(x.metals) <= 4
    && (x.crowd === undefined || isCrowd(x.crowd))
    && (x.in === undefined || isPlace(x.in))
    && (x.dead === undefined || BORN.includes(x.dead));
}

export function soundGround(g: unknown): g is GroundTileId {
  if (!g || typeof g !== 'object') return false;
  const x = g as Partial<GroundTileId>;
  if (!Number.isInteger(x.face) || x.face! < 0 || x.face! > 5) return false;
  if (!Number.isInteger(x.level) || x.level! < 0 || x.level! > DEEPEST) return false;
  const side = 1 << x.level!;
  return Number.isInteger(x.i) && x.i! >= 0 && x.i! < side
    && Number.isInteger(x.j) && x.j! >= 0 && x.j! < side;
}

export function soundAddress(a: unknown): a is ChangeAddress {
  if (!a || typeof a !== 'object') return false;
  const x = a as Partial<ChangeAddress>;
  if (!soundGalaxy(x.galaxy)) return false;
  if (x.star !== undefined && !soundChangeStar(x.star)) return false;
  if (x.body !== undefined && (!x.star || typeof x.body !== 'string' || !/^[A-Za-z0-9~#-]{1,24}$/.test(x.body))) return false;
  if (x.ground !== undefined && (!x.body || !soundGround(x.ground))) return false;
  if (x.thing !== undefined && (!x.body || typeof x.thing !== 'string' || !/^[A-Za-z0-9_#:-]{1,32}$/.test(x.thing))) return false;
  return true;
}

export const galaxyAddrKey = (g: GalaxyAt): string => galaxyKey(g);
export const starAddrKey = (g: GalaxyAt, s: Pick<StarAt, 'in' | 'seed' | 'at'>): string => `${galaxyAddrKey(g)}${WITHIN}${s.in ? starPart(s.in) : `${s.seed}/${Math.fround(s.at[0])}/${Math.fround(s.at[1])}/${Math.fround(s.at[2])}`}`;
export const bodyAddrKey = (g: GalaxyAt, s: Pick<StarAt, 'in' | 'seed' | 'at'>, body: string): string => `${starAddrKey(g, s)}${WITHIN}${body}`;
export const groundTileKey = (t: GroundTileId): string => `${t.face}/${t.level}/${t.i}/${t.j}`;
export const groundAddrKey = (g: GalaxyAt, s: Pick<StarAt, 'in' | 'seed' | 'at'>, body: string, t: GroundTileId): string => `${bodyAddrKey(g, s, body)}${WITHIN}${groundPart(t)}`;

export function addressKey(a: ChangeAddress): string {
  if (!a.star) return galaxyAddrKey(a.galaxy);
  if (!a.body) return starAddrKey(a.galaxy, a.star);
  const base = a.ground ? groundAddrKey(a.galaxy, a.star, a.body, a.ground) : bodyAddrKey(a.galaxy, a.star, a.body);
  return a.thing ? `${base}${WITHIN}${thingPart(a.thing)}` : base;
}

export function addressScope(a: ChangeAddress): ChangeScope {
  if (a.thing) return 'thing';
  if (a.ground) return 'ground';
  if (a.body) return 'body';
  if (a.star) return 'star';
  return 'galaxy';
}

export function cloneAddress(a: ChangeAddress): ChangeAddress {
  return {
    galaxy: isAddress(a.galaxy)
      ? { level: a.galaxy.level, cell: [...a.galaxy.cell], path: [...a.galaxy.path] }
      : { scene: a.galaxy.scene, seed: a.galaxy.seed },
    ...(a.star ? {
      star: {
        seed: a.star.seed,
        at: [a.star.at[0], a.star.at[1], a.star.at[2]],
        light: a.star.light,
        age: a.star.age,
        metals: a.star.metals,
        ...(a.star.crowd !== undefined ? { crowd: a.star.crowd } : {}),
        ...(a.star.dead !== undefined ? { dead: a.star.dead } : {}),
        ...(a.star.in !== undefined ? { in: [...a.star.in] as typeof a.star.in } : {}),
      },
    } : {}),
    ...(a.body !== undefined ? { body: a.body } : {}),
    ...(a.ground ? { ground: { face: a.ground.face, level: a.ground.level, i: a.ground.i, j: a.ground.j } } : {}),
    ...(a.thing !== undefined ? { thing: a.thing } : {}),
  };
}
