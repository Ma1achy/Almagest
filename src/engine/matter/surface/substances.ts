/** Every substance of the engine, as light and the ground read it, from the one table of stuffs (makers/stuffs). A row number is a place in that table: add at its end, never reorder. */
import { broken } from '../../../core/result';
import { STUFF_SUBSTANCES, stuffRow } from '../../../makers/stuffs/face';

export { LEAF_M } from '../../../makers/stuffs/leaves';
export { STUFF_SUBSTANCES as SUBSTANCES };
export const hasSubstance = (id: string): boolean => stuffRow(id) !== undefined;
export const substance = (id: string): number => stuffRow(id) ?? broken(`No substance '${id}'`);
