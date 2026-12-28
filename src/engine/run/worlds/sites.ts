import type { LaidRecord } from '../../../makers/records/things';
import type { Air } from '../../../makers/worlds/air';
import type { Land } from '../../../makers/worlds/land/ground/relief';
import type { Planet } from '../../../makers/worlds/living/record';
import type { Moment } from '../../../universe/time/clock';

export interface WorldSites {
  readonly time: Moment;
  readonly laid?: readonly LaidRecord[];
  readonly spheres: readonly { land?: Land; planet?: Planet; air?: Air }[];
}
