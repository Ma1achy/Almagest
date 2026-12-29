import { failed, succeeded } from '../../../../core/result';
import type { Face } from '../../../../universe/address/faces';
import type { Peoples } from '../gives';

export function withSurfacePlans(face: Face<Peoples>): Face<Peoples> {
  return {
    moved: face.moved?.bind(face),
    async of(asked) {
      const read = await face.of(asked);
      if (!read.ok || read.value.people.baseRecord.environment.medium === 'air') return read;
      const missing = failed({ kind: 'part-not-in-yet', what: 'underwater settlement sites and ground plans' });
      return succeeded({ people: read.value.people, sites: () => missing, world: async () => missing });
    },
  };
}
