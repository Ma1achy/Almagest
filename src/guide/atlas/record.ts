// The record of a world. All of them, by group and then by name, in worlds.json, a line for each. Nothing here draws: makers read these numbers.
// Field names are taken from the records that exist, and marked: [L] alien-lands World, [W] wild-worlds Wild, [C] planet-climate Rec, [P] settlements People, [O] other-life chem. Marked [+] where this job had to add one.
// Units are those a person would say: Earth masses and radii, hours, degrees C, bar, AU, thousands of km. adapt.ts turns a record into the SI records above.
import worlds from './data/worlds.json';
export const VERSION = 1;
export type Group = 'quiet' | 'strange' | 'life' | 'people';
/** How far to trust it: ordinary, seen or nearly so; plausible, nothing against it; speculative, a named source argues for it; invented, ours alone. */
export type Honesty = 'ordinary' | 'plausible' | 'speculative' | 'invented';
export type Kind = 'planet' | 'moon' | 'giant' | 'small' | 'star' | 'compact' | 'cloud' | 'ring' | 'built';
export type Food = 'light' | 'redox' | 'heat' | 'field' | 'charge' | 'brine' | /** [+] */ 'wind' | 'tide' | 'nuclear' | 'radiation' | 'spin' | 'made';
export interface Star { /** [+] sun, dwarf, giant.. as text */ kind: string; /** Suns */ mass: number; lum: number; /** [C] K */ teff: number; /** AU from the world, or from the first star for a companion */ far: number }
export interface World {
  v: number; id: string; /** [L] */ name: string; /** [W] */ title: string; /** [L] */ seed: number; group: Group; honesty: Honesty; /** keys of sources.json */ sources: string[];
  /** The one bold idea; [W] `cause`. */ idea: string;
  body: { kind: Kind; made: 'rock' | 'iron' | 'ice' | 'gas' | 'other'; /** Earths */ mass: number; radius: number; /** [L] h, sunrise to sunrise */ day: number; /** [L] */ locked: boolean; /** [C] degrees */ tilt: number; /** [C] */ ecc: number; /** Gyr */ age: number; /** heat from within, W/m2 */ inner: number; /** share of light thrown back */ albedo: number };
  /** [L] The first is the one it goes round. Empty: no star. */ stars: Star[];
  /** For a moon: what it circles. */ host?: { mass: number; radius: number; far: number; rings: boolean; /** K, if it glows */ glow?: number };
  moons: { mass: number; radius: number; far: number }[]; /** own ring */ rings: boolean;
  air: { /** [O] bar at the ground, or where one stands */ p: number; /** shares */ mix: Record<string, number> };
  /** [L] Mean where one stands, C, and swing over a year or day. */ T: number; swing: number; /** steady wind, m/s ([L] wind, 0..1, follows) */ wind: number;
  liquid: { /** [L] solvent */ what: string; /** [C] sea: share of the ground under it */ cover: number };
  ground: string; weather: string; sky: string;
  life: null | { /** row in other-life chem.ts, or in chem-more.json */ chem: string; feeds: Food; /** living matter, kg/m2 */ stand: number; /** W/m2 it says it gets; left out where the checker can work it out */ gets?: number; plans: string; web: string; moves: string };
  people: null | { who: string; state: 'living' | 'leaving' | 'asleep' | 'gone'; /** W, all of them */ power: number; high: string; build: string; why: string; ruins: string };
  /** What the eye finds first; what one learns only later. */ see: string; later: string; stand: { where: string; when: string };
  /** For the sketch, and as a first word to the makers: parts by name, each with a size 1..9 and a number. */ look: { land: Part; ground: string; grow: Part[]; beasts: Part[]; build: Part[]; sky: string[] };
  /** Shared makers it uses; what does not exist yet; what others may borrow, by block name. */ uses: string[]; needs: string[]; lends: string[];
  /** [+] What a part needs around it when it is lent: footing (ground, cloud, none), warmth C, air bar. Filled in by asks.ts from the world the part was made for; may be narrowed or widened by hand. */ asks: Partial<Record<'life' | 'people' | 'ground', Ask>>;
  /** Rules it breaks openly: the invented part. */ broken: { rule: string; why: string }[];
}
export interface Ask { on: 'ground' | 'cloud' | 'none' | 'built'; T?: [number, number]; p?: [number, number] }
export interface Part { kind: string; size: number; n: number }
const ALL = worlds as unknown as World[], byId = new Map(ALL.map(w => [w.id, w]));
export const read = (id: string): World => { const w = byId.get(id); if (!w) throw new RangeError(`No world is called ${id}`); return structuredClone(w); };
/** Every record, by group and then by name. */
export const all = (): World[] => structuredClone(ALL);
/** One fixed form of file. */
export const write = (w: World): string => JSON.stringify(w, null, 1).replace(/\{\s*"kind": ("[^"]*"),\s*"size": (\d+),\s*"n": (\d+)\s*\}/g, '{ "kind": $1, "size": $2, "n": $3 }') + '\n';
/** A world of this atlas is imagined where it carries life or builders; off by default, as everywhere. */
export const shown = (w: World, o: { imaginedLife?: boolean; imaginedPeople?: boolean } = {}): World => ({ ...w, life: o.imaginedLife ? w.life : null, people: o.imaginedLife && o.imaginedPeople ? w.people : null });
