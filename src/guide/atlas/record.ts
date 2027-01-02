import { broken } from '../../core/result';
import worlds from '../../makers/shared/atlas-worlds.json';

type SolarMass = number;
type SolarLuminosity = number;
type Kelvin = number;
type Au = number;
type EarthMass = number;
type EarthRadius = number;
type Hours = number;
type Degrees = number;
type Gigayears = number;
type WattsPerSqM = number;
type ThousandKm = number;
type Bar = number;
type Celsius = number;
type MetresPerS = number;
type KgPerSqM = number;
type Watts = number;
type Scale1To9 = number;

export const VERSION = 1;
export type Group = 'quiet' | 'strange' | 'life' | 'people';
export type Honesty = 'ordinary' | 'plausible' | 'speculative' | 'invented';
export type Kind = 'planet' | 'moon' | 'giant' | 'small' | 'star' | 'compact' | 'cloud' | 'ring' | 'built';
export type Made = 'rock' | 'iron' | 'ice' | 'gas' | 'other';
export type Food =
  | 'light' | 'redox' | 'heat' | 'field' | 'charge' | 'brine'
  | 'wind' | 'tide' | 'nuclear' | 'radiation' | 'spin' | 'made';

export interface Star {
  kind: string;
  mass: SolarMass;
  lum: SolarLuminosity;
  teff: Kelvin;
  far: Au;
}
export interface WorldBody {
  kind: Kind;
  made: Made;
  mass: EarthMass;
  radius: EarthRadius;
  day: Hours;
  locked: boolean;
  tilt: Degrees;
  ecc: number;
  age: Gigayears;
  inner: WattsPerSqM;
  albedo: number;
}
export interface World {
  v: number;
  id: string;
  name: string;
  title: string;
  seed: number;
  group: Group;
  honesty: Honesty;
  sources: string[];
  idea: string;
  body: WorldBody;
  stars: Star[];
  host?: { mass: EarthMass; radius: EarthRadius; far: ThousandKm; rings: boolean; glow?: Kelvin };
  moons: { mass: EarthMass; radius: EarthRadius; far: ThousandKm }[];
  rings: boolean;
  air: { p: Bar; mix: Record<string, number> };
  T: Celsius;
  swing: Celsius;
  wind: MetresPerS;
  liquid: { what: string; cover: number };
  ground: string;
  weather: string;
  sky: string;
  life: null | {
    chem: string;
    feeds: Food;
    stand: KgPerSqM;
    gets?: WattsPerSqM;
    plans: string;
    web: string;
    moves: string;
  };
  people: null | {
    who: string;
    state: 'living' | 'leaving' | 'asleep' | 'gone';
    power: Watts;
    high: string;
    build: string;
    why: string;
    ruins: string;
  };
  see: string;
  later: string;
  stand: { where: string; when: string };
  look: { land: Part; ground: string; grow: Part[]; beasts: Part[]; build: Part[]; sky: string[] };
  uses: string[];
  needs: string[];
  lends: string[];
  asks: Partial<Record<'life' | 'people' | 'ground', Ask>>;
  broken: { rule: string; why: string }[];
}
export interface Ask { on: 'ground' | 'cloud' | 'none' | 'built'; T?: [Celsius, Celsius]; p?: [Bar, Bar] }
export interface Part { kind: string; size: Scale1To9; n: number }

const GROUPS: ReadonlySet<string> = new Set<Group>(['quiet', 'strange', 'life', 'people']);
const HONESTIES: ReadonlySet<string> = new Set<Honesty>(['ordinary', 'plausible', 'speculative', 'invented']);
const KINDS: ReadonlySet<string> = new Set<Kind>([
  'planet', 'moon', 'giant', 'small', 'star', 'compact', 'cloud', 'ring', 'built',
]);
const MADES: ReadonlySet<string> = new Set<Made>(['rock', 'iron', 'ice', 'gas', 'other']);
const FOODS: ReadonlySet<string> = new Set<Food>([
  'light', 'redox', 'heat', 'field', 'charge', 'brine',
  'wind', 'tide', 'nuclear', 'radiation', 'spin', 'made',
]);
const STATES: ReadonlySet<string> = new Set(['living', 'leaving', 'asleep', 'gone']);
const ONS: ReadonlySet<string> = new Set<Ask['on']>(['ground', 'cloud', 'none', 'built']);

