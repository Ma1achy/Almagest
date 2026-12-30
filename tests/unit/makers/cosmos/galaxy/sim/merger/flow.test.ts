import { describe } from 'vitest';
import { checkTimes } from './coherence';
import { checkRemnants } from './remnants';

describe('merger flow: matter and light follow the tidal stream and move continuously', () => {
  checkTimes();
  checkRemnants();
});
