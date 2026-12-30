import type { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import type { LightScene, VolumeShaderPart } from '../../../../../src/engine/render/picture/contract';
import { composeUniformWords, packLightScene, RADIANCE_PIXEL_BYTES } from '../../../../../src/engine/render/picture/pack';
import { composeCode } from '../../../../../src/engine/render/picture/shader-code';
import { SPACE_PIXEL_BYTES } from '../../../../../src/engine/render/picture/work-bounds';
import { drawNative } from '../../../helpers/native';
import { valueOf } from '../../../names/value';

const TILE = 64;
const swapped = (items: readonly (Float32Array | Uint32Array)[], at: number) => items.map((item, i) => i === at ? items[8]! : i === 8 ? items[at]! : item);
const answering = (code: string, at: number) => code.replace('reverseBits(round - 1u)', '(round - 1u)').replace(`@binding(${at}) `, '@binding(last) ').replace('@binding(8) ', `@binding(${at}) `).replace('@binding(last) ', '@binding(8) ');

export interface SplitFrame { readonly deep: readonly VolumeShaderPart[]; readonly body: readonly VolumeShaderPart[]; readonly runs: number; readonly edit?: (code: string) => string }

export function drawSplit(scene: LightScene, view: FlatView, { deep, body, runs, edit = code => code }: SplitFrame): Float32Array {
  const packed = valueOf(packLightScene(scene, view, 512 << 20, TILE)), { width, height, tileCount } = packed;
  const cells = tileCount * TILE * TILE, across = [tileCount * TILE, TILE] as const;
  const buffers = (run: number, spaces: Float32Array) => [composeUniformWords(packed, 0, tileCount, 1, 0, false, 0, 0, { run, runs }), packed.views, packed.tileData, packed.primitives,
    packed.cloudBricks, spaces, packed.surfaceHits, new Float32Array(width * height * RADIANCE_PIXEL_BYTES / 4), packed.volumeStore];
  let spaces: Float32Array = new Float32Array(Math.max(1, cells * runs) * SPACE_PIXEL_BYTES / 4);
  for (let run = 0; run < runs; run++) spaces = drawNative(answering(edit(composeCode(body, 'body')), 5), swapped(buffers(run, spaces), 5), across, 2);
  return drawNative(answering(edit(composeCode(deep, 'deep')), 7), swapped(buffers(runs, spaces), 7), across, 2);
}
