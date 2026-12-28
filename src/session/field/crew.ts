import { work } from '../../engine/run/jobs/index';
import { fieldAsker } from './ask';
import { FieldViews } from './view';

export const fieldViews = (wake: () => void) => new FieldViews(work, fieldAsker(), wake);
