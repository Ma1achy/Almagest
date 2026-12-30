import { substance } from '../../../../core/physics/matter/substances';
import { ACROSS, BORDER, FACETS, GROUND_SIDE } from './soil';
import { SURROUNDING } from './triangles';
import phase from '../../shaders/phase.wgsl?raw';
import sunlight from './sunlight.wgsl?raw';
import shade from '../../things/shade.wgsl?raw';
import soil from './soil.wgsl?raw';
import neighbours from './neighbours.wgsl?raw';
import cover from './cover.wgsl?raw';
import groundLight from './ground-light.wgsl?raw';
import { broken } from '../../../../core/result';
import { family } from '../../../simulate/matter/families/index';
import { matterCode } from '../compose';
import readings from '../../views/debug/reading.wgsl?raw';
import srgb from '../../shaders/srgb.wgsl?raw';
import sample from './sample.wgsl?raw';
import { surfaceChannels } from './channels';
import flat from '../../debug-picture/pass.wgsl?raw';
import pass from './pass.wgsl?raw';

export function sampleCode() {
  const names = surfaceChannels.map((id, i) => 'const ' + id.replaceAll('-', '_').toUpperCase() + ' = ' + i + 'u;');
  const matter = matterCode().replace(/\bout\b/g, 'towardsViewer');
  const measured = matter
    .replace(/(fn lose\([^{]+\{)/, '$1 reliefSlope2 += slope2;')
    .replaceAll('return body + specular;', 'reflectedSun = specular; return body + specular;');
  if (!measured.includes('reflectedSun =') || !measured.includes('reliefSlope2 +='))
    broken('Expose the shine in matter_sun and the slope variance in lose to surface readings');
  return [srgb, readings, ...names, 'const METAL_FAMILY = ' + family('metal') + 'u;',
    'const FRESH_SNOW = ' + substance('fine snow') + 'u;',
    'const AGED_SNOW = ' + substance('old snow') + 'u;',
    ...['grains','layered','crystal'].map(id => 'const ' + id.toUpperCase() + '_FAMILY = ' + family(id) + 'u;'),
    'var<private> reflectedSun: vec3f;', 'var<private> reliefSlope2: f32;', measured, sample].join('\n');
}

const sizes = `const HALO_SIZE = ${ACROSS ** 2}u;
const BORDER = ${BORDER}i;
const SOIL_SIDE = ${GROUND_SIDE}i;
const ACROSS = ${ACROSS}i;
const FACETS = ${FACETS}u;
const NODES = ${(1 + GROUND_SIDE) ** 2}u;
const SURROUNDING = ${SURROUNDING}u;`;
const STANDING = `${shade}
@group(2) @binding(0) var<uniform> shadeView: ShadeView;
@group(2) @binding(1) var shadeDepth: texture_depth_2d_array;
@group(2) @binding(2) var shadeNear: sampler_comparison;`;
const BARE = 'fn shadeShare(frame: u32, fromEyeM: vec3f, n: vec3f) -> f32 { return 1.0; }';
export const surfaceCode = (ground: string, standing = true) => [flat, sampleCode(), ground, neighbours, sizes, phase, sunlight, soil, cover, standing ? STANDING : BARE, groundLight, pass].join('\n');
