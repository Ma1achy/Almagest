import type { BareSession } from '../../session/index';
import type { SavesFace } from '../universe/verb';

export const savesOf = new WeakMap<BareSession, SavesFace>();
