import { failed, succeeded, type Result } from '../../../core/result';
import { lookupField, readField } from '../../../search/fields';
import { openField } from '../../../search/field/open';
import { fieldSite, FieldSource } from '../../../search/field/site';
import { placeParts } from '../../../universe/address/place-key';
import { catalogueAddress } from '../../../universe/catalogue/address';
import type { InspectionAsk, Probe, ProbeFault } from '../../inspect/inspection.dev';

type CensusPort = Awaited<ReturnType<NonNullable<InspectionAsk['inspection']>['probe']>>;

export function fieldProbe(id: string, ask: InspectionAsk, seed: number, port: CensusPort): Result<Probe, ProbeFault> {
  const field = lookupField(id);
  if (!field.ok) return failed({ kind: 'usage', say: field.error.message });
  const { how, moment } = ask;
  const source = new FieldSource(seed, how, undefined, moment, port.changes);
  return succeeded(async (_words, address): Promise<Result<unknown, ProbeFault>> => {
    if (field.value.state === 'not in yet') return failed({ kind: 'part-not-in-yet', what: field.value.source });
    const place = placeParts(address);
    if (!place.ok) return failed({ kind: 'nothing-there', address, what: 'world at this address' });
    const { galaxy: key, star, body } = place.value, galaxy = catalogueAddress(key);
    if (!galaxy.ok) return failed({ kind: 'nothing-there', address: key, what: 'galaxy in the catalogue' });
    const host = source.host({ galaxy: galaxy.value, star, body, ticks: String(moment) });
    const opened = await openField(host, id, port.take);
    if (!opened.ok) return failed(opened.error.kind === 'field-face' ? opened.error.fault : { kind: 'usage', say: opened.error.message });
    const value = readField(opened.value, fieldSite(host, { dir: [1, 0, 0], altitudeM: 0 }));
    if (value === null) return failed({ kind: 'nothing-there', address, what: `reading for ${id} at latitude and longitude zero` });
    return succeeded({ value, unit: opened.value.unit });
  });
}
