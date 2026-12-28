import { levelColour } from '../../engine/render/debug-picture/cells';
import { COARSEST } from '../../universe/address/field';
import { DEEPEST } from '../../universe/catalogue/hosts';
import { KINDS } from '../../universe/census/galaxy';

export const webColour = (level: number) => levelColour(level, COARSEST, DEEPEST);

export const forms = KINDS.map((label, i) => ({ label, colour: levelColour(i, 0, KINDS.length - 1) }));
