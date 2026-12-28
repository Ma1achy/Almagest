import type { Profile } from '../schema.dev';

export type Accounted = Pick<Profile, 'account' | 'passes' | 'modules' | 'timeline' | 'cpu' | 'bursts' | 'counters' | 'stamped' | 'dropped'>;
