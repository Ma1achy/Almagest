import { succeeded, type Result } from '../../../../core/result';
import type { PastEvent, PastFault, WorldState } from './record';

interface Watch {
  readonly field?: PastEvent['field'];
  key(state: WorldState): string;
  says(before: WorldState, after: WorldState): { readonly what: string; readonly why: string };
}

const celsius = (kelvin: number) => Math.round(kelvin - 273.15);
const AIR_GONE_PA = 100;
export const hasAir = (state: Pick<WorldState, 'airPa'>) => state.airPa > AIR_GONE_PA;
const CRUSTS: Readonly<Record<WorldState['tectonics'], string>> = {
  'mobile-lid': 'moving plates', episodic: 'a lid that breaks now and then', 'stagnant-lid': 'a stagnant lid', 'pipe-heat': 'heat pipes', none: 'no solid crust',
};
const lid = (state: WorldState) => CRUSTS[state.tectonics];

const WATCHES: readonly Watch[] = [
  { field: 'sea', key: s => s.sea, says: (_, after) => ({
    what: after.sea === 'liquid' ? 'A sea of liquid water stands' : after.sea === 'ice' ? 'The water freezes'
      : after.sea === 'vapour' ? 'The water turns to vapour' : 'The surface water is gone',
    why: `the surface is at ${celsius(after.warmthK)} °C under ${after.airPa.toPrecision(3)} Pa of air`,
  }) },
  { field: 'tectonics', key: s => s.tectonics, says: (before, after) => ({
    what: `The crust goes from ${lid(before)} to ${lid(after)}`,
    why: `${after.heatWm2.toPrecision(2)} W/m² leaves the inside, and the surface water is ${after.sea}`,
  }) },
  { key: s => s.innerCoreM > 0 && s.coreRadiusM > s.innerCoreM ? 'inner' : 'no-inner', says: (_, after) => ({
    what: after.innerCoreM > 0 && after.coreRadiusM > after.innerCoreM ? 'An inner core starts to freeze' : 'The core has no liquid shell left round a solid one',
    why: `the inside has cooled to a heat flow of ${after.heatWm2.toPrecision(2)} W/m²`,
  }) },
  { key: s => s.dynamo ? 'dynamo' : 'none', says: (_, after) => ({
    what: after.dynamo ? 'A dynamo starts' : 'The dynamo stops',
    why: after.dynamo ? `the core loses heat fast enough to turn over, with ${lid(after)} above`
      : `the core no longer loses heat fast enough, with ${lid(after)} above`,
  }) },
  { field: 'air', key: s => hasAir(s) ? 'air' : 'bare', says: (before, after) => ({
    what: hasAir(after) ? 'An air gathers' : 'The air is lost',
    why: hasAir(after) ? 'the ground has given off more gas than space has taken'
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

export function eventsBetween(before: WorldState, after: WorldState,
  atAge: (ageGyr: number) => Result<WorldState, PastFault>): Result<readonly PastEvent[], PastFault> {
  const out: PastEvent[] = [];
  for (const watch of WATCHES) {
    if (watch.key(before) === watch.key(after)) continue;
    let early = before, late = after;
    for (let halving = 0; halving < HALVINGS; halving++) {
      const mid = atAge((early.ageGyr + late.ageGyr) / 2);
      if (!mid.ok) return mid;
      if (watch.key(mid.value) === watch.key(early)) early = mid.value;
      else late = mid.value;
    }
    out.push({ ageGyr: late.ageGyr, moment: late.moment, ...watch.field && { field: watch.field }, ...watch.says(early, late) });
  }
  return succeeded(out.sort((a, b) => a.ageGyr - b.ageGyr));
}
