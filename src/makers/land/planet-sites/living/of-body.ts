import { skyOf } from '../../climate';
import { hasPlants, holdsSea } from '../wet';
import { broken } from '../../../../core/result';
import { draw } from '../../../../core/random/chain';
import type { Magnet } from '../../../cosmos/magnetism/records';
import type { InsideProfile } from '../../../cosmos/interiors/records';
import type { WorldState } from '../../../cosmos/interiors/past/record';
import { AU, luminosity, starsUnder, worldSeed, type Body, type StarSystem } from '../../../../universe/systems/record';
import { measuredGroundK } from '../../../../universe/systems/air/planet';
import { flatteningOf } from '../../../cosmos/strange/of-body';
import { crustCause } from './crust';
import { level, levelAt } from './globe';
import { fromBody, type Past, type Planet, type PlanetSort } from './record';
import { grows } from './ground/growing';

export const OLD_LANDS: ReadonlySet<string> = new Set(['594 E2', '498 A1']);

export const landSeed = (s: StarSystem, b: Body): number => b.land ?? 1 + Math.floor(draw(worldSeed(s, b), 'world.land') * 65535);
export { hasPlants };
export type Stands = boolean | 'may';
// source: 144 generated locked worlds grown out: two below 0.07 had no forest or one grove, all above had forests
const SURE_WARM_LAND = 0.08;
// source: 3,000 generated systems grown out: the only unlocked world below 0.015 (52278 A3 at 0.009) had no woods; all four between 0.018 and 0.023 had woods
const SURE_WOOD_LAND = 0.015;
export function plantsOn(p: PlanetSort): { green: Stands; woods: Stands } {
  if (!hasPlants(p)) return { green: false, woods: false };
  const at = p.still ? [levelAt(p, [1, 0, 0]), levelAt(p, [.3, 0, 0])] : [0, .25, .5, .75, 1].map(z => level(p, z)), most = (f: (T: number) => number) => Math.max(...at.map(f)), top = most(T => T) - 273.15, grass = most(T => grows(T, .8, 0, true).grass), wood = most(T => grows(T, 1.5, 0, true).wood);
  if (Math.min(...at) > 273 + 48 || grass <= .001) return { green: false, woods: false };
  const edge = p.still ? levelAt(p, [0, 0, 0]) - 273.15 : 0;
  // source: sunlit spherical cap area 0.5*(1 - cos theta) times dry land share (1 - p.water)
  const warmLand = (needC: number) => 0.5 * (1 - p.water) * Math.min(1, Math.max(0, (top - needC) / Math.max(top - edge, 1)));
  let woodLand = 0;
  if (!p.still && wood > .6) {
    for (let k = 0; k < 12; k++) woodLand += grows(level(p, (2 * k + 1) / 24), 1.5, 0, true).wood;
    woodLand *= (1 - p.water) / 12;
  }
  return {
    green: p.still ? top > 10 && warmLand(4) >= SURE_WARM_LAND || 'may' : grass > .1 || 'may',
    woods: wood < .01 ? false : p.still ? top > 14 && warmLand(8) >= SURE_WARM_LAND || 'may' : wood > .6 && woodLand >= SURE_WOOD_LAND || 'may',
  };
}
export const drawnLiving = (b: Body, p: PlanetSort): boolean => !!p.giant || !!p.tectonics || b.make === 'sea' && holdsSea(p) || b.make === 'rock' && b.air > 2e4 && b.air < 1e6;
export interface PlanetFromBody extends Planet {
  readonly radiusM?: number;
  readonly internalFluxWm2?: number;
}
export function livingPlanet(s: StarSystem, b: Body, inside?: InsideProfile, dated?: WorldState): PlanetFromBody {
  const sky = skyOf(s, b);
  const body = dated ? { ...b, make: dated.surface, air: dated.airPa, warmth: dated.warmthK, ...b.surfaceWarmthK !== undefined && { surfaceWarmthK: measuredGroundK(b, dated.surface, dated.warmthK, dated.airPa) } } : b;
  const still = b.locked && s.bodies.some(x => x.id === b.about && x.temperature > 0);
  const made = fromBody({ ...body, still }, landSeed(s, b), dated?.ageGyr ?? s.spec.age, pastOf(s, b));
  const internalFluxWm2 = b.intrinsicFluxWm2 ?? dated?.heatWm2 ?? inside?.heat.surfaceFluxWm2;
  const base: PlanetFromBody = { ...made, ...dated && dated.sea !== 'liquid' && !(dated.sea === 'ice' && dated.surface === 'sea') && { water: 0 }, radiusM: b.radius, ...sky && { sky }, ...made.giant && { flattening: flatteningOf(s, b, inside) }, internalFluxWm2 };
  const crust = !base.giant && (inside ? inside.bodyClass === 'rocky' || inside.bodyClass === 'icy' : b.make === 'sea' && holdsSea(base));
  const p = crust && !OLD_LANDS.has(`${s.spec.seed} ${b.id}`) ? { ...base, tectonics: crustCause(base, inside, dated) } : base;
  const imagined = b.carries?.imagined;
  if (imagined === undefined) return p;
  const suns = b.orbit ? sunsOf(s, b) : 1;
  return { ...p, imagined, ...suns > 1 && { suns } };
}
export function giantPlanet(system: StarSystem, body: Body, inside?: InsideProfile): PlanetFromBody {
  const planet = livingPlanet(system, body, inside);
  return planet.giant ? planet : broken(`${body.id} is no giant. Ask datedSurface for a world with ground`);
}
export type PlanetFacts = PlanetSort;
export function planetFacts(system: StarSystem, body: Body): PlanetFacts {
  const { seed: _seed, ...facts } = livingPlanet(system, body);
  return facts;
}
function sunsOf(s: StarSystem, b: Body): number { const host = b.kind === 'moon' ? s.bodies.find(x => x.id === b.about) : b, l = host?.about ? starsUnder(s, host.about).map(luminosity) : []; return l.filter(x => x > 0.1 * Math.max(...l)).length; }
function pastOf(s: StarSystem, b: Body): Past {
  const host = b.about ? s.bodies.find(x => x.id === b.about) : undefined, about = b.kind === 'moon' ? host?.about : b.about, suns = (about ? starsUnder(s, about) : []).filter(x => x.temperature > 0), a = (b.kind === 'moon' ? host?.orbit?.a : b.orbit?.a) ?? AU, lum = suns.reduce((n, x) => n + luminosity(x), 0);
  return { world: worldSeed(s, b), star: suns.length ? suns.reduce((p, q) => luminosity(q) > luminosity(p) ? q : p).temperature : 5772, light: lum / (4 * Math.PI * a * a) / 1361 };
}
const gas = (b: Body) => b.make === 'giant' || b.make === 'neptune';
export const mayShine = (b: Body): boolean => gas(b) || b.air >= 500;
export const magnetOf = (system: StarSystem, body: Body, _watts: number, _au: number): Magnet => ({ system, body });
