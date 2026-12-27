import { validMoment } from '../../universe/time/clock';
import { failed, type Result } from '../../core/result';
import { FieldSource, type FieldAddress, type FieldHost } from './site';
import { fieldPage, type FieldView, type FieldPage, type PageFault } from './page';

export interface FieldRequest { address: FieldAddress; field: string; view: FieldView }
export type FieldFault = PageFault | { kind: 'time'; ticks: string; message: string };
export function fieldService() {
  let source: FieldSource | undefined, host: FieldHost | undefined;
  let universe = '', place = '';
  return ({ address, field, view }: FieldRequest): Result<FieldPage, FieldFault> => {
    if (!validMoment(address.ticks)) return failed({ kind: 'time', ticks: address.ticks, message: 'Choose a time on the universe clock' });
    const key = JSON.stringify([address.seed, address.how]), at = JSON.stringify(address);
    if (!source || key !== universe) {
      source = new FieldSource(address.seed, address.how);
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
