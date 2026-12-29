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
    .replace(/return \(inside \+ (gleam [^;)]+)\) \* l;/, 'let specular = $1; reflectedSun = specular * l; return (inside + specular) * l;');
  if (!measured.includes('reflectedSun =') || !measured.includes('reliefSlope2 +='))
    broken('Expose the shine in matter_sun and the slope variance in lose to surface readings');
  return [srgb, readings, ...names, 'const METAL_FAMILY = ' + family('metal') + 'u;',
    'var<private> reflectedSun: vec3f;', 'var<private> reliefSlope2: f32;', measured, sample].join('\n');
}

export const surfaceCode = () => [flat, sampleCode(), pass].join('\n');