function expectIn<T extends string>(value: string, set: ReadonlySet<string>, label: string): T {
  if (!set.has(value)) broken(`Invalid ${label}: ${value}`, RangeError);
  return value as T;
}

export function parseMix(raw: Record<string, number | undefined>): Record<string, number> {
  const mix: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'number') mix[k] = v;
  }
  return mix;
}

export function parseBody(raw: {
  kind: string;
  made: string;
  mass: number;
  radius: number;
  day: number;
  locked: boolean;
  tilt: number;
  ecc: number;
  age: number;
  inner: number;
  albedo: number;
}): WorldBody {
  return {
    ...raw,
    kind: expectIn<Kind>(raw.kind, KINDS, 'body.kind'),
    made: expectIn<Made>(raw.made, MADES, 'body.made'),
  };
}

function parsePair(raw: readonly number[] | undefined, label: string): [number, number] | undefined {
  if (raw === undefined) return undefined;
  if (raw.length !== 2) broken(`Invalid ${label} range length: ${raw.length}`, RangeError);
  return [raw[0]!, raw[1]!];
}

function parseAsk(raw: { on: string; T?: readonly number[]; p?: readonly number[] } | undefined): Ask | undefined {
  if (!raw) return undefined;
  const T = parsePair(raw.T, 'ask.T');
  const p = parsePair(raw.p, 'ask.p');
  return {
    on: expectIn<Ask['on']>(raw.on, ONS, 'ask.on'),
    ...(T ? { T } : {}),
    ...(p ? { p } : {}),
  };
}

type RawWorld = typeof worlds[number];
function parseWorld(raw: RawWorld): World {
  const asks: World['asks'] = {};
  const rawAsks: {
    ground?: { on: string; T?: readonly number[]; p?: readonly number[] };
    life?: { on: string; T?: readonly number[]; p?: readonly number[] };
    people?: { on: string; T?: readonly number[]; p?: readonly number[] };
  } = raw.asks;
  const ground = parseAsk(rawAsks.ground);
  const life = parseAsk(rawAsks.life);
  const people = parseAsk(rawAsks.people);
  if (ground) asks.ground = ground;
  if (life) asks.life = life;
  if (people) asks.people = people;
  return {
    ...raw,
    group: expectIn<Group>(raw.group, GROUPS, 'group'),
    honesty: expectIn<Honesty>(raw.honesty, HONESTIES, 'honesty'),
    body: parseBody(raw.body),
    air: { p: raw.air.p, mix: parseMix(raw.air.mix) },
    life: raw.life ? { ...raw.life, feeds: expectIn<Food>(raw.life.feeds, FOODS, 'life.feeds') } : null,
    people: raw.people
      ? {
          ...raw.people,
          state: expectIn<'living' | 'leaving' | 'asleep' | 'gone'>(raw.people.state, STATES, 'people.state'),
        }
      : null,
    asks,
  };
}

const ALL: World[] = worlds.map(parseWorld);
const byId = new Map(ALL.map(w => [w.id, w]));

export const read = (id: string): World => {
  const w = byId.get(id);
  if (!w) broken(`No world is called ${id}`, RangeError);
  return structuredClone(w);
};
export const all = (): World[] => structuredClone(ALL);
export const write = (w: World): string =>
  JSON.stringify(w, null, 1).replace(
    /\{\s*"kind": ("[^"]*"),\s*"size": (\d+),\s*"n": (\d+)\s*\}/g,
    '{ "kind": $1, "size": $2, "n": $3 }',
  ) + '\n';
export const shown = (w: World, o: { imaginedLife?: boolean; imaginedPeople?: boolean } = {}): World => ({
  ...w,
  life: o.imaginedLife ? w.life : null,
  people: o.imaginedLife && o.imaginedPeople ? w.people : null,
});
