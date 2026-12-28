import { HOMES } from '../../../life/alien/site-catalogue/homes';
import { boils, climate, unfit, type World } from '../../../life/alien/island-ecology/world';
import { kinds } from '../../../life/alien/island-ecology/sow';
import type { Genome } from '../../../life/alien/genomes/genome';
import { HOLDS, type Family } from '../family';
import type { Handles, NumberHandle, Path } from '../form';
import { numberAt } from '../places';
import { worldSketch } from '../sketch/world';
import { causesOn } from './home-world';
import { byFactor, KELVIN } from './near';

export interface Land { readonly climate: ReturnType<typeof climate>; readonly plants: readonly Genome[] }
const REAL = new Set(['earth', 'moon', 'mars', 'venus']), ROCK_WORLDS = new Set(['basin']);
const PLANTS = 3;

const MOVES: Readonly<Record<string, { unit: string; group?: string; at: readonly Path[]; most?: number }>> = {
  'size at one density': { unit: 'm', at: [['radius'], ['g']] }, 'air pressure': { unit: 'Pa', at: [['p0'], ['air']] }, wetness: { unit: 'share', at: [['wet']], most: 1 },
  wind: { unit: 'share', at: [['wind']], most: 1 }, 'swing of the year': { unit: 'C', at: [['swing']] }, field: { unit: 'of Earth', at: [['field']] }, day: { unit: 's', at: [['day']] },
};
function handles(world: World): Handles {
  const numbers: Record<string, NumberHandle> = { warmth: { scale: 'even', at: [['T']], unit: 'C', range: [world.T - 10, world.T + 10], group: 'star', hangs: 0.7 } };
  for (const [key, { at, unit, most }] of Object.entries(MOVES)) { const v = numberAt(world, at[0]!); if (v > 0) numbers[key] = byFactor(v, at, unit, most === undefined ? {} : { most }); }
  world.stars.forEach((s, i) => { if (s.flux > 0) numbers[`light of star ${i + 1}`] = byFactor(s.flux, [['stars', i, 'flux']], 'W/m2', { by: 1.3, group: 'star', hangs: 0.7 }); });
  return { numbers, choices: {}, parts: {} };
}

export const lands: Family<World, Land> = {
  name: 'land', kind: 'world',
  laws: [{ name: 'What its design allows, it allows', judge(world, original) {
    const why = unfit(world);
    if (why === null || unfit(original) !== null) return HOLDS;
    return { holds: false, why };
  } }],
  originals: () => Object.entries(HOMES).filter(([id]) => !REAL.has(id) && !ROCK_WORLDS.has(id)).map(([id, body]) => ({ id: `world:${id}`, name: id, author: 'hand', body, goesWith: [body.solvent], causes: causesOn(id) })),
  handles,
  lent: world => world,
  named: (world, _, name) => ({ ...world, name }),
  build: world => ({ climate: climate(world), plants: kinds(world, PLANTS) }),
  rough: world => worldSketch({ radiusM: world.radius, warmthK: world.T + KELVIN, wet: world.T + KELVIN < boils(world.solvent, world.p0) ? world.wet : 0, airPa: world.p0, starK: world.stars[0]!.teff }),
};
