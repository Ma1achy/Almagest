import { succeeded, type Result } from '../../../../core/result';
import type { Moment } from '../../../../universe/time/clock';
import { hasAir } from './events';
import type { PastFault, WorldPast, WorldState } from './record';

export interface SeaPeriod {
  readonly fromGyr: number;
  readonly toGyr: number;
  readonly water: WorldState;
  readonly after: WorldState;
}

export interface SurfacePast {
  readonly now: WorldState;
  readonly formerSeas: readonly SeaPeriod[];
  readonly airLostAtGyr?: number;
}

export function surfacePast(past: WorldPast, moment: Moment): Result<SurfacePast, PastFault> {
  const now = past.at(moment);
  if (!now.ok) return now;
  const birth = past.atAge(past.bornAgeGyr);
  if (!birth.ok) return birth;
  const events = past.events(now.value.ageGyr);
  if (!events.ok) return events;
  const formerSeas: SeaPeriod[] = [];
  let seaSince = birth.value.sea === 'liquid' ? birth.value.ageGyr : undefined;
  let airLostAtGyr: number | undefined;
  for (const event of events.value) {
    if (event.field === undefined || event.field === 'tectonics') continue;
    const state = past.atAge(event.ageGyr);
    if (!state.ok) return state;
    if (event.field === 'air') {
      airLostAtGyr = hasAir(state.value) ? undefined : event.ageGyr;
    } else if (state.value.sea === 'liquid') {
      seaSince = event.ageGyr;
    } else if (seaSince !== undefined) {
      const water = past.atAge((seaSince + event.ageGyr) / 2);
      if (!water.ok) return water;
      formerSeas.push({ fromGyr: seaSince, toGyr: event.ageGyr, water: water.value, after: state.value });
      seaSince = undefined;
    }
  }
  return succeeded({ now: now.value, formerSeas, airLostAtGyr });
}
