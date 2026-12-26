/** Makes a planet's slow map, its cloud pages and the clouds' lumps away from the frame. */
import '../../../makers/alien/ossar-code';
import { billowBlock } from '../data';
import { madeHere, sheetHere, lightIn, type Asked, type InWater } from '../../../makers/sea/plan';
import { seaCore } from '../../../makers/sea/core';
import { globeOf } from './relief';
import { globeSteps } from './globe';
import { atOnce } from '../../../makers/galaxy/slices';
import { answer } from '../../../engine/body/arrive-worker';
import { pageOf } from '../land/worker';
import { planetPlan, type LifeAsk } from '../requests';
import { cloudPages, weatherMap, type CloudJob } from './weather';
import type { Planet } from './record';
import type { Land } from '../land/relief';
import { landmarks } from '../land/landmarks';
import { groundOf, groundSteps } from '../maps/ground';
import type { MapNote } from './relief';
import { riverMaps, type Maker } from '../../../makers/ground/core';
import { riverOf } from './stream';

/** `lumps`: the block of noise that all clouds share, and nothing else. */
/** The landmarks of a world with ground, dry ones too, from its slow map where it has one. */
export interface MarkJob { id: number; marks: { land: Land; radiusM: number; map: MapNote | null } }
/** The ground of a whole world in one grid, for its maps. */
export interface GroundJob { id: number; ground: { land: Land; radiusM: number; map: MapNote | null } }
export type LifeJob = { id: number; planet: Planet; radiusM: number; pages?: CloudJob; lumps?: true; /** The sea it grows (sea-maker). */ sea?: Asked; /** The sheet its foam opens in. */ sheet?: true; /** The light of its water, by channel. */ light?: { water: InWater; shares: number[][] }; /** The surface of a river (stream.ts), and nothing else. */ river?: { maker: Maker; n: number; sideM: number } };
function* climate({ planet, radiusM }: LifeAsk) {
  const globe = yield* globeSteps(planet, radiusM);
  yield;
  return { globe, weather: weatherMap(planet, globe) };
}

const plans = planetPlan.jobs;
type Surface = Omit<GroundJob['ground'], 'map'>;
export const planetJobs = { id: planetPlan.id, jobs: {
  page: { ...plans.page, run: pageOf },
  deep: { ...plans.deep, run: pageOf },
  globe: { ...plans.globe, steps: climate, run: (job: LifeAsk) => atOnce(climate(job)) },
  weather: { ...plans.weather, run: ({ planet, radiusM }: LifeAsk) => ({ weather: weatherMap(planet, globeOf(planet, radiusM)) }) },
  pages: { ...plans.pages, run: ({ planet, radiusM, pages }: LifeAsk) => ({ pages: cloudPages(planet, globeOf(planet, radiusM), radiusM, pages!) }) },
  lumps: { ...plans.lumps, run: () => ({ lumps: billowBlock() }) },
  sea: { ...plans.sea, run: (sea: Asked) => ({ made: madeHere(sea) }) },
  sheet: { ...plans.sheet, run: () => ({ sheet: sheetHere() }) },
  light: { ...plans.light, run: (light: NonNullable<LifeAsk['light']>) => ({ rows: seaCore.ask(c => lightIn(c, light.water, light.shares)) }) },
  river: { ...plans.river, run: ({ maker, n, sideM }: NonNullable<LifeAsk['river']>) => ({ river: riverOf(maker, riverMaps(maker, n, sideM)) }) },
  ground: {
    ...plans.ground,
    run: ({ land, radiusM }: Surface) => ({ ground: groundOf(land, radiusM).ground }),
    *steps({ land, radiusM }: Surface) { return { ground: (yield* groundSteps(land, radiusM)).ground }; },
  },
  marks: { ...plans.marks, run: ({ land, radiusM }: Surface) => ({ marks: landmarks(land, radiusM) }) },
  stand: { ...plans.stand, run: answer },
} };
