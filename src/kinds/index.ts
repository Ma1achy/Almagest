/** Every kind there is, one line each. The engine reads this list and names none of them. */
import type { AnyKind } from '../engine/kind';
import { template } from './template/index';

export const KINDS: readonly AnyKind[] = [template];
