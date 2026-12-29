import { attempt, failed, succeeded, type Result } from '../../../core/result';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { momentAtAgeMyr } from '../../../universe/births/history';
import { read, steps, type Moment } from '../../../universe/time/clock';
import type { VerbAsk, VerbFault } from '../../plug/contract';
import { systemDate, type SystemDate } from './dated';

interface SystemPicture extends Pick<SystemDate, 'phase' | 'stage' | 'ageGyr'> {
  address: string;
  moment: Moment;
  cloudRadiusAu?: number;
  discs: { host: string; outerRadiusAu: number }[];
  bodies: { id: string; radiusM: number; massKg: number; temperatureK: number }[];
  view: 'star-systems/formation';
}

export async function systemPicture({ address, args, flags, moment, take }: VerbAsk): Promise<Result<SystemPicture, VerbFault>> {
  const parts = placeParts(args[1] ?? address ?? '');
  if (!parts.ok || !parts.value.star) return failed({ kind: 'usage', say: 'Give a catalogue star address' });
  const key = placeKey({ galaxy: parts.value.galaxy, star: parts.value.star });
  if (flags.at !== undefined && !Number.isFinite(Number(flags.at))) return failed({ kind: 'usage', say: 'Give a clock date in seconds' });
  const time = flags.at === undefined ? succeeded(moment) : read(String(steps(Number(flags.at))));
  if (!time.ok) return failed({ kind: 'usage', say: time.error.message });
  const first = await systemDate(take, { address: key, moment: flags.ageMyr === undefined ? time.value : 0n });
  if (!first.ok) return first;
  let date = first.value;
  if (flags.ageMyr !== undefined) {
    const ageMyr = Number(flags.ageMyr);
    if (!Number.isFinite(ageMyr)) return failed({ kind: 'usage', say: 'Give the age in millions of years' });
    if (date.born === null) return failed({ kind: 'part-not-in-yet', what: 'the birth date of ' + key });
    const born = date.born;
    const target = attempt(() => momentAtAgeMyr(born, ageMyr), () => ({ kind: 'usage', say: 'Choose an age within the universe clock' } as const));
    if (!target.ok) return target;
    const found = await systemDate(take, { address: key, moment: target.value });
    if (!found.ok) return found;
    date = found.value;
  }
  return succeeded({
    address: key, moment: date.moment, phase: date.phase, stage: date.stage, ageGyr: date.ageGyr,
    cloudRadiusAu: date.formation?.cloud.coreRadiusAu,
    discs: date.formation?.discs.filter(disc => disc.hasDisc).map(disc => ({ host: disc.hostId, outerRadiusAu: disc.gasOuterAu })) ?? [],
    bodies: date.system.bodies.map(body => ({ id: body.id, radiusM: body.radius, massKg: body.mass, temperatureK: body.temperature })),
    view: 'star-systems/formation',
  });
}
