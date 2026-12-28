import { describe } from 'vitest';
import { checkEmission } from './sampling/emission';
import { checkAssociations } from './sampling/associations';
import { checkColumns } from './sampling/columns';

describe('gas-backed catalogue', () => {
  checkEmission();
  checkAssociations();
  checkColumns();
});
