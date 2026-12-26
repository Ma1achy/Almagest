import { work } from '../../engine/work';
import { fieldAsker } from './field-ask';
import { FieldViews } from './field-view';

/** What shows the fields in a bare picture's worker: pages from the thread of the register, in this thread's one queue. */
export const fieldViews = (wake: () => void) => new FieldViews(work, fieldAsker(), wake);
