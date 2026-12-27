import { work } from '../../engine/jobs/index';
import { fieldAsker } from './ask';
import { FieldViews } from './view';

/** What shows the fields in a bare picture's worker: pages from the thread of the register, in this thread's one queue. */
export const fieldViews = (wake: () => void) => new FieldViews(work, fieldAsker(), wake);
