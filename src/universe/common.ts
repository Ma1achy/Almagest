import { enrich } from './elements';
/**
 * What a universe has beside its seed: how common imagined life and peoples are in it, and causes that are not as ours (LAWS). The one place that says which worlds have any life of these. Both are 0 unless a person raises them.
 *
 *   const how = commonIn(session.obs), seed = carried(system, body, 'imagined', how);      // null: none there
 *
 * The draw hangs on the world alone and only the bar moves, so a higher setting adds worlds and never changes one that had some. What lives there is for each kind to say, by its own needs: ask those first. A place
 * opened by its name does not ask here. The settings stand in ObsState beside the universe's seed; links, pictures and kept views bring them along (engine/export.ts, names/place.ts), ui/universes.ts keeps them.
 */
import { byName, draw } from '../core/chain';
import { worldSeed, type Body, type Spec, type StarSystem } from './systems/record';

export const KINDS = ['imagined', 'peoples'] as const;
export type Kind = (typeof KINDS)[number];
/**
 * Causes that a universe may have otherwise than ours: `usual` is ours and is never written, so that a universe without them stays the very record it was. `name`, `unit` and range are what the page shows; `none`: the plain line for a value at which nothing can live.
 * In whole steps from `least`, so that a picture can hold them (names/place.ts): their order there is this one, and a new one goes last.
 */
export const LAWS = {
  /** How many of the stars that would have planets of a sort do; which ones hangs on the star alone, so more adds planets to stars that had none of the sort. */
  planets: { name: 'Planets', unit: 'times ours', usual: 1, least: 0, most: 2, step: .05, none: v => v === 0 ? 'No planets, so no life' : null },
  /** Water on rocky worlds inside the snow line, and how many of them are deep in it; at 0 they have none. What ice brings beyond that line stays. Not over ours: with three times the water only one planet in twenty-five is of another kind. */
  wet: { name: 'Wet worlds', unit: 'times ours', usual: 1, least: 0, most: 1, step: .05, none: v => v === 0 ? 'No water near the stars, so no life there' : null },
  /** Heavy elements of every star over ours, powers of ten, for what is made round it: giants above all, and how much a dying star keeps. The galaxies' own gas, dust and light do not follow. */
  metals: { name: 'Heavy elements', unit: 'powers of ten over ours', usual: 0, least: -1, most: .5, step: .05, none: () => null },
  /** How old the universe is when one enters it (now.ts): its galaxies are as they were then, and no star is older. Only back from today. */
  began: { name: 'Age', unit: 'billion years', usual: 13.8, least: 1, most: 13.8, step: .2, none: v => v < 3 ? 'Too young for plants on land' : null },
} as const satisfies Record<string, Law>;
export interface Law { name: string; unit: string; usual: number; least: number; most: number; step: number; none(v: number): string | null }
export type LawKey = keyof typeof LAWS;
export const LAW_KEYS = Object.keys(LAWS) as LawKey[];
/** Kinds: each from 0, none, to 1. Causes: only where they are not ours. */
export type Common = Readonly<Record<Kind, number>> & { readonly [K in LawKey]?: number };
/** As `Common`, where none is nothing. */
export type Settings = { -readonly [K in Kind | LawKey]?: number };
/** On its step and within its range; ours for whatever is no number. */
export function lawful(k: LawKey, x: unknown): number { const l: Law = LAWS[k]; return typeof x === 'number' && Number.isFinite(x) ? Number((l.least + l.step * Math.round((Math.min(l.most, Math.max(l.least, x)) - l.least) / l.step)).toFixed(4)) : l.usual; }
/** The causes that are not ours, for what a system is made from. */
export function lawsOf(how: Common): { [K in LawKey]?: number } { const out: { [K in LawKey]?: number } = {}; for (const k of LAW_KEYS) if (how[k] !== undefined) out[k] = how[k]; return out; }
export const sameLaws = (a: Common, b: Common) => LAW_KEYS.every(k => a[k] === b[k]);
/** One plain line for each setting at which nothing can live. */
export const barren = (how: Common): string[] => LAW_KEYS.flatMap(k => { const t = (LAWS[k] as Law).none(how[k] ?? LAWS[k].usual); return t ? [t] : []; });
/** No star is older, Gyr: the first ones shone some 200 million years after the beginning. */
export const oldestStar = (how: Common) => how.began === undefined ? Infinity : how.began - .2;
/** What a star's system is made from in this universe. The very same object where all causes are ours. */
export function specIn(spec: Spec, how: Common): Spec {
  if (spec.fed || spec.birth || spec.compact || !LAW_KEYS.some(k => how[k] !== undefined)) return spec;
  const metals = Number(Math.min(.5, Math.max(-3, spec.metals + (how.metals ?? 0))).toPrecision(4));
  return { ...spec, ...(how.planets !== undefined ? { planets: how.planets } : {}), ...(how.wet !== undefined ? { wet: how.wet } : {}), ...(how.metals !== undefined ? { metals, ...spec.elements && { elements: enrich(spec.elements, metals - spec.metals) } } : {}), ...(spec.age > oldestStar(how) ? { age: oldestStar(how) } : {}) };
}
export const NONE: Common = { imagined: 0, peoples: 0 };
/** Share of the worlds fit for it that have it at 1. OUR choice: peoples are never everywhere. */
export const MOST: Common = { imagined: 1, peoples: .24 };

/** Whole hundredths, so that a link holds what was set; whatever is no such number is 0. */
export const share = (x: unknown): number => typeof x === 'number' && x > 0 ? Math.min(100, Math.round(100 * x)) / 100 : 0;
/** The settings of the universe one is in. */
export function commonIn(settings: { readonly [K in Kind | LawKey]?: unknown }): Common {
  const how: Settings & Record<Kind, number> = { imagined: share(settings.imagined), peoples: share(settings.peoples) };
  for (const k of LAW_KEYS) { const v = lawful(k, settings[k]); if (v !== LAWS[k].usual) how[k] = v; } return how;
}
/** Writes them, none and ours as nothing: a universe without them stays the very record it was. */
export function setCommon(settings: Settings, how: Partial<Common>): void {
  for (const k of KINDS) { const v = share(how[k]); if (v) settings[k] = v; else delete settings[k]; }
  for (const k of LAW_KEYS) { const v = lawful(k, how[k]); if (v !== LAWS[k].usual) settings[k] = v; else delete settings[k]; }
}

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
