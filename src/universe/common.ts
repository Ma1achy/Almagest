import { BoundedMap } from '../core/memory/cache';
import { cosmologyOf, defaultCosmology, today, type CosmicNumbers } from '../core/physics/cosmology';
import { broken } from '../core/result';
import { enrich } from './elements';
import { byName, draw } from '../core/random/chain';
import { FIRST_STARS_GYR } from './time/limit';
import { worldSeed } from './systems/seed';
import type { Body, Spec, StarSystem } from './systems/record';

export const KINDS = ['imagined', 'peoples'] as const;
export type Kind = (typeof KINDS)[number];
export interface Law { name: string; unit: string; usual: number; least: number; most: number; step: number; none(v: number): string | null }
export type LawKey = 'planets' | 'wet' | 'metals' | 'began' | 'mergers' | 'gas' | 'cooling' | 'giants' | 'multiples';
export const COSMIC_KEYS = ['hubbleOver100', 'matterShare', 'ordinaryMatterShare', 'rippleStrength', 'rippleTilt'] as const;
export type CosmicKey = (typeof COSMIC_KEYS)[number];
export const cosmicSystemKey = (key: CosmicKey) => `cosmos.${key}`;
export const COSMIC_LAWS: Readonly<Record<CosmicKey, Law>> = {
  hubbleOver100: { name: 'Expansion rate', unit: '× 100 km/s/Mpc', usual: today.hubbleOver100, least: 0.4, most: 1, step: 0.01, none: () => null },
  matterShare: { name: 'Matter share', unit: 'share', usual: today.matterShare, least: 0.1, most: 0.9, step: 0.01, none: () => null },
  ordinaryMatterShare: { name: 'Ordinary matter', unit: 'share', usual: today.ordinaryMatterShare, least: 0.01, most: 0.09, step: 0.005, none: () => null },
  rippleStrength: { name: 'Ripple strength', unit: 'σ₈', usual: today.rippleStrength, least: 0.4, most: 1.4, step: 0.02, none: () => null },
  rippleTilt: { name: 'Ripple tilt', unit: 'index', usual: today.rippleTilt, least: 0.85, most: 1.1, step: 0.01, none: () => null },
};
export const LAW_IDS: Readonly<Record<Kind | LawKey | CosmicKey, number>> = {
  planets: 1,
  wet: 2,
  metals: 3,
  began: 4,
  mergers: 5,
  gas: 6,
  cooling: 7,
  giants: 8,
  multiples: 9,
  imagined: 10,
  peoples: 11,
  hubbleOver100: 12,
  matterShare: 13,
  ordinaryMatterShare: 14,
  rippleStrength: 15,
  rippleTilt: 16,
};
export function checkLawIds(ids: Readonly<Record<string, number>>): ReadonlyMap<number, string> {
  const byId = new Map<number, string>();
  for (const [key, id] of Object.entries(ids)) {
    if (!Number.isInteger(id) || id < 1 || id > 255) broken(`law ${key} has an invalid id ${id}`);
    const existing = byId.get(id);
    if (existing !== undefined) broken(`law ${key} duplicates id ${id} of ${existing}`);
    byId.set(id, key);
  }
  return byId;
}
const ALL_LAW_BY_ID = checkLawIds(LAW_IDS);
const KIND_SET = new Set<string>(KINDS);
const COSMIC_SET = new Set<string>(COSMIC_KEYS);
export function kindById(id: number): Kind | undefined {
  const key = ALL_LAW_BY_ID.get(id);
  return key && KIND_SET.has(key) ? key as Kind : undefined;
}
export function cosmicKeyById(id: number): CosmicKey | undefined {
  const key = ALL_LAW_BY_ID.get(id);
  return key && COSMIC_SET.has(key) ? key as CosmicKey : undefined;
}
const cosmicByKey = new Map<string, Law>(COSMIC_KEYS.map(key => [cosmicSystemKey(key), COSMIC_LAWS[key]]));
export type Cosmology = ReturnType<typeof cosmologyOf>;
const cosmologies = new BoundedMap<string, Cosmology>(8);
export interface OrderedLaw extends Law { readonly order: number }
export interface UniverseSettings { readonly system: string; readonly laws: Readonly<Partial<Record<LawKey, OrderedLaw>>> }
export const universeSettings: readonly UniverseSettings[] = Object.values(
  import.meta.glob<UniverseSettings>('../**/universe-settings.ts', { eager: true, import: 'default' }));
