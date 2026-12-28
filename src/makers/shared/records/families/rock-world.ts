import type { Air } from '../../../life/alien/rock-world/air';
import { airAt, daylight, HOME, pull, type Rec, unfit } from '../../../life/alien/rock-world/globe';
import { HOLDS, type Family } from '../family';
import type { NumberHandle } from '../form';
import { worldSketch } from '../sketch/world';
import { byFactor, nearHome } from './near';

export interface RockWorld { readonly pullMs2: number; readonly daylight: ReturnType<typeof daylight>; readonly deepest: Air }
const MASS_BY = 1.6, WARMTH_LEAST_K = 423, WARMTH_MOST_K = 573;
const AMOUNTS: Readonly<Record<string, [at: keyof Rec, unit: string]>> = {
  'air pressure': ['p', 'Pa'], day: ['day', 's'], sunlight: ['flux', 'W/m2'], 'heat from inside': ['inner', 'W/m2'], 'fresh melt': ['melt', 'kg/m2 a year'], 'dust in the air': ['dust', 'kg/m2'], 'depth of basins': ['basin', 'm'],
};
const bulk = { group: 'bulk', hangs: 1 };

export const rockWorlds: Family<Rec, RockWorld> = {
  name: 'rock world', kind: 'world',
  laws: [{ name: 'What its design allows, it allows', judge(rec) { const why = unfit(rec); return why === null ? HOLDS : { holds: false, why }; } }],
  originals: () => [{ id: 'world:rock-world', name: 'rock-world', author: 'owner', body: HOME, goesWith: ['CO2'], causes: nearHome({ coldK: HOME.T - 30, warmK: HOME.T + 30, pullMs2: pull(HOME), airPa: HOME.p, lightWm2: HOME.flux }) }],
  handles(rec) {
    const numbers: Record<string, NumberHandle> = {
      mass: byFactor(rec.mass, [['mass']], 'kg', { by: MASS_BY, ...bulk }), radius: byFactor(rec.radius, [['radius']], 'm', { by: Math.cbrt(MASS_BY), ...bulk }),
      warmth: { scale: 'even', at: [['T']], unit: 'K', range: [Math.max(WARMTH_LEAST_K, rec.T - 30), Math.min(WARMTH_MOST_K, rec.T + 30)] },
    };
    for (const [key, [field, unit]] of Object.entries(AMOUNTS)) numbers[key] = byFactor(Number(rec[field]), [[field]], unit);
    return { numbers, choices: {}, parts: {} };
  },
  lent: rec => rec,
  named: rec => rec,
  build: rec => ({ pullMs2: pull(rec), daylight: daylight(rec), deepest: airAt(rec, rec.basin) }),
  rough: rec => worldSketch({ radiusM: rec.radius, warmthK: rec.T, wet: 0, airPa: rec.p, starK: rec.teff }),
};
