import type { AnyKind } from '../engine/things/kind';
import type { JobSource } from '../engine/jobs/queue';
import { placing } from '../engine/things/place';
import { growing } from '../engine/things/skeleton';
import { solidsOf } from '../engine/solid/near';

export const thingJobs = (kinds: readonly AnyKind[], place: typeof placing = placing): JobSource[] => [...kinds, place(kinds), growing(kinds), ...solidsOf(kinds)];
