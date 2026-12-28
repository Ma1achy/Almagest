import { describe } from 'vitest';
import { checkEmission } from './emission';
import { checkAssociations } from './associations';
import { checkColumns } from './columns';

describe('gas-backed catalogue', () => {
  checkEmission();
  checkAssociations();
  checkColumns();
});
