/** Keys that leave a field to the page while one types in it: the arrows up and down walk the list, Enter and Esc end it; an empty field has nothing for the arrows across, so they walk the tabs. */
import type { ActionId } from './controls/actions';

const ALWAYS: Readonly<Record<string, ActionId>> = { ArrowUp: 'up', ArrowDown: 'down', Enter: 'accept', NumpadEnter: 'accept', Escape: 'back' };
const ACROSS: Readonly<Record<string, ActionId>> = { ArrowLeft: 'left', ArrowRight: 'right' };
export const fieldKey = (code: string, empty: boolean): ActionId | undefined => ALWAYS[code] ?? (empty ? ACROSS[code] : undefined);
