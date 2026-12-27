import type { StandJob as GroundJob } from '../../engine/body/standing';
import type { Land } from './land/relief';

export type StandJob = GroundJob<Land>;
