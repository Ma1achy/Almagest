import { lifeOfBody } from '../../../kinds/land/planet/living/life-of-body';
import { fireRisk, isAnimal, type PlaceWeb, type WorldLife } from '../../../makers/life/biospheres';
import type { Body } from '../../../universe/systems/record';
import { entries, log, share, type Field } from '../../field.ts';
import type { FieldSite } from '../site';

const at = entries('planet', 'globe', '5 km, regions of 300 km', 'one web of 10 to 30 kinds', 'lifeOfBody → webAt');
const lives = new WeakMap<Body, WorldLife | null>();
const webs = new WeakMap<FieldSite, PlaceWeb | null>();

function lifeOf(site: FieldSite): WorldLife | null {
  const body = site.body(), system = site.system();
  if (!body || !system || !site.living()) return null;
  const had = lives.get(body);
  if (had !== undefined) return had;
  const made = lifeOfBody(system, body, site.source.how), life = made.ok ? made.value : null;
  lives.set(body, life);
  return life;
}

function webOf(site: FieldSite): PlaceWeb | null {
  const had = webs.get(site), dir = site.point.dir;
  if (had !== undefined || !dir) return had ?? null;
  const web = lifeOf(site)?.webAt(dir, site.time), found = web?.ok ? web.value : null;
  webs.set(site, found);
  return found;
}

type Row = Parameters<typeof at>;
const life = (family: Row[0], key: string, name: string, unit: string, of: (web: PlaceWeb) => number | string | undefined, reads: string[], range: Row[6] = log): Field =>
  ({ ...at(family, key, name, unit, s => { const web = webOf(s); return web && of(web); }, reads, range), science: 'life', here: s => s.point.dir && s.living() });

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
