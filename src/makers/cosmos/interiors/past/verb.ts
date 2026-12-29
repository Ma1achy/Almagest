import { succeeded, type Result } from '../../../../core/result';
import { momentFromDeltaGyr } from '../../../../universe/ages/cosmic-time';
import { written } from '../../../../universe/time/clock';
import { elapsedGyr } from '../../../../universe/time/now';
import { bodyAddress, usage, type Asked, type AskedFault } from '../asked';
import { pastRefusal } from './face';
import type { PastEvent, WorldState } from './record';

export function whyNow(state: WorldState): readonly string[] {
  const celsius = Math.round(state.warmthK - 273.15);
  const air = state.gasShare > 0 ? `an envelope of hydrogen and helium, ${(100 * state.gasShare).toPrecision(2)} % of its mass`
    : state.airPa > 0 ? `${state.airPa.toPrecision(3)} Pa of air left after ${state.airLostPa.toPrecision(3)} Pa went to space`
      : 'no air, since the star has taken more than the ground gave';
  return [
    `The star sends ${state.lightWm2.toPrecision(3)} W/m², so the surface is at ${celsius} °C`,
    `It has ${air}`,
    `${state.heatWm2.toPrecision(2)} W/m² comes out of the inside, so the lid is ${state.tectonics}${state.plateSpeedMmYr > 0 ? ` and moves ${state.plateSpeedMmYr.toPrecision(2)} mm a year` : ''}`,
    state.sea === 'none' ? 'No water stands on it' : `Its water is ${state.sea}, ${state.seaDepthM.toPrecision(3)} m deep if spread evenly`,
    `${state.dynamo ? 'The core turns over as a dynamo' : 'No dynamo runs'}; the field is ${(state.fieldT * 1e6).toPrecision(2)} µT and the shield against the wind is ${state.shield}`,
  ];
}

const told = (event: PastEvent, now: bigint) => ({ ...event, moment: written(event.moment), fromNowGyr: elapsedGyr(event.moment - now) });

export async function pastAsked(asked: Asked): Promise<Result<object, AskedFault>> {
  const address = bodyAddress(asked, 'past');
  if (!address.ok) return address;
  const word = asked.args[1];
  const fromNowGyr = word === undefined ? 0 : Number(word);
  if (!Number.isFinite(fromNowGyr) || Math.abs(fromNowGyr) > 290) return usage('Give the date in billions of years from now, such as -3.5 or 2, within 290');
  const face = await asked.take('worldPast');
  if (!face.ok) return face;
  const past = await face.value.of({ address: address.value, moment: asked.moment });
  if (!past.ok) return past;
  const moment = asked.moment + momentFromDeltaGyr(fromNowGyr);
  const state = await past.value.at(moment);
  if (!state.ok) return { ok: false, error: pastRefusal(state.error, address.value) };
  const events = await past.value.events(state.value.ageGyr);
  if (!events.ok) return { ok: false, error: pastRefusal(events.error, address.value) };
  return succeeded({
    address: address.value,
    todayAgeGyr: past.value.todayAgeGyr,
    state: { ...state.value, moment: written(state.value.moment) },
    why: whyNow(state.value),
    events: events.value.map(event => told(event, asked.moment)),
  });
}