function lawsInOrder(): Readonly<Record<LawKey, Law>> {
  const rows = universeSettings.flatMap(card => Object.entries(card.laws)).sort(([, a], [, b]) => a.order - b.order);
  return Object.fromEntries(rows.map(([key, { order: _order, ...law }]) => [key, law])) as Readonly<Record<LawKey, Law>>;
}
export const LAWS: Readonly<Record<LawKey, Law>> = lawsInOrder();
export const LAW_KEYS = Object.keys(LAWS) as LawKey[];
const LAW_SET = new Set<string>(LAW_KEYS);
export function lawKeyById(id: number): LawKey | undefined {
  const key = ALL_LAW_BY_ID.get(id);
  return key && LAW_SET.has(key) ? key as LawKey : undefined;
}
export type Common = Readonly<Record<Kind, number>> & { readonly [K in LawKey]?: number } & { readonly systems?: Readonly<Record<string, number>> };
export type Settings = { -readonly [K in Kind | LawKey]?: number } & { systems?: Readonly<Record<string, number>> };
export const lawful = (k: LawKey, x: unknown): number => onStep(LAWS[k], x);
export function onStep(l: Pick<Law, 'usual' | 'least' | 'most' | 'step'>, x: unknown): number { return typeof x === 'number' && Number.isFinite(x) ? Number((l.least + l.step * Math.round((Math.min(l.most, Math.max(l.least, x)) - l.least) / l.step)).toFixed(4)) : l.usual; }
function clampLaw(law: Pick<Law, 'usual' | 'least' | 'most'>, x: unknown): number {
  if (typeof x !== 'number' || !Number.isFinite(x)) return law.usual;
  const clamped = Math.min(law.most, Math.max(law.least, x));
  return Object.is(clamped, -0) ? 0 : clamped;
}
export function lawBounds(key: string): { readonly least: number; readonly most: number } | undefined {
  if (KIND_SET.has(key)) return { least: 0, most: 1 };
  if (LAW_SET.has(key)) return LAWS[key as LawKey];
  return cosmicByKey.get(key);
}
export function isLawInRange(key: string, value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  const bounds = lawBounds(key);
  return !bounds || (value >= bounds.least && value <= bounds.most);
}
export function invalidLawIn(settings: { readonly [K in Kind | LawKey]?: unknown } & { readonly systems?: unknown }): { readonly key: string; readonly value: unknown } | null {
  for (const key of KINDS) {
    if (settings[key] !== undefined && !isLawInRange(key, settings[key])) return { key, value: settings[key] };
  }
  for (const key of LAW_KEYS) {
    if (settings[key] !== undefined && !isLawInRange(key, settings[key])) return { key, value: settings[key] };
  }
  if (settings.systems !== undefined) {
    if (!settings.systems || typeof settings.systems !== 'object' || Array.isArray(settings.systems)) {
      return { key: 'systems', value: settings.systems };
    }
    for (const [key, value] of Object.entries(settings.systems)) {
      if (value === undefined) continue;
      if (!isLawInRange(key, value)) return { key, value };
    }
  }
  return null;
}
export function lawsOf(how: Common): { [K in LawKey]?: number } { const out: { [K in LawKey]?: number } = {}; for (const k of LAW_KEYS) if (how[k] !== undefined) out[k] = how[k]; return out; }
export const sameCosmology = (a: Common, b: Common) => COSMIC_KEYS.every(key => a.systems?.[cosmicSystemKey(key)] === b.systems?.[cosmicSystemKey(key)]);
export const sameSky = (a: Common, b: Common) => a.began === b.began && a.mergers === b.mergers && a.gas === b.gas && a.cooling === b.cooling && sameCosmology(a, b);
export const sameLaws = (a: Common, b: Common) => LAW_KEYS.every(k => a[k] === b[k]) && JSON.stringify(a.systems) === JSON.stringify(b.systems);
function ofSystems(given: unknown): Readonly<Record<string, number>> | undefined {
  const held: [string, number][] = [];
  for (const [key, raw] of Object.entries(given ?? {})) {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) continue;
    const cosmic = cosmicByKey.get(key);
    if (cosmic) {
      const clamped = clampLaw(cosmic, raw);
      if (clamped === cosmic.usual) continue;
      held.push([key, clamped]);
    } else held.push([key, Object.is(raw, -0) ? 0 : raw]);
  }
  held.sort(([a], [b]) => a < b ? -1 : 1);
  return held.length ? Object.fromEntries(held) : undefined;
}
export function cosmicNumbersOf(how: Common): CosmicNumbers {
  const systems = how.systems;
  if (!systems) return today;
  let changed = false;
  const numbers = { ...today };
  for (const key of COSMIC_KEYS) {
    const value = systems[cosmicSystemKey(key)];
    if (value === undefined) continue;
    const law = COSMIC_LAWS[key];
    const clamped = Math.min(law.most, Math.max(law.least, value));
    if (clamped !== today[key]) { numbers[key] = clamped; changed = true; }
  }
  if (numbers.ordinaryMatterShare >= numbers.matterShare) {
    numbers.ordinaryMatterShare = numbers.matterShare * 0.5;
    changed = true;
  }
  return changed ? Object.freeze(numbers) : today;
}
export function cosmologyIn(how: Common): Cosmology {
  const numbers = cosmicNumbersOf(how);
  if (numbers === today) return defaultCosmology();
  const key = COSMIC_KEYS.map(k => numbers[k]).join(',');
  return cosmologies.getOrMake(key, () => cosmologyOf(numbers));
}
export const barren = (how: Common): string[] => LAW_KEYS.flatMap(k => { const t = (LAWS[k] as Law).none(how[k] ?? LAWS[k].usual); return t ? [t] : []; });
export const oldestStar = (how: Common) => how.began === undefined ? Infinity : how.began - FIRST_STARS_GYR;
export function specIn(spec: Spec, how: Common): Spec {
  if (spec.laid || spec.fed || spec.birth || spec.compact || !LAW_KEYS.some(k => how[k] !== undefined)) return spec;
  const out = { ...spec };
  for (const key of ['planets', 'wet', 'giants', 'multiples'] as const) if (how[key] !== undefined) out[key] = how[key];
  if (how.metals !== undefined) {
    out.metals = Number(Math.min(.5, Math.max(-3, spec.metals + how.metals)).toPrecision(4));
    if (spec.elements) out.elements = enrich(spec.elements, out.metals - spec.metals);
  }
  if (spec.age > oldestStar(how)) out.age = oldestStar(how);
  return out;
}
export const NONE: Common = { imagined: 0, peoples: 0 };
export const MOST: Common = { imagined: 1, peoples: .24 };

