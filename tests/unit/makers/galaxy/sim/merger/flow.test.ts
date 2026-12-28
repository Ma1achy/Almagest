import { describe } from 'vitest';
import { checkTimes } from './coherence';
import { checkStreams } from './streams';
import { checkRemnants } from './remnants';

describe('merger flow: splats follow the tidal stream and move continuously', () => {
  checkTimes();
  checkStreams();
  checkRemnants();
});
