import type { AnyKind } from '../../../engine/run/things/kind';
import type { JobSource } from '../../../engine/run/jobs/queue';
import { placing } from '../../../engine/run/things/place';
import { growing } from '../../../engine/run/things/skeleton';
import { solidsOf } from '../../../engine/simulate/solid/near';

export const thingJobs = (kinds: readonly AnyKind[], place: typeof placing = placing): JobSource[] => [...kinds, place(kinds), growing(kinds), ...solidsOf(kinds)];
