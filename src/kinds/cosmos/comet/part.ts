import crowded from '../../../core/math/geometry/crowded.wgsl?raw';
import rayStep from '../../../core/math/integration/ray-step.wgsl?raw';
import type { Vector3 } from '../../../core/math/vec';
import { parsecM } from '../../../core/physics/constants';
import radiationRatio from '../../../core/physics/light/emission/ratio.wgsl?raw';
import { failed, succeeded } from '../../../core/result';
import type { FlatSpace } from '../../../engine/render/debug-picture/scene';
import type { FlatFrame, Host } from '../../../engine/render/frame/hosts';
import type { Channels } from '../../../engine/render/picture/bands';
import type { BodyShaderPart, LightScene } from '../../../engine/render/picture/contract';
import { keptOf, placedRows, type NamedRows } from '../../../engine/render/picture/named-rows';
import { contentMark } from '../../../engine/render/picture/steady-blocks';
import type { Answer } from '../../../universe/address/faces';
import { inRays, RAYS, waveM } from '../../../makers/cosmos/small-bodies/tails/rays';
import tail from './tail.wgsl?raw';

const RAY_CONSTANTS = `const TAIL_RAYS: u32 = ${RAYS}u;\nconst TAIL_IN_RAYS: f32 = ${inRays.toFixed(4)};\nconst TAIL_WAVE_M: f32 = ${waveM.toFixed(1)};`;

export interface TailSpace extends FlatSpace {
  cometTails?: { readonly address: string; readonly centre: Vector3; readonly halfUnits: number; readonly rows: NamedRows }[];
}

export const tailPart: BodyShaderPart = {
  id: 'comet-tails', space: 'body', hookId: 10, modules: [rayStep, crowded, radiationRatio, RAY_CONSTANTS, tail],
  spanFn: 'tail_span', goFn: 'tail_go', beginFn: 'tail_begin', readingFn: 'tail_reading',
};

function giveLight({ scene }: FlatFrame, picture: LightScene, { wm2PerNmgy }: Channels): Answer<void> {
  for (const [frame, space] of scene.spaces.entries()) for (const { address, centre, halfUnits, rows } of (space as TailSpace).cometTails ?? []) {
    const kept = keptOf(rows, scene.volumes);
    if (!kept) return failed({ kind: 'part-not-in-yet', what: 'the tail of ' + address });
    picture.add({ kind: 'custom-volume', address, frame, emitterId: 0, hookId: tailPart.hookId, unitM: space.frame.unitPc * parsecM,
      least: centre.map(x => x - halfUnits) as Vector3, edge: 2 * halfUnits, params: [0, 0, 0, 0],
      blocks: [contentMark(rows.points.map(({ key }) => key))], kept, rows: first => placedRows(rows, wm2PerNmgy as Vector3, first) });
  }
  return succeeded(undefined);
}

export function tailHost(): Host<FlatFrame> {
  return { name: 'volume', needs: ['scene'], volumeShaderParts: () => [tailPart], giveLight,
    prepare: () => false, draw: () => false, destroy() {}, bytes: 0, chipMs: null };
}
