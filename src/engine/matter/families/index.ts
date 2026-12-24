/** Every family there is. A material row holds a family's place in this list: add at the end, never reorder. */
import type { Family } from '../types';
import { plain } from './plain';

export const FAMILIES: readonly Family[] = [plain];
