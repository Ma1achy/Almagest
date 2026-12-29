import { faceOf } from '../../../core/math/geometry/cube';
import { groundOfCell } from '../../../engine/run/fields/near';
import { causesOfBody } from '../../../engine/simulate/settlements/system-causes';
import { surfaceOfWorld } from '../../../engine/simulate/settlements/world-ground';
import { causeLevel } from '../../../makers/land/planet-sites/living/ground/causes';
import {
  buildWorldInfrastructure,
  type WorldInfrastructure,
} from '../../../makers/built/networks';
import {
  buildWorldCivilisation,
} from '../../../makers/built/settlements';
import { evaluateSystemSpaceWorks } from '../../../makers/built/space-works';
import { broken } from '../../../core/result';
import { hasPlants } from '../../../makers/land/planet-sites/living/of-body';
import { entries, log, share, type Field } from '../../field.ts';
import type { FieldHost, FieldSite } from '../site';

const cachedByHost = new WeakMap<FieldHost, WorldInfrastructure | null>();

function infrastructureForSite(site: FieldSite): WorldInfrastructure | null {
  const body = site.body();
  const system = site.system();
  if (!body || !system) return null;

  const rarity = site.source.how.peoples;
  if (rarity <= 0) return null;

  const cached = cachedByHost.get(site.host);
  if (cached !== undefined) return cached;

  const land = site.land();
  const planet = site.planet();
  const living = site.living();
  if (!land || !planet || planet.giant || !living) {
    cachedByHost.set(site.host, null);
    return null;
  }

  const rain = living.globe.rain;
  const causes = causesOfBody(system, body, body.id, site.source.seed, {
    waterShare: planet.water,
    oxygenFraction: planet.gases.o2 ?? 0,
    rainMYr: rain.reduce((sum, metres) => sum + Math.max(metres, 0), 0) / rain.length,
    plants: hasPlants(planet),
    woods: hasPlants(planet),
  });
  if (!causes) {
    cachedByHost.set(site.host, null);
    return null;
  }

  const level = causeLevel(body.radius);
  const worldCiv = buildWorldCivilisation(
    causes,
    { peoplesRarity: rarity, includeOtherSocieties: site.source.how.imagined > 0 },
    site.time,
    undefined,
    {
      regionCount: 3,
      gridSize: 32,
      halfExtentM: 6400,
      maxSitesPerRegion: 6,
      surfaceFactory: (_seed, centreDir) => {
        const { face, u, v } = faceOf([centreDir[0], centreDir[1], centreDir[2]]);
        const side = 2 ** level;
        const cell = (x: number) => Math.min(side - 1, Math.max(0, Math.floor(((x + 1) * side) / 2)));
        const ground = groundOfCell(land, body.radius, { frame: body.id, level, at: [face, cell(u), cell(v)] });
        const { climate, water } = ground;
        if (!climate || !water) return broken(`ground of the living world ${body.id} tells no climate or water`);
        return surfaceOfWorld({ ...ground, climate, water }, centreDir, body.radius);
      },
    },
  );

  const home = site.where()?.get(body.id);
  const built = buildWorldInfrastructure(worldCiv, rarity, worldCiv && home ? {
    space: { works: evaluateSystemSpaceWorks(system, body.id.split('/').slice(0, -1).join('/') || body.id, site.time, [{ body, record: worldCiv.record }], site.source.how.imagined > 0), homeBodyId: body.id, homeAtM: home },
  } : {});
  if (!built.ok && built.error.kind !== 'absent-on-world') return broken(`infrastructure of ${body.id}: ${built.error.kind}`);
  const infra = built.ok ? built.value : null;
  cachedByHost.set(site.host, infra);
  return infra;
}

const planetInfra = entries(
  'planet',
  'body',
  'one settled world',
  'three regional grids',
  'buildWorldInfrastructure → conserved nets',
);
const systemInfra = entries(
  'system',
  'orbit',
  'one settled world and its works',
  'nets between space works',
  'evaluateSystemSpaceWorks → buildSystemInfrastructure',
);
const groundInfra = entries(
  'ground',
  'ground',
  'nearest settled region',
  'regional net lookup',
  'buildWorldInfrastructure → ground water and lights',
);

export const infrastructureFields: readonly Field[] = [
  planetInfra(
    'generation',
    'infraPowerW',
    'Delivered power grid output',
    'W',
    s => {
      const inf = infrastructureForSite(s);
      return inf ? (inf.totalTownDeliveredByKind.power ?? 0) * 1000 : null;
    },
    ['planet.mean', 'planet.iron'],
    log,
  ),
  planetInfra(
    'generation',
    'infraWaterM3S',
    'Withdrawn fresh water',
    'm³/s',
    s => infrastructureForSite(s)?.environment.riverWithdrawalM3S ?? null,
    ['planet.ocean', 'planet.rain'],
    log,
  ),
  planetInfra(
    'generation',
    'infraNightLightW',
    'Civilisation night lights',
    'W',
    s => infrastructureForSite(s)?.environment.nightLightPowerW ?? null,
    ['planet.infraPowerW'],
    log,
  ),
  planetInfra(
    'chemistry',
    'infraSmokeKgS',
    'Combustion smoke flux',
    'kg/s',
    s => infrastructureForSite(s)?.environment.smokeFluxKgS ?? null,
    ['planet.o2'],
    log,
  ),
  planetInfra(
    'generation',
    'infraWaterQuality',
    'River water cleanliness after drains',
    'share',
    s => infrastructureForSite(s)?.environment.waterQualityShare ?? null,
    ['planet.infraWaterM3S'],
    share,
  ),
  systemInfra(
    'generation',
    'infraDeadRelays',
    'Dead orbital relays still turning',
    'count',
    s => infrastructureForSite(s)?.system.deadRelaysStillTurning ?? null,
    ['system.age'],
  ),
  groundInfra(
    'generation',
    'infraFragmentation',
    'Habitat fragmentation by ways and walls',
    'share',
    s => infrastructureForSite(s)?.environment.habitatFragmentationShare ?? null,
    ['ground.height'],
    share,
  ),
];
