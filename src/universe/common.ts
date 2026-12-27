import { enrich } from './elements';
import { byName, draw } from '../core/chain';
import { FIRST_OXYGEN_GYR, PEOPLE_AGE_GYR } from './systems/air/oxygen';
import { worldSeed, type Body, type Spec, type StarSystem } from './systems/record';

export const KINDS = ['imagined', 'peoples'] as const;
export type Kind = (typeof KINDS)[number];
// source: oldestStar, the first stars shone some 200 million years after the beginning.
const FIRST_STARS_GYR = .2;
function tooYoung(ageGyr: number) {
  const oldest = ageGyr - FIRST_STARS_GYR;
  if (oldest <= FIRST_OXYGEN_GYR) return 'Too young for land plants or peoples';
  return oldest <= PEOPLE_AGE_GYR ? 'Too young for peoples' : null;
}
export const LAWS = {
  planets: { name: 'Planets', unit: 'times ours', usual: 1, least: 0, most: 2, step: .05, none: v => v === 0 ? 'No planets, so no life' : null },
  wet: { name: 'Wet worlds', unit: 'times ours', usual: 1, least: 0, most: 1, step: .05, none: v => v === 0 ? 'No water near the stars, so no life there' : null },
  metals: { name: 'Heavy elements', unit: 'powers of ten over ours', usual: 0, least: -1, most: .5, step: .05, none: () => null },
  began: { name: 'Age', unit: 'billion years', usual: 13.8, least: 1, most: 13.8, step: .2, none: tooYoung },
  // source: ratios of the census and system laws. The ranges are choices for the controls.
  mergers: { name: 'Mergers', unit: 'times ours', usual: 1, least: 0, most: 2, step: .05, none: () => null },
  gas: { name: 'Cold gas', unit: 'times ours', usual: 1, least: .25, most: 2, step: .05, none: () => null },
  cooling: { name: 'Cooling limit', unit: 'times ours', usual: 1, least: .25, most: 2, step: .05, none: () => null },
  giants: { name: 'Gas giants', unit: 'times ours', usual: 1, least: 0, most: 2, step: .05, none: () => null },
  multiples: { name: 'Star pairs', unit: 'times ours', usual: 1, least: 0, most: 2, step: .05, none: () => null },
} as const satisfies Record<string, Law>;
export interface Law { name: string; unit: string; usual: number; least: number; most: number; step: number; none(v: number): string | null }
export type LawKey = keyof typeof LAWS;
export const LAW_KEYS = Object.keys(LAWS) as LawKey[];
export type Common = Readonly<Record<Kind, number>> & { readonly [K in LawKey]?: number } & { readonly systems?: Readonly<Record<string, number>> };
export type Settings = { -readonly [K in Kind | LawKey]?: number } & { systems?: Readonly<Record<string, number>> };
export const lawful = (k: LawKey, x: unknown): number => onStep(LAWS[k], x);
export function onStep(l: Pick<Law, 'usual' | 'least' | 'most' | 'step'>, x: unknown): number { return typeof x === 'number' && Number.isFinite(x) ? Number((l.least + l.step * Math.round((Math.min(l.most, Math.max(l.least, x)) - l.least) / l.step)).toFixed(4)) : l.usual; }
export function lawsOf(how: Common): { [K in LawKey]?: number } { const out: { [K in LawKey]?: number } = {}; for (const k of LAW_KEYS) if (how[k] !== undefined) out[k] = how[k]; return out; }
export type GalaxyCauses = Pick<Common, 'mergers' | 'gas' | 'cooling'>;
export function galaxiesOf({ mergers, gas, cooling }: GalaxyCauses): GalaxyCauses | undefined {
  return mergers === undefined && gas === undefined && cooling === undefined ? undefined : { mergers, gas, cooling };
}
export const sameSky = (a: Common, b: Common) => a.began === b.began && a.mergers === b.mergers && a.gas === b.gas && a.cooling === b.cooling;
export const sameLaws = (a: Common, b: Common) => LAW_KEYS.every(k => a[k] === b[k]) && JSON.stringify(a.systems) === JSON.stringify(b.systems);
function ofSystems(given: unknown): Readonly<Record<string, number>> | undefined {
  const held = Object.entries(given ?? {}).filter((e): e is [string, number] => Number.isFinite(e[1])).sort(([a], [b]) => a < b ? -1 : 1);
  return held.length ? Object.fromEntries(held) : undefined;
}
export const barren = (how: Common): string[] => LAW_KEYS.flatMap(k => { const t = (LAWS[k] as Law).none(how[k] ?? LAWS[k].usual); return t ? [t] : []; });
export const oldestStar = (how: Common) => how.began === undefined ? Infinity : how.began - FIRST_STARS_GYR;
export function specIn(spec: Spec, how: Common): Spec {
  if (spec.fed || spec.birth || spec.compact || !LAW_KEYS.some(k => how[k] !== undefined)) return spec;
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
  for (const k of LAW_KEYS) { const v = lawful(k, settings[k]); if (v !== LAWS[k].usual) how[k] = v; }
  const systems = ofSystems(settings.systems);
  return systems ? { ...how, systems } : how;
}
export function setCommon(settings: Settings, how: Partial<Common>): void {
  for (const k of KINDS) { const v = share(how[k]); if (v) settings[k] = v; else delete settings[k]; }
  for (const k of LAW_KEYS) { const v = lawful(k, how[k]); if (v !== LAWS[k].usual) settings[k] = v; else delete settings[k]; }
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
