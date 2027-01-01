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
import { crossing } from './crossing';
import { RING_WORLD_CONSTANTS } from './rows';
import schlick from '../../../core/physics/light/schlick.wgsl?raw';
import wgsl from './ring-world.wgsl?raw';

export interface SeenRingWorld { readonly address: string; readonly middle: Vector3; readonly reachM: number; readonly rows: NamedRows }
export interface RingWorldSpace extends FlatSpace { readonly ringWorlds: SeenRingWorld[] }

export const ringWorldPart: BodyShaderPart = {
  id: 'ring-world', space: 'body', hookId: 6, modules: [noise, schlick, RING_WORLD_CONSTANTS, wgsl],
  spanFn: 'hoop_span', goFn: 'hoop_go', beginFn: 'hoop_begin', readingFn: 'hoop_reading',
};

function giveLight({ scene }: FlatFrame, picture: LightScene, { bands, wm2PerNmgy }: Channels): Answer<void> {
  const crossed = Float32Array.from(crossing(bands).flatMap(row => [...row.map((sent, c) => sent * wm2PerNmgy[c]!), 0]));
  for (const [frame, space] of scene.spaces.entries()) for (const { address, middle, reachM, rows } of (space as Partial<RingWorldSpace>).ringWorlds ?? []) {
    const unitM = space.frame.unitPc * parsecM, wide = reachM / unitM;
    picture.add({ kind: 'custom-volume', address, frame, emitterId: 0, hookId: ringWorldPart.hookId, unitM,
      least: [middle[0] / unitM - wide, middle[1] / unitM - wide, middle[2] / unitM - wide], edge: 2 * wide, params: [0, 0, 0, 0],
      blocks: [{ ...placedRows(rows, wm2PerNmgy as Vector3, () => undefined), steady: 'turns' }, { key: 'ring-world/crossing/' + crossed.join(' '), revision: 1, data: crossed }] });
  }
  return succeeded(undefined);
}

export function ringWorldHost(): Host<FlatFrame> {
  return { name: 'volume', needs: ['scene'], volumeShaderParts: () => [ringWorldPart], wouldLight: litBodies<RingWorldSpace>(ringWorldPart.hookId, ({ ringWorlds }) => ringWorlds), giveLight,
    prepare: () => false, draw: () => false, destroy() {}, bytes: 0, chipMs: null };
}
