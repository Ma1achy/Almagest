import { broken, failed, succeeded, type Result } from '../../core/result';
import { galaxyAddrKey } from '../../names/change/address';
import type { facesFor } from '../../session/plug/faces';
import { sayFault } from '../../session/plug/register';
import type { AnswerFault } from '../../universe/address/faces';
import { placeKey, WHOLE_UNIVERSE } from '../../universe/address/place-key';
import { lookupField, ownerOfField, type UnknownField } from '../fields';
import type { Field } from '../field';
import type { FieldHost } from './site';

export type FieldOpenFault = UnknownField | { kind: 'field-face'; message: string; fault: AnswerFault };

export async function openField(host: FieldHost, id: string, take: ReturnType<typeof facesFor>): Promise<Result<Field, FieldOpenFault>> {
  const found = lookupField(id);
  if (!found.ok) return found;
  const field = found.value;
  if (!field.from) return found;
  const owner = ownerOfField(id) ?? broken('Register a plug for the field ' + id);
  const { galaxy, star, body, sun, ground } = host.address;
  const address = galaxy ? placeKey({ galaxy: galaxyAddrKey(galaxy), star, body: body ?? sun, ground }) : WHOLE_UNIVERSE;
  const opened = await field.from({ address, moment: host.time }, take(owner, field.faces ?? owner.reads));
  if (!opened.ok) return failed({ kind: 'field-face', message: sayFault(opened.error), fault: opened.error });
  return succeeded({ ...field, here: () => true, sample: opened.value });
}
