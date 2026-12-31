import { drawnKind, wgslName, type AnyKind } from '../../../engine/run/things/kind';
import { DRESSES, OLD_MAT, type Dress } from '../../../makers/shared/laid/dress/pass';
import { oldWgsl } from '../../../engine/render/matter/dress/text';
import wgsl from '../../../engine/render/matter/dress/draw.wgsl?raw';

const STANDS = 'fn KIND_gone(it: Head, p: vec3f) -> vec3f { return p; }\nfn KIND_faced(it: Head, n: vec3f) -> vec3f { return n; }', MOVES = 'fn KIND_gone(it: Head, p: vec3f) -> vec3f { return jointed(joint(it, 0u), p); }\nfn KIND_faced(it: Head, n: vec3f) -> vec3f { return turned(n, joint(it, 0u).turn); }';
export function drawnLaid<K extends AnyKind & { laid: { skied: boolean; moving: boolean; heat: boolean; wears?: readonly Dress[] } }>(world: K) {
  const { skied, moving, heat, wears = DRESSES } = world.laid, worn = DRESSES.map(d => `const WEARS_${d.toUpperCase()} = ${wears.includes(d)};`).join('\n');
  return drawnKind(world, { gloss: true, ...skied && { sky: true as const, panes: true as const }, wgsl: `${oldWgsl}\n${worn}\nconst LAID_SKIED = ${skied};\nconst LAID_MATS = 6u;\nconst OLD_MAT_WORDS = ${OLD_MAT}u;\n${wgsl.replace('KIND_MOVING', moving ? MOVES : STANDS).replace('  KIND_HEAT\n', heat ? '  made.kelvin = 1000.0 * h.uv.x;\n  heard_as = u32(8.0 * h.uv.y + 0.5);\n' : '').replaceAll('KIND_', `${wgslName(world.id)}_`)}` });
}