export const share = (x: unknown): number => typeof x === 'number' && x > 0 ? Math.min(100, Math.round(100 * x)) / 100 : 0;
export function commonIn(settings: { readonly [K in Kind | LawKey]?: unknown } & { readonly systems?: unknown }): Common {
  const how: Settings & Record<Kind, number> = { imagined: share(settings.imagined), peoples: share(settings.peoples) };
  for (const k of LAW_KEYS) { const v = clampLaw(LAWS[k], settings[k]); if (v !== LAWS[k].usual) how[k] = v; }
  const systems = ofSystems(settings.systems);
  return systems ? { ...how, systems } : how;
}
export function setCommon(settings: Settings, how: Partial<Common>): void {
  for (const k of KINDS) { const v = share(how[k]); if (v) settings[k] = v; else delete settings[k]; }
  for (const k of LAW_KEYS) { const v = clampLaw(LAWS[k], how[k]); if (v !== LAWS[k].usual) settings[k] = v; else delete settings[k]; }
  const systems = ofSystems(how.systems);
  if (systems) settings.systems = systems; else delete settings.systems;
}

export function carriedBy(world: number, kind: Kind, how: Common): number | null { const seed = byName(world, 'community', kind); return draw(seed, 'common.lives') < MOST[kind] * share(how[kind]) ? seed : null; }
export const carried = (s: StarSystem, b: Body, kind: Kind, how: Common): number | null => carriedBy(worldSeed(s, b), kind, how);
export function withLife(s: StarSystem, how: Common): StarSystem {
  if (!share(how.imagined) && !share(how.peoples)) return s;
  const bodies = s.bodies.map(b => { const has = KINDS.flatMap(k => { const seed = carried(s, b, k, how); return seed === null ? [] : [[k, seed] as const]; }); return has.length ? { ...b, carries: Object.fromEntries(has) as Partial<Record<Kind, number>> } : b; });
  return bodies.some((b, i) => b !== s.bodies[i]) ? { ...s, bodies } : s;
}
