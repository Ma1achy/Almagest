import { FieldSource, type FieldAddress, type FieldHost } from './field-site';
import { fieldPage, type FieldView } from './field-page';

export interface FieldRequest { address: FieldAddress; field: string; view: FieldView }
export function fieldService() {
  let source: FieldSource | undefined, host: FieldHost | undefined;
  let universe = '', place = '';
  return ({ address, field, view }: FieldRequest) => {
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
