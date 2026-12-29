import { work } from '../../engine/run/jobs/index';
import { fieldAsker } from './ask';
import type { UniverseChanges } from '../../names/change/updates';
import type { Common } from '../../universe/common';
import { FieldViews } from './view';

export const fieldViews = (wake: () => void, changes?: UniverseChanges, how?: Common) =>
  new FieldViews(work, fieldAsker(undefined, changes), wake, false, changes, how);
