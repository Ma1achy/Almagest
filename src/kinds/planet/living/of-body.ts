/**
 * A body of a star system's record as a living planet, and what follows from that alone: whether leaves grow on its ground and whether it is drawn as such. Numbers only, no ground, no map and no shader: the picture (engine/worlds/system/index.ts)
 * and the search (universe/catalogue/lives.ts) both ask here.
 */
import { skyOf } from '../../../makers/land/climate';
import { LEAF_OXYGEN } from '../../../universe/systems/air/oxygen';
import { draw } from '../../../core/chain';
import type { Magnet } from '../../aurora/field';
import { AU, luminosity, starsUnder, worldSeed, type Body, type StarSystem } from '../../../universe/systems/record';
import { crustCause } from './ground/crust';
import { level, levelAt } from './globe';
import { fromBody, wet, type Past, type Planet } from './record';
import { grows } from './ground/relief';

export const OLD_LANDS: ReadonlySet<string> = new Set(['594 E2', '498 A1']);

/** Seed of its ground. */
export const landSeed = (s: StarSystem, b: Body): number => b.land ?? 1 + Math.floor(draw(worldSeed(s, b), 'world.land') * 65535);
/** Leaves cover its ground: there is a sea, and the oxygen in its air that they made (kinds/planet/living/ground/relief.ts paints them by the same). */
export const hasPlants = (p: Planet): boolean => wet(p) && (p.gases.o2 ?? 0) > LEAF_OXYGEN;
/** 'may': only its slow map can tell. */
export type Stands = boolean | 'may';
const SURE_WARM_LAND = 0.05;
/**
 * What of that is there to be seen, without a map: from its warmest level ground. 110 generated worlds were grown and looked at in 400 places each. With days, all 43 whose best ground lets grass live had green ground, and all 38 whose best ground lets woods close had
 * woods; none had any where not even grass lives. A world with one face to its star has only the land under it: there the warmest ground must be some degrees better, for it may lie in the sea.
 */
export function plantsOn(p: Planet): { green: Stands; woods: Stands } {
  if (!hasPlants(p)) return { green: false, woods: false };
  const at = p.still ? [levelAt(p, [1, 0, 0]), levelAt(p, [.3, 0, 0])] : [0, .25, .5, .75, 1].map(z => level(p, z)), most = (f: (T: number) => number) => Math.max(...at.map(f)), top = most(T => T) - 273.15, grass = most(T => grows(T, .8, 0, true).grass), wood = most(T => grows(T, 1.5, 0, true).wood);
  if (Math.min(...at) > 273 + 48 || grass <= .001) return { green: false, woods: false };
  const edge = p.still ? levelAt(p, [0, 0, 0]) - 273.15 : 0;
  // source: sunlit spherical cap area 0.5*(1 - cos theta) times dry land share (1 - p.water)
  const warmLand = (needC: number) => 0.5 * (1 - p.water) * Math.min(1, Math.max(0, (top - needC) / Math.max(top - edge, 1)));
  return {
    green: p.still ? top > 10 && warmLand(4) >= SURE_WARM_LAND || 'may' : grass > .1 || 'may',
    woods: wood < .01 ? false : p.still ? top > 14 && warmLand(8) >= SURE_WARM_LAND || 'may' : wood > .6 || 'may',
  };
}
/** Seas that are liquid, ground under thick air, and balls of gas. */
export const drawnLiving = (b: Body, p: Planet): boolean => !!p.giant || b.make === 'sea' && wet(p) || b.make === 'rock' && b.air > 2e4 && b.air < 1e6;
/** The living planet's record of a body, as the engine draws it. */
export function livingPlanet(s: StarSystem, b: Body): Planet {
  const sky = skyOf(s, b), made = fromBody({ ...b, still: b.locked && s.bodies.some(x => x.id === b.about && x.temperature > 0) }, landSeed(s, b), s.spec.age, pastOf(s, b));
  const base: Planet = made.giant || !sky ? made : { ...made, sky };
  const p: Planet = b.make === 'sea' && wet(base) && !OLD_LANDS.has(`${s.spec.seed} ${b.id}`) ? { ...base, tectonics: crustCause(base) } : base;
  const imagined = b.carries?.imagined;
  if (imagined === undefined) return p;
  const suns = b.orbit ? sunsOf(s, b) : 1;
  return { ...p, imagined, ...suns > 1 && { suns } };
}
/** Suns that light it about as much as the brightest does: those it circles together. A companion far off is a bright star in its sky. */
function sunsOf(s: StarSystem, b: Body): number { const host = b.kind === 'moon' ? s.bodies.find(x => x.id === b.about) : b, l = host?.about ? starsUnder(s, host.about).map(luminosity) : []; return l.filter(x => x > 0.1 * Math.max(...l)).length; }
/** Its suns as its air and leaves have known them: the warmth of the brightest, and their light over what the Earth gets, at its mean distance (of a moon: its planet's). */
function pastOf(s: StarSystem, b: Body): Past {
  const host = b.about ? s.bodies.find(x => x.id === b.about) : undefined, about = b.kind === 'moon' ? host?.about : b.about, suns = (about ? starsUnder(s, about) : []).filter(x => x.temperature > 0), a = (b.kind === 'moon' ? host?.orbit?.a : b.orbit?.a) ?? AU, lum = suns.reduce((n, x) => n + luminosity(x), 0);
  return { world: worldSeed(s, b), star: suns.length ? suns.reduce((p, q) => luminosity(q) > luminosity(p) ? q : p).temperature : 5772, light: lum / (4 * Math.PI * a * a) / 1361 };
}
const gas = (b: Body) => b.make === 'giant' || b.make === 'neptune';
/** Air enough for an aurora to stand in. */
export const mayShine = (b: Body): boolean => gas(b) || b.air >= 500;
/** The body as a magnet in its suns' wind (kinds/aurora/field.ts), so many AU from them. */
export const magnetOf = (s: StarSystem, b: Body, watts: number, au: number): Magnet => ({ seed: landSeed(s, b), massKg: b.mass, radiusM: b.radius, daySeconds: Math.abs(b.day), ageGyr: s.spec.age, make: gas(b) ? b.make === 'giant' ? 'gas' : 'thin' : 'rock', star: { watts, au, ageGyr: s.spec.age }, air: gas(b) ? 'hydrogen' : b.make === 'sea' ? 'air' : 'carbon dioxide' });
