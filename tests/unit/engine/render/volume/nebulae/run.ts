import phase from '../../../../../../src/engine/render/shaders/phase.wgsl?raw';
import erf from '../../../../../../src/core/math/integration/erf.wgsl?raw';
import type { Vector3 } from '../../../../../../src/core/math/vec';
import type { DrawnNebula, FilledShape, FrontShape, GasPower, SheetShape, Words } from '../../../../../../src/engine/render/volume/nebulae/contract';
import type { MadeMap } from '../../../../../../src/engine/render/volume/nebulae/maps.gpu';
import { nebulaRows } from '../../../../../../src/engine/render/volume/nebulae/rows';
import numbers from '../../../../../../src/core/math/numbers.wgsl?raw';
import { nebulaShaders } from '../../../../../../src/engine/render/volume/nebulae/shaders';
import { GalaxyColour } from '../../../../../../src/engine/render/volume/galaxies/layout';
import { runNative } from '../../../../helpers/native';

const zero: Vector3 = [0, 0, 0];
export const unitPower: GasPower = [[1, 0, 0], [0, 1, 0], [0, 0, 1], zero, zero, zero];

export function drawn(shape: FrontShape | SheetShape | FilledShape | undefined, more: Partial<DrawnNebula> = {}): DrawnNebula {
  return { address: 'g>0/3/0/0/1>nebula', at: [0, 0, 0], radius: 1, radiusPc: 1, phase: [.1, .2, .3], groupsW: unitPower, dustToGas: 0, map: 'map', ...shape && 'widest' in shape ? { shape } : {}, ...more };
}

// source: shaders/front.wgsl hii_shine and hii_shine_mean at one parsec, even gas that shines as the mean of the galaxy's
export const evenGas = `fn neb_gas(p: vec3f, fine: f32, wide: f32) -> vec2f { return vec2f(pow(0.55 + 0.45 * fine / (fine + 12.0), 1.8)); }`;
export interface Told { readonly light: Vector3; readonly depth: number }

export function walkRays(nebula: DrawnNebula, texels: Words, rays: readonly { readonly eye: Vector3; readonly way: Vector3 }[], pixel: number,
  { sheet, stir, gas = evenGas, edit = code => code }: { sheet?: MadeMap; stir?: Words; gas?: string; edit?: (code: string) => string } = {}): Told[] {
  const words = new Uint32Array(4 * Math.ceil(texels.length / 4) + (stir?.length ?? 0)), stirred = Math.ceil(texels.length / 4), first = words.length / 4, colour = new Float32Array(4 * GalaxyColour.rows).fill(.6);
  const rows = nebulaRows({ key: 'one', list: [nebula], ...stir && { stir: 'stir' } }, colour, 1, { first: key => key === 'stir' ? stirred : key === (sheet?.block.key ?? 'map') ? 0 : undefined, sheet: () => sheet });
  const store = new Float32Array(4 * first + rows.length), ask = new Float32Array(8 * rays.length);
  words.set(texels);
  if (stir) words.set(stir, 4 * stirred);
  new Uint32Array(store.buffer).set(words);
  store.set(rows, 4 * first);
  rays.forEach(({ eye, way }, i) => ask.set([...eye, 0, ...way, 0], 8 * i));
  const code = edit([phase, `
@group(0) @binding(0) var<storage, read> volume_store: array<vec4f>;
@group(0) @binding(1) var<storage, read> ask: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> told: array<vec4f>;
${gas}
`, numbers, erf, ...nebulaShaders].join('\n').replace(/^\/\/\s*#import\s+.+$/gm, '')) + `
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let ray = neb_ray(${first}u, ask[2u * id.x].xyz, ask[2u * id.x + 1u].xyz, ${pixel.toExponential()});
  var sum = vec4f(0.0);
  for (var k = 0u; k < ray.count; k++) { sum += vec4f(ray.emission[k], ray.extinction[k].y) * ((ray.to_m - ray.from_m) / f32(ray.count)); }
  told[id.x] = sum;
}`;
  const out = runNative(code, [store, ask, new Float32Array(4 * rays.length)], rays.length);
  return rays.map((_, i) => ({ light: [out[4 * i]!, out[4 * i + 1]!, out[4 * i + 2]!], depth: out[4 * i + 3]! }));
}

export function wholeLight(nebula: DrawnNebula, texels: Words, side: number, half: number, sheet?: MadeMap, stir?: Words): Vector3 {
  const far = 1e3, step = 2 * half / side;
  const rays = Array.from({ length: side * side }, (_, i) => ({ eye: [(i % side + .5) * step - half, (Math.floor(i / side) + .5) * step - half, -far] as Vector3, way: [0, 0, 1] as Vector3 }));
  const told = walkRays(nebula, texels, rays, step / far, { sheet, stir });
  return [0, 1, 2].map(c => told.reduce((sum, { light }) => sum + light[c]!, 0) * step * step) as Vector3;
}
