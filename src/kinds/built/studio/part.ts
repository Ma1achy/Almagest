import rayStep from '../../../core/math/integration/ray-step.wgsl?raw';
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
import wgsl from './studio.wgsl?raw';
import { WALL_M } from './wall';

export interface SeenStudio { readonly address: string; readonly rows: NamedRows }
export interface StudioSpace extends FlatSpace { readonly studios: SeenStudio[] }

export const studioPart: BodyShaderPart = {
  id: 'studio', space: 'body', hookId: 7, modules: [rayStep, wgsl], spanFn: 'studio_span', goFn: 'studio_go', beginFn: 'studio_begin', readingFn: 'studio_reading',
};

function giveLight({ scene }: FlatFrame, picture: LightScene, { wm2PerNmgy }: Channels): Answer<void> {
  for (const [frame, space] of scene.spaces.entries()) for (const { address, rows } of (space as Partial<StudioSpace>).studios ?? []) {
    const unitM = space.frame.unitPc * parsecM, wide = 2 * WALL_M / unitM;
    picture.add({ kind: 'custom-volume', address, frame, emitterId: 0, hookId: studioPart.hookId, unitM,
      least: [-wide, -wide, -wide], edge: 2 * wide, params: [WALL_M, 0, 0, 0], blocks: [placedRows(rows, wm2PerNmgy as Vector3, () => undefined)] });
  }
  return succeeded(undefined);
}

export function studioHost(): Host<FlatFrame> {
  return { name: 'volume', needs: ['scene'], volumeShaderParts: () => [studioPart], wouldLight: litBodies<StudioSpace>(studioPart.hookId, ({ studios }) => studios), giveLight,
    prepare: () => false, draw: () => false, destroy() {}, bytes: 0, chipMs: null };
}
