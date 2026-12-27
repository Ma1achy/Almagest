import type { GroundJob } from './jobs';
/** Makes a planet's slow map, its cloud pages and the clouds' lumps away from the frame. */
import '../../../makers/alien/ossar-code';
import { billowBlock } from '../data';
import { madeHere, sheetHere, lightIn, type Asked } from '../../../makers/sea/plan';
import { seaCore } from '../../../makers/sea/core';
import { globeOf } from './relief';
import { climateJobs } from './climate-work';
import { answer } from '../../../engine/body/arrive-work';
import { groundJobs } from '../land/work';
import { planetPlan, type LifeAsk } from '../requests';
import { cloudPages } from './weather';
import { landmarks } from '../land/landmarks';
import { groundOf, groundSteps } from '../maps/ground';
import { riverMaps } from '../../../makers/ground/core';
import { riverOf } from './river';

const plans = planetPlan.jobs;
type Surface = Omit<GroundJob['ground'], 'map'>;
export const planetJobs = { id: planetPlan.id, jobs: {
  ...groundJobs,
  ...climateJobs,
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
