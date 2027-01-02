import erf from '../../../core/math/integration/erf.wgsl?raw';
import numbers from '../../../core/math/numbers.wgsl?raw';
import fresnel from '../../../core/physics/light/fresnel.wgsl?raw';
import beckmann from '../../../core/physics/light/within/beckmann.wgsl?raw';
import attenuation from '../clear/attenuation.wgsl?raw';
import glitter from '../clear/glitter.wgsl?raw';
import { waterRows } from '../debug-picture/scene';
import froth from './foam/froth.wgsl?raw';
import cornerRow from './surface/corner-row.wgsl?raw';
import levelUp from './surface/level-up.wgsl?raw';
import over from './surface/over.wgsl?raw';
import plain from './surface/plain.wgsl?raw';
import shade from './surface/shade.wgsl?raw';

export const CORNERS_KEY = 'waters/corners';
export const plainSea = [numbers, erf, beckmann, fresnel, glitter, attenuation, froth, shade, waterRows.wgsl(), levelUp, cornerRow, plain, over].join('\n');
