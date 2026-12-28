import type { LaidRecord } from '../../../makers/shared/records/things';
import type { Air } from '../../../makers/land/planet-sites/air';
import type { Land } from '../../../makers/land/planet-sites/land/ground/relief';
import type { Planet } from '../../../makers/land/planet-sites/living/record';
import type { Moment } from '../../../universe/time/clock';

export interface WorldSites {
  readonly time: Moment;
  readonly laid?: readonly LaidRecord[];
  readonly spheres: readonly { land?: Land; planet?: Planet; air?: Air }[];
}
