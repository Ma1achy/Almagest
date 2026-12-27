import type { BareSession } from '../session/bare/session';
import type { SavesFace } from './universes-verb';

export const savesOf = new WeakMap<BareSession, SavesFace>();
