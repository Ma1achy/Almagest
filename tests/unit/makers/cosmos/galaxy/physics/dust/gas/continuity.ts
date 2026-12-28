import { describe } from 'vitest';
import { checkEmission } from './emission';
import { checkAssociations } from './associations';
import { checkColumns } from './columns';

const checks = { emission: checkEmission, associations: checkAssociations, columns: checkColumns };
export function continuity(subject: keyof typeof checks): void {
  describe('gas-backed catalogue', checks[subject]);
}
