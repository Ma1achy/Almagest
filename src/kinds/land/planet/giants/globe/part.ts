import rayStep from '../../../../../core/math/integration/ray-step.wgsl?raw';
import type { Vector3 } from '../../../../../core/math/vec';
import { parsecM } from '../../../../../core/physics/constants';
import { succeeded } from '../../../../../core/result';
import type { FlatSpace } from '../../../../../engine/render/debug-picture/scene';
import type { FlatFrame, Host } from '../../../../../engine/render/frame/hosts';
import type { Channels } from '../../../../../engine/render/picture/bands';
import type { BodyShaderPart, LightScene } from '../../../../../engine/render/picture/contract';
import { contentMark } from '../../../../../engine/render/picture/steady-blocks';
import type { VolumeBlock } from '../../../../../engine/render/picture/volume-store';
import type { Answer } from '../../../../../universe/address/faces';
import type { RingedSpace } from '../../../../../engine/render/volume/rings/gives';
import ringCast from '../../../../../engine/render/volume/rings/cast.wgsl?raw';
import globe from './globe.wgsl?raw';
import night from './night.wgsl?raw';
import piece from './piece.wgsl?raw';
import { GLOBE_CONSTANTS } from './rows';

export interface GiantGlobe {
  readonly address: string;
  readonly shape: readonly [radiusM: number, inverse: number, number, number];
  readonly map: VolumeBlock;
  readonly light: VolumeBlock;
  readonly piece?: VolumeBlock;
  rows(wm2PerNmgy: Vector3): VolumeBlock;
}
export interface GiantSpace extends FlatSpace { readonly giants: GiantGlobe[] }

export const giantPart: BodyShaderPart = {
  id: 'giants', space: 'body', hookId: 4, modules: [rayStep, ringCast, GLOBE_CONSTANTS, piece, night, globe],
  spanFn: 'gas_span', goFn: 'gas_go', beginFn: 'gas_begin', readingFn: 'gas_reading',
};

function giveLight({ scene }: FlatFrame, picture: LightScene, { wm2PerNmgy }: Channels): Answer<void> {
  for (const [frame, space] of scene.spaces.entries()) {
    const { giants, rings, ballLook } = space as Partial<GiantSpace> & RingedSpace;
    for (const { address, shape: [radiusM, inverse], map, light, piece: near, rows } of giants ?? []) {
      const unitM = space.frame.unitPc * parsecM, radius = radiusM / unitM, ring = rings?.sheets(wm2PerNmgy as Vector3, ballLook)[0], own = rows(wm2PerNmgy as Vector3);
      picture.add({ kind: 'custom-volume', address, frame, emitterId: 0, hookId: giantPart.hookId, unitM,
        least: [-radius, -radius, -radius], edge: 2 * radius, params: [radiusM, inverse, ring ? 1 : 0, 0], blocks: [map, { ...own, key: own.key + '/' + contentMark([light, near, ...ring?.kept ?? []]).key }, light],
        beside: near, ...ring && { kept: ring.kept, rows: ring.rows } });
    }
  }
  return succeeded(undefined);
}

export function giantHost(): Host<FlatFrame> {
  return { name: 'volume', needs: ['scene'], volumeShaderParts: () => [giantPart], giveLight,
    prepare: () => false, draw: () => false, destroy() {}, bytes: 0, chipMs: null };
}
