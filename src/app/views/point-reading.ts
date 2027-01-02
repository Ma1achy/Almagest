import type { BareSession } from '../../session';
import type { Facts } from '../../session/inquiry/gives';

export const pointerReading = new WeakMap<BareSession, Omit<Facts, 'why' | 'nearby'>>();
