import type { BareSession } from '../../session/index';
import type { SavesFace } from '../universe/verb.dev';

export const savesOf = new WeakMap<BareSession, SavesFace & { stand(id: number): void }>();
