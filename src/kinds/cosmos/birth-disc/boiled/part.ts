import rayStep from '../../../../core/math/integration/ray-step.wgsl?raw';
import type { Vector3 } from '../../../../core/math/vec';
import { parsecM } from '../../../../core/physics/constants';
import gradient from '../../../../core/random/gradient.wgsl?raw';
import type { FlatSpace } from '../../../../engine/render/debug-picture/scene';
import type { BodyShaderPart, LightScene } from '../../../../engine/render/picture/contract';
import { litBodies } from '../../../../engine/render/picture/lit-bodies';
import { placedRows } from '../../../../engine/render/picture/named-rows';
import noise from '../noise.wgsl?raw';
import type { DiscSpace } from '../volume/part';
import front from './front.wgsl?raw';

export const boiledPart: BodyShaderPart = {
  id: 'boiled-fronts', space: 'body', hookId: 12, modules: [rayStep, gradient, noise, front],
  spanFn: 'boiled_span', goFn: 'boiled_go', beginFn: 'boiled_begin', readingFn: 'boiled_reading',
};

export const fronts = { wouldLight: litBodies<DiscSpace>(boiledPart.hookId, ({ boiledFronts }) => boiledFronts) };

export function giveFronts(spaces: readonly FlatSpace[], picture: LightScene, wm2PerNmgy: Vector3): void {
  for (const [frame, space] of spaces.entries()) for (const { address, centre, halfUnits, rows } of (space as DiscSpace).boiledFronts ?? [])
    picture.add({ kind: 'custom-volume', address, frame, emitterId: 0, hookId: boiledPart.hookId, unitM: space.frame.unitPc * parsecM,
      least: centre.map(x => x - halfUnits) as Vector3, edge: 2 * halfUnits, params: [0, 0, 0, 0], rows: first => placedRows(rows, wm2PerNmgy, first) });
}
