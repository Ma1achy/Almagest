import { failed, succeeded } from '../../../core/result';
import type { Answer, Take } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import { atPlace } from '../../run/fields/addressed';
import { answerWords } from '../settlements/face-fault';
import { accessTo, irrigationAt } from './connections';
import { foodIn } from './food';
import { firstField } from './face';
import { farmlandProof } from './proof';

interface FarmAsk {
  readonly address: string | null;
  readonly moment: Moment;
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly take: Take;
}

export async function farmlandAsked(ask: FarmAsk): Promise<Answer<unknown>> {
  const address = ask.flags.address ?? ask.address;
  if (!address) return failed({ kind: 'outside-law', law: 'farmland', says: 'Choose a world or give its address with --address.' });
  const [action = 'summary', selection, mover] = ask.args;
  if (action === 'first') return firstField(ask.take, { address, moment: ask.moment });
  if (action === 'proof') return selection ? farmlandProof(ask.take, { address, moment: ask.moment }, selection)
    : failed({ kind: 'outside-law', law: 'farmland proof', says: 'Give one region address from farmland summary.' });
  const reading = await atPlace(ask.take, 'farmland', { address, moment: ask.moment });
  if (!reading.ok) return reading;
  const { moment, planMoment, abandonedYears, regions, missing } = reading.value;
  const dated = { address: reading.value.address, moment: String(moment), planMoment: String(planMoment), abandonedYears, missing };
  if (action === 'summary') return succeeded({ ...dated, regions: regions.map(region => {
    const fields = region.cells.flatMap(cell => cell.fields);
    return { address: region.address, centre: region.centre, cellM: region.cellM,
      fields: fields.length, planAreaM2: fields.reduce((area, field) => area + field.planAreaM2, 0) };
  }) });
  if (action === 'fields' || action === 'food') {
    const region = regions.find(region => region.address === selection);
    if (!region) return failed({ kind: 'nothing-there', address: selection ?? address, what: 'a farm region' });
    if (action === 'food') return foodIn(ask.take, { address: reading.value.address, moment }, region);
    return succeeded({ ...dated, region });
  }
  if (action === 'why' || action === 'crop' || action === 'access' || action === 'water') {
    for (const region of regions) for (const cell of region.cells) {
      const field = cell.fields.find(field => field.address === selection);
      if (!field) continue;
      const place = { address: reading.value.address, moment };
      if (action === 'access') return mover ? accessTo(ask.take, place, region, field, reading.value.radiusM, mover)
        : failed({ kind: 'outside-law', law: 'farm access', says: 'Give the mover for the route to the field.' });
      if (action === 'water') return irrigationAt(ask.take, place, field.address);
      const crop = await reading.value.crop(field.address);
      if (action === 'crop') return crop;
      return succeeded({ ...dated, field, crop });
    }
    return failed({ kind: 'nothing-there', address: selection ?? address, what: 'a field at this date' });
  }
  return failed({ kind: 'outside-law', law: 'farmland', says: 'Choose summary, first, fields, crop, food, access, water, why or proof.' });
}

export async function farmlandDoctor({ address, moment }: Pick<FarmAsk, 'address' | 'moment'>, take?: Take) {
  const of = 'farmland', next = 'farmland summary';
  if (!address || !take) return { of, state: 'late' as const, says: 'Choose a world for farmland.', next };
  const reading = await atPlace(take, 'farmland', { address, moment });
  if (!reading.ok) return { of, state: 'late' as const, says: answerWords(reading.error), next };
  const says = reading.value.missing.map(answerWords).join('. ');
  return { of, state: reading.value.missing.length ? 'late' as const : 'healthy' as const, says: 'Field boundaries are ready. ' + says, next };
}
