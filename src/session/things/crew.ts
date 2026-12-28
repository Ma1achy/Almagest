import { work } from '../../engine/run/jobs/index';
import { FlatThings } from './index';

export const pageThings = (wake: () => void) => new FlatThings(work(), () => wake());
