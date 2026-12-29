import { validMoment } from '../../universe/time/clock';
import { failed, type Result } from '../../core/result';
import { FieldSource, type FieldAddress, type FieldHost } from './site';
import { fieldPage, type FieldView, type FieldPage, type PageFault } from './page';
import type { UniverseChanges } from '../../names/change/updates';

export interface FieldRequest { address: FieldAddress; field: string; view: FieldView }
export type FieldFault = PageFault | { kind: 'time'; ticks: string; message: string };
export function fieldService(changes?: UniverseChanges) {
  let source: FieldSource | undefined, host: FieldHost | undefined;
  let universe = '', place = '';
  return ({ address, field, view }: FieldRequest): Result<FieldPage, FieldFault> => {
    if (!validMoment(address.ticks)) return failed({ kind: 'time', ticks: address.ticks, message: 'Choose a time on the universe clock' });
    const edits = changes?.seed === address.seed ? changes : undefined;
    const key = JSON.stringify([address.seed, address.how]), at = JSON.stringify([address, edits?.version]);
    if (!source || key !== universe) {
      source = new FieldSource(address.seed, address.how, undefined, undefined, edits);
      universe = key;
    }
    if (!host || place !== at) {
      host = source.host(address);
      source = host.source;
      place = at;
    }
    return fieldPage(host, field, view);
  };
}
