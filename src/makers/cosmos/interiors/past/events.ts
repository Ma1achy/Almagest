import { succeeded, type Result } from '../../../../core/result';
import type { PastEvent, PastFault, WorldState } from './record';

interface Watch {
  key(state: WorldState): string;
  says(before: WorldState, after: WorldState): { readonly what: string; readonly why: string };
}

const celsius = (kelvin: number) => Math.round(kelvin - 273.15);
const AIR_GONE_PA = 100;

const WATCHES: readonly Watch[] = [
  { key: s => s.sea, says: (before, after) => ({
    what: after.sea === 'liquid' ? 'A sea of liquid water stands' : after.sea === 'ice' ? 'The water freezes'
      : after.sea === 'vapour' ? 'The sea boils into the air' : 'The surface water is gone',
    why: `the surface is at ${celsius(after.warmthK)} °C under ${after.airPa.toPrecision(3)} Pa of air, from ${celsius(before.warmthK)} °C`,
  }) },
  { key: s => s.tectonics, says: (before, after) => ({
    what: `The lid goes from ${before.tectonics} to ${after.tectonics}`,
    why: `${after.heatWm2.toPrecision(2)} W/m² leaves the inside, and the surface water is ${after.sea}`,
  }) },
  { key: s => s.innerCoreM > 0 && s.coreRadiusM > s.innerCoreM ? 'inner' : 'no-inner', says: (_, after) => ({
    what: after.innerCoreM > 0 && after.coreRadiusM > after.innerCoreM ? 'An inner core starts to freeze' : 'The core has no liquid shell left round a solid one',
    why: `the inside has cooled to a heat flow of ${after.heatWm2.toPrecision(2)} W/m²`,
  }) },
  { key: s => s.dynamo ? 'dynamo' : 'none', says: (_, after) => ({
    what: after.dynamo ? 'A dynamo starts' : 'The dynamo stops',
    why: after.dynamo ? `the core loses heat fast enough to turn over, under a ${after.tectonics} lid`
      : `the core no longer loses heat fast enough, under a ${after.tectonics} lid`,
  }) },
  { key: s => s.airPa > AIR_GONE_PA ? 'air' : 'bare', says: (before, after) => ({
    what: after.airPa > AIR_GONE_PA ? 'An air gathers' : 'The air is lost',
    why: after.airPa > AIR_GONE_PA ? 'the ground has given off more gas than space has taken'
      : `the star has stripped ${after.airLostPa.toPrecision(3)} Pa of gas, more than there was; before: ${before.airPa.toPrecision(3)} Pa`,
  }) },
  { key: s => s.gasShare > 0 ? 'envelope' : 'none', says: (_, after) => ({
    what: after.gasShare > 0 ? 'An envelope of hydrogen' : 'The hydrogen envelope is gone',
    why: after.gasShare > 0 ? 'the world holds the gas of its disc' : `the young star boiled it off; the radius is now ${Math.round(after.radiusM / 1000)} km`,
  }) },
  { key: s => s.shield === 'not-formed' ? '' : s.shield, says: (before, after) => ({
    what: `The shield against the wind goes from ${before.shield} to ${after.shield}`,
    why: `the field is ${(after.fieldT * 1e6).toPrecision(2)} µT and the star’s wind weakens with age`,
  }) },
];

const HALVINGS = 16;

export async function eventsBetween(before: WorldState, after: WorldState,
  atAge: (ageGyr: number) => Promise<Result<WorldState, PastFault>>): Promise<Result<readonly PastEvent[], PastFault>> {
  const out: PastEvent[] = [];
  for (const watch of WATCHES) {
    if (watch.key(before) === watch.key(after)) continue;
    let early = before, late = after;
    for (let halving = 0; halving < HALVINGS; halving++) {
      const mid = await atAge((early.ageGyr + late.ageGyr) / 2);
      if (!mid.ok) return mid;
      if (watch.key(mid.value) === watch.key(early)) early = mid.value;
      else late = mid.value;
    }
    out.push({ ageGyr: late.ageGyr, moment: late.moment, ...watch.says(early, late) });
  }
  return succeeded(out.sort((a, b) => a.ageGyr - b.ageGyr));
}
