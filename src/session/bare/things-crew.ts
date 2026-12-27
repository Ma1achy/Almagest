import { work } from '../../engine/work';
import { FlatThings } from './things';

export const pageThings = (wake: () => void) => new FlatThings(work(), () => wake());
