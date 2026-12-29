import { read } from '../../universe/time/clock';
import { commonIn, NONE } from '../../universe/common';
import { succeeded } from '../../core/result';
import { UniverseChanges } from '../../names/change/updates';
import { visitFaces } from '../../session/plug/visit-faces';
import { openField } from './open';
import { FieldSource, type FieldAddress, type FieldHost } from './site';
import { fieldPage, type FieldView } from './page';

export interface FieldRequest {
  address: FieldAddress;
  field: string;
  view: FieldView;
  edits?: ReturnType<UniverseChanges['visible']>;
}

function fieldHosts(changes?: UniverseChanges) {
  let source: FieldSource | undefined, host: FieldHost | undefined;
  let universe = '', place = '';
  return (address: FieldAddress) => {
    const checked = read(address.ticks);
    if (!checked.ok) return checked;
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
    return succeeded(host);
  };
}

export function fieldService(changes?: UniverseChanges) {
  const hostAt = fieldHosts(changes);
  return ({ address, field, view }: FieldRequest) => {
    const host = hostAt(address);
    return host.ok ? fieldPage(host.value, field, view) : host;
  };
}

export function addressedFieldService(changes: UniverseChanges) {
  const hostAt = fieldHosts(changes), shared = visitFaces();
  let other: UniverseChanges | undefined;
  return async ({ address, field, view }: FieldRequest) => {
    const host = hostAt(address);
    if (!host.ok) return host;
    const { seed, how = NONE } = address;
    if (changes.seed !== seed && other?.seed !== seed) other = new UniverseChanges({ seed, recipe: how });
    const edits = changes.seed === seed ? changes : other!;
    const opened = await openField(host.value, field, shared({ seed, how: commonIn(how) }, edits).take);
    return opened.ok ? fieldPage(host.value, field, view, opened.value) : opened;
  };
}

export type FieldFault = Extract<Awaited<ReturnType<ReturnType<typeof addressedFieldService>>>, { ok: false }>['error'];
