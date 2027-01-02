import type { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { SURFACE_HIT_FLOATS, type LightScene, type BodyShaderPart, type VolumeShaderPart } from '../../../../../src/engine/render/picture/contract';
import { composeUniformWords, HISTORY_PIXEL_BYTES, resolveUniformWords, packLightScene, RADIANCE_PIXEL_BYTES } from '../../../../../src/engine/render/picture/pack';
import { composeCode, resolveCode } from '../../../../../src/engine/render/picture/shader-code';
import { bodiesHeld } from '../../../../../src/engine/render/picture/bodies';
import { SPACE_PIXEL_BYTES } from '../../../../../src/engine/render/picture/work-bounds';
import { drawNative } from '../../../helpers/native';
import { valueOf } from '../../../names/value';

const TILE = 64;
export interface SplitFrame { readonly deep: readonly VolumeShaderPart[]; readonly body: readonly BodyShaderPart[]; readonly own?: boolean; readonly runs: number; readonly edit?: (code: string) => string }

interface Sweep extends SplitFrame {
  readonly stride?: number;
  readonly phase?: number;
  readonly round?: number;
  readonly sparse?: Float32Array;
  readonly lose?: number;
  readonly reading?: number;
  readonly clockRound?: number;
  readonly oneCodeWm2Sr?: number;
  readonly batches?: readonly { readonly first: number; readonly count: number }[];
}

export function drawSplit(scene: LightScene, view: FlatView | undefined, { deep, body, own, runs, edit = code => code, stride = 1, phase = 0, round = 0, sparse, lose, batches, reading = 0, clockRound = 0, oneCodeWm2Sr = 0 }: Sweep): Float32Array {
  const packed = valueOf(packLightScene(scene, view, 512 << 20, TILE)), { width, height, tileCount } = packed;
  const crowded = packed.tileData.slice();
  if (lose !== undefined) for (let t = 0; t < tileCount; t++) {
    const first = crowded[4 * t + 1]!, end = first + crowded[4 * t + 2]! + crowded[4 * t + 3]!;
    for (let i = first; i < end; i++) if (crowded[i]! >>> 28 === lose) crowded[i] = 0xf0000000;
  }
  const hooks = new Set(body.map(({ hookId }) => hookId)), frames = [...new Set(scene.customVolumes.filter(({ hookId }) => hooks.has(hookId)).map(({ frame }) => frame))];
  const blocks = TILE / stride, sent = batches ?? [{ first: 0, count: tileCount }], most = Math.max(...sent.map(({ count }) => count));
  let walked = sparse ?? new Float32Array(width * height * RADIANCE_PIXEL_BYTES / 4), spaces: Float32Array = new Float32Array(Math.max(1, most * blocks * blocks * runs) * SPACE_PIXEL_BYTES / 4);
  for (const { first, count } of sent) {
    const across = [count * blocks, blocks] as const;
    const buffers = (run: number, tiles = packed.tileData) => [composeUniformWords(packed, first, count, stride, phase, stride > 1 ? 'next' : 'all', round, reading, { run, runs, frame: frames[run] }, 1, undefined, undefined, clockRound, oneCodeWm2Sr), packed.views, tiles, packed.primitives,
      spaces, packed.surfaceHits, walked, packed.volumeStore, packed.skyStore];
    for (let run = 0; run < runs; run++) spaces = drawNative(edit(composeCode(own ? bodiesHeld(body, scene.customVolumes)[run]!.parts : body, 'body')), buffers(run, crowded), across, 2, 4);
    walked = drawNative(edit(composeCode(deep, 'deep')), buffers(runs), across, 2, 6);
  }
  return walked;
}

export const immediate = (code: string) => code.replace('gridSlot = surfCount;', '')
  .replace('RaySurface(vec3f(0.0), s4.xyz', 'RaySurface(surface_grid[sBase + 2u].xyz + surface_grid[sBase + 3u].xyz, s4.xyz');

/** The whole picture of what the rays gathered. Without `ground` for rays that have added the light of the surfaces themselves. */
export function finish(scene: LightScene, walked: Float32Array, stride = 1, ground = true, view?: FlatView) {
  const { width, height, focalPx } = scene.view, { pxInfoOffset, ptSlotsOffset, tileData } = valueOf(packLightScene(scene, view, 512 << 20, TILE));
  const uniform = resolveUniformWords(width, height, stride, ground && !!scene.surfaceHits, 0, height, 0, { pxInfoOffset, ptSlotsOffset, focalPx });
  const hits = scene.surfaceHits?.data ?? new Float32Array(SURFACE_HIT_FLOATS);
  const history = new Float32Array(width * height * HISTORY_PIXEL_BYTES / 4);
  return drawNative(resolveCode(), [uniform, walked, hits, history, new Float32Array(walked.length), new Uint32Array(3), tileData], [width, height], 2, 4);
}
