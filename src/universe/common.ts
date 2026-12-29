/**
 * How common imagined life and peoples are in a universe: two settings that belong to it as its seed does, and the one place that says which worlds have any. Both are 0 unless a person raises them.
 *
 *   const how = commonIn(session.obs), seed = carried(system, body, 'imagined', how);      // null: none there
 *
 * The draw hangs on the world alone and only the bar moves, so a higher setting adds worlds and never changes one that had some. What lives there is for each kind to say, by its own needs: ask those first. A place
 * opened by its name does not ask here. The settings stand in ObsState beside the universe's seed; links, pictures and kept views bring them along (photometric/export.ts, names/place.ts), ui/universes.ts keeps them.
 */
import { byName, draw } from '../core/chain';
import { worldSeed, type Body, type StarSystem } from './systems/record';

export const KINDS = ['imagined', 'peoples'] as const;
export type Kind = (typeof KINDS)[number];
/** Each from 0, none, to 1. */
export type Common = Readonly<Record<Kind, number>>;
export const NONE: Common = { imagined: 0, peoples: 0 };
/** Share of the worlds fit for it that have it at 1. OUR choice: peoples are never everywhere. */
export const MOST: Common = { imagined: 1, peoples: .24 };

/** Whole hundredths, so that a link holds what was set; whatever is no such number is 0. */
export const share = (x: unknown): number => typeof x === 'number' && x > 0 ? Math.min(100, Math.round(100 * x)) / 100 : 0;
/** The settings of the universe one is in. */
export const commonIn = (settings: { imagined?: unknown; peoples?: unknown }): Common => ({ imagined: share(settings.imagined), peoples: share(settings.peoples) });
/** Writes them, none as nothing: a universe without them stays the very record it was. */
export function setCommon(settings: { imagined?: number; peoples?: number }, how: Partial<Common>): void { for (const k of KINDS) { const v = share(how[k]); if (v) settings[k] = v; else delete settings[k]; } }

/** The seed of what a world has of a kind, by the world's own seed; null where it has none. */
export function carriedBy(world: number, kind: Kind, how: Common): number | null { const seed = byName(world, 'community', kind); return draw(seed, 'common.lives') < MOST[kind] * share(how[kind]) ? seed : null; }
/** The same of any body of a system: a planet, a moon, a star. */
export const carried = (s: StarSystem, b: Body, kind: Kind, how: Common): number | null => carriedBy(worldSeed(s, b), kind, how);
/** A system whose bodies say it themselves (`Body.carries`), for those who hold a body and no settings: the picture's makers, workers. The system itself where none has any. */
export function withLife(s: StarSystem, how: Common): StarSystem {
  if (!share(how.imagined) && !share(how.peoples)) return s;
  const bodies = s.bodies.map(b => { const has = KINDS.flatMap(k => { const seed = carried(s, b, k, how); return seed === null ? [] : [[k, seed] as const]; }); return has.length ? { ...b, carries: Object.fromEntries(has) as Partial<Record<Kind, number>> } : b; });
  return bodies.some((b, i) => b !== s.bodies[i]) ? { ...s, bodies } : s;
}
