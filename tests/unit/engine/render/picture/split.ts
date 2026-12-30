import type { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { SURFACE_HIT_FLOATS, type LightScene, type VolumeShaderPart } from '../../../../../src/engine/render/picture/contract';
import { composeUniformWords, HISTORY_PIXEL_BYTES, resolveUniformWords, packLightScene, RADIANCE_PIXEL_BYTES } from '../../../../../src/engine/render/picture/pack';
import { composeCode, resolveCode } from '../../../../../src/engine/render/picture/shader-code';
import { SPACE_PIXEL_BYTES } from '../../../../../src/engine/render/picture/work-bounds';
import { drawNative } from '../../../helpers/native';
import { valueOf } from '../../../names/value';

const TILE = 64;
export interface SplitFrame { readonly deep: readonly VolumeShaderPart[]; readonly body: readonly VolumeShaderPart[]; readonly runs: number; readonly edit?: (code: string) => string }

interface Sweep extends SplitFrame {
  readonly stride?: number;
  readonly phase?: number;
  readonly round?: number;
  readonly sparse?: Float32Array;
}

export function drawSplit(scene: LightScene, view: FlatView | undefined, { deep, body, runs, edit = code => code, stride = 1, phase = 0, round = 0, sparse }: Sweep): Float32Array {
  const packed = valueOf(packLightScene(scene, view, 512 << 20, TILE)), { width, height, tileCount } = packed;
  const blocks = TILE / stride, cells = tileCount * blocks * blocks, across = [tileCount * blocks, blocks] as const;
  const buffers = (run: number, spaces: Float32Array) => [composeUniformWords(packed, 0, tileCount, stride, phase, stride > 1, round, 0, { run, runs }), packed.views, packed.tileData, packed.primitives,
    packed.cloudBricks, spaces, packed.surfaceHits, sparse ?? new Float32Array(width * height * RADIANCE_PIXEL_BYTES / 4), packed.volumeStore];
  let spaces: Float32Array = new Float32Array(Math.max(1, cells * runs) * SPACE_PIXEL_BYTES / 4);
  for (let run = 0; run < runs; run++) spaces = drawNative(edit(composeCode(body, 'body')), buffers(run, spaces), across, 2, 5);
  return drawNative(edit(composeCode(deep, 'deep')), buffers(runs, spaces), across, 2, 7);
}

export const immediate = (code: string) => code.replace('if (s0.x == gridStopM)', 'if (false)');

export function finish(scene: LightScene, walked: Float32Array, stride = 1) {
  const { width, height } = scene.view;
  const uniform = resolveUniformWords(width, height, stride, !!scene.surfaceHits);
  const hits = scene.surfaceHits?.data ?? new Float32Array(SURFACE_HIT_FLOATS);
  const history = new Float32Array(width * height * HISTORY_PIXEL_BYTES / 4);
  return drawNative(resolveCode(), [uniform, walked, hits, history, new Float32Array(walked.length)], [width, height], 2);
}
