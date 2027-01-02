import { levelColour } from '../../engine/render/debug-picture/cells';
import { packFormColour } from '../../engine/render/web/colour';
import { COARSEST } from '../../universe/address/field';
import { DEEPEST } from '../../universe/catalogue/hosts';
import { KINDS } from '../../universe/census/galaxy';

export const webColour = (level: number) => levelColour(level, COARSEST, DEEPEST);

export const forms = KINDS.map((label, i) => ({ label, colour: packFormColour(i, 1) }));
