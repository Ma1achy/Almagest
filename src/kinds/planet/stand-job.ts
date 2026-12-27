import type { StandJob as GroundJob } from '../../engine/worlds/standing';
import type { Land } from './land/ground/relief';

export type StandJob = GroundJob<Land>;
