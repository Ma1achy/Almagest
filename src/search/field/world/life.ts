import { succeeded, type Result } from '../../../core/result';
import { planetOf } from '../../../session/deep-field/dated-surface';
import { lifeOfBody } from '../../../kinds/land/planet/living/life-of-body';
import { atPlace } from '../../../engine/run/fields/addressed';
import type { AnswerFault, PlaceAsked, Take } from '../../../universe/address/faces';
import { fireRisk, isAnimal, PATCH_M, type PlaceWeb, type WorldLife } from '../../../makers/life/biospheres';
import { entries, log, share, type Field, type Sample } from '../../field.ts';
import type { Body } from '../../../universe/systems/record';
import type { FieldSite } from '../site';

const at = entries('planet', 'globe', '5 km, regions of 300 km', 'one web of 10 to 30 kinds', 'life face');
type Row = Parameters<typeof at>;

const legacyLives = new WeakMap<Body, WorldLife | null>();
const legacyWebs = new WeakMap<FieldSite, PlaceWeb | null>();

function mapWeb(site: FieldSite): PlaceWeb | null {
  const have = legacyWebs.get(site), dir = site.point.dir;
  if (have !== undefined || !dir) return have ?? null;
  const body = site.body(), system = site.system();
  if (!body || !system || !site.living()) return null;
  let life = legacyLives.get(body);
  if (life === undefined) {
    const planet = planetOf(system, body, site.time), made = planet && lifeOfBody(system, body, planet, site.source.how);
    life = made?.ok ? made.value : null;
    legacyLives.set(body, life);
  }
  const found = life?.webAt(dir, site.time), web = found?.ok ? found.value : null;
  legacyWebs.set(site, web);
  return web;
}

function fromLife(read: (web: PlaceWeb) => number | string | undefined) {
  return async (asked: PlaceAsked, take: Take): Promise<Result<Sample, AnswerFault>> => {
    const life = await atPlace(take, 'life', asked);
    if (!life.ok) return life;
    return succeeded((site: FieldSite) => {
      const direction = site.point.dir;
      if (!direction) return undefined;
      const found = life.value.web({ direction, cellM: PATCH_M });
      return found.ok ? read(found.value) : `Life sample unavailable (${found.error.kind})`;
    });
  };
}

const life = (family: Row[0], key: string, name: string, unit: string, of: (web: PlaceWeb) => number | string | undefined, reads: string[], range: Row[6] = log): Field => {
  const field = at(family, key, name, unit, site => {
    const web = mapWeb(site);
    return web && of(web);
  }, reads, range);
  return { ...field, from: fromLife(of), science: 'life', here: s => s.point.dir && s.living() };
};

const CAUSES = ['planet.warmth', 'planet.rain'];
export const lifeFields: readonly Field[] = [
  life('generation', 'lifeAge', 'Age of its life', 'kind', w => w.stage, ['planet.o2'], null),
  life('physics', 'lifeGrowth', 'Growth of plants', 'gC/m²/yr', w => w.matter.fixed.C, [...CAUSES, 'planet.lifeAge']),
  life('generation', 'lifeKinds', 'Kinds that live here', 'count', w => w.richness.total, ['planet.lifeGrowth'], null),
  life('generation', 'lifeAnimals', 'Animals', 'per km²', w => w.species.filter(s => isAnimal(s.record)).reduce((a, s) => a + s.densityPerKm2, 0), ['planet.lifeGrowth']),
  life('physics', 'lifeEaters', 'Spent by plant eaters', 'W/m²', w => w.energyWm2.eater, ['planet.lifeGrowth']),
  life('physics', 'lifeHunters', 'Spent by hunters', 'W/m²', w => w.energyWm2.hunter, ['planet.lifeEaters']),
  life('physics', 'lifeBreakers', 'Spent by what breaks down', 'W/m²', w => w.energyWm2.decomposer, ['planet.lifeGrowth']),
  life('chemistry', 'lifeBuried', 'Carbon laid down', 'gC/m²/yr', w => w.matter.buried.C, ['planet.lifeGrowth']),
  life('chemistry', 'lifeCarried', 'Nitrogen carried to land', 'gN/m²/yr', w => w.matter.carriedToLand.N, ['planet.lifeHunters', 'planet.lifeEaters']),
  life('generation', 'lifeRegion', 'Region of its life', 'id', w => (w.region ?? w.seaRegion)?.address, ['planet.height'], null),
  life('physics', 'lifeFire', 'Risk of fire', 'share', fireRisk, [...CAUSES, 'planet.o2'], share),
];
