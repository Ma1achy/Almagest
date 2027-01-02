import { resolveUniformWords } from '../../../../../src/engine/render/picture/pack';
import { resolveCode } from '../../../../../src/engine/render/picture/shader-code';
import { PULL_LEVELS, pullPieces, pullSizes, pullWords } from '../../../../../src/engine/render/picture/work-bounds';
import { drawNative } from '../../../helpers/native';

const PULL_AT = 64;
/** The shader with one of its entries alone, for the processor runs the first it finds. */
const only = (code: string, entry: string) => code.split(/(?=^@compute )/m).map(part => {
  if (!part.startsWith('@compute') || part.includes(`fn ${entry}(`)) return part;
  return part.slice(part.indexOf('\n}\n') + 3);
}).join('');

type UniformRest = Parameters<typeof resolveUniformWords> extends [number, number, number, boolean, unknown?, unknown?, ...infer Rest] ? Rest : never;

/** The picture as the chip makes it from few rays: squares of light first, the wider ones from them, then every pixel. */
export function resolvedFromAfar([width, height, stride]: readonly [number, number, number], rest: Partial<UniformRest>, rays: Float32Array, hits: Float32Array, history: Float32Array, points: Uint32Array, sea?: { readonly code: string; readonly store: Float32Array }, output = 4) {
  const code = resolveCode(sea?.code), padded = Array.from({ length: 7 }, (_, i) => rest[i as 0]), uniform = (rowStart: number, rowCount: number) => (resolveUniformWords as (...all: unknown[]) => Uint32Array)(width, height, stride, true, rowStart, rowCount, ...padded, PULL_AT);
  let left: Uint32Array = new Uint32Array(PULL_AT + pullWords(width, height));
  const sizes = pullSizes(width, height), step = (entry: string, level: number, of = uniform(level, 1)) => {
    const out = drawNative(only(code, entry), [of, rays, hits, history.slice(), new Float32Array(12), left, points, ...sea ? [sea.store] : []], sizes[level]!, 2, 5);
    left = new Uint32Array(out.buffer, out.byteOffset, out.length);
  };
  for (const { rowStart, rowCount } of pullPieces(width, height)) step('pullTiles', 0, uniform(rowStart, rowCount));
  for (let level = 1; level < PULL_LEVELS; level++) step('pullUp', level);
  for (let level = PULL_LEVELS - 1; level > 0; level--) step('pushDown', level);
  return drawNative(only(code, 'resolvePicture'), [uniform(0, height), rays, hits, history.slice(), new Float32Array(rays.length), left, points, ...sea ? [sea.store] : []], [width, height], 3, output);
}
