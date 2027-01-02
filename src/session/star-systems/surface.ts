import type { InsideProfile } from '../../makers/cosmos/interiors/records';
import { terrainOf } from './terrain';
import type { Sphere } from '../../engine/simulate/worlds/scene';
import { groundLaw } from '../../engine/simulate/worlds/grown';
import { redGrains, thinAir, type Air } from '../../makers/land/planet-sites/air';
import { rustedIronShare } from '../../makers/land/planet-sites/rust';
import type { Land } from '../../makers/land/planet-sites/land/ground/relief';
import { drawnLiving, hasPlants, landSeed, livingPlanet } from '../../makers/land/planet-sites/living/of-body';
import { airOf as livingAir, landOf as livingLand, molar, rayleigh, wet, type Planet } from '../../makers/land/planet-sites/living/record';
import { smallBodyOf } from '../../makers/cosmos/small-bodies/population';
import { isSmallBody, gravity, worldSeed, type Body, type StarSystem } from '../../universe/systems/record';

const AIRLESS_PA = 50;
// source: ESTIMATE, loose ground of which more than half has rusted looks as Pancam measured Mars
const RUSTY = .5;
const STREWN_LANDINGS: boolean = false;
const lands = new WeakMap<Body, Land>();
export function landOf(s: StarSystem, b: Body): Land {
  let l = lands.get(b);
  if (l) return l;
  if (isSmallBody(b)) {
    const { small, stuff } = smallBodyOf(s, b);
    lands.set(b, l = { seed: small.seed % 1e6 | 0, gravity: Number(gravity(b).toPrecision(4)), oldestGyr: small.ageGyr, small: { body: small, stuff } });
    return l;
  }
  const seed = landSeed(s, b), oldestGyr = Math.min(3.9, Math.max(.1, .9 * s.spec.age)), made = groundLaw(s, b, oldestGyr);
  lands.set(b, l = { ...b.mix && { crust: b.mix.layers.crust }, seed, gravity: Number(gravity(b).toPrecision(4)), oldestGyr, ...made ? { made } : { inside: worldSeed(s, b), ...b.make === 'rock' && rustedIronShare(b, oldestGyr) > RUSTY && { rusty: true } }, ...STREWN_LANDINGS ? { strewn: b.air > AIRLESS_PA ? 'mars' as const : 'moon' as const } : made ? {} : { close: true } });
  return l;
}
const airs = new WeakMap<Body, Air>();

export function airOf(system: StarSystem, body: Body): Air | undefined {
  const saved = airs.get(body);
  if (saved) return saved;
  const { air, warmth, make, mix } = body;
  let result: Air;
  if (make === 'cloud') {
    // source: body pass cloud deck, tables valid below two bars
    result = { ...thinAir, pressurePa: 1.9e5, temperatureK: Math.max(300, warmth), molarKg: .044,
      dust: { ...redGrains, depth: 3, radiusUm: 1 } };
  } else {
    if (!(air > AIRLESS_PA && air < 2e5) || make !== 'rock' && make !== 'sea' && make !== 'ice') return;
    if (make === 'ice' && warmth < 150) {
      // source: body pass haze column relative to Titan
      const cold = livingAir(livingPlanet(system, body))!;
      const depth = Number((3 * Math.min(1.5, air / gravity(body) / (1.467e5 / 1.352))).toPrecision(3));
      result = { ...cold, dust: { ...cold.dust, depth } };
    } else {
      // source: body pass dust law and optical constants of preset worlds
      result = air < 5000
        ? { ...thinAir, pressurePa: air, temperatureK: Math.max(120, warmth), dust: { ...thinAir.dust, depth: thinAir.dust.depth * Math.min(1, air / 700) } }
        : { ...thinAir, pressurePa: air, temperatureK: Math.max(120, warmth), molarKg: .029, rayleighM2: 4.6e-31,
          dust: { ...redGrains, depth: .06, radiusUm: .5 } };
    }
  }
  if (mix) {
    result.molarKg = molar(mix.gases);
    result.rayleighM2 = rayleigh(mix.gases);
  }
  airs.set(body, result);
  return result;
}

const history = (land: Land, p: Planet): Land => hasPlants(p) ? { ...land, grown: true, close: true } : STREWN_LANDINGS && !wet(p) ? { ...land, strewn: 'mars' } : land;
const planets = new WeakMap<Body, { planet: Planet; land?: Land; air?: Air } | null>();
export function lives(s: StarSystem, b: Body): { planet: Planet; land?: Land; air?: Air } | null {
  let p = planets.get(b);
  if (p === undefined) {
    const planet = livingPlanet(s, b), bare = livingLand(planet), air = livingAir(planet), land = bare?.planet && history(bare, planet);
    planets.set(b, p = drawnLiving(b, planet) ? { planet, ...(bare ? { land: land || bare } : {}), ...(air ? { air } : {}) } : null);
  }
  return p;
}

const hasSolidLand = (b: Body) => b.make === 'rock' || b.make === 'ice' || b.make === 'cloud' || b.make === 'sea' || b.make === 'soot' || isSmallBody(b);

export function hasGround(system: StarSystem, body: Body): boolean {
  if (body.kind === 'star' || body.make === 'giant' || body.make === 'neptune') return false;
  const { land, planet } = surfaceToday(system, body);
  return !!land && !planet?.giant;
}

export function surfaceToday(s: StarSystem, b: Body, inside?: InsideProfile): Pick<Sphere, 'land' | 'planet' | 'air' | 'radiusM'> {
  const life = lives(s, b);
  if (life) return { radiusM: b.radius, planet: life.planet, ...life.land ? { land: terrainOf(s, b, life.land, inside) } : {}, ...life.air ? { air: life.air } : {} };
  const air = airOf(s, b);
  return { radiusM: b.radius, ...hasSolidLand(b) ? { land: terrainOf(s, b, landOf(s, b), inside) } : {}, ...air ? { air } : {} };
}
