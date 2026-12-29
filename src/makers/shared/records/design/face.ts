import { failed, succeeded } from '../../../../core/result';
import type { Face } from '../../../../universe/address/faces';
import type { Records } from '../gives';
import { designs } from './designs';

export function recordsFace(): Face<Records> {
  const bases = designs();
  const records: Records = {
    design(id) {
      const found = bases.original(id);
      return found.ok ? succeeded(found.value) : failed({ kind: 'nothing-there', address: id, what: 'design' });
    },
    family(name) {
      return bases.originals.filter(record => record.family === name);
    },
  };
  return { of: async () => succeeded(records) };
}
