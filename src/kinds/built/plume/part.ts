import type { Vector3 } from '../../../core/math/vec';
import { parsecM } from '../../../core/physics/constants';
import { succeeded } from '../../../core/result';
import type { FlatSpace } from '../../../engine/render/debug-picture/scene';
import type { FlatFrame, Host } from '../../../engine/render/frame/hosts';
import type { Channels } from '../../../engine/render/picture/bands';
import type { BodyShaderPart, LightScene } from '../../../engine/render/picture/contract';
import { litBodies } from '../../../engine/render/picture/lit-bodies';
import { placedRows, type NamedRows } from '../../../engine/render/picture/named-rows';
import type { Answer } from '../../../universe/address/faces';
import noise from '../noise.wgsl?raw';
import wgsl from './plume.wgsl?raw';
import { PLUME_CONSTANTS, WARMTH_ROWS, warmthRows } from './rows';

export interface SeenPlume { readonly address: string; readonly middleM: Vector3; readonly reachM: number; readonly rows: NamedRows }
export interface PlumeSpace extends FlatSpace { readonly plumes: SeenPlume[] }

export const plumePart: BodyShaderPart = {
  id: 'plume', space: 'body', hookId: 11, modules: [noise, PLUME_CONSTANTS, wgsl],
  spanFn: 'plume_span', goFn: 'plume_go', beginFn: 'plume_begin', readingFn: 'plume_reading',
};

function giveLight({ scene }: FlatFrame, picture: LightScene, { bands, wm2PerNmgy }: Channels): Answer<void> {
  const own = wm2PerNmgy as Vector3;
  for (const [frame, space] of scene.spaces.entries()) for (const { address, middleM, reachM, rows } of (space as Partial<PlumeSpace>).plumes ?? []) {
    const unitM = space.frame.unitPc * parsecM, wide = reachM / unitM;
    const warmth = placedRows({ key: 'plume/warmth/' + own.join(' ') + '/' + JSON.stringify(bands.channels) + bands.z, revision: 1, data: warmthRows(bands), points: [], light: [], logLight: [0, WARMTH_ROWS] }, own, () => undefined);
    picture.add({ kind: 'custom-volume', address, frame, emitterId: 0, hookId: plumePart.hookId, unitM,
      least: [middleM[0] / unitM - wide, middleM[1] / unitM - wide, middleM[2] / unitM - wide], edge: 2 * wide, params: [0, 0, 0, 0],
      blocks: [{ ...placedRows(rows, own, () => undefined), steady: 'burns' }, warmth] });
  }
  return succeeded(undefined);
}

export function plumeHost(): Host<FlatFrame> {
  return { name: 'volume', needs: ['scene'], volumeShaderParts: () => [plumePart], wouldLight: litBodies<PlumeSpace>(plumePart.hookId, ({ plumes }) => plumes), giveLight,
    prepare: () => false, draw: () => false, destroy() {}, bytes: 0, chipMs: null };
}
