import type { Profile } from '../schema';

export type Accounted = Pick<Profile, 'account' | 'passes' | 'modules' | 'timeline' | 'cpu' | 'bursts' | 'counters' | 'stamped' | 'dropped'>;
