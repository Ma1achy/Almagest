import rayStep from '../../../../../core/math/integration/ray-step.wgsl?raw';
import { parsecM } from '../../../../../core/physics/constants';
import { succeeded } from '../../../../../core/result';
import type { FlatSpace } from '../../../../../engine/render/debug-picture/scene';
import type { FlatFrame, Host } from '../../../../../engine/render/frame/hosts';
import type { BodyShaderPart, LightScene } from '../../../../../engine/render/picture/contract';
import type { Answer } from '../../../../../universe/address/faces';
import globe from './globe.wgsl?raw';
import { GLOBE_CONSTANTS } from './rows';

export interface GiantGlobe {
  readonly address: string;
  readonly shape: readonly [radiusM: number, inverse: number, number, number];
  readonly blocks: readonly string[];
}
export interface GiantSpace extends FlatSpace { readonly giants: GiantGlobe[] }

export const giantPart: BodyShaderPart = {
  id: 'giants', space: 'body', hookId: 4, modules: [rayStep, GLOBE_CONSTANTS, globe],
  spanFn: 'gas_span', goFn: 'gas_go', beginFn: 'gas_begin', readingFn: 'gas_reading',
};

function giveLight({ scene }: FlatFrame, picture: LightScene): Answer<void> {
  for (const [frame, space] of scene.spaces.entries()) for (const { address, shape, blocks: keys } of (space as Partial<GiantSpace>).giants ?? []) {
    const blocks = keys.flatMap(key => scene.volumes.get(key) ?? []);
    if (blocks.length < keys.length) continue;
    const unitM = space.frame.unitPc * parsecM, radius = shape[0] / unitM;
    picture.add({ kind: 'custom-volume', address, frame, emitterId: 0, hookId: giantPart.hookId, unitM,
      least: [-radius, -radius, -radius], edge: 2 * radius, params: shape, blocks });
  }
  return succeeded(undefined);
}

export function giantHost(): Host<FlatFrame> {
  return { name: 'volume', needs: ['scene'], volumeShaderParts: () => [giantPart], giveLight,
    prepare: () => false, draw: () => false, destroy() {}, bytes: 0, chipMs: null };
}
