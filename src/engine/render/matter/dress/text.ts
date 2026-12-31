import frontWgsl from '../../../../core/physics/light/front.wgsl?raw';
import { substance } from '../../../../core/physics/matter/substances/index';
import leafWgsl from './leaf.wgsl?raw';
import noiseWgsl from './noise.wgsl?raw';
import wgsl from './pass.wgsl?raw';
import builtWgsl from './built.wgsl?raw';
import stuffWgsl from './stuff.wgsl?raw';
import seaWgsl from './sea.wgsl?raw';
import isleWgsl from './isle.wgsl?raw';
import reefWgsl from './reef.wgsl?raw';
import seabedWgsl from './seabed.wgsl?raw';
import smallWgsl from './small.wgsl?raw';

export const leafDressWgsl = `${noiseWgsl}\n${leafWgsl}`;
export const oldWgsl = `${leafDressWgsl}
const OLD_COLOURS = vec4u(${[1, 2, 3].map(k => `${substance(`maker colour ${k}`)}u`).join(', ')}, ${substance('maker dark')}u);
${wgsl}
fn old_f(o: u32) -> f32 { return bitcast<f32>(pool[o]); }
fn old_v(o: u32) -> vec3f { return vec3f(old_f(o), old_f(o + 1u), old_f(o + 2u)); }
// K of a material, at height z of the thing and with the outward way n; 0: as the place.
fn old_warm(o: u32, z: f32, n: vec3f) -> f32 {
  let k = old_f(o + 20u);
  let w = old_v(o + 21u);
  return select(k + max(dot(n, w), 0.0) * f32(k > 0.0), -k + w.y * max(z - w.x, 0.0), k < 0.0);
}
fn old_mat(o: u32) -> OldMat { return OldMat(u32(old_f(o)), u32(old_f(o + 1u)), u32(old_f(o + 2u)), old_v(o + 4u), old_v(o + 7u), old_f(o + 10u), old_f(o + 11u), old_f(o + 12u), old_f(o + 13u), old_f(o + 14u), old_f(o + 15u), old_f(o + 16u), old_v(o + 17u)); }
${stuffWgsl}
${seaWgsl}
${isleWgsl}
${seabedWgsl}
${reefWgsl}
${frontWgsl}\n${smallWgsl}
${builtWgsl}`;
