import { failed, succeeded } from '../../../core/result';
import type { WorldInfrastructure } from '../../../makers/built/networks/grow/world';
import type { Answer, Take } from '../../../universe/address/faces';
import { entries, log, share, type Field, type Family, type Limits } from '../../field.ts';

const faces = ['networks'] as const;
function networkEntries(...scope: Parameters<typeof entries>) {
  const entry = entries(...scope);
  return (family: Family, key: string, name: string, unit: string, sample: (reading: WorldInfrastructure) => number,
    reads: string[], range?: Limits | typeof log | null, part: 'ground' | 'orbit' = 'ground'): Field => {
    const { sample: _, ...field } = entry(family, key, name, unit, () => null, reads, range);
    return { ...field, faces, async from(asked, take: Take) {
      const networks = await take('networks');
      if (!networks.ok) return networks;
      const reading = await networks.value.of(asked);
      if (!reading.ok) return reading;
      const world: Answer<WorldInfrastructure> = reading.value.infrastructure?.(part)
        ?? failed({ kind: 'part-not-in-yet', what: 'dated infrastructure' });
      return world.ok ? succeeded(() => sample(world.value)) : world;
    } };
  };
}

const planetInfra = networkEntries(
  'planet',
  'body',
  'one settled world',
  'three regional grids',
  'buildWorldInfrastructure → conserved nets',
);
const systemInfra = networkEntries(
  'system',
  'orbit',
  'one settled world and its works',
  'nets between space works',
  'networks → orbital infrastructure',
);
const groundInfra = networkEntries(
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
    inf => (inf.totalTownDeliveredByKind.power ?? 0) * 1000,
    ['planet.mean', 'planet.iron'],
    log,
  ),
  planetInfra(
    'generation',
    'infraWaterM3S',
    'Withdrawn fresh water',
    'm³/s',
    s => s.environment.riverWithdrawalM3S,
    ['planet.ocean', 'planet.rain'],
    log,
  ),
  planetInfra(
    'generation',
    'infraNightLightW',
    'Civilisation night lights',
    'W',
    s => s.environment.nightLightPowerW,
    ['planet.infraPowerW'],
    log,
  ),
  planetInfra(
    'chemistry',
    'infraSmokeKgS',
    'Combustion smoke flux',
    'kg/s',
    s => s.environment.smokeFluxKgS,
    ['planet.o2'],
    log,
  ),
  planetInfra(
    'generation',
    'infraWaterQuality',
    'River water cleanliness after drains',
    'share',
    s => s.environment.waterQualityShare,
    ['planet.infraWaterM3S'],
    share,
  ),
  systemInfra(
    'generation',
    'infraDeadRelays',
    'Dead orbital relays still turning',
    'count',
    s => s.system.deadRelaysStillTurning,
    ['system.age'],
    null,
    'orbit',
  ),
  groundInfra(
    'generation',
    'infraFragmentation',
    'Habitat fragmentation by ways and walls',
    'share',
    s => s.environment.habitatFragmentationShare,
    ['ground.height'],
    share,
  ),
];
