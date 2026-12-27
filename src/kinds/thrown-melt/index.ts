export * from './world';
import { thrownMelt as world } from './world';
import { drawnKind } from '../../engine/things/kind';
import { LAMP } from '../../makers/land/lava-places/heat';
import { substance } from '../../engine/matter/surface/substances';
import wgsl from './draw.wgsl?raw';
import { FAR, WIDEST } from './world';

export const thrownMelt = drawnKind(world, { wgsl: `const MELT_DARK = ${substance('maker dark')}u;\nconst MELT_LOW = ${LAMP[1].low}.0;\nconst MELT_SPAN = ${LAMP[1].span}.0;\nconst MELT_FAR = ${FAR}.0;\nconst MELT_WIDEST = ${WIDEST}.0;\n${wgsl}` });
