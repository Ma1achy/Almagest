/** Materials of the old makers that draw through living-ground's tracer, as dress.wgsl reads them: OLD_MAT words each, laid one after another. */
import { substance } from '../../../engine/matter/substances';
import type { LaidMaterial } from './scene';
import wgsl from './dress.wgsl?raw';
import builtWgsl from './built.wgsl?raw';
import stuffWgsl from './stuff.wgsl?raw';
import seaWgsl from './sea.wgsl?raw';
import isleWgsl from './isle.wgsl?raw';
import seabedWgsl from './seabed.wgsl?raw';
import smallWgsl from '../../fauna/small/small.wgsl?raw';

export const OLD_MAT = 24;
/** Where a material's warmth lies: its last four words. */
const OLD_WARM = 20;
export function packOld(m: LaidMaterial): number[] {
  const warm = m.warm ?? [0, 0, 0, 0];
  if (m.raw) return [m.kind, ...m.raw, ...Array<number>(OLD_WARM - 1 - m.raw.length).fill(0), ...warm];
  const t = m.tran ?? [0, 0, 0], e = m.emit ?? [0, 0, 0];
  return [m.kind, m.vein ?? 0, m.tex ?? 0, m.held ? 1 : 0, ...m.refl, ...t, m.rough ?? 0.6, m.f0 ?? 0.04, m.nv ?? 8, m.bump ?? 0, m.moss ?? 0, m.spot ?? 0, m.lichen ?? 0, ...e, ...warm];
}
/** Text for a kind whose shader calls `old_dress`; `old_mat(o)` reads a material whose first word in the pool is `o`. */
export const oldWgsl = `const OLD_COLOURS = vec4u(${[1, 2, 3].map(k => `${substance(`maker colour ${k}`)}u`).join(', ')}, ${substance('maker dark')}u);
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
${smallWgsl}
${builtWgsl}`;
