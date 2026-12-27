import { broken } from '../../core/result';
// Units are those a person would say: Earth masses and radii, hours, degrees C, bar, AU, thousands of km. adapt.ts turns a record into the SI records above.
import worlds from './data/worlds.json';
export const VERSION = 1;
export type Group = 'quiet' | 'strange' | 'life' | 'people';
export type Honesty = 'ordinary' | 'plausible' | 'speculative' | 'invented';
export type Kind = 'planet' | 'moon' | 'giant' | 'small' | 'star' | 'compact' | 'cloud' | 'ring' | 'built';
export type Food = 'light' | 'redox' | 'heat' | 'field' | 'charge' | 'brine' |   'wind' | 'tide' | 'nuclear' | 'radiation' | 'spin' | 'made';
export interface Star {   kind: string;   mass: number; lum: number; /** [C] K */ teff: number; /** AU from the world, or from the first star for a companion */ far: number }
export interface World {
  v: number; id: string;   name: string;   title: string;   seed: number; group: Group; honesty: Honesty;   sources: string[];
    idea: string;
  body: { kind: Kind; made: 'rock' | 'iron' | 'ice' | 'gas' | 'other';   mass: number; radius: number; /** [L] h, sunrise to sunrise */ day: number;   locked: boolean; /** [C] degrees */ tilt: number;   ecc: number; /** Gyr */ age: number; /** heat from within, W/m2 */ inner: number;   albedo: number };
    stars: Star[];
    host?: { mass: number; radius: number; far: number; rings: boolean; /** K, if it glows */ glow?: number };
  moons: { mass: number; radius: number; far: number }[];   rings: boolean;
  air: { /** [O] bar at the ground, or where one stands */ p: number;   mix: Record<string, number> };
  /** [L] Mean where one stands, C, and swing over a year or day. */ T: number; swing: number; /** steady wind, m/s ([L] wind, 0..1, follows) */ wind: number;
  liquid: {   what: string;   cover: number };
  ground: string; weather: string; sky: string;
  life: null | {   chem: string; feeds: Food; /** living matter, kg/m2 */ stand: number; /** W/m2 it says it gets; left out where the checker can work it out */ gets?: number; plans: string; web: string; moves: string };
  people: null | { who: string; state: 'living' | 'leaving' | 'asleep' | 'gone'; /** W, all of them */ power: number; high: string; build: string; why: string; ruins: string };
    see: string; later: string; stand: { where: string; when: string };
  /** For the sketch, and as a first word to the makers: parts by name, each with a size 1..9 and a number. */ look: { land: Part; ground: string; grow: Part[]; beasts: Part[]; build: Part[]; sky: string[] };
    uses: string[]; needs: string[]; lends: string[];
    asks: Partial<Record<'life' | 'people' | 'ground', Ask>>;
    broken: { rule: string; why: string }[];
}
export interface Ask { on: 'ground' | 'cloud' | 'none' | 'built'; T?: [number, number]; p?: [number, number] }
export interface Part { kind: string; size: number; n: number }
const ALL = worlds as unknown as World[], byId = new Map(ALL.map(w => [w.id, w]));
export const read = (id: string): World => { const w = byId.get(id); if (!w) broken(`No world is called ${id}`, RangeError); return structuredClone(w); };
export const all = (): World[] => structuredClone(ALL);
export const write = (w: World): string => JSON.stringify(w, null, 1).replace(/\{\s*"kind": ("[^"]*"),\s*"size": (\d+),\s*"n": (\d+)\s*\}/g, '{ "kind": $1, "size": $2, "n": $3 }') + '\n';
export const shown = (w: World, o: { imaginedLife?: boolean; imaginedPeople?: boolean } = {}): World => ({ ...w, life: o.imaginedLife ? w.life : null, people: o.imaginedLife && o.imaginedPeople ? w.people : null });
