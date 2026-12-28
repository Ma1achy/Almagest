import { SCENARIO_BY_ID } from '../../../makers/cosmos/galaxy/presets/index';
import { lawValues } from '../../law-steps';
import { LAW_KEYS } from '../../../universe/common';
import { ROOM } from '../../picture/tile';
import { mix } from '../../../core/random/mix';

export const FORMAT = 1, MOMENT = 1n << 95n;
export const PLACE = 42;
export const NAMED = /^(?!system-|two-suns$)[a-z][a-z0-9 -]{1,30}$/;
export const sceneKey = (id: string) => mix(...Array.from(id, c => c.codePointAt(0)!));
let keys: Map<number, string> | undefined;
export const sceneKeys = () => keys ??= new Map([...SCENARIO_BY_ID.keys()].map(id => [sceneKey(id), id]));

export const LAYER = { view: ROOM.view[0], edits: ROOM.edits[0] };
export const wide = (k: (typeof LAW_KEYS)[number]) => Math.ceil(Math.log2(lawValues(k)));
